import tseslint from 'typescript-eslint';
import pluginVue from 'eslint-plugin-vue';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const vuejsAccessibility = require('eslint-plugin-vuejs-accessibility');
import eslintConfigPrettier from 'eslint-config-prettier';
import globals from 'globals';

// Convert eslint-plugin-vuejs-accessibility recommended rules to 'warn' so static tips are provided without failing CI
const a11yWarnRules = Object.fromEntries(
  Object.keys(vuejsAccessibility.rules || {}).map((ruleName) => [
    `vuejs-accessibility/${ruleName}`,
    'warn',
  ])
);

// Verhindert manuelle -webkit-backdrop-filter oder -webkit-mask Deklarationen in Vue-Styles.
// LightningCSS (rolldown-vite) übernimmt das Autoprefixing für Safari 16 automatisch.
// Manuelle Präfixe führen bei falscher Reihenfolge dazu, dass LightningCSS Standard-Eigenschaften
// verwirft, was Firefox bricht.
const cssPrefixPlugin = {
  rules: {
    'no-manual-webkit-prefix': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'Disallow manual -webkit-backdrop-filter and -webkit-mask; use standard properties instead.',
        },
        messages: {
          forbidden:
            'Do not write manual {{prefix}}. Write standard CSS ({{standard}}) instead; LightningCSS autoprefixes it automatically in production.',
        },
      },
      create(context) {
        return {
          Program() {
            const text = context.sourceCode.getText();
            const regex = /-(?:webkit)-(backdrop-filter|mask)\s*:/g;
            let match;

            while ((match = regex.exec(text)) !== null) {
              const loc = context.sourceCode.getLocFromIndex(match.index);
              context.report({
                loc: {
                  start: loc,
                  end: { line: loc.line, column: loc.column + match[0].length },
                },
                messageId: 'forbidden',
                data: {
                  prefix: match[0].trim(),
                  standard: match[1],
                },
              });
            }
          },
        };
      },
    },
  },
};

const readabilityPlugin = {
  rules: {
    'prefer-early-return': {
      meta: {
        type: 'suggestion',
        docs: {
          description:
            'Prefer early returns/guard clauses over wrapping the remainder of a function in a large if block.',
        },
        schema: [
          {
            type: 'object',
            properties: {
              minStatements: {
                type: 'integer',
                minimum: 1,
              },
            },
            additionalProperties: false,
          },
        ],
        messages: {
          preferEarlyReturn:
            'Prefer an early return/guard clause instead of wrapping {{statementCount}} statements in an "if" block at the end of the function.',
        },
      },
      create(context) {
        const minStatements = context.options[0]?.minStatements ?? 3;

        function checkFunctionBody(node) {
          const body = node.body;

          if (
            !body ||
            body.type !== 'BlockStatement' ||
            !Array.isArray(body.body) ||
            body.body.length === 0
          ) {
            return;
          }

          const lastStatement = body.body[body.body.length - 1];

          if (
            lastStatement.type === 'IfStatement' &&
            !lastStatement.alternate &&
            lastStatement.consequent &&
            lastStatement.consequent.type === 'BlockStatement'
          ) {
            const innerStatements = lastStatement.consequent.body;

            if (innerStatements.length >= minStatements) {
              context.report({
                node: lastStatement,
                messageId: 'preferEarlyReturn',
                data: {
                  statementCount: innerStatements.length,
                },
              });
            }
          }
        }

        return {
          FunctionDeclaration: checkFunctionBody,
          FunctionExpression: checkFunctionBody,
          ArrowFunctionExpression: checkFunctionBody,
        };
      },
    },
  },
};

function maskCssComments(cssText) {
  return cssText
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '))
    .replace(/(?<!:)\/\/[^\n]*/g, (comment) => ' '.repeat(comment.length));
}

function extractStyleBlocks(text) {
  const blocks = [];
  const styleRegex = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let styleMatch;

  while ((styleMatch = styleRegex.exec(text)) !== null) {
    const styleContent = styleMatch[1];
    blocks.push({
      maskedContent: maskCssComments(styleContent),
      startIndex: styleMatch.index + styleMatch[0].indexOf('>') + 1,
    });
  }

  return blocks;
}

function loadDefinedDesignTokens() {
  const styleCssPath = new URL('./frontend/src/style.css', import.meta.url);
  const styleCssText = maskCssComments(fs.readFileSync(styleCssPath, 'utf8'));
  const tokenDefRegex = /(--(?:space|radius)-[a-z0-9-]+)\s*:/g;
  const tokens = new Set();
  let match;

  while ((match = tokenDefRegex.exec(styleCssText)) !== null) {
    tokens.add(match[1]);
  }

  return tokens;
}

