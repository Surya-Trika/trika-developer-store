import nx from '@nx/eslint-plugin';

const eslintConfig = [
  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  ...nx.configs['flat/javascript'],
  {
    ignores: ['**/dist', '**/out-tsc'],
  },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          enforceBuildableLibDependency: true,
          allow: ['^.*/eslint(\\.base)?\\.config\\.[cm]?[jt]s$'],
          // Layer rules: only the app knows which platform is in use.
          depConstraints: [
            // The storefront is UI only: platforms, AI and data live in the backend services, reached through the gateway.
            { sourceTag: 'type:app', onlyDependOnLibsWithTags: ['type:sdk', 'type:schema', 'type:ui', 'type:template'] },
            // Backend services and their shared code. Services never import each other: they talk over HTTP and Kafka.
            { sourceTag: 'type:service', onlyDependOnLibsWithTags: ['type:backend', 'type:sdk', 'type:schema', 'type:ui', 'type:template', 'type:adapter', 'type:ai'] },
            { sourceTag: 'type:backend', onlyDependOnLibsWithTags: ['type:sdk', 'type:schema', 'type:ui', 'type:adapter'] },
            { sourceTag: 'type:ai', onlyDependOnLibsWithTags: [] },
            { sourceTag: 'type:e2e', onlyDependOnLibsWithTags: [] },
            { sourceTag: 'type:ui', onlyDependOnLibsWithTags: ['type:sdk', 'type:schema'] },
            { sourceTag: 'type:template', onlyDependOnLibsWithTags: ['type:schema'] },
            { sourceTag: 'type:adapter', onlyDependOnLibsWithTags: ['type:sdk'] },
            { sourceTag: 'type:schema', onlyDependOnLibsWithTags: [] },
            { sourceTag: 'type:sdk', onlyDependOnLibsWithTags: [] },
          ],
        },
      ],
    },
  },
  {
    files: [
      '**/*.ts',
      '**/*.tsx',
      '**/*.cts',
      '**/*.mts',
      '**/*.js',
      '**/*.jsx',
      '**/*.cjs',
      '**/*.mjs',
    ],
    // Override or add rules here
    rules: {},
  },
];

export default eslintConfig;
