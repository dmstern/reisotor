import { computed, ref } from 'vue';
import type { Meta, StoryObj } from '@storybook/vue3';
import { ACTION_ICONS } from '../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../utils/formFieldIcons';
import { spotCategoryMeta } from '../utils/spotCategory';
import FilterDropdownMenu, { type FilterDropdownSection } from './FilterDropdownMenu.vue';

const meta: Meta<typeof FilterDropdownMenu> = {
  title: 'Components/FilterDropdownMenu',
  component: FilterDropdownMenu,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof FilterDropdownMenu>;

function toggleItem(list: string[], value: string): string[] {
  const next = [...list];
  const idx = next.indexOf(value);

  if (idx >= 0) {
    next.splice(idx, 1);
  } else {
    next.push(value);
  }

  return next;
}

function createInteractiveStory(initialState: {
  sortMode: string;
  categories: string[];
  statuses: string[];
  includeSortAndStatus: boolean;
}) {
  return {
    render: () => ({
      components: { FilterDropdownMenu },
      setup() {
        const sortMode = ref(initialState.sortMode);
        const categories = ref<string[]>([...initialState.categories]);
        const statuses = ref<string[]>([...initialState.statuses]);

        const sortLabels: Record<string, string> = {
          date: 'Datum',
          alpha: 'A–Z',
          likes: 'Likes',
        };

        const sections = computed<FilterDropdownSection[]>(() => {
          const result: FilterDropdownSection[] = [];

          if (initialState.includeSortAndStatus) {
            result.push({
              key: 'sort',
              title: 'Sortieren nach',
              icon: ACTION_ICONS.sort,
              mode: 'single',
              hint: sortLabels[sortMode.value] ?? 'Datum',
              hintActive: sortMode.value !== 'date',
              defaultExpanded: true,
              options: [
                { value: 'date', label: 'Nach Datum', selected: sortMode.value === 'date' },
                { value: 'alpha', label: 'Alphabetisch', selected: sortMode.value === 'alpha' },
                { value: 'likes', label: 'Nach Likes', selected: sortMode.value === 'likes' },
              ],
            });
          }

          result.push({
            key: 'categories',
            title: 'Kategorien',
            icon: ACTION_ICONS.filter,
            mode: 'multi',
            activeCount: categories.value.length,
            defaultExpanded: !initialState.includeSortAndStatus,
            options: ['Unterkunft', 'Restaurant', 'Sehenswürdigkeit', 'Aussichtspunkt'].map(
              (cat) => ({
                value: cat,
                label: cat,
                icon: spotCategoryMeta(cat).tabler,
                iconGroup: 'categories',
                selected: categories.value.includes(cat),
              })
            ),
          });

          if (initialState.includeSortAndStatus) {
            result.push({
              key: 'status',
              title: 'Status',
              icon: ACTION_ICONS.done,
              mode: 'multi',
              activeCount: statuses.value.length,
              options: [
                {
                  value: 'planned',
                  label: 'Geplant',
                  icon: FORM_FIELD_ICONS.date,
                  iconGroup: 'formFields',
                  selected: statuses.value.includes('planned'),
                },
                {
                  value: 'done',
                  label: 'Gemacht',
                  icon: ACTION_ICONS.done,
                  selected: statuses.value.includes('done'),
                },
              ],
            });
          }

          return result;
        });

        const activeCount = computed(
          () =>
            categories.value.length +
            statuses.value.length +
            (initialState.includeSortAndStatus && sortMode.value !== 'date' ? 1 : 0)
        );

        function onSelect(payload: { sectionKey: string; value: string }) {
          if (payload.sectionKey === 'sort') {
            sortMode.value = payload.value;
          } else if (payload.sectionKey === 'categories') {
            categories.value = toggleItem(categories.value, payload.value);
          } else if (payload.sectionKey === 'status') {
            statuses.value = toggleItem(statuses.value, payload.value);
          }
        }

        function onReset() {
          sortMode.value = 'date';
          categories.value = [];
          statuses.value = [];
        }

        return { sections, activeCount, onSelect, onReset };
      },
      template: `
        <div style="display: flex; justify-content: flex-end; padding: 20px;">
          <FilterDropdownMenu
            :sections="sections"
            :active-count="activeCount"
            label="Filtern & Sortieren"
            reset-label="Filter & Sortierung zurücksetzen"
            @select="onSelect"
            @reset="onReset"
          />
        </div>
      `,
    }),
  };
}

export const Default: Story = createInteractiveStory({
  sortMode: 'date',
  categories: [],
  statuses: [],
  includeSortAndStatus: true,
});

export const ActiveFilters: Story = createInteractiveStory({
  sortMode: 'alpha',
  categories: ['Unterkunft', 'Restaurant'],
  statuses: ['planned'],
  includeSortAndStatus: true,
});

export const MultiSelectOnly: Story = createInteractiveStory({
  sortMode: 'date',
  categories: ['Restaurant'],
  statuses: [],
  includeSortAndStatus: false,
});
