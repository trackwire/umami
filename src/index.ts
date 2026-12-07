import { CustomEvent, truncateStrings } from '@trackwire/core';
import type {
  CatalogEventName,
  ConsentCategory,
  DriverContext,
  EventRegistrar,
  TrackingDriver,
  TrackingDriverConfig,
  TrackingEvent,
  TrackingParams,
} from '@trackwire/core';

declare module '@trackwire/core' {
  interface TrackingDriverConfigs {
    umami: UmamiConfig
  }
}

export interface UmamiConfig {
  websiteId: string | undefined
  scriptUrl?: string
  autoTrack?: boolean
  performance?: boolean
  errors?: boolean
  recorder?: boolean
  recorderCategory?: ConsentCategory
  attributes?: Record<string, string>
}

interface UmamiWindow {
  umami?: {
    track: (name: string, data: TrackingParams) => void
  }
}

interface RecorderSettings {
  enabled?: boolean
  replayEnabled?: boolean
  heatmapEnabled?: boolean
}

const DEFAULT_SCRIPT_URL = 'https://cloud.umami.is/script.js';
const NEVER = new Promise<void>(() => {});
const STRING_LIMIT = 500;
const PLAIN_EVENTS = [
  'group.join',
  'item.view',
  'item.customize',
  'cart.add',
  'cart.remove',
  'cart.view',
  'checkout.begin',
  'checkout.shipping_info',
  'checkout.payment_info',
  'order.refund',
  'subscription.begin',
  'trial.begin',
  'tutorial.begin',
  'tutorial.complete',
  'lead.submit',
  'application.submit',
  'appointment.book',
  'location.find',
  'donation.complete',
] as const satisfies CatalogEventName[];

export class UmamiDriver implements TrackingDriver {
  static readonly driver = 'umami';

  private readonly queue: Array<[string, TrackingParams]> = [];

  private constructor(readonly category: ConsentCategory, private readonly websiteId: string, private readonly config: UmamiConfig) {}

  static create({ category = 'analytics', ...config }: TrackingDriverConfig<'umami'>): UmamiDriver | null {
    return config.websiteId ? new UmamiDriver(category, config.websiteId, config) : null;
  }

  boot(context: DriverContext): void {
    const scriptUrl = this.config.scriptUrl ?? DEFAULT_SCRIPT_URL;

    context.scripts.load({
      key: 'umami',
      src: scriptUrl,
      attributes: {
        'data-website-id': this.websiteId,
        'data-auto-track': this.config.autoTrack ?? true,
        'data-performance': this.config.performance ? 'true' : undefined,
        'data-errors': this.config.errors ? 'true' : undefined,
        'data-category': this.category,
        ...this.config.attributes,
      },
      onLoad: () => this.flush(),
    }, context.consent.trigger(this.category));

    if (this.config.recorder) this.loadRecorder(context, scriptUrl);
  }

  subscribe(events: EventRegistrar): void {
    events.listen('auth.login', event => this.record(event, { method: event.data.method }));
    events.listen('auth.register', event => this.record(event, { method: event.data.method }));
    events.listen('search.submit', event => this.record(event, { search_term: event.data.term }));
    events.listen('content.select', event => this.record(event, { content_type: event.data.contentType }));
    events.listen('content.share', event => this.record(event, { method: event.data.method, content_type: event.data.contentType }));
    events.listen('content.save', event => this.record(event, { content_type: event.data.contentType }));
    events.listen('content.rate', event => this.record(event, { content_type: event.data.contentType, rating: event.data.rating }));
    events.listen('file.download', event => this.record(event, { file_name: event.data.fileName }));
    events.listen('video.watch', event => this.record(event, { video_title: event.data.title }));
    events.listen('user.invite', event => this.record(event, { method: event.data.method }));
    events.listen('item_list.view', event => this.record(event, { list_name: event.data.listName }));
    events.listen('item.select', event => this.record(event, { list_name: event.data.listName }));
    events.listen('promotion.view', event => this.record(event, { promotion_name: event.data.name }));
    events.listen('promotion.select', event => this.record(event, { promotion_name: event.data.name }));
    events.listen('wishlist.add', event => this.record(event, { content_type: event.data.contentType }));
    events.listen('checkout.purchase', event => this.record(event, { revenue: event.data.value, currency: event.currency }));
    events.listen('contact.begin', event => this.record(event, { method: event.data.method }));

    for (const name of PLAIN_EVENTS) events.listen(name, event => this.record(event));

    events.listen(CustomEvent, event => this.record(event));
  }

  private loadRecorder({ consent, scripts }: DriverContext, scriptUrl: string): void {
    const category = this.config.recorderCategory ?? 'analytics';
    const src = new URL('recorder.js', new URL(scriptUrl, window.location.href)).href;
    const hostUrl = this.config.attributes?.['data-host-url'];

    scripts.load({
      key: 'umami-recorder',
      src,
      attributes: { 'data-website-id': this.websiteId, 'data-host-url': hostUrl, 'data-category': category },
    }, consent.whenGranted(category).then(() => this.whenRecorderEnabled(hostUrl ?? new URL('.', src).href)));
  }

  private async whenRecorderEnabled(hostUrl: string): Promise<void> {
    if (!await this.recorderEnabled(hostUrl)) return NEVER;
  }

  private async recorderEnabled(hostUrl: string): Promise<boolean> {
    const url = `${hostUrl.replace(/\/$/, '')}/api/websites/${this.websiteId}/recorder`;

    try {
      const response = await fetch(url, { credentials: 'omit' });
      if (!response.ok) return false;

      const settings: RecorderSettings = await response.json();
      return settings.enabled === true && (settings.replayEnabled === true || settings.heatmapEnabled === true);
    }
    catch {
      return false;
    }
  }

  private record(event: TrackingEvent, properties: TrackingParams = {}): void {
    const { id, value, quantity, transactionId } = event.data;
    const data = { ...properties, ...event.params, id: id ?? undefined, value, quantity, transaction_id: transactionId };

    this.queue.push([event.label, truncateStrings(data, STRING_LIMIT)]);
    this.flush();
  }

  private flush(): void {
    const umami = (window as Window & UmamiWindow).umami;
    if (!umami) return;

    for (const [name, data] of this.queue.splice(0)) umami.track(name, data);
  }
}
