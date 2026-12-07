import { afterEach, describe, expect, it, vi } from 'vitest';
import { Tracker } from '@trackwire/core';
import type { TrackingDriverConfig } from '@trackwire/core';
import { FakeConsentDriver, FakeScriptLoader } from '@trackwire/core/testing';
import { UmamiDriver } from '../src';

type UmamiWindow = Window & { umami?: { track: ReturnType<typeof vi.fn> } };

function makeTracker(config: Partial<TrackingDriverConfig<'umami'>> = {}, accepted = ['necessary']) {
  const scripts = new FakeScriptLoader();
  const consent = new FakeConsentDriver(accepted);
  const tracker = new Tracker({
    currency: 'TRY',
    drivers: { umami: { driver: 'umami', websiteId: 'site', scriptUrl: 'https://stats.example.com/script.js', category: 'necessary', ...config } },
  }, scripts).extend(UmamiDriver);

  tracker.consent.extend('none', () => consent);
  tracker.shareParams(() => ({ app_platform: 'web' }));
  tracker.boot();

  return { tracker, scripts, consent };
}

function installUmami() {
  const track = vi.fn();
  (window as UmamiWindow).umami = { track };
  return track;
}

describe('UmamiDriver', () => {
  afterEach(() => {
    delete (window as UmamiWindow).umami;
  });

  it('needs a website id', () => {
    expect(UmamiDriver.create({ driver: 'umami', websiteId: undefined })).toBeNull();
  });

  it('loads the tracker script tagged with its consent category', () => {
    const { scripts } = makeTracker({ performance: true, errors: true });

    const main = scripts.scripts.get('umami')!;
    expect(main.script.src).toBe('https://stats.example.com/script.js');
    expect(main.script.attributes).toEqual({
      'data-website-id': 'site',
      'data-auto-track': true,
      'data-performance': 'true',
      'data-errors': 'true',
      'data-category': 'necessary',
    });
    expect(main.trigger).toBeUndefined();
  });

  it('defaults to Umami Cloud behind analytics consent', () => {
    const { scripts } = makeTracker({ scriptUrl: undefined, category: undefined });

    const main = scripts.scripts.get('umami')!;
    expect(main.script.src).toBe('https://cloud.umami.is/script.js');
    expect(main.script.attributes?.['data-category']).toBe('analytics');
    expect(main.trigger).toBeInstanceOf(Promise);
    expect(scripts.scripts.has('umami-recorder')).toBe(false);
  });

  describe('recorder', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    function stubFetch(respond: () => Response) {
      const fetch = vi.fn(async () => respond());
      vi.stubGlobal('fetch', fetch);
      return fetch;
    }

    function json(body: object) {
      return () => new Response(JSON.stringify(body));
    }

    function state(trigger: Promise<void> | undefined) {
      return Promise.race([
        trigger!.then(() => 'loaded'),
        new Promise(resolve => setTimeout(() => resolve('pending'), 0)),
      ]);
    }

    it('loads after analytics consent once replays or heatmaps are turned on', async () => {
      const fetch = stubFetch(json({ enabled: true, replayEnabled: false, heatmapEnabled: true }));
      const { scripts, consent } = makeTracker({ recorder: true });

      const recorder = scripts.scripts.get('umami-recorder')!;
      expect(recorder.script.src).toBe('https://stats.example.com/recorder.js');
      expect(recorder.script.attributes).toEqual({ 'data-website-id': 'site', 'data-host-url': undefined, 'data-category': 'analytics' });
      expect(await state(recorder.trigger)).toBe('pending');
      expect(fetch).not.toHaveBeenCalled();

      consent.change(['necessary', 'analytics']);

      expect(await state(recorder.trigger)).toBe('loaded');
      expect(fetch).toHaveBeenCalledWith('https://stats.example.com/api/websites/site/recorder', { credentials: 'omit' });
    });

    it.each([
      ['turned off', json({ enabled: false })],
      ['without replays or heatmaps', json({ enabled: true, replayEnabled: false, heatmapEnabled: false })],
      ['not found', () => new Response(null, { status: 404 })],
      ['unreachable', () => {
        throw new TypeError('Failed to fetch');
      }],
    ])('stays unloaded when the settings are %s', async (_, respond) => {
      const fetch = stubFetch(respond);
      const { scripts } = makeTracker({ recorder: true }, ['necessary', 'analytics']);

      expect(await state(scripts.scripts.get('umami-recorder')!.trigger)).toBe('pending');
      expect(fetch).toHaveBeenCalledOnce();
    });

    it('follows its own consent category and the host url', async () => {
      const fetch = stubFetch(json({ enabled: true, replayEnabled: true }));
      const { scripts } = makeTracker({ recorder: true, recorderCategory: 'necessary', attributes: { 'data-host-url': 'https://collect.example.com/' } });

      const recorder = scripts.scripts.get('umami-recorder')!;
      expect(recorder.script.attributes).toEqual({ 'data-website-id': 'site', 'data-host-url': 'https://collect.example.com/', 'data-category': 'necessary' });
      expect(await state(recorder.trigger)).toBe('loaded');
      expect(fetch).toHaveBeenCalledWith('https://collect.example.com/api/websites/site/recorder', { credentials: 'omit' });
    });
  });

  it('queues events until the script loads', () => {
    const { tracker, scripts } = makeTracker();

    tracker.dispatch('auth.login', { method: 'email' });
    const track = installUmami();
    expect(track).not.toHaveBeenCalled();

    scripts.finish('umami');
    expect(track).toHaveBeenCalledWith('auth.login', { method: 'email', app_platform: 'web', id: undefined, value: undefined, quantity: undefined, transaction_id: undefined });
  });

  it('records catalog events under their alias with their properties', () => {
    const { tracker } = makeTracker();
    const track = installUmami();

    tracker.dispatch('content.share', { method: 'copy', contentType: 'event', id: 7 }, { as: 'event.share' });
    tracker.dispatch('search.submit', { term: 'concert', params: { result_type: 'events', result_count: 3 } });
    tracker.dispatch('wishlist.add', { contentType: 'event', id: 9, params: { type: 'event' } }, { as: 'collection.save' });

    expect(track.mock.calls).toEqual([
      ['event.share', { method: 'copy', content_type: 'event', app_platform: 'web', id: 7, value: undefined, quantity: undefined, transaction_id: undefined }],
      ['search.submit', { search_term: 'concert', result_type: 'events', result_count: 3, app_platform: 'web', id: undefined, value: undefined, quantity: undefined, transaction_id: undefined }],
      ['collection.save', { content_type: 'event', type: 'event', app_platform: 'web', id: 9, value: undefined, quantity: undefined, transaction_id: undefined }],
    ]);
  });

  it('records every catalog event', () => {
    const { tracker } = makeTracker();
    const track = installUmami();

    tracker.dispatch('content.rate', { contentType: 'event', id: 7, rating: 5 });
    tracker.dispatch('item_list.view', { listName: 'Weekend' });
    tracker.dispatch('promotion.select', { name: 'Summer' });
    tracker.dispatch('contact.begin', { method: 'phone' }, { as: 'organizer.call' });
    tracker.dispatch('order.refund', { value: 300, transactionId: 'order-1' });
    tracker.dispatch('lead.submit');

    expect(track.mock.calls).toEqual([
      ['content.rate', { content_type: 'event', rating: 5, app_platform: 'web', id: 7 }],
      ['item_list.view', { list_name: 'Weekend', app_platform: 'web' }],
      ['promotion.select', { promotion_name: 'Summer', app_platform: 'web' }],
      ['organizer.call', { method: 'phone', app_platform: 'web' }],
      ['order.refund', { app_platform: 'web', value: 300, transaction_id: 'order-1' }],
      ['lead.submit', { app_platform: 'web' }],
    ]);
  });

  it('adds revenue to purchases', () => {
    const { tracker } = makeTracker();
    const track = installUmami();

    tracker.dispatch('checkout.purchase', { value: 150, quantity: 2, transactionId: 'order-1' }, { as: 'order.payment.success' });

    expect(track).toHaveBeenCalledWith('order.payment.success', {
      revenue: 150,
      currency: 'TRY',
      app_platform: 'web',
      id: undefined,
      value: 150,
      quantity: 2,
      transaction_id: 'order-1',
    });
  });

  it('records custom events and truncates long strings', () => {
    const { tracker } = makeTracker();
    const track = installUmami();

    tracker.dispatch('story.open', { id: 3, params: { ring: 'x'.repeat(600) } });

    expect(track).toHaveBeenCalledWith('story.open', expect.objectContaining({ ring: 'x'.repeat(500), id: 3 }));
  });

  it('stays silent without consent for its category', () => {
    const { tracker } = makeTracker({ category: 'analytics' });
    const track = installUmami();

    tracker.dispatch('auth.login', { method: 'email' });

    expect(track).not.toHaveBeenCalled();
  });
});
