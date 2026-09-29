import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// This file lives in config/, but is always invoked as `eslint --config config/eslint.config.js .` from the repo
// root (see package.json's `lint` script) — ESLint resolves `files`/`ignores` globs relative to that current
// working directory, not to this file's own directory, so every pattern below is spelled repo-root-relative.
export default tseslint.config(
  { ignores: ['.build', '.runtime', 'node_modules', '.cache', 'playwright-report', 'coverage'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-console': ['error', { allow: ['warn', 'error'] }],
      // ESLint 10 flags defensive `let x = 0` initialisers that every branch reassigns; TS strict already
      // guarantees definite assignment, so this is noise for the engine's hot loops.
      'no-useless-assignment': 'off',
    },
  },
  {
    files: ['src/web/**/*.{ts,tsx}', 'tests/web/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    languageOptions: { globals: { ...globals.browser } },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
);