function findMatchingParenIndex(text, openIndex) {
  let depth = 0;

  for (let i = openIndex; i < text.length; i += 1) {
    const ch = text[i];

    if (ch === '(') {
      depth += 1;
    } else if (ch === ')') {
      depth -= 1;

      if (depth === 0) {
        return i;
      }
    }
  }

  return -1;
}

function getStaticStringArg(node) {
  if (!node) {
    return null;
  }

  if (node.type === 'Literal' && typeof node.value === 'string') {
    return node.value;
  }

  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0]?.value?.cooked ?? null;
  }

  return null;
}

const definedDesignTokens = loadDefinedDesignTokens();

const designSystemPlugin = {
  rules: {
    'no-undefined-token': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'Disallow references to undefined --space-* or --radius-* tokens in Vue <style> blocks.',
        },
        messages: {
          undefinedToken:
            'Undefined design token "{{token}}". Use a token defined in frontend/src/style.css or define it locally.',
        },
      },
      create(context) {
        return {
          Program() {
            const text = context.sourceCode.getText();
            const blocks = extractStyleBlocks(text);

            if (blocks.length === 0) {
              return;
            }

            const localTokens = new Set();
            const defRegex = /(--(?:space|radius)-[a-z0-9-]+)\s*:/g;

            for (const block of blocks) {
              let defMatch;

              while ((defMatch = defRegex.exec(block.maskedContent)) !== null) {
                localTokens.add(defMatch[1]);
              }
            }

            const varRegex = /var\(\s*(--(?:space|radius)-[a-z0-9-]+)(?![a-zA-Z0-9_-])/g;

            for (const block of blocks) {
              let varMatch;

              while ((varMatch = varRegex.exec(block.maskedContent)) !== null) {
                const tokenName = varMatch[1];

                if (definedDesignTokens.has(tokenName) || localTokens.has(tokenName)) {
                  continue;
                }

                const tokenOffset = varMatch.index + varMatch[0].indexOf(tokenName);
                const startLoc = context.sourceCode.getLocFromIndex(block.startIndex + tokenOffset);
                const endLoc = context.sourceCode.getLocFromIndex(
                  block.startIndex + tokenOffset + tokenName.length
                );
                context.report({
                  loc: { start: startLoc, end: endLoc },
                  messageId: 'undefinedToken',
                  data: { token: tokenName },
                });
              }
            }
          },
        };
      },
    },
    'no-squircle-in-concentric-parent': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'Disallow passing a *-squircle radius variable to concentric-parent(), which would apply --squircle-factor twice.',
        },
        messages: {
          squircleInConcentricParent:
            'Do not pass a *-squircle radius ({{token}}) to concentric-parent(); it applies --squircle-factor a second time. Pass the base --radius-* token instead.',
        },
      },
      create(context) {
        return {
          Program() {
            const text = context.sourceCode.getText();
            const blocks = extractStyleBlocks(text);
            const includeRegex = /@include\s+concentric-parent\s*\(/g;

            for (const block of blocks) {
              let includeMatch;

              while ((includeMatch = includeRegex.exec(block.maskedContent)) !== null) {
                const openParenIndex = includeMatch.index + includeMatch[0].length - 1;
                const closeParenIndex = findMatchingParenIndex(block.maskedContent, openParenIndex);

                if (closeParenIndex === -1) {
                  continue;
                }

                const argsSlice = block.maskedContent.slice(openParenIndex + 1, closeParenIndex);
                const squircleMatch = /(--[a-z0-9-]*squircle[a-z0-9-]*)/i.exec(argsSlice);

                if (!squircleMatch) {
                  continue;
                }

                const token = squircleMatch[1];
                const tokenOffset = openParenIndex + 1 + squircleMatch.index;
                const startLoc = context.sourceCode.getLocFromIndex(block.startIndex + tokenOffset);
                const endLoc = context.sourceCode.getLocFromIndex(
                  block.startIndex + tokenOffset + token.length
                );
                context.report({
                  loc: { start: startLoc, end: endLoc },
                  messageId: 'squircleInConcentricParent',
                  data: { token },
                });
              }
            }
          },
        };
      },
    },
    'no-imperative-button': {
      meta: {
        type: 'problem',
        docs: {
          description:
            "Disallow document.createElement('button') in frontend production code; use <Teleport> + UI primitives instead.",
        },
        messages: {
          noImperativeButton:
            "Do not create buttons imperatively via document.createElement('button'). Use <Teleport> + UI primitives instead.",
        },
      },
      create(context) {
        return {
          CallExpression(node) {
            if (node.callee.type !== 'MemberExpression' || node.callee.computed) {
              return;
            }

            if (
              node.callee.object.type !== 'Identifier' ||
              node.callee.object.name !== 'document'
            ) {
              return;
            }

            if (
              node.callee.property.type !== 'Identifier' ||
              node.callee.property.name !== 'createElement'
            ) {
              return;
            }

            const tagName = getStaticStringArg(node.arguments[0]);

            if (tagName && tagName.toLowerCase() === 'button') {
              context.report({
                node,
                messageId: 'noImperativeButton',
              });
            }
          },
        };
      },
    },
  },
};

