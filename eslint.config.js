import tseslint from 'typescript-eslint';

const boundary = (files, patterns) => ({
  files,
  rules: { 'no-restricted-imports': ['error', { patterns }] },
});
const mediapipe = {
  group: ['@mediapipe/*'],
  message: 'Only the pose detector may touch MediaPipe. Use PlayerInput.',
};

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'public', 'test-results', 'playwright-report', '.cache'] },
  ...tseslint.configs.strict,
  {
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
  { files: ['scripts/**', 'e2e/**'], rules: { 'no-console': 'off' } },
  boundary(['src/tracking/**'], [
    { group: ['**/engine/**', '**/games/**', '**/shell/**', '**/dev/**'], message: 'tracking stands alone.' },
  ]),
  boundary(['src/engine/**'], [
    mediapipe,
    { group: ['**/games/**', '**/shell/**', '**/dev/**'], message: 'engine may only import tracking.' },
  ]),
  boundary(['src/games/**'], [
    mediapipe,
    { group: ['**/shell/**', '**/dev/**'], message: 'games may only import tracking and engine.' },
    { group: ['../../games/*', '../../*/games/*', '../mage/*', '../run-along/*', '../playground/*'], message: 'games never import each other.' },
    { group: ['**/tracking/*', '!**/tracking/api'], message: 'games use the PlayerInput API in tracking/api only.' },
  ]),
);
