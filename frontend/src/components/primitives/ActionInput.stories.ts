import type { Meta, StoryObj } from '@storybook/vue3';
import { ref } from 'vue';
import ActionInput from './ActionInput.vue';
import { ACTION_ICONS } from '../../utils/actionIcons';
import { STRESS_STRINGS, STRESS_CONTAINERS } from '../../stories/stressFixtures';

const meta: Meta<typeof ActionInput> = {
  title: 'Primitives/ActionInput',
  component: ActionInput,
  tags: ['autodocs'],
  argTypes: {
    size: {
      control: 'select',
      options: ['sm', 'md', 'lg'],
    },
    type: {
      control: 'select',
      options: ['text', 'search', 'url', 'email'],
    },
    disabled: { control: 'boolean' },
    invalid: { control: 'boolean' },
    modified: { control: 'boolean' },
    subtle: { control: 'boolean' },
    forceExpanded: { control: 'boolean' },
  },
  args: {
    size: 'md',
    type: 'text',
    placeholder: 'Eintrag hinzufügen…',
    submitLabel: 'Hinzufügen',
    submitType: 'button',
    disabled: false,
    invalid: false,
    modified: false,
    subtle: false,
    forceExpanded: false,
    modelValue: '',
  },
};

export default meta;
type Story = StoryObj<typeof ActionInput>;

export const Default: Story = {
  render: (args) => ({
    components: { ActionInput },
    setup() {
      const value = ref(args.modelValue ?? '');
      const lastSubmitted = ref('');

      function onSubmit(submitted: string) {
        lastSubmitted.value = submitted;
        value.value = '';
      }

      return { args, value, lastSubmitted, onSubmit };
    },
    template: `
      <div style="max-width: 480px; display: flex; flex-direction: column; gap: 10px;">
        <ActionInput v-bind="args" v-model="value" @submit="onSubmit" />
        <small v-if="lastSubmitted" style="color: var(--color-text-muted);">
          Zuletzt gesendet: <strong>{{ lastSubmitted }}</strong>
        </small>
      </div>
    `,
  }),
};

export const QuickAddStyle: Story = {
  args: {
    subtle: true,
    icon: ACTION_ICONS.add,
    submitIcon: ACTION_ICONS.check,
    placeholder: 'Neuer Gegenstand…',
    submitLabel: 'Hinzufügen',
  },
  render: Default.render,
};

export const CommentStyle: Story = {
  args: {
    submitIcon: ACTION_ICONS.send,
    placeholder: 'Kommentar schreiben…',
    submitLabel: 'Kommentar senden',
    enterkeyhint: 'send',
  },
  render: Default.render,
};

export const Sizes: Story = {
  render: () => ({
    components: { ActionInput },
    setup() {
      const smVal = ref('Kompakt');
      const mdVal = ref('Standard');
      const lgVal = ref('Groß');
      return { smVal, mdVal, lgVal, ACTION_ICONS };
    },
    template: `
      <div style="max-width: 480px; display: flex; flex-direction: column; gap: 20px;">
        <div style="display: flex; flex-direction: column; gap: 8px;">
          <strong style="font-size: 13px;">Small (sm · 36px)</strong>
          <ActionInput size="sm" placeholder="Ruhezustand (sm)" />
          <ActionInput size="sm" placeholder="Fokussiert & leer (sm)" force-expanded />
          <ActionInput size="sm" v-model="smVal" :icon="ACTION_ICONS.add" />
        </div>

        <div style="display: flex; flex-direction: column; gap: 8px;">
          <strong style="font-size: 13px;">Medium (md · 46px)</strong>
          <ActionInput size="md" placeholder="Ruhezustand (md)" />
          <ActionInput size="md" placeholder="Fokussiert & leer (md)" force-expanded />
          <ActionInput size="md" v-model="mdVal" :icon="ACTION_ICONS.add" />
        </div>

        <div style="display: flex; flex-direction: column; gap: 8px;">
          <strong style="font-size: 13px;">Large (lg · 52px)</strong>
          <ActionInput size="lg" placeholder="Ruhezustand (lg)" />
          <ActionInput size="lg" placeholder="Fokussiert & leer (lg)" force-expanded />
          <ActionInput size="lg" v-model="lgVal" :icon="ACTION_ICONS.add" />
        </div>
      </div>
    `,
  }),
};

export const States: Story = {
  render: () => ({
    components: { ActionInput },
    setup() {
      const ready = ref('Sonnencreme');
      const invalid = ref('Ungültige Eingabe');
      const modified = ref('Geänderter Wert');
      return { ready, invalid, modified, ACTION_ICONS };
    },
    template: `
      <div style="max-width: 480px; display: flex; flex-direction: column; gap: 14px;">
        <ActionInput placeholder="Ruhezustand (ohne Fokus)" :icon="ACTION_ICONS.add" subtle />
        <ActionInput placeholder="Aktiv & leer (tonaler Button)" :icon="ACTION_ICONS.add" force-expanded />
        <ActionInput v-model="ready" :icon="ACTION_ICONS.add" submit-label="Hinzufügen" />
        <ActionInput v-model="invalid" invalid :submit-icon="ACTION_ICONS.send" />
        <ActionInput v-model="modified" modified :submit-icon="ACTION_ICONS.check" />
        <ActionInput model-value="Deaktiviert" disabled :icon="ACTION_ICONS.add" />
      </div>
    `,
  }),
};

export const StressTest: Story = {
  render: () => ({
    components: { ActionInput },
    setup() {
      const longWord = ref(STRESS_STRINGS.longWord);
      const specialChars = ref(STRESS_STRINGS.specialChars);
      return { STRESS_STRINGS, STRESS_CONTAINERS, longWord, specialChars, ACTION_ICONS };
    },
    template: `
      <div :style="STRESS_CONTAINERS.narrow" style="display: flex; flex-direction: column; gap: 12px;">
        <ActionInput v-model="longWord" :icon="ACTION_ICONS.add" placeholder="Extrem langer Text" />
        <ActionInput v-model="specialChars" :submit-icon="ACTION_ICONS.send" placeholder="Sonderzeichen" />
        <ActionInput :placeholder="STRESS_STRINGS.longSentence" force-expanded />
      </div>
    `,
  }),
};