const motionPlugin = {
  rules: {
    'prefer-animated-list': {
      meta: {
        type: 'suggestion',
        docs: {
          description:
            'Prefer <AnimatedList> primitive over raw <TransitionGroup name="list"> so leaving items and container heights animate smoothly.',
        },
        messages: {
          preferAnimatedList:
            'Prefer <AnimatedList> (components/primitives/AnimatedList.vue) over raw <TransitionGroup name="list"> to animate container height smoothly.',
        },
      },
      create(context) {
        const filename = context.filename ?? '';

        if (/(?:^|[/\\])(AnimatedList|SortableList)\.vue$/.test(filename)) {
          return {};
        }

        const parserServices = context.sourceCode.parserServices;

        if (!parserServices?.defineTemplateBodyVisitor) {
          return {};
        }

        return parserServices.defineTemplateBodyVisitor({
          VElement(node) {
            if (node.rawName !== 'TransitionGroup' && node.rawName !== 'transition-group') {
              return;
            }

            const hasListNameAttr = node.startTag.attributes.some((attr) => {
              if (attr.directive) {
                return false;
              }

              return attr.key?.name === 'name' && attr.value?.value === 'list';
            });

            if (hasListNameAttr) {
              context.report({
                node: node.startTag,
                messageId: 'preferAnimatedList',
              });
            }
          },
        });
      },
    },
    'no-max-height-transition': {
      meta: {
        type: 'suggestion',
        docs: {
          description:
            'Disallow animating max-height in Vue <style> blocks; use <Accordion> or <CollapseTransition> instead.',
        },
        messages: {
          noMaxHeight:
            'Avoid transitioning max-height; use <Accordion> or <CollapseTransition> (components/primitives/) instead.',
        },
      },
      create(context) {
        return {
          Program() {
            const text = context.sourceCode.getText();
            const styleRegex = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
            let styleMatch;

            while ((styleMatch = styleRegex.exec(text)) !== null) {
              const styleContent = styleMatch[1];
              const maskedStyleContent = styleContent
                .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '))
                .replace(/\/\/[^\n]*/g, (comment) => ' '.repeat(comment.length));
              const styleStartIndex = styleMatch.index + styleMatch[0].indexOf('>') + 1;
              const transitionRegex = /\btransition(?:-property)?\s*:[^;{}]*\bmax-height\b/gi;
              let match;

              while ((match = transitionRegex.exec(maskedStyleContent)) !== null) {
                const startLoc = context.sourceCode.getLocFromIndex(styleStartIndex + match.index);
                const endLoc = context.sourceCode.getLocFromIndex(
                  styleStartIndex + match.index + match[0].length
                );
                context.report({
                  loc: { start: startLoc, end: endLoc },
                  messageId: 'noMaxHeight',
                });
              }
            }
          },
        };
      },
    },
  },
};

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/dist-*/**',
      '**/node_modules/**',
      '**/playwright-report/**',
      '**/test-results/**',
      'scratch/**',
      '**/coverage/**',
      '**/*.sqlite*',
      '**/storybook-static/**',
      '**/tests/scratch/**',
      '.claude',
      '**/venv/**',
      '**/.venv/**',
    ],
  },
  ...tseslint.configs.recommended,
  ...pluginVue.configs['flat/recommended'],
  ...vuejsAccessibility.configs['flat/recommended'],
  {
    files: ['**/*.vue'],
    plugins: {
      'css-prefix': cssPrefixPlugin,
      motion: motionPlugin,
      'design-system': designSystemPlugin,
    },
    languageOptions: {
      parserOptions: {
        parser: tseslint.parser,
      },
    },
    rules: {
      'css-prefix/no-manual-webkit-prefix': 'error',
      'motion/prefer-animated-list': 'error',
      'motion/no-max-height-transition': 'warn',
      'design-system/no-undefined-token': 'error',
      'design-system/no-squircle-in-concentric-parent': 'error',
    },
  },
  {
    files: ['frontend/src/**/*.ts', 'frontend/src/**/*.vue'],
    plugins: {
      'design-system': designSystemPlugin,
    },
    rules: {
      'design-system/no-imperative-button': 'error',
    },
  },
  {
    plugins: {
      readability: readabilityPlugin,
    },
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    rules: {
      'max-depth': ['warn', 4],
      // Grenzwert 30 statt 15: fängt echte Monolithen/God-Functions ab, ohne flache Guard-Clause-Logik
      // künstlich zu zerhacken (Verschachtelung wird bereits durch max-depth: 4 & prefer-early-return begrenzt).
      complexity: ['warn', 30],
      'max-params': ['warn', 4],
      'no-nested-ternary': 'warn',
      'readability/prefer-early-return': ['warn', { minStatements: 3 }],
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      'vue/multi-word-component-names': 'off',
      'vue/require-default-prop': 'off',
      'vue/no-v-html': 'warn',
      'vue/attributes-order': 'off',
      'vue/no-undef-components': [
        'error',
        {
          ignorePatterns: [
            'router-link',
            'router-view',
            'Teleport',
            'Transition',
            'TransitionGroup',
            'KeepAlive',
            'Suspense',
            'component',
            'slot',
          ],
        },
      ],
      ...a11yWarnRules,
      // Tastatur-kritische A11y-Regeln (0 Bestandsverstöße) als harte Regression-Guards
      'vuejs-accessibility/tabindex-no-positive': 'error',
      'vuejs-accessibility/no-autofocus': 'error',
      'vuejs-accessibility/interactive-supports-focus': 'error',
      'vuejs-accessibility/click-events-have-key-events': 'error',
      'vuejs-accessibility/label-has-for': [
        'warn',
        {
          controlComponents: [
            'Checkbox',
            'Radio',
            'Input',
            'Select',
            'Textarea',
            'PasswordInput',
            'Combobox',
            'ImageUrlInput',
            'FileAttachments',
            'DropZone',
            'TourAssignDropdown',
          ],
        },
      ],
      'vuejs-accessibility/form-control-has-label': [
        'warn',
        {
          labelComponents: ['FormField'],
        },
      ],
      'id-length': [
        'warn',
        {
          min: 2,
          exceptions: ['_', 'i', 'j', 'e', 'x', 'y', 'a', 'b', 'k', 'v', 'w', 'h'],
          properties: 'never',
        },
      ],
      '@typescript-eslint/no-magic-numbers': [
        'warn',
        {
          ignore: [
            -1, 0, 0.5, 1, 2, 10, 24, 60, 100, 180, 360, 1000, 1024, 200, 201, 204, 301, 302, 304,
            400, 401, 403, 404, 409, 422, 500,
          ],
          ignoreArrayIndexes: true,
          ignoreDefaultValues: true,
          ignoreClassFieldInitialValues: true,
          ignoreEnums: true,
          ignoreNumericLiteralTypes: true,
          ignoreReadonlyClassProperties: true,
          ignoreTypeIndexes: true,
        },
      ],
    },
  },
  {
    files: [
      '**/*.test.ts',
      '**/*.spec.ts',
      '**/*.test.mjs',
      '**/*.spec.mjs',
      'e2e/**/*.ts',
      'scripts/**/*.test.*',
      '**/*.stories.ts',
    ],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      'vue/one-component-per-file': 'off',
      '@typescript-eslint/no-magic-numbers': 'off',
      complexity: 'off',
      'max-depth': 'off',
      'max-params': 'off',
      'readability/prefer-early-return': 'off',
      'id-length': 'off',
      'no-nested-ternary': 'off',
      'design-system/no-imperative-button': 'off',
    },
  },
  // Demo- und Seed-Fixture-Dateien enthalten Beispieldaten (Koordinaten, Preise, IDs)
  {
    files: [
      'backend/src/db/seedDemo.ts',
      'frontend/src/demo/demoData.ts',
      'frontend/src/demo/screenshotData.ts',
    ],
    rules: {
      '@typescript-eslint/no-magic-numbers': 'off',
    },
  },
  eslintConfigPrettier,
  {
    rules: {
      curly: ['error', 'all'],
      'padding-line-between-statements': [
        'error',
        { blankLine: 'always', prev: '*', next: 'block-like' },
        { blankLine: 'always', prev: 'block-like', next: '*' },
      ],
      'no-else-return': ['error', { allowElseIf: false }],
      'no-lonely-if': 'error',
      'no-unneeded-ternary': 'error',
      'no-useless-return': 'error',
    },
  }
);

export { designSystemPlugin, motionPlugin, readabilityPlugin };
