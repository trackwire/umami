import { defineBuildConfig } from 'unbuild';

export default defineBuildConfig({
  entries: ['src/index', 'src/nuxt'],
  declaration: 'node16',
  externals: ['@nuxt/schema'],
});
