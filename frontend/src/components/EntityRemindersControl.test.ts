// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import EntityRemindersControl from './EntityRemindersControl.vue';
import { useReminderSettingsStore } from '../stores/reminderSettings';
import { useEntityRemindersStore } from '../stores/entityReminders';
import { api } from '../api/client';
import type { EntityReminderRule, ReminderSettings } from '../api/types';

function makeDefaultSettings(): ReminderSettings {
  return {
    timezone: 'Europe/Berlin',
    daily_time: '08:30',
    timed_event_offsets: [60],
    departure_days: [14, 7, 2, 1],
    packing_mode: 'smart',
    packing_days: [5, 1],
    shopping_mode: 'smart',
    shopping_days: [4, 1],
    weather_lead_days: 7,
    channels: {
      departure: { in_app: true, push: true, email: false },
      todos: { in_app: true, push: true, email: false },
      shopping: { in_app: true, push: true, email: false },
      packing: { in_app: true, push: true, email: false },
      schedule: { in_app: true, push: true, email: false },
      ideas: { in_app: true, push: true, email: false },
      spots: { in_app: true, push: true, email: false },
      weather: { in_app: true, push: true, email: false },
    },
  };
}

vi.mock('../api/client', () => ({
  api: {
    get: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

describe('EntityRemindersControl (#1032)', () => {
  let container: HTMLDivElement;
  let app: ReturnType<typeof createApp> | null = null;
  let pinia: ReturnType<typeof createPinia>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockResolvedValue([]);
    pinia = createPinia();
    setActivePinia(pinia);
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    app?.unmount();
    app = null;
    container?.remove();
  });

  async function mountWithPinia(renderFn: () => ReturnType<typeof h>) {
    app = createApp(defineComponent({ render: renderFn }));
    app.use(pinia);
    app.mount(container);
    await nextTick();
  }

  async function openPopover(): Promise<HTMLButtonElement> {
    const trigger = container.querySelector(
      '[data-testid="entity-reminders-trigger"]'
    ) as HTMLButtonElement;
    trigger.click();
    await nextTick();
    return trigger;
  }

  it('öffnet per Glocken-Klick und zeigt die globale Standard-Regel mit und ohne Uhrzeit-Kontext an', async () => {
    const settingsStore = useReminderSettingsStore(pinia);
    settingsStore.settings = makeDefaultSettings();

    await mountWithPinia(() =>
      h(EntityRemindersControl, {
        tripId: 1,
        domain: 'schedule',
        hasTime: true,
        hasDate: true,
        modelValue: null,
      })
    );
    expect(document.body.querySelector('[data-testid="entity-reminders-summary"]')).toBeNull();
    await openPopover();
    expect(
      document.body.querySelector('[data-testid="entity-reminders-summary"]')?.textContent?.trim()
    ).toBe('Standard: Tages-Briefing (08:30) + 1 Std. vorher');

    app?.unmount();
    container.innerHTML = '';

    await mountWithPinia(() =>
      h(EntityRemindersControl, {
        tripId: 1,
        domain: 'todos',
        hasTime: false,
        hasDate: true,
        modelValue: null,
      })
    );
    await openPopover();
    expect(
      document.body.querySelector('[data-testid="entity-reminders-summary"]')?.textContent?.trim()
    ).toBe('Standard: Tages-Briefing (08:30)');
  });

  it('unterstützt Hinzufügen, Entfernen mehrerer Regeln, Stummschalten und Trigger-Status im v-model-Modus', async () => {
    const settingsStore = useReminderSettingsStore(pinia);
    settingsStore.settings = makeDefaultSettings();

    const model = ref<EntityReminderRule[] | null>(null);
    await mountWithPinia(() =>
      h(EntityRemindersControl, {
        tripId: 1,
        domain: 'schedule',
        hasTime: true,
        hasDate: true,
        modelValue: model.value,
        'onUpdate:modelValue': (val: EntityReminderRule[] | null) => {
          model.value = val;
        },
      })
    );

    const trigger = await openPopover();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    // Anpassen starten -> legt 1. Regel an
    (
      document.body.querySelector('[data-testid="entity-reminders-customize"]') as HTMLButtonElement
    ).click();
    await nextTick();
    expect(model.value).toEqual([{ type: 'offset_minutes', minutes: 60 }]);
    expect(document.body.querySelectorAll('[data-testid="entity-reminder-row"]')).toHaveLength(1);
    expect(trigger.classList.contains('is-custom')).toBe(true);
    expect(trigger.querySelector('.entity-reminders-trigger__dot')).not.toBeNull();

    // 2. Regel hinzufügen
    (
      document.body.querySelector('[data-testid="entity-reminders-add"]') as HTMLButtonElement
    ).click();
    await nextTick();
    expect(model.value).toHaveLength(2);
    expect(document.body.querySelectorAll('[data-testid="entity-reminder-row"]')).toHaveLength(2);

    // Erste Regel entfernen
    (
      document.body.querySelectorAll(
        '[data-testid="entity-reminder-remove"]'
      )[0] as HTMLButtonElement
    ).click();
    await nextTick();
    expect(model.value).toHaveLength(1);

    // Stummschalten -> []
    (
      document.body.querySelector('[data-testid="entity-reminders-mute"]') as HTMLButtonElement
    ).click();
    await nextTick();
    expect(model.value).toEqual([]);
    expect(document.body.querySelector('[data-testid="entity-reminders-muted"]')).not.toBeNull();
    expect(trigger.classList.contains('is-muted')).toBe(true);

    // Auf Standard zurücksetzen -> null
    (
      document.body.querySelector('[data-testid="entity-reminders-reset"]') as HTMLButtonElement
    ).click();
    await nextTick();
    expect(model.value).toBeNull();
    expect(document.body.querySelector('[data-testid="entity-reminders-summary"]')).not.toBeNull();
    expect(trigger.classList.contains('is-muted')).toBe(false);
    expect(trigger.classList.contains('is-custom')).toBe(false);
  });

  it('speichert Änderungen im persistierten Modus direkt über den Store', async () => {
    const settingsStore = useReminderSettingsStore(pinia);
    settingsStore.settings = makeDefaultSettings();

    const entityStore = useEntityRemindersStore(pinia);
    entityStore.loadedTrips = { 7: true };
    vi.mocked(api.put).mockResolvedValue({
      domain: 'todos',
      entity_id: 99,
      trip_id: 7,
      reminders: [],
      updated_at: '2026-08-01T08:00:00.000Z',
    });
    vi.mocked(api.delete).mockResolvedValue(undefined);

    await mountWithPinia(() =>
      h(EntityRemindersControl, {
        tripId: 7,
        domain: 'todos',
        entityId: 99,
        hasTime: false,
        hasDate: true,
      })
    );

    await openPopover();
    (
      document.body.querySelector('[data-testid="entity-reminders-mute"]') as HTMLButtonElement
    ).click();
    await nextTick();
    expect(api.put).toHaveBeenCalledWith('/reminders/entities/todos/99', {
      trip_id: 7,
      reminders: [],
    });
    expect(entityStore.getOverride(7, 'todos', 99)).toEqual([]);

    (
      document.body.querySelector('[data-testid="entity-reminders-reset"]') as HTMLButtonElement
    ).click();
    await nextTick();
    expect(api.delete).toHaveBeenCalledWith('/reminders/entities/todos/99');
    expect(entityStore.getOverride(7, 'todos', 99)).toBeUndefined();
  });
});
