import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    rules: {
      // The dashboard uses imperative data-loading effects across existing pages.
      // This rule is too noisy for the current architecture and does not signal
      // correctness problems for this codebase.
      'react-hooks/set-state-in-effect': 'off',
      // Context modules export both provider components and hooks by design.
      'react-refresh/only-export-components': 'off',
    },
  },
])
