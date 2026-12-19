import { RuleTester } from 'eslint';
import { createRequire } from 'node:module';
import test, { describe } from 'node:test';
import { designSystemPlugin } from '../eslint.config.js';

const require = createRequire(import.meta.url);
const vueParser = require('vue-eslint-parser');

RuleTester.describe = describe;
RuleTester.it = test;
RuleTester.itOnly = test.only;

const vueRuleTester = new RuleTester({
  languageOptions: {
    parser: vueParser,
  },
});

const tsRuleTester = new RuleTester();

vueRuleTester.run(
  'design-system/no-undefined-token',
  designSystemPlugin.rules['no-undefined-token'],
  {
    valid: [
      {
        filename: 'frontend/src/components/DemoCard.vue',
        code: `<template><div class="card" /></template><style scoped>.card { padding: var(--space-md); border-radius: var(--radius-md); }</style>`,
      },
      {
        filename: 'frontend/src/components/DemoCard.vue',
        code: `<template><div class="card" /></template><style scoped>.card { --space-local: 10px; gap: var(--space-local); }</style>`,
      },
      {
        filename: 'frontend/src/components/DemoCard.vue',
        code: `<template><div class="card" /></template><style scoped>/* padding: var(--space-2-5); */ .card { padding: var(--space-sm); }</style>`,
      },
      {
        filename: 'frontend/src/components/DemoCard.vue',
        code: `<template><div class="card" /></template><style scoped lang="scss">\n// gap: var(--space-nonexistent)\n.card { gap: var(--space-xs); }</style>`,
      },
    ],
    invalid: [
      {
        filename: 'frontend/src/components/DemoCard.vue',
        code: `<template><div class="card" /></template><style scoped>.card { padding: var(--space-2-5); }</style>`,
        errors: [{ messageId: 'undefinedToken', data: { token: '--space-2-5' } }],
      },
      {
        filename: 'frontend/src/components/DemoCard.vue',
        code: `<template><div class="card" /></template><style scoped>.card { border-radius: var(--radius-huge); }</style>`,
        errors: [{ messageId: 'undefinedToken', data: { token: '--radius-huge' } }],
      },
      {
        filename: 'frontend/src/components/DemoCard.vue',
        code: `<template><div class="card" /></template><style scoped>.card { padding: var(--space-2-); }</style>`,
        errors: [{ messageId: 'undefinedToken', data: { token: '--space-2-' } }],
      },
      {
        filename: 'frontend/src/components/DemoCard.vue',
        code: `<template><div class="card" /></template><style scoped>.card { background: url(https://example.com/bg.png); padding: var(--space-bogus); }</style>`,
        errors: [{ messageId: 'undefinedToken', data: { token: '--space-bogus' } }],
      },
    ],
  }
);

vueRuleTester.run(
  'design-system/no-squircle-in-concentric-parent',
  designSystemPlugin.rules['no-squircle-in-concentric-parent'],
  {
    valid: [
      {
        filename: 'frontend/src/components/DemoCard.vue',
        code: `<template><div class="card" /></template><style scoped lang="scss">.card { @include concentric-parent($radius: var(--radius-md), $inset: var(--space-md)); }</style>`,
      },
      {
        filename: 'frontend/src/components/DemoCard.vue',
        code: `<template><div class="card" /></template><style scoped lang="scss">.card { border-radius: var(--radius-md-squircle); }</style>`,
      },
      {
        filename: 'frontend/src/components/DemoCard.vue',
        code: `<template><div class="card" /></template><style scoped lang="scss">/* @include concentric-parent($radius: var(--radius-md-squircle)); */\n.card { padding: var(--space-sm); }</style>`,
      },
    ],
    invalid: [
      {
        filename: 'frontend/src/components/DemoCard.vue',
        code: `<template><div class="card" /></template><style scoped lang="scss">.card { @include concentric-parent($radius: var(--radius-md-squircle), $inset: var(--space-md)); }</style>`,
        errors: [
          {
            messageId: 'squircleInConcentricParent',
            data: { token: '--radius-md-squircle' },
          },
        ],
      },
      {
        filename: 'frontend/src/components/DemoCard.vue',
        code: `<template><div class="card" /></template><style scoped lang="scss">.card {\n  @include concentric-parent(\n    $radius: var(--radius-lg-squircle),\n    $inset: var(--space-lg)\n  );\n}</style>`,
        errors: [
          {
            messageId: 'squircleInConcentricParent',
            data: { token: '--radius-lg-squircle' },
          },
        ],
      },
    ],
  }
);

tsRuleTester.run(
  'design-system/no-imperative-button',
  designSystemPlugin.rules['no-imperative-button'],
  {
    valid: [
      {
        filename: 'frontend/src/composables/useMapPopup.ts',
        code: `const host = document.createElement('div');`,
      },
      {
        filename: 'frontend/src/composables/useMapPopup.ts',
        code: `const tag = 'button';`,
      },
    ],
    invalid: [
      {
        filename: 'frontend/src/composables/useMapPopup.ts',
        code: `const btn = document.createElement('button');`,
        errors: [{ messageId: 'noImperativeButton' }],
      },
      {
        filename: 'frontend/src/composables/useMapPopup.ts',
        code: 'const btn = document.createElement(`button`);',
        errors: [{ messageId: 'noImperativeButton' }],
      },
    ],
  }
);
