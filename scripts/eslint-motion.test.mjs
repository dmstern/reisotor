import { RuleTester } from 'eslint';
import { createRequire } from 'node:module';
import test, { describe } from 'node:test';
import { motionPlugin } from '../eslint.config.js';

const require = createRequire(import.meta.url);
const vueParser = require('vue-eslint-parser');

RuleTester.describe = describe;
RuleTester.it = test;
RuleTester.itOnly = test.only;

const ruleTester = new RuleTester({
  languageOptions: {
    parser: vueParser,
  },
});

ruleTester.run('motion/prefer-animated-list', motionPlugin.rules['prefer-animated-list'], {
  valid: [
    {
      filename: 'frontend/src/views/TodoView.vue',
      code: `<template><AnimatedList tag="ul"><li v-for="item in items" :key="item.id">{{ item.name }}</li></AnimatedList></template>`,
    },
    {
      filename: 'frontend/src/components/primitives/AnimatedList.vue',
      code: `<template><TransitionGroup tag="div" name="list"><slot /></TransitionGroup></template>`,
    },
    {
      filename: 'frontend/src/components/primitives/SortableList.vue',
      code: `<template><TransitionGroup tag="ul" name="list"><slot /></TransitionGroup></template>`,
    },
    {
      filename: 'frontend/src/views/CustomView.vue',
      code: `<template><TransitionGroup tag="div" name="custom"><slot /></TransitionGroup></template>`,
    },
  ],
  invalid: [
    {
      filename: 'frontend/src/views/TodoView.vue',
      code: `<template><TransitionGroup tag="ul" name="list"><li v-for="item in items" :key="item.id" /></TransitionGroup></template>`,
      errors: [{ messageId: 'preferAnimatedList' }],
    },
    {
      filename: 'frontend/src/views/NotesView.vue',
      code: `<template><transition-group tag="div" name="list"><div /></transition-group></template>`,
      errors: [{ messageId: 'preferAnimatedList' }],
    },
  ],
});

ruleTester.run('motion/no-max-height-transition', motionPlugin.rules['no-max-height-transition'], {
  valid: [
    {
      filename: 'frontend/src/components/DemoCard.vue',
      code: `<template><div class="box" /></template><style scoped>.box { transition: opacity 0.2s ease, transform 0.2s ease; }</style>`,
    },
    {
      filename: 'frontend/src/components/DemoCard.vue',
      code: `<template><div class="box" /></template><style scoped>.box { max-height: 200px; }</style>`,
    },
    {
      filename: 'frontend/src/components/DemoCard.vue',
      code: `<template><div class="box" /></template><style scoped>/* transition: max-height 0.25s ease; */ .box { opacity: 1; }</style>`,
    },
    {
      filename: 'frontend/src/components/DemoCard.vue',
      code: `<template><div class="box" /></template><style scoped lang="scss">\n// transition: max-height 0.25s ease\n.box { opacity: 1; }</style>`,
    },
  ],
  invalid: [
    {
      filename: 'frontend/src/components/DemoCard.vue',
      code: `<template><div class="box" /></template><style scoped>.box { transition: max-height 0.25s ease; }</style>`,
      errors: [{ messageId: 'noMaxHeight' }],
    },
    {
      filename: 'frontend/src/components/DemoCard.vue',
      code: `<template><div class="box" /></template><style scoped>.box { transition-property: opacity, max-height; }</style>`,
      errors: [{ messageId: 'noMaxHeight' }],
    },
  ],
});
