import { createConfigForNuxt } from '@nuxt/eslint-config';

export default createConfigForNuxt({
  features: {
    tooling: true,
    stylistic: true,
  },
}).append(
  {
    rules: {
      '@stylistic/semi': ['error', 'always'],
    },
  },
  {
    ignores: ['**/dist', '**/.nuxt', '**/.output', '**/node_modules'],
  },
);
