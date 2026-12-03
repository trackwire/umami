import { defineNuxtModule } from '@nuxt/kit';
import type {} from '@trackwire/nuxt';

export default defineNuxtModule({
  meta: {
    name: '@trackwire/umami',
  },
  moduleDependencies: {
    '@trackwire/nuxt': {},
  },
  setup(_, nuxt) {
    nuxt.hook('tracking:drivers', (manifest) => {
      manifest.trackingDriver('umami', { from: '@trackwire/umami', name: 'UmamiDriver' });
    });
  },
});
