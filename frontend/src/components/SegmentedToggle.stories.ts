import type { Meta, StoryObj } from '@storybook/vue3';
import { ref } from 'vue';
import { ACTION_ICONS } from '../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { SECTION_ICON_DEFS } from '../utils/sectionIcons';
import AppIcon from './AppIcon.vue';
import InfoPopover from './primitives/InfoPopover.vue';
import SegmentedToggle from './SegmentedToggle.vue';

const meta: Meta<typeof SegmentedToggle> = {
  title: 'Components/SegmentedToggle',
  component: SegmentedToggle,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Schiebender Segmented-Control für zwei oder mehr gleichwertige, benannte Zustände (z. B. `Urlaubsregion` vs. `Heimat-Seite` oder `Emoji` vs. `Symbole`). Für echte binäre An/Aus-Optionen stattdessen `ToggleSwitch` / `ToggleSwitchCard` verwenden. In breiten Dialogen und Einstellungs-Karten (z. B. `SpotFormModal.vue`, `IconStyleSettings.vue`) als kompaktes 2-Spalten-Grid (`minmax(0, 1fr) auto`) mit Label + optionalem `InfoPopover`/Hinweis links und dem `SegmentedToggle` rechts anordnen.',
      },
    },
  },
  argTypes: {
    modelValue: { control: 'text' },
    disabled: { control: 'boolean' },
  },
  args: {
    modelValue: 'spots',
    disabled: false,
    options: [
      { value: 'spots', label: 'Spots' },
      { value: 'tours', label: 'Touren' },
    ],
  },
};

export default meta;
type Story = StoryObj<typeof SegmentedToggle>;

export const Default: Story = {
  render: (args) => ({
    components: { SegmentedToggle },
    setup() {
      return { args };
    },
    template: '<SegmentedToggle v-bind="args" @update:modelValue="args.modelValue = $event" />',
  }),
};

export const Disabled: Story = {
  args: {
    disabled: true,
  },
  render: (args) => ({
    components: { SegmentedToggle },
    setup() {
      return { args };
    },
    template: '<SegmentedToggle v-bind="args" @update:modelValue="args.modelValue = $event" />',
  }),
};

export const ThreeOptions: Story = {
  args: {
    modelValue: 'all',
    options: [
      { value: 'all', label: 'Alle' },
      { value: 'active', label: 'Aktiv' },
      { value: 'done', label: 'Erledigt' },
    ],
  },
  render: (args) => ({
    components: { SegmentedToggle },
    setup() {
      return { args };
    },
    template: '<SegmentedToggle v-bind="args" @update:modelValue="args.modelValue = $event" />',
  }),
};

export const FormRowWithInfo: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Referenz-Layout für breite Formulare und Einstellungs-Karten (`IconStyleSettings.vue`, `SpotFormModal.vue`): Links Label, optionales `InfoPopover` und einzeiliger dynamischer Hinweis; rechts der kompakte `SegmentedToggle` (`grid-template-columns: minmax(0, 1fr) auto`). Auf schmalen Container-Breiten (`<= 480px`) stapelt die Zeile untereinander.',
      },
    },
  },
  render: () => ({
    components: { AppIcon, InfoPopover, SegmentedToggle },
    setup() {
      const side = ref<'vacation' | 'home'>('vacation');
      const options = [
        { value: 'vacation', label: 'Urlaubsregion', icon: ACTION_ICONS.vacation },
        { value: 'home', label: 'Heimat-Seite', icon: ACTION_ICONS.home },
      ];
      return {
        ACTION_ICONS,
        FORM_FIELD_ICONS,
        SECTION_ICON_DEFS,
        options,
        side,
      };
    },
    template: `
      <div style="max-width: 720px; container-type: inline-size;">
        <div
          style="display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 8px 20px;"
        >
          <div style="display: flex; flex-direction: column; gap: 4px; min-width: 0;">
            <div style="display: flex; align-items: center; gap: 4px;">
              <span
                id="storyRegionLabel"
                style="display: inline-flex; align-items: center; gap: 4px; font-size: var(--font-size-sm); font-weight: 600; color: var(--color-text);"
              >
                <AppIcon :icon="FORM_FIELD_ICONS.maps" :size="15" group="formFields" />
                <span>Zuordnung</span>
              </span>
              <InfoPopover
                title="Wofür ist die Zuordnung?"
                aria-label="Hinweise zur Zuordnung anzeigen"
                :icon-size="15"
                :menu-width="290"
              >
                <p style="display: flex; align-items: flex-start; gap: 8px;">
                  <AppIcon :icon="SECTION_ICON_DEFS.map" :size="15" group="actions" />
                  <span><strong>Karte:</strong> Hält den Kartenausschnitt auf der Urlaubsregion fokussiert.</span>
                </p>
                <p style="display: flex; align-items: flex-start; gap: 8px;">
                  <AppIcon :icon="ACTION_ICONS.sun" :size="15" group="actions" />
                  <span><strong>Wetter:</strong> Heimatorte liefern das Heimat-Wetter im Dashboard und Kalender.</span>
                </p>
              </InfoPopover>
            </div>
            <p id="storyRegionHint" style="margin: 0; font-size: var(--font-size-xs); color: var(--color-text-muted);">
              {{
                side === 'home'
                  ? 'Auf der Heimat-Seite (z. B. Abflughafen, Bahnhof, Zuhause).'
                  : 'Am Reiseziel (z. B. Unterkunft, Restaurant, Strand, Zielflughafen).'
              }}
            </p>
          </div>
          <SegmentedToggle
            v-model="side"
            role="group"
            aria-labelledby="storyRegionLabel"
            aria-describedby="storyRegionHint"
            :options="options"
          />
        </div>
      </div>
    `,
  }),
};
