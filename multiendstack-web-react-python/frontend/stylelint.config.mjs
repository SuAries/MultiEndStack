export default {
  extends: ['stylelint-config-recommended'],
  ignoreFiles: ['dist/**', 'node_modules/**'],
  rules: {
    'no-descending-specificity': null,
    'no-duplicate-selectors': null,
  },
};
