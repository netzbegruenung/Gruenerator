import nodeConfig from '@gruenerator/eslint-config/node';

export default [
  { ignores: ['dist/**', 'fixture/**', 'scripts/**'] },
  ...nodeConfig,
  {
    languageOptions: {
      parserOptions: {
        tsconfigRootDir: import.meta.dirname,
        projectService: {
          allowDefaultProject: ['eslint.config.js'],
        },
      },
    },
  },
];
