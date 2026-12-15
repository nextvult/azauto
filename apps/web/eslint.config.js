// @ts-check
// Frontend ESLint sozlamasi (mustaqil: ildizdagi sozlama apps/web/** ni e'tiborsiz qoldiradi).
// Asos ildizdagi bilan bir xil (recommendedTypeChecked + prettier), ustiga F.2.2 / F.5.2 / F.3.1 taqiqlari.
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import azauto from './eslint/boundaries.js';

// `packages/shared/src/roles.ts` dagi ROLES bilan bir xil (lint-rules.test.ts tekshiradi).
const ROLE_RE = '/^(ADMIN|OPERATOR|WHOLESALE_MANAGER|MASTER|COURIER)$/';

const FETCH_GLOBALS = [
  { name: 'fetch', message: 'F.2.2: tarmoq faqat `@/api/client` orqali (api.get/post…).' },
  { name: 'XMLHttpRequest', message: 'F.2.2: tarmoq faqat `@/api/client` orqali.' },
];
const STORAGE_GLOBALS = [
  { name: 'localStorage', message: 'F.2.2: brauzer xotirasi faqat `@/lib/storage` orqali.' },
  { name: 'sessionStorage', message: 'F.2.2: brauzer xotirasi faqat `@/lib/storage` orqali.' },
];
const OWNERS = ['window', 'globalThis', 'self'];
const fetchProps = OWNERS.flatMap((object) =>
  ['fetch', 'XMLHttpRequest'].map((property) => ({
    object,
    property,
    message: 'F.2.2: tarmoq faqat `@/api/client` orqali.',
  })),
);
const storageProps = OWNERS.flatMap((object) =>
  ['localStorage', 'sessionStorage'].map((property) => ({
    object,
    property,
    message: 'F.2.2: brauzer xotirasi faqat `@/lib/storage` orqali.',
  })),
);

const RESTRICTED_SYNTAX = [
  {
    // F.2.2 / F.7: rol nomi bilan solishtirish taqiqlangan — faqat ruxsat kaliti.
    selector: `BinaryExpression[operator=/^[!=]==?$/][right.value=${ROLE_RE}]`,
    message: "F.2.2: rol bilan solishtirish taqiqlangan — usePermission('…') / <Can> ishlating.",
  },
  {
    selector: `BinaryExpression[operator=/^[!=]==?$/][left.value=${ROLE_RE}]`,
    message: "F.2.2: rol bilan solishtirish taqiqlangan — usePermission('…') / <Can> ishlating.",
  },
  {
    selector: `SwitchCase > Literal.test[value=${ROLE_RE}]`,
    message: "F.2.2: rol bo'yicha tarmoqlanish taqiqlangan — ruxsat kalitini tekshiring.",
  },
  {
    selector: `CallExpression[callee.property.name='includes'] > MemberExpression.callee > ArrayExpression.object > Literal[value=${ROLE_RE}]`,
    message: "F.2.2: rollar ro'yxati bilan tekshirish taqiqlangan — ruxsat kalitini tekshiring.",
  },
];
const QUERY_KEY_SYNTAX = {
  // F.5.2: query key faqat fabrikadan (`keys.ts`).
  selector: "Property[key.name='queryKey'] > ArrayExpression.value",
  message: "F.5.2: queryKey qo'lda yozilmaydi — `keys.ts` fabrikasidan oling.",
};

const UI_LIBS = {
  // F.1.2 / F.16.15: UI kutubxonalari faqat `src/ui/` ichida. Yangi kutubxona shu ro'yxatga qo'shiladi.
  group: ['@dnd-kit/*'],
  message: "F.1.2: UI kutubxonasi faqat `src/ui/` o'ramlari orqali.",
};
const AXIOS = { name: 'axios', message: 'F.2.2: tarmoq faqat `@/api/client` orqali.' };

export default tseslint.config(
  { ignores: ['dist/**', 'coverage/**', 'node_modules/**', 'dev-dist/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  reactHooks.configs.flat.recommended,
  {
    plugins: { 'react-refresh': reactRefresh, azauto },
    languageOptions: {
      globals: { ...globals.browser },
      parserOptions: {
        projectService: { allowDefaultProject: ['*.js', 'eslint/*.js', 'scripts/*.mjs'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-require-imports': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-misused-promises': [
        'error',
        { checksVoidReturn: { arguments: false, attributes: false } },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      'azauto/boundaries': 'error',
      'no-restricted-globals': ['error', ...FETCH_GLOBALS, ...STORAGE_GLOBALS],
      'no-restricted-properties': ['error', ...fetchProps, ...storageProps],
      'no-restricted-imports': ['error', { paths: [AXIOS], patterns: [UI_LIBS] }],
      'no-restricted-syntax': ['error', ...RESTRICTED_SYNTAX, QUERY_KEY_SYNTAX],
    },
  },
  // Tarmoq joyi (F.4.1): `client.ts` (tokenli) va `publicClient.ts` (`fetch` shu yerda; ochiq forma
  // bundle'i uchun alohida fayl, F.14.1).
  {
    files: ['src/api/client.ts', 'src/api/publicClient.ts'],
    rules: {
      'no-restricted-globals': ['error', ...STORAGE_GLOBALS],
      'no-restricted-properties': ['error', ...storageProps],
      'no-restricted-imports': ['error', { patterns: [UI_LIBS] }],
    },
  },
  // Yagona brauzer xotirasi joyi (F.2.2). Testlar ham xotirani to'g'ridan-to'g'ri tozalashi mumkin.
  {
    files: ['src/lib/storage.ts', 'src/lib/storage.test.ts', 'src/test/**'],
    rules: {
      'no-restricted-globals': ['error', ...FETCH_GLOBALS],
      'no-restricted-properties': ['error', ...fetchProps],
    },
  },
  // UI kutubxonalari faqat shu yerda.
  {
    files: ['src/ui/**'],
    rules: { 'no-restricted-imports': ['error', { paths: [AXIOS] }] },
  },
  // Istisno (SHARTNOMA, F.5.4): `useInfiniteList` TanStack hook'i `@/api/*` ni chaqiradi.
  // Qolgan lib fayllari uchun qatlam qoidasi o'zgarmaydi.
  {
    files: ['src/lib/infinite.ts'],
    rules: { 'azauto/boundaries': ['error', { allowZones: ['api'] }] },
  },
  // Key fabrikalari: massiv faqat shu fayllarda yoziladi (F.5.2).
  {
    files: ['src/**/keys.ts'],
    rules: { 'no-restricted-syntax': ['error', ...RESTRICTED_SYNTAX] },
  },
  // Testlar: ildizdagi kabi yumshatish. `fetch` taqiqi testda ham amal qiladi (MSW).
  {
    files: ['src/**/*.test.{ts,tsx}', 'src/test/**'],
    languageOptions: { globals: { ...globals.node } },
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/require-await': 'off',
      '@typescript-eslint/unbound-method': 'off',
      'react-refresh/only-export-components': 'off',
      'no-restricted-syntax': ['error', ...RESTRICTED_SYNTAX],
    },
  },
  {
    files: ['**/*.js', '**/*.mjs'],
    ...tseslint.configs.disableTypeChecked,
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ['vite.config.ts', 'vitest.config.ts', 'scripts/**'],
    languageOptions: { globals: { ...globals.node } },
  },
  prettier,
);
