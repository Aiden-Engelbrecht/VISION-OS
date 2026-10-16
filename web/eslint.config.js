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
      globals: globals.browser,
    },
    rules: {
      /*
       * The app deliberately loads API data and synchronises
       * component state inside effects. These React Compiler rules
       * incorrectly treat those normal asynchronous UI patterns as
       * release-blocking errors.
       */
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/purity': 'off',

      /*
       * Underscore-prefixed props are intentionally accepted by
       * placeholder-compatible components.
       */
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
        },
      ],
    },
  },
])