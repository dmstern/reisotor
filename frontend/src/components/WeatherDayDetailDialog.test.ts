// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import WeatherDayDetailDialog from './WeatherDayDetailDialog.vue';
import type { DailyWeather } from '../utils/weather';

vi.mock('../utils/weather', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/weather')>();
  return {
    ...actual,
    fetchHourlyForecast: vi.fn(),
  };
});

vi.mock('vue', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue')>();
  return {
    ...actual,
    Transition: (
      _props: unknown,
      { slots }: { slots: Record<string, (() => unknown) | undefined> }
    ) => slots.default?.(),
  };
});

describe('WeatherDayDetailDialog', () => {
  let pinia: ReturnType<typeof createPinia>;

  beforeEach(() => {
    document.body.innerHTML = '';
    pinia = createPinia();
    setActivePinia(pinia);
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  function mountComponent(props: any) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp({
      render: () => h(WeatherDayDetailDialog, props),
    });
    app.use(pinia);
    app.mount(container);
    return {
      cleanUp: () => {
        app.unmount();
        container.remove();
        document.body.innerHTML = '';
      },
    };
  }

  async function flushAsync() {
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();
  }

  const vacationDay: DailyWeather = {
    date: '2026-08-06',
    weatherCode: 0,
    tempMax: 37,
    tempMin: 17,
    precipitationProbability: 0,
  };

  const homeDay: DailyWeather = {
    date: '2026-08-06',
    weatherCode: 3,
    tempMax: 23,
    tempMin: 14,
    precipitationProbability: 35,
  };

  it('renders without toggle button when no home location is configured', async () => {
    const { fetchHourlyForecast } = await import('../utils/weather');
    vi.mocked(fetchHourlyForecast).mockResolvedValue([]);

    const { cleanUp } = mountComponent({
      modelValue: true,
      day: vacationDay,
      lat: 38.72,
      lng: -9.13,
      locationLabel: 'Lissabon, Portugal',
    });
    await flushAsync();

    expect(document.querySelector('.location-toggle-wrap')).toBeNull();
    expect(document.querySelector('.location-badge')?.textContent).toContain('Lissabon, Portugal');
    expect(document.querySelector('.temp-max')?.textContent).toBe('37°');

    cleanUp();
  });

  it('renders toggle button when home location is configured and toggles between vacation and home', async () => {
    const { fetchHourlyForecast } = await import('../utils/weather');
    vi.mocked(fetchHourlyForecast).mockResolvedValue([]);

    const { cleanUp } = mountComponent({
      modelValue: true,
      date: '2026-08-06',
      vacationDay,
      vacationLat: 38.72,
      vacationLng: -9.13,
      vacationLocationLabel: 'Lissabon, Portugal',
      homeDay,
      homeLat: 52.52,
      homeLng: 13.4,
      homeLocationLabel: 'Berlin',
      initialLocation: 'vacation',
    });
    await flushAsync();

    const toggleWrap = document.querySelector('.location-toggle-wrap');
    expect(toggleWrap).not.toBeNull();

    const options = Array.from(document.querySelectorAll<HTMLButtonElement>('.segmented-option'));
    expect(options.length).toBe(2);
    expect(options[0].textContent).toContain('Urlaubsort');
    expect(options[1].textContent).toContain('Heimatort');

    // Initially vacation
    expect(document.querySelector('.location-badge')?.textContent).toContain('Lissabon, Portugal');
    expect(document.querySelector('.temp-max')?.textContent).toBe('37°');

    // Click Heimatort
    options[1].click();
    await flushAsync();

    expect(document.querySelector('.location-badge')?.textContent).toContain('Berlin');
    expect(document.querySelector('.temp-max')?.textContent).toBe('23°');
    expect(document.querySelector('.temp-min')?.textContent).toBe('14°');
    expect(document.querySelector('.rain-val')?.textContent).toContain('35%');

    // Click Urlaubsort again
    options[0].click();
    await flushAsync();

    expect(document.querySelector('.location-badge')?.textContent).toContain('Lissabon, Portugal');
    expect(document.querySelector('.temp-max')?.textContent).toBe('37°');

    cleanUp();
  });

  it('respects initialLocation="home"', async () => {
    const { fetchHourlyForecast } = await import('../utils/weather');
    vi.mocked(fetchHourlyForecast).mockResolvedValue([]);

    const { cleanUp } = mountComponent({
      modelValue: true,
      date: '2026-08-06',
      vacationDay,
      vacationLat: 38.72,
      vacationLng: -9.13,
      vacationLocationLabel: 'Lissabon, Portugal',
      homeDay,
      homeLat: 52.52,
      homeLng: 13.4,
      homeLocationLabel: 'Berlin',
      initialLocation: 'home',
    });
    await flushAsync();

    expect(document.querySelector('.location-badge')?.textContent).toContain('Berlin');
    expect(document.querySelector('.temp-max')?.textContent).toBe('23°');

    cleanUp();
  });

  it('does not display 0° on missing weather data and displays clear explanation', async () => {
    const { fetchHourlyForecast } = await import('../utils/weather');
    vi.mocked(fetchHourlyForecast).mockResolvedValue([]);

    const unknownDay: DailyWeather = {
      date: '2099-11-08',
      weatherCode: null,
      tempMax: null,
      tempMin: null,
      precipitationProbability: null,
    };

    const { cleanUp } = mountComponent({
      modelValue: true,
      date: '2099-11-08',
      day: unknownDay,
      lat: 38.72,
      lng: -9.13,
      locationLabel: 'Lissabon, Portugal',
    });
    await flushAsync();

    expect(document.querySelector('.temp-max')).toBeNull();
    expect(document.querySelector('.temp-unavailable')?.textContent).toBe('–');
    expect(document.querySelector('.unknown-explanation')?.textContent).toContain(
      'zu weit in der Zukunft'
    );

    cleanUp();
  });

  it('correctly displays 0° when temperature is genuinely 0°C', async () => {
    const { fetchHourlyForecast } = await import('../utils/weather');
    vi.mocked(fetchHourlyForecast).mockResolvedValue([]);

    const freezingDay: DailyWeather = {
      date: '2026-12-15',
      weatherCode: 71,
      tempMax: 0,
      tempMin: -4,
      precipitationProbability: 40,
    };

    const { cleanUp } = mountComponent({
      modelValue: true,
      date: '2026-12-15',
      day: freezingDay,
      lat: 47.37,
      lng: 8.54,
      locationLabel: 'Zürich',
    });
    await flushAsync();

    expect(document.querySelector('.temp-max')?.textContent).toBe('0°');
    expect(document.querySelector('.temp-min')?.textContent).toBe('-4°');
    expect(document.querySelector('.unknown-explanation')).toBeNull();

    cleanUp();
  });

  it('zeigt für vergangene Tage ohne Verlaufsdaten den passenden Hinweis', async () => {
    const { fetchHourlyForecast } = await import('../utils/weather');
    vi.mocked(fetchHourlyForecast).mockResolvedValue([]);

    const pastDay: DailyWeather = {
      date: '2024-08-04',
      weatherCode: 0,
      tempMax: 30,
      tempMin: 18,
      precipitationProbability: 0,
    };

    const { cleanUp } = mountComponent({
      modelValue: true,
      day: pastDay,
      lat: 38.72,
      lng: -9.14,
    });

    await flushAsync();

    const emptyMsg = document.querySelector('.hourly-empty');
    expect(emptyMsg?.textContent?.trim()).toBe(
      'Für diesen vergangenen Tag sind keine stündlichen Verlaufsdaten verfügbar.'
    );

    cleanUp();
  });

  it('zeigt für zukünftige Tage ohne Verlaufsdaten den Standard-Hinweis', async () => {
    const { fetchHourlyForecast } = await import('../utils/weather');
    vi.mocked(fetchHourlyForecast).mockResolvedValue([]);

    const futureDay: DailyWeather = {
      date: '2099-08-04',
      weatherCode: 0,
      tempMax: 30,
      tempMin: 18,
      precipitationProbability: 0,
    };

    const { cleanUp } = mountComponent({
      modelValue: true,
      day: futureDay,
      lat: 38.72,
      lng: -9.14,
    });

    await flushAsync();

    const emptyMsg = document.querySelector('.hourly-empty');
    expect(emptyMsg?.textContent?.trim()).toBe(
      'Kein stündlicher Verlauf verfügbar (Tag liegt zu weit in der Zukunft).'
    );

    cleanUp();
  });

  it('rendert geladene stündliche Wetterdaten', async () => {
    const { fetchHourlyForecast } = await import('../utils/weather');
    vi.mocked(fetchHourlyForecast).mockResolvedValue([
      { time: '06:00', temp: 19, weatherCode: 0, precipitationProbability: null },
      { time: '12:00', temp: 28, weatherCode: 1, precipitationProbability: 10 },
    ]);

    const pastDay: DailyWeather = {
      date: '2024-08-04',
      weatherCode: 0,
      tempMax: 30,
      tempMin: 18,
      precipitationProbability: 0,
    };

    const { cleanUp } = mountComponent({
      modelValue: true,
      day: pastDay,
      lat: 38.72,
      lng: -9.14,
    });

    await flushAsync();

    const items = document.querySelectorAll('.hourly-item.loaded-item');
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain('06:00');
    expect(items[0].textContent).toContain('19°');
    expect(items[1].textContent).toContain('12:00');
    expect(items[1].textContent).toContain('28°');

    cleanUp();
  });

  it('renders day pager buttons when multiple days are provided and disables prev on first day', async () => {
    const { fetchHourlyForecast } = await import('../utils/weather');
    vi.mocked(fetchHourlyForecast).mockResolvedValue([]);

    const day1: DailyWeather = {
      date: '2026-08-06',
      weatherCode: 0,
      tempMax: 30,
      tempMin: 18,
      precipitationProbability: 0,
    };
    const day2: DailyWeather = {
      date: '2026-08-07',
      weatherCode: 1,
      tempMax: 28,
      tempMin: 17,
      precipitationProbability: 20,
    };
    const day3: DailyWeather = {
      date: '2026-08-08',
      weatherCode: 3,
      tempMax: 24,
      tempMin: 15,
      precipitationProbability: 60,
    };

    const onNavigateDay = vi.fn();
    const onUpdateDate = vi.fn();

    const { cleanUp } = mountComponent({
      modelValue: true,
      date: '2026-08-06',
      vacationDays: [day1, day2, day3],
      lat: 38.72,
      lng: -9.14,
      locationLabel: 'Lissabon',
      'onNavigate-day': onNavigateDay,
      'onUpdate:date': onUpdateDate,
    });

    await flushAsync();

    const pager = document.querySelector('.weather-pager');
    expect(pager).not.toBeNull();

    const buttons = pager?.querySelectorAll<HTMLButtonElement>('button');
    expect(buttons).toHaveLength(2);

    const prevBtn = buttons?.[0];
    const nextBtn = buttons?.[1];

    // Day 1 is first: prev disabled, next enabled
    expect(prevBtn?.disabled).toBe(true);
    expect(nextBtn?.disabled).toBe(false);
    expect(document.querySelector('h2')?.textContent).toContain('06.08');
    expect(document.querySelector('.temp-max')?.textContent).toBe('30°');

    // Click next button -> Day 2
    nextBtn?.click();
    await flushAsync();

    expect(onUpdateDate).toHaveBeenCalledWith('2026-08-07');
    expect(onNavigateDay).toHaveBeenCalledWith(day2);
    expect(document.querySelector('h2')?.textContent).toContain('07.08');
    expect(document.querySelector('.temp-max')?.textContent).toBe('28°');
    expect(prevBtn?.disabled).toBe(false);
    expect(nextBtn?.disabled).toBe(false);

    // Click next button -> Day 3 (last day)
    nextBtn?.click();
    await flushAsync();

    expect(document.querySelector('h2')?.textContent).toContain('08.08');
    expect(document.querySelector('.temp-max')?.textContent).toBe('24°');
    expect(prevBtn?.disabled).toBe(false);
    expect(nextBtn?.disabled).toBe(true);

    // Click prev button -> Day 2 again
    prevBtn?.click();
    await flushAsync();

    expect(document.querySelector('h2')?.textContent).toContain('07.08');
    expect(document.querySelector('.temp-max')?.textContent).toBe('28°');

    cleanUp();
  });

  it('supports keyboard navigation via ArrowLeft and ArrowRight', async () => {
    const { fetchHourlyForecast } = await import('../utils/weather');
    vi.mocked(fetchHourlyForecast).mockResolvedValue([]);

    const day1: DailyWeather = {
      date: '2026-08-06',
      weatherCode: 0,
      tempMax: 30,
      tempMin: 18,
      precipitationProbability: 0,
    };
    const day2: DailyWeather = {
      date: '2026-08-07',
      weatherCode: 1,
      tempMax: 28,
      tempMin: 17,
      precipitationProbability: 20,
    };

    const { cleanUp } = mountComponent({
      modelValue: true,
      date: '2026-08-06',
      vacationDays: [day1, day2],
      lat: 38.72,
      lng: -9.14,
    });

    await flushAsync();
    expect(document.querySelector('h2')?.textContent).toContain('06.08');

    // ArrowRight to next day
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await flushAsync();
    expect(document.querySelector('h2')?.textContent).toContain('07.08');

    // ArrowLeft back to first day
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await flushAsync();
    expect(document.querySelector('h2')?.textContent).toContain('06.08');

    cleanUp();
  });

  it('preserves navigated date when toggling between vacation and home location', async () => {
    const { fetchHourlyForecast } = await import('../utils/weather');
    vi.mocked(fetchHourlyForecast).mockResolvedValue([]);

    const vac1: DailyWeather = {
      date: '2026-08-06',
      weatherCode: 0,
      tempMax: 35,
      tempMin: 22,
      precipitationProbability: 0,
    };
    const vac2: DailyWeather = {
      date: '2026-08-07',
      weatherCode: 1,
      tempMax: 32,
      tempMin: 20,
      precipitationProbability: 10,
    };
    const home1: DailyWeather = {
      date: '2026-08-06',
      weatherCode: 3,
      tempMax: 20,
      tempMin: 12,
      precipitationProbability: 40,
    };
    const home2: DailyWeather = {
      date: '2026-08-07',
      weatherCode: 61,
      tempMax: 18,
      tempMin: 11,
      precipitationProbability: 80,
    };

    const { cleanUp } = mountComponent({
      modelValue: true,
      date: '2026-08-06',
      vacationDays: [vac1, vac2],
      vacationLat: 38.72,
      vacationLng: -9.14,
      vacationLocationLabel: 'Lissabon',
      homeDays: [home1, home2],
      homeLat: 52.52,
      homeLng: 13.4,
      homeLocationLabel: 'Berlin',
    });

    await flushAsync();

    // Advance to day 2 (07.08)
    const nextBtn = document.querySelectorAll<HTMLButtonElement>('.weather-pager button')[1];
    nextBtn.click();
    await flushAsync();

    expect(document.querySelector('h2')?.textContent).toContain('07.08');
    expect(document.querySelector('.location-badge')?.textContent).toContain('Lissabon');
    expect(document.querySelector('.temp-max')?.textContent).toBe('32°');

    // Toggle to Heimatort
    const toggleOptions = document.querySelectorAll<HTMLButtonElement>('.segmented-option');
    toggleOptions[1].click();
    await flushAsync();

    // Still on 07.08, but home weather is shown
    expect(document.querySelector('h2')?.textContent).toContain('07.08');
    expect(document.querySelector('.location-badge')?.textContent).toContain('Berlin');
    expect(document.querySelector('.temp-max')?.textContent).toBe('18°');

    cleanUp();
  });

  it('renders model info callout and weather alerts using Alert primitive', async () => {
    const { fetchHourlyForecast } = await import('../utils/weather');
    vi.mocked(fetchHourlyForecast).mockResolvedValue([]);

    const stormDay: DailyWeather = {
      date: '2099-08-06',
      weatherCode: 95,
      tempMax: 24,
      tempMin: 16,
      precipitationProbability: 85,
    };

    const { cleanUp } = mountComponent({
      modelValue: true,
      date: '2099-08-06',
      day: stormDay,
      lat: 38.72,
      lng: -9.13,
      locationLabel: 'Lissabon',
    });
    await flushAsync();

    const modelAlert = document.querySelector('.model-info-alert');
    expect(modelAlert).not.toBeNull();
    expect(modelAlert?.classList.contains('alert')).toBe(true);
    expect(modelAlert?.classList.contains('alert--info')).toBe(true);
    expect(modelAlert?.classList.contains('alert--actions-bottom')).toBe(true);
    expect(modelAlert?.textContent).toContain('Wettermodell:');

    const weatherAlert = document.querySelector('.weather-alert-card');
    expect(weatherAlert).not.toBeNull();
    expect(weatherAlert?.classList.contains('alert')).toBe(true);
    expect(weatherAlert?.textContent).toContain('Gewitter');

    cleanUp();
  });

  it('rendert Stations-Chips bei mehreren locations, wählt initialLocationKey vor und blendet SegmentedToggle aus', async () => {
    const { fetchHourlyForecast } = await import('../utils/weather');
    vi.mocked(fetchHourlyForecast).mockResolvedValue([]);

    const locations = [
      {
        key: 'spot-1',
        label: 'Hotel Tal',
        lat: 47.0,
        lng: 11.0,
        days: [
          {
            date: '2026-08-06',
            weatherCode: 0,
            tempMax: 27,
            tempMin: 16,
            precipitationProbability: 5,
          },
        ],
      },
      {
        key: 'spot-2',
        label: 'Gipfelhaus',
        lat: 47.2,
        lng: 11.2,
        days: [
          {
            date: '2026-08-06',
            weatherCode: 3,
            tempMax: 15,
            tempMin: 8,
            precipitationProbability: 40,
          },
        ],
      },
    ];

    const { cleanUp } = mountComponent({
      modelValue: true,
      date: '2026-08-06',
      locations,
      initialLocationKey: 'spot-2',
    });
    await flushAsync();

    expect(document.querySelector('.location-toggle-wrap')).toBeNull();
    const chips = document.querySelectorAll<HTMLButtonElement>('.station-chip');
    expect(chips).toHaveLength(2);
    expect(chips[0].getAttribute('aria-selected')).toBe('false');
    expect(chips[1].getAttribute('aria-selected')).toBe('true');
    expect(chips[0].textContent).toContain('Hotel Tal');
    expect(chips[0].textContent).toContain('27°');
    expect(chips[1].textContent).toContain('Gipfelhaus');
    expect(chips[1].textContent).toContain('15°');

    expect(document.querySelector('.location-step-badge')?.textContent?.trim()).toBe('2/2');
    expect(document.querySelector('.location-badge-text')?.textContent).toBe('Gipfelhaus');
    expect(document.querySelector('.temp-max')?.textContent).toBe('15°');
    expect(fetchHourlyForecast).toHaveBeenCalledWith(47.2, 11.2, '2026-08-06', expect.any(String));

    cleanUp();
  });

  it('wechselt per Klick auf einen anderen Stations-Chip Ort, Badge und Stundenverlauf', async () => {
    const { fetchHourlyForecast } = await import('../utils/weather');
    vi.mocked(fetchHourlyForecast).mockResolvedValue([]);

    const locations = [
      {
        key: 'spot-1',
        label: 'Hotel Tal',
        lat: 47.0,
        lng: 11.0,
        days: [
          {
            date: '2026-08-06',
            weatherCode: 0,
            tempMax: 27,
            tempMin: 16,
            precipitationProbability: 5,
          },
        ],
      },
      {
        key: 'spot-2',
        label: 'Gipfelhaus',
        lat: 47.2,
        lng: 11.2,
        days: [
          {
            date: '2026-08-06',
            weatherCode: 3,
            tempMax: 15,
            tempMin: 8,
            precipitationProbability: 40,
          },
        ],
      },
      {
        key: 'spot-3',
        label: 'Bergsee',
        lat: 47.15,
        lng: 11.15,
        days: [
          {
            date: '2026-08-06',
            weatherCode: 1,
            tempMax: 21,
            tempMin: 11,
            precipitationProbability: 10,
          },
        ],
      },
    ];

    const { cleanUp } = mountComponent({
      modelValue: true,
      date: '2026-08-06',
      locations,
      initialLocationKey: 'spot-2',
    });
    await flushAsync();

    const chips = document.querySelectorAll<HTMLButtonElement>('.station-chip');
    chips[2].click();
    await flushAsync();

    expect(chips[2].getAttribute('aria-selected')).toBe('true');
    expect(document.querySelector('.location-step-badge')?.textContent?.trim()).toBe('3/3');
    expect(document.querySelector('.location-badge-text')?.textContent).toBe('Bergsee');
    expect(document.querySelector('.temp-max')?.textContent).toBe('21°');
    expect(fetchHourlyForecast).toHaveBeenLastCalledWith(
      47.15,
      11.15,
      '2026-08-06',
      expect.any(String)
    );

    cleanUp();
  });

  it('behält Tages-Pager aktiv, aktualisiert Chip-Temperaturen und bewahrt Datum beim Stationswechsel', async () => {
    const { fetchHourlyForecast } = await import('../utils/weather');
    vi.mocked(fetchHourlyForecast).mockResolvedValue([]);

    const locations = [
      {
        key: 'spot-1',
        label: 'Hotel Tal',
        lat: 47.0,
        lng: 11.0,
        days: [
          {
            date: '2026-08-06',
            weatherCode: 0,
            tempMax: 27,
            tempMin: 16,
            precipitationProbability: 5,
          },
          {
            date: '2026-08-07',
            weatherCode: 1,
            tempMax: 24,
            tempMin: 14,
            precipitationProbability: 15,
          },
        ],
      },
      {
        key: 'spot-2',
        label: 'Gipfelhaus',
        lat: 47.2,
        lng: 11.2,
        days: [
          {
            date: '2026-08-06',
            weatherCode: 3,
            tempMax: 15,
            tempMin: 8,
            precipitationProbability: 40,
          },
          {
            date: '2026-08-07',
            weatherCode: 61,
            tempMax: 11,
            tempMin: 5,
            precipitationProbability: 80,
          },
        ],
      },
    ];

    const { cleanUp } = mountComponent({
      modelValue: true,
      date: '2026-08-06',
      locations,
      initialLocationKey: 'spot-2',
    });
    await flushAsync();

    const nextDayBtn = document.querySelectorAll<HTMLButtonElement>('.weather-pager button')[1];
    nextDayBtn.click();
    await flushAsync();

    expect(document.querySelector('h2')?.textContent).toContain('07.08');
    expect(document.querySelector('.temp-max')?.textContent).toBe('11°');
    const chips = document.querySelectorAll<HTMLButtonElement>('.station-chip');
    expect(chips[0].textContent).toContain('24°');
    expect(chips[1].textContent).toContain('11°');

    chips[0].click();
    await flushAsync();

    expect(document.querySelector('h2')?.textContent).toContain('07.08');
    expect(document.querySelector('.location-badge-text')?.textContent).toBe('Hotel Tal');
    expect(document.querySelector('.temp-max')?.textContent).toBe('24°');

    cleanUp();
  });

  it('trennt Pfeiltasten zwischen Stations-Tablist und Tages-Pager sauber', async () => {
    const { fetchHourlyForecast } = await import('../utils/weather');
    vi.mocked(fetchHourlyForecast).mockResolvedValue([]);

    const locations = [
      {
        key: 'spot-1',
        label: 'Hotel Tal',
        lat: 47.0,
        lng: 11.0,
        days: [
          {
            date: '2026-08-06',
            weatherCode: 0,
            tempMax: 27,
            tempMin: 16,
            precipitationProbability: 5,
          },
          {
            date: '2026-08-07',
            weatherCode: 1,
            tempMax: 24,
            tempMin: 14,
            precipitationProbability: 15,
          },
        ],
      },
      {
        key: 'spot-2',
        label: 'Gipfelhaus',
        lat: 47.2,
        lng: 11.2,
        days: [
          {
            date: '2026-08-06',
            weatherCode: 3,
            tempMax: 15,
            tempMin: 8,
            precipitationProbability: 40,
          },
          {
            date: '2026-08-07',
            weatherCode: 61,
            tempMax: 11,
            tempMin: 5,
            precipitationProbability: 80,
          },
        ],
      },
    ];

    const { cleanUp } = mountComponent({
      modelValue: true,
      date: '2026-08-06',
      locations,
      initialLocationKey: 'spot-1',
    });
    await flushAsync();

    const firstChip = document.querySelectorAll<HTMLButtonElement>('.station-chip')[0];
    firstChip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await flushAsync();

    expect(document.querySelector('.location-badge-text')?.textContent).toBe('Gipfelhaus');
    expect(document.querySelector('h2')?.textContent).toContain('06.08');

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await flushAsync();
    expect(document.querySelector('h2')?.textContent).toContain('07.08');

    cleanUp();
  });

  it('rendert bei nur einer Station in locations keine Chip-Leiste', async () => {
    const { fetchHourlyForecast } = await import('../utils/weather');
    vi.mocked(fetchHourlyForecast).mockResolvedValue([]);

    const { cleanUp } = mountComponent({
      modelValue: true,
      date: '2026-08-06',
      locations: [
        {
          key: 'spot-1',
          label: 'Einzelziel',
          lat: 47.0,
          lng: 11.0,
          days: [
            {
              date: '2026-08-06',
              weatherCode: 0,
              tempMax: 25,
              tempMin: 15,
              precipitationProbability: 0,
            },
          ],
        },
      ],
      initialLocationKey: 'spot-1',
    });
    await flushAsync();

    expect(document.querySelector('.station-chip')).toBeNull();
    expect(document.querySelector('.location-step-badge')).toBeNull();
    expect(document.querySelector('.location-badge-text')?.textContent).toBe('Einzelziel');

    cleanUp();
  });

  it('verhindert Race-Conditions beim schnellen Stationswechsel für den Stundenverlauf', async () => {
    const { fetchHourlyForecast } = await import('../utils/weather');
    let resolveFirst!: (
      val: { time: string; temp: number; weatherCode: number; precipitationProbability: number }[]
    ) => void;
    const firstPromise = new Promise<
      { time: string; temp: number; weatherCode: number; precipitationProbability: number }[]
    >((resolve) => {
      resolveFirst = resolve;
    });

    vi.mocked(fetchHourlyForecast)
      .mockImplementationOnce(() => firstPromise)
      .mockResolvedValueOnce([
        { time: '12:00', temp: 14, weatherCode: 3, precipitationProbability: 30 },
      ]);

    const locations = [
      {
        key: 'spot-1',
        label: 'Station A',
        lat: 47.0,
        lng: 11.0,
        days: [
          {
            date: '2026-08-06',
            weatherCode: 0,
            tempMax: 27,
            tempMin: 16,
            precipitationProbability: 5,
          },
        ],
      },
      {
        key: 'spot-2',
        label: 'Station B',
        lat: 47.2,
        lng: 11.2,
        days: [
          {
            date: '2026-08-06',
            weatherCode: 3,
            tempMax: 14,
            tempMin: 8,
            precipitationProbability: 40,
          },
        ],
      },
    ];

    const { cleanUp } = mountComponent({
      modelValue: true,
      date: '2026-08-06',
      locations,
      initialLocationKey: 'spot-1',
    });
    await nextTick();

    const chips = document.querySelectorAll<HTMLButtonElement>('.station-chip');
    chips[1].click();
    await flushAsync();

    expect(document.querySelector('.hourly-item.loaded-item')?.textContent).toContain('14°');

    resolveFirst([{ time: '12:00', temp: 27, weatherCode: 0, precipitationProbability: 0 }]);
    await flushAsync();

    expect(document.querySelector('.hourly-item.loaded-item')?.textContent).toContain('14°');

    cleanUp();
  });

  it('preserves manually selected station when navigating to another day with reactive date prop', async () => {
    const { fetchHourlyForecast } = await import('../utils/weather');
    vi.mocked(fetchHourlyForecast).mockResolvedValue([]);

    const locations = [
      {
        key: 'spot-1',
        label: 'Station Eins',
        lat: 47.0,
        lng: 11.0,
        days: [
          {
            date: '2026-08-06',
            weatherCode: 0,
            tempMax: 24,
            tempMin: 14,
            precipitationProbability: 10,
          },
          {
            date: '2026-08-07',
            weatherCode: 2,
            tempMax: 21,
            tempMin: 12,
            precipitationProbability: 20,
          },
        ],
      },
      {
        key: 'spot-2',
        label: 'Station Zwei',
        lat: 47.2,
        lng: 11.2,
        days: [
          {
            date: '2026-08-06',
            weatherCode: 3,
            tempMax: 18,
            tempMin: 9,
            precipitationProbability: 40,
          },
          {
            date: '2026-08-07',
            weatherCode: 1,
            tempMax: 20,
            tempMin: 10,
            precipitationProbability: 15,
          },
        ],
      },
    ];

    const selectedDate = ref('2026-08-06');
    const container = document.createElement('div');
    document.body.appendChild(container);
    const app = createApp({
      render: () =>
        h(WeatherDayDetailDialog, {
          modelValue: true,
          date: selectedDate.value,
          locations,
          initialLocationKey: 'spot-2',
          onNavigateDay: (d: DailyWeather) => {
            selectedDate.value = d.date;
          },
        }),
    });
    app.use(pinia);
    app.mount(container);
    await flushAsync();

    const chips = document.querySelectorAll<HTMLButtonElement>('.station-chip');
    expect(chips[1].getAttribute('aria-selected')).toBe('true');

    // Manuell auf Station 1 wechseln
    chips[0].click();
    await flushAsync();
    expect(chips[0].getAttribute('aria-selected')).toBe('true');
    expect(document.querySelector('.location-step-badge')?.textContent?.trim()).toBe('1/2');

    // Per Tages-Pager zum nächsten Tag navigieren (aktualisiert reactive date prop)
    const nextBtn = document.querySelector<HTMLButtonElement>(
      '.weather-pager button[aria-label^="Nächster Tag"]'
    );
    expect(nextBtn).not.toBeNull();
    nextBtn!.click();
    await flushAsync();

    expect(selectedDate.value).toBe('2026-08-07');
    expect(chips[0].getAttribute('aria-selected')).toBe('true');
    expect(chips[1].getAttribute('aria-selected')).toBe('false');
    expect(document.querySelector('.location-step-badge')?.textContent?.trim()).toBe('1/2');
    expect(document.querySelector('.location-badge-text')?.textContent?.trim()).toBe(
      'Station Eins'
    );

    app.unmount();
    container.remove();
  });
});
