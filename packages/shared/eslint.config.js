import a11yConfig from '@gruenerator/eslint-config/a11y';
import baseConfig from '@gruenerator/eslint-config/base';

export default [
  ...baseConfig,
  // jsx-a11y: the same rule set as the web app (single source in eslint-config/a11y.js).
  ...a11yConfig,
  {
    languageOptions: {
      parserOptions: {
        tsconfigRootDir: import.meta.dirname,
        projectService: {
          allowDefaultProject: [
            'eslint.config.js',
            'vitest.config.ts',
            'src/utils/index.js',
            'src/utils/textNormalization.js',
            'src/search/vector/index.js',
            'src/search/vector/constants.js',
            'src/search/vector/HybridSearch.js',
          ],
        },
      },
    },
  },
  {
    ignores: ['dist/**', 'scripts/**'],
  },
];
