import type { Meta, StoryObj } from '@storybook/vue3';
import { ref } from 'vue';
import { ACTION_ICONS } from '../../utils/actionIcons';
import FormField from '../FormField.vue';
import Input from './Input.vue';
import ToggleSwitchCard from './ToggleSwitchCard.vue';

const meta: Meta<typeof ToggleSwitchCard> = {
  title: 'Primitives/ToggleSwitchCard',
  component: ToggleSwitchCard,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Wiederverwendbare Formular-, Kachel- und Zeilen-Primitive für echte binäre An/Aus-Optionen (Pendant zu `CheckboxCard` / `RadioCard`). Für zwei oder mehr gleichwertige, benannte Zustände (z. B. „Urlaubsregion“ vs. „Heimat-Seite“) stattdessen `SegmentedToggle` verwenden.',
      },
    },
  },
  argTypes: {
    variant: { control: 'select', options: ['field', 'card', 'row'] },
    size: { control: 'select', options: ['sm', 'md', 'lg'] },
    disabled: { control: 'boolean' },
    modified: { control: 'boolean' },
    modelValue: { control: 'boolean' },
    label: { control: 'text' },
    description: { control: 'text' },
  },
  args: {
    label: 'Option aktivieren',
    description: '',
    variant: 'card',
    size: 'md',
    disabled: false,
    modified: false,
    modelValue: false,
  },
};

export default meta;
type Story = StoryObj<typeof ToggleSwitchCard>;

export const FieldInFormField: Story = {
  render: () => ({
    components: { FormField, Input, ToggleSwitchCard },
    setup() {
      const dateValue = ref('2026-10-13');
      const done = ref(false);
      return { ACTION_ICONS, dateValue, done };
    },
    template: `
      <div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 16px; max-width: 560px;">
        <FormField icon="date" label="Datum" style="flex: 1 1 200px;" v-slot="{ id }">
          <Input :id="id" v-model="dateValue" type="date" />
        </FormField>
        <FormField :icon="ACTION_ICONS.done" label="Status" style="flex: 1 1 200px;" v-slot="{ id }">
          <ToggleSwitchCard :id="id" v-model="done" variant="field" label="Gemacht" />
        </FormField>
      </div>
    `,
  }),
};

export const CardDefault: Story = {
  args: {
    variant: 'card',
    label: 'Automatische Benachrichtigungen',
    description: 'Informiert alle Mitreisenden sofort bei neuen Einträgen oder Änderungen.',
  },
  render: (args) => ({
    components: { ToggleSwitchCard },
    setup() {
      const active = ref(args.modelValue ?? false);
      return { args, active };
    },
    template: `
      <div style="max-width: 440px;">
        <ToggleSwitchCard v-bind="args" v-model="active" />
      </div>
    `,
  }),
};

export const CardActiveWithIcon: Story = {
  args: {
    variant: 'card',
    modelValue: true,
    label: 'Als gemacht markiert',
    description: 'Wechselt die Tour aus der Planung in den abgeschlossenen Rückblick.',
    icon: ACTION_ICONS.done,
  },
  render: (args) => ({
    components: { ToggleSwitchCard },
    setup() {
      const active = ref(true);
      return { args, active };
    },
    template: `
      <div style="max-width: 440px;">
        <ToggleSwitchCard v-bind="args" v-model="active" />
      </div>
    `,
  }),
};

export const RowVariant: Story = {
  args: {
    variant: 'row',
    label: 'Kompakte Schalter-Zeile',
    description: 'Minimalistische Darstellung ohne Kachel-Hintergrund für dichte Dialoge.',
  },
  render: (args) => ({
    components: { ToggleSwitchCard },
    setup() {
      const active = ref(false);
      return { args, active };
    },
    template: `
      <div style="max-width: 440px;">
        <ToggleSwitchCard v-bind="args" v-model="active" />
      </div>
    `,
  }),
};

export const ModifiedAndDisabled: Story = {
  render: () => ({
    components: { FormField, ToggleSwitchCard },
    setup() {
      const fieldModified = ref(true);
      const cardModified = ref(true);
      return { ACTION_ICONS, fieldModified, cardModified };
    },
    template: `
      <div style="display: flex; flex-direction: column; gap: 16px; max-width: 440px;">
        <FormField :icon="ACTION_ICONS.done" label="Status (geändert)" :modified="true" v-slot="{ id, modified }">
          <ToggleSwitchCard :id="id" v-model="fieldModified" variant="field" label="Gemacht" :modified="modified" />
        </FormField>
        <ToggleSwitchCard
          v-model="cardModified"
          variant="card"
          label="Geänderte Kachel"
          description="Zeigt den grünen Änderungsrahmen inklusive Indikator-Punkt."
          :modified="true"
        />
        <ToggleSwitchCard
          :model-value="false"
          variant="field"
          label="Deaktiviertes Feld"
          :disabled="true"
        />
        <ToggleSwitchCard
          :model-value="true"
          variant="card"
          label="Deaktivierte Kachel"
          description="Dieser Schalter ist aktuell gesperrt."
          :disabled="true"
        />
      </div>
    `,
  }),
};
