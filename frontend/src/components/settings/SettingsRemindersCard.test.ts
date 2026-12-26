// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h, nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import SettingsRemindersCard from './SettingsRemindersCard.vue';
import { api } from '../../api/client';
import type { ReminderSettings } from '../../api/types';

function makeDefaultSettings(): ReminderSettings {
  return {
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin',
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

let serverState = makeDefaultSettings();

vi.mock('../../api/client', () => ({
  api: {
    get: vi.fn(async () => structuredClone(serverState)),
    put: vi.fn(async (_url: string, patch: Partial<ReminderSettings>) => {
      serverState = {
        ...serverState,
        ...patch,
        channels: patch.channels
          ? { ...serverState.channels, ...patch.channels }
          : serverState.channels,
      };
      return structuredClone(serverState);
    }),
  },
}));

describe('SettingsRemindersCard (#1030)', () => {
  let container: HTMLDivElement;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    vi.clearAllMocks();
    serverState = makeDefaultSettings();
    const pinia = createPinia();
    setActivePinia(pinia);
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    app?.unmount();
    container?.remove();
  });

  async function mountCard() {
    app = createApp(
      defineComponent({
        render: () => h(SettingsRemindersCard, { pushSupported: true, pushEnabled: true }),
      })
    );
    app.use(createPinia());
    app.mount(container);
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await nextTick();
  }

  it('zeigt standardmäßig Smart-Modus ohne eigene Vorlauf-Tage und blendet Chips beim Wechsel auf Eigene Tage ein', async () => {
    await mountCard();

    // Standard: beide Vorab-Bereiche sind im Smart-Modus -> keine benutzerdefinierten Chip-Gruppen sichtbar
    expect(container.querySelector('[aria-label="Packliste: Eigene Vorlauf-Tage"]')).toBeNull();
    expect(
      container.querySelector('[aria-label="Einkäufe vor dem Urlaub: Eigene Vorlauf-Tage"]')
    ).toBeNull();

    // Auf "Eigene Tage" im Packliste-SegmentedToggle klicken
    const customButtons = Array.from(container.querySelectorAll('button')).filter(
      (btn) => btn.textContent?.trim() === 'Eigene Tage'
    );
    expect(customButtons).toHaveLength(2);

    customButtons[0].click();
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await nextTick();

    expect(api.put).toHaveBeenCalledWith('/reminders/settings', { packing_mode: 'custom' });

    const packingGroup = container.querySelector('[aria-label="Packliste: Eigene Vorlauf-Tage"]');
    expect(packingGroup).not.toBeNull();

    // 10 Tage zusätzlich aktivieren
    const tenDaysBtn = Array.from(packingGroup!.querySelectorAll('button')).find(
      (btn) => btn.textContent?.trim() === '10 Tage'
    );
    expect(tenDaysBtn).toBeDefined();
    tenDaysBtn!.click();
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(api.put).toHaveBeenCalledWith('/reminders/settings', { packing_days: [5, 1, 10] });

    // Einkäufe vor dem Urlaub auf "Eigene Tage" umschalten
    customButtons[1].click();
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await nextTick();

    expect(api.put).toHaveBeenCalledWith('/reminders/settings', { shopping_mode: 'custom' });
    expect(
      container.querySelector('[aria-label="Einkäufe vor dem Urlaub: Eigene Vorlauf-Tage"]')
    ).not.toBeNull();
  });

  it('aktualisiert das Wetter-Vorlauf-Fenster (weather_lead_days) über das Select-Feld (#1031)', async () => {
    await mountCard();

    const weatherSelect = container.querySelector(
      '#reminder-weather-lead-days'
    ) as HTMLSelectElement | null;
    expect(weatherSelect).not.toBeNull();
    expect(weatherSelect?.value).toBe('7');

    weatherSelect!.value = '14';
    weatherSelect!.dispatchEvent(new Event('change'));
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(api.put).toHaveBeenCalledWith('/reminders/settings', { weather_lead_days: 14 });
  });
});
