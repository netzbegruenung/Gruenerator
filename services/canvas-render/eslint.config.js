import nodeConfig from '@gruenerator/eslint-config/node';

export default [
  { ignores: ['dist/**'] },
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
