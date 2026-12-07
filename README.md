<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/trackwire/.github/master/profile/assets/images/logo/dark/logo.svg">
    <img alt="TrackWire" src="https://raw.githubusercontent.com/trackwire/.github/master/profile/assets/images/logo/light/logo.svg" width="230" height="60">
  </picture>
</p>

# @trackwire/umami

[![CI](https://github.com/trackwire/umami/actions/workflows/ci.yml/badge.svg)](https://github.com/trackwire/umami/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@trackwire/umami?color=0d9488)](https://www.npmjs.com/package/@trackwire/umami)
[![Bundle size](https://img.shields.io/bundlejs/size/@trackwire/umami?color=0d9488)](https://bundlejs.com/?q=@trackwire/umami)
[![Dependencies](https://img.shields.io/badge/dependencies-0-0d9488)](https://www.npmjs.com/package/@trackwire/umami?activeTab=dependencies)
[![TypeScript](https://img.shields.io/badge/types-included-0d9488?logo=typescript&logoColor=white)](https://www.npmjs.com/package/@trackwire/umami)
[![License](https://img.shields.io/badge/license-MIT-0d9488)](https://github.com/trackwire/umami/blob/master/LICENSE)

[Umami](https://umami.is) driver for [TrackWire](https://github.com/trackwire/core).

```bash
npm install @trackwire/core @trackwire/umami
```

With Nuxt, add `'@trackwire/umami/nuxt'` to `modules`. Without a framework, register it yourself:

```ts
tracker.extend(UmamiDriver);
```

## Config

```ts
drivers: {
  umami: {
    driver: 'umami',
    websiteId: 'your-website-id',
  },
}
```

| Option | Default | Description |
|---|---|---|
| `websiteId` | — | Required. The driver is skipped without it |
| `scriptUrl` | `https://cloud.umami.is/script.js` | Tracker script of a self-hosted Umami |
| `autoTrack` | `true` | `data-auto-track` |
| `performance` | `false` | `data-performance` |
| `errors` | `false` | `data-errors`: records uncaught errors and unhandled promise rejections on the Errors page of Umami 3.5 or later |
| `recorder` | `false` | Also loads `recorder.js` next to the tracker script, when session replays or heatmaps are turned on for the website in Umami |
| `recorderCategory` | `'analytics'` | Consent category of the recorder |
| `attributes` | `{}` | Extra attributes for the tracker script |
| `category` | `'analytics'` | Consent category of the tracker script |

Both scripts carry their consent category as `data-category`, so consent managers that hold back scripts by category, such as ConsentOS, make the same decision as the tracker.

## Recorder

With `recorder: true`, session replays and heatmaps can be switched on and off from Umami without a deploy:

1. Nothing happens until the recorder's consent category is granted.
2. The driver then reads the website's recorder settings from `/api/websites/{websiteId}/recorder` on the Umami host.
3. `recorder.js` is loaded only when session replays or heatmaps are turned on there. When both are off, or the settings cannot be read, it is not downloaded at all.

The Umami host is the directory of `scriptUrl`: with `https://analytics.example.com/script.js`, the settings are read from `https://analytics.example.com/api/websites/{websiteId}/recorder`. When `data-host-url` is given in `attributes`, the settings are read from that host instead, and `data-host-url` is passed to the recorder so it sends its data there as well.

## Events

Every event is recorded under its alias, or under its name when it has none. The data holds the event's `params` and shared parameters, plus `id`, `value`, `quantity` and `transaction_id`. Catalog events add:

| Event | Added data |
|---|---|
| `auth.register`, `auth.login`, `user.invite`, `contact.begin` | `method` |
| `search.submit` | `search_term` |
| `content.select`, `content.save`, `wishlist.add` | `content_type` |
| `content.share` | `method`, `content_type` |
| `content.rate` | `content_type`, `rating` |
| `file.download` | `file_name` |
| `video.watch` | `video_title` |
| `item_list.view`, `item.select` | `list_name` |
| `promotion.view`, `promotion.select` | `promotion_name` |
| `checkout.purchase` | `revenue`, `currency` |

Events dispatched before the script loads are queued and sent once it does. String values are cut at 500 characters.

## Development

```bash
npm install
npm run build
npm test
npm run lint
npm run typecheck
```

Releases are managed with [Changesets](https://github.com/changesets/changesets): add a changeset with `npm run changeset`, and the release workflow publishes merged versions to npm.

## License

[MIT](https://github.com/trackwire/umami/blob/master/LICENSE)
