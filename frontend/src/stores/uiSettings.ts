import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import { api } from '../api/client';
import { useThemeStore, type ThemeMode, THEME_MODE_OPTIONS } from './theme';
import { useNavPositionStore, type NavPosition } from './navPosition';
import { useNavConfigStore, sanitizeNavEntries, type NavConfigEntry } from './navConfig';
import {
  useDashboardConfigStore,
  sanitizeDashboardEntries,
  sanitizeDashboardWeatherWidth,
  type DashboardConfigEntry,
  type DashboardWeatherWidth,
} from './dashboardConfig';
import {
  useCalendarSettingsStore,
  type WeekStart,
  type DateFormatOption,
  WEEK_START_OPTIONS,
  DATE_FORMAT_OPTIONS,
} from './calendarSettings';
import { useHomeCurrencyStore, type HomeCurrency, HOME_CURRENCY_OPTIONS } from './homeCurrency';

const SHOW_ACTIVITY_TOASTS_KEY = 'reisotor-show-activity-toasts';
const SHOW_UPDATE_DIALOGS_KEY = 'reisotor-show-update-dialogs';
const SHOW_HOME_WEATHER_FULL_TRIP_KEY = 'reisotor-show-home-weather-full-trip';
const TOAST_TIMEOUT_KEY = 'reisotor-toast-timeout';
const GLASS_STYLE_KEY = 'reisotor-glass-style';
const PRIMARY_COLOR_KEY = 'reisotor-primary-color';
const HIDE_COMPLETED_PACKING_KEY = 'reisotor-hide-completed-packing';
const HIDE_COMPLETED_TODOS_KEY = 'reisotor-hide-completed-todos';
const HIDE_COMPLETED_SHOPPING_KEY = 'reisotor-hide-completed-shopping';
const DIARY_FONT_KEY = 'reisotor-diary-font';

export type GlassStyle = 'glass' | 'frosted' | 'opaque';

export type DiaryFont =
  | 'architects-daughter'
  | 'comic-neue'
  | 'balsamiq-sans'
  | 'short-stack'
  | 'patrick-hand'
  | 'fira-sans';

export interface DiaryFontOption {
  id: DiaryFont;
  name: string;
  fontFamily: string;
}

export const DEFAULT_DIARY_FONT: DiaryFont = 'architects-daughter';

export const DIARY_FONT_OPTIONS: readonly DiaryFontOption[] = [
  {
    id: 'architects-daughter',
    name: 'Architects Daughter',
    fontFamily: "'Architects Daughter', cursive, sans-serif",
  },
  {
    id: 'comic-neue',
    name: 'Comic Neue',
    fontFamily: "'Comic Neue', cursive, sans-serif",
  },
  {
    id: 'balsamiq-sans',
    name: 'Balsamiq Sans',
    fontFamily: "'Balsamiq Sans', cursive, sans-serif",
  },
  {
    id: 'short-stack',
    name: 'Short Stack',
    fontFamily: "'Short Stack', cursive, sans-serif",
  },
  {
    id: 'patrick-hand',
    name: 'Patrick Hand',
    fontFamily: "'Patrick Hand', cursive, sans-serif",
  },
  {
    id: 'fira-sans',
    name: 'Fira Sans (App-Schrift)',
    fontFamily: 'var(--font-sans)',
  },
] as const;

export interface PrimaryColorPreset {
  readonly name: string;
  readonly hex: string;
  readonly accentId?: string;
}

export const PRIMARY_COLOR_PRESETS: readonly PrimaryColorPreset[] = [
  { name: 'Rubin', hex: '#e11d48' },
  { name: 'Koralle', hex: '#ea580c' },
  { name: 'Sonnengelb', hex: '#ca8a04' },
  { name: 'Lime', hex: '#65a30d' },
  { name: 'Smaragd', hex: '#059669' },
  { name: 'Türkis', hex: '#2a7f74' },
  { name: 'Aquamarin', hex: '#06b6d4' },
  { name: 'Ozeanblau', hex: '#2563eb' },
  { name: 'Indigo', hex: '#4f46e5' },
  { name: 'Violett', hex: '#9141AC' },
  { name: 'Aubergine', hex: '#77216f' },
  { name: 'Pink', hex: '#db2777' },
  { name: 'Schwarz', hex: '#2c2b29', accentId: 'charcoal' },
];

export const DEFAULT_PRIMARY_COLOR = '#9141AC';
export const DEFAULT_TOAST_TIMEOUT = 5; // Sekunden

export const TOAST_TIMEOUT_OPTIONS = [
  { value: 2, label: '2 Sekunden' },
  { value: 3, label: '3 Sekunden' },
  { value: 5, label: '5 Sekunden (Standard)' },
  { value: 8, label: '8 Sekunden' },
  { value: 10, label: '10 Sekunden' },
  { value: 15, label: '15 Sekunden' },
];

const GLASS_PRESET_VALUES: Record<GlassStyle, { opacity: number; blur: number }> = {
  glass: { opacity: 42, blur: 6 },
  frosted: { opacity: 80, blur: 24 },
  opaque: { opacity: 100, blur: 0 },
};

export function getPresetGlassValues(style: GlassStyle) {
  return GLASS_PRESET_VALUES[style] ?? GLASS_PRESET_VALUES.glass;
}

export function computeGlassCssValues(style: GlassStyle) {
  const preset = getPresetGlassValues(style);
  return { opacity: preset.opacity / 100, blur: preset.blur };
}

function safeLocalStorageGet(key: string): string | null {
  if (typeof localStorage === 'undefined') {
    return null;
  }

  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalStorageSet(key: string, value: string): void {
  if (typeof localStorage === 'undefined') {
    return;
  }

  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

function loadShowActivityToasts(): boolean {
  const stored = safeLocalStorageGet(SHOW_ACTIVITY_TOASTS_KEY);
  return stored === null ? true : stored === 'true';
}

function loadShowUpdateDialogs(): boolean {
  const stored = safeLocalStorageGet(SHOW_UPDATE_DIALOGS_KEY);
  return stored === null ? true : stored === 'true';
}

function loadShowHomeWeatherFullTrip(): boolean {
  return safeLocalStorageGet(SHOW_HOME_WEATHER_FULL_TRIP_KEY) === 'true';
}

const MAX_TOAST_TIMEOUT_SECONDS = 15;

function loadToastTimeout(): number {
  const stored = safeLocalStorageGet(TOAST_TIMEOUT_KEY);

  if (stored !== null) {
    const parsed = parseInt(stored, 10);

    if (!isNaN(parsed) && parsed >= 2 && parsed <= MAX_TOAST_TIMEOUT_SECONDS) {
      return parsed;
    }
  }

  return DEFAULT_TOAST_TIMEOUT;
}

function loadGlassStyle(): GlassStyle {
  const stored = safeLocalStorageGet(GLASS_STYLE_KEY);

  if (stored === 'glass' || stored === 'frosted' || stored === 'opaque') {
    return stored;
  }

  return 'glass';
}

function loadPrimaryColor(): string {
  const stored = safeLocalStorageGet(PRIMARY_COLOR_KEY);

  if (stored && /^#[0-9a-fA-F]{6}$/.test(stored)) {
    return stored;
  }

  return DEFAULT_PRIMARY_COLOR;
}

function loadHideCompletedPacking(): boolean {
  return safeLocalStorageGet(HIDE_COMPLETED_PACKING_KEY) === 'true';
}

function loadHideCompletedTodos(): boolean {
  return safeLocalStorageGet(HIDE_COMPLETED_TODOS_KEY) === 'true';
}

function loadHideCompletedShopping(): boolean {
  return safeLocalStorageGet(HIDE_COMPLETED_SHOPPING_KEY) === 'true';
}

export function applyGlassStyle(style: GlassStyle) {
  if (typeof document === 'undefined') {
    return;
  }

  const { opacity, blur } = computeGlassCssValues(style);
  document.documentElement.style.setProperty('--glass-opacity', opacity.toFixed(2));
  document.documentElement.style.setProperty('--glass-blur', `${blur}px`);

  if (blur === 0) {
    document.documentElement.style.setProperty('--backdrop-blur-md', 'none');
  } else {
    document.documentElement.style.removeProperty('--backdrop-blur-md');
  }
}

export function applyPrimaryColor(colorHex: string) {
  if (typeof document === 'undefined') {
    return;
  }

  const isValid = /^#[0-9a-fA-F]{6}$/.test(colorHex);
  const effectiveColor = isValid ? colorHex : DEFAULT_PRIMARY_COLOR;
  const matchedPreset = isValid
    ? PRIMARY_COLOR_PRESETS.find((preset) => preset.hex.toLowerCase() === colorHex.toLowerCase())
    : undefined;

  if (matchedPreset?.accentId) {
    document.documentElement.style.removeProperty('--color-primary');
    document.documentElement.dataset.accent = matchedPreset.accentId;
  } else {
    delete document.documentElement.dataset.accent;

    // Wenn die Standard-Farbe verwendet wird, inline --color-primary entfernen, damit
    // die CSS-Klassen für Light- und Dark-Theme (--color-primary in style.css) greifen
    // und im Dark Mode die aufgehellte, kontrastreiche Brand-Farbe verwendet wird.
    if (isValid && colorHex.toLowerCase() !== DEFAULT_PRIMARY_COLOR.toLowerCase()) {
      document.documentElement.style.setProperty('--color-primary', colorHex);
    } else {
      document.documentElement.style.removeProperty('--color-primary');
    }
  }

  // <meta name="theme-color"> aktualisieren, damit auf Android in der PWA Status- und
  // Navigationsleiste die gewählte Akzentfarbe (z. B. Türkis) widerspiegeln (#668).
  const metaThemeColors = document.querySelectorAll('meta[name="theme-color"]');

  if (metaThemeColors.length > 0) {
    metaThemeColors.forEach((meta) => meta.setAttribute('content', effectiveColor));
  } else {
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    meta.setAttribute('content', effectiveColor);
    (document.head || document.documentElement).appendChild(meta);
  }
}

function loadDiaryFont(): DiaryFont {
  const stored = safeLocalStorageGet(DIARY_FONT_KEY);

  if (stored && DIARY_FONT_OPTIONS.some((option) => option.id === stored)) {
    return stored as DiaryFont;
  }

  return DEFAULT_DIARY_FONT;
}

export function applyDiaryFont(font: DiaryFont) {
  if (typeof document === 'undefined') {
    return;
  }

  const option = DIARY_FONT_OPTIONS.find((opt) => opt.id === font) ?? DIARY_FONT_OPTIONS[0];
  document.documentElement.style.setProperty('--font-diary', option.fontFamily);
}

export interface StoredAppSettings {
  theme?: ThemeMode;
  showActivityToasts?: boolean;
  showUpdateDialogs?: boolean;
  showHomeWeatherFullTrip?: boolean;
  toastTimeout?: number;
  glassStyle?: GlassStyle;
  primaryColor?: string;
  diaryFont?: DiaryFont;
  navPosition?: {
    desktop?: NavPosition;
    mobile?: NavPosition;
  };
  navConfig?: NavConfigEntry[];
  customMobileNav?: boolean;
  navConfigMobile?: NavConfigEntry[];
  dashboardConfig?: DashboardConfigEntry[];
  dashboardWeatherWidth?: DashboardWeatherWidth;
  dashboardWeatherVisible?: boolean;
  calendarSettings?: {
    weekStart?: WeekStart;
    dateFormat?: DateFormatOption;
  };
  homeCurrency?: HomeCurrency;
  hideCompletedPacking?: boolean;
  hideCompletedTodos?: boolean;
  hideCompletedShopping?: boolean;
}

// Persistierte App-Einstellungen am User-Datensatz (Issue #324).
// Lädt und speichert alle Individualisierungen (Theme, Farben, Rahmendicke, Glass, Nav, Dashboard, etc.)
// pro Account auf dem Server (/users/me/app-settings) & hält sie synchron.
export const useUiSettingsStore = defineStore('uiSettings', () => {
  const showActivityToasts = ref(loadShowActivityToasts());
  const showUpdateDialogs = ref(loadShowUpdateDialogs());
  const showHomeWeatherFullTrip = ref(loadShowHomeWeatherFullTrip());
  const toastTimeout = ref<number>(loadToastTimeout());

  const hideCompletedPacking = ref(loadHideCompletedPacking());
  const hideCompletedTodos = ref(loadHideCompletedTodos());
  const hideCompletedShopping = ref(loadHideCompletedShopping());

  const glassStyle = ref<GlassStyle>(loadGlassStyle());

  const primaryColor = ref<string>(loadPrimaryColor());
  const diaryFont = ref<DiaryFont>(loadDiaryFont());
  const loaded = ref(false);
  let isInternalSync = false;

  function apply() {
    applyGlassStyle(glassStyle.value);
    applyPrimaryColor(primaryColor.value);
    applyDiaryFont(diaryFont.value);
  }

  function init() {
    apply();
  }

  function persist() {
    if (isInternalSync) {
      return;
    }

    const themeStore = useThemeStore();
    const navPosStore = useNavPositionStore();
    const navCfgStore = useNavConfigStore();
    const dashCfgStore = useDashboardConfigStore();
    const calSettingsStore = useCalendarSettingsStore();
    const homeCurrStore = useHomeCurrencyStore();

    api
      .put('/users/me/app-settings', {
        settings: {
          theme: themeStore.mode,
          showActivityToasts: showActivityToasts.value,
          showUpdateDialogs: showUpdateDialogs.value,
          showHomeWeatherFullTrip: showHomeWeatherFullTrip.value,
          toastTimeout: toastTimeout.value,
          glassStyle: glassStyle.value,
          primaryColor: primaryColor.value,
          diaryFont: diaryFont.value,
          navPosition: {
            desktop: 'top',
            mobile: navPosStore.mobile,
          },
          navConfig: navCfgStore.entries,
          customMobileNav: navCfgStore.customMobile,
          navConfigMobile: navCfgStore.mobileEntries,
          dashboardConfig: dashCfgStore.entries,
          dashboardWeatherWidth: dashCfgStore.weatherWidth,
          dashboardWeatherVisible: dashCfgStore.weatherVisible,
          calendarSettings: {
            weekStart: calSettingsStore.weekStart,
            dateFormat: calSettingsStore.dateFormat,
          },
          homeCurrency: homeCurrStore.currency,
          hideCompletedPacking: hideCompletedPacking.value,
          hideCompletedTodos: hideCompletedTodos.value,
          hideCompletedShopping: hideCompletedShopping.value,
        } satisfies StoredAppSettings,
      })
      .catch(() => {});
  }

  function applyStoredDashboardSettings(
    stored: Partial<StoredAppSettings>,
    dashCfgStore: ReturnType<typeof useDashboardConfigStore>
  ) {
    if (Array.isArray(stored.dashboardConfig)) {
      dashCfgStore.entries = sanitizeDashboardEntries(stored.dashboardConfig);
    }

    if (stored.dashboardWeatherWidth !== undefined) {
      dashCfgStore.weatherWidth = sanitizeDashboardWeatherWidth(stored.dashboardWeatherWidth);
    }

    if (typeof stored.dashboardWeatherVisible === 'boolean') {
      dashCfgStore.weatherVisible = stored.dashboardWeatherVisible;
    }
  }

  async function load(force = false) {
    if (loaded.value && !force) {
      return;
    }

    try {
      const stored = await api.get<Partial<StoredAppSettings>>('/users/me/app-settings');
      isInternalSync = true;

      const themeStore = useThemeStore();
      const navPosStore = useNavPositionStore();
      const navCfgStore = useNavConfigStore();
      const dashCfgStore = useDashboardConfigStore();
      const calSettingsStore = useCalendarSettingsStore();
      const homeCurrStore = useHomeCurrencyStore();

      if (stored.theme && THEME_MODE_OPTIONS.some((option) => option.value === stored.theme)) {
        themeStore.mode = stored.theme;
      }

      if (typeof stored.showActivityToasts === 'boolean') {
        showActivityToasts.value = stored.showActivityToasts;
      }

      if (typeof stored.showUpdateDialogs === 'boolean') {
        showUpdateDialogs.value = stored.showUpdateDialogs;
      }

      if (typeof stored.showHomeWeatherFullTrip === 'boolean') {
        showHomeWeatherFullTrip.value = stored.showHomeWeatherFullTrip;
      }

      if (
        typeof stored.toastTimeout === 'number' &&
        stored.toastTimeout >= 2 &&
        stored.toastTimeout <= MAX_TOAST_TIMEOUT_SECONDS
      ) {
        toastTimeout.value = stored.toastTimeout;
      }

      if (
        stored.glassStyle === 'glass' ||
        stored.glassStyle === 'frosted' ||
        stored.glassStyle === 'opaque'
      ) {
        glassStyle.value = stored.glassStyle;
      } else if (stored.glassStyle !== undefined) {
        glassStyle.value = 'glass';
      }

      if (stored.primaryColor && /^#[0-9a-fA-F]{6}$/.test(stored.primaryColor)) {
        primaryColor.value = stored.primaryColor;
      }

      if (stored.diaryFont && DIARY_FONT_OPTIONS.some((option) => option.id === stored.diaryFont)) {
        diaryFont.value = stored.diaryFont;
      }

      if (stored.navPosition) {
        // Desktop ist immer fest 'top' im Header gedockt. Nur mobile Position wird ggf. übernommen.
        if (stored.navPosition.mobile === 'top' || stored.navPosition.mobile === 'bottom') {
          navPosStore.mobile = stored.navPosition.mobile;
        }
      }

      if (Array.isArray(stored.navConfig)) {
        navCfgStore.entries = sanitizeNavEntries(stored.navConfig, 'desktop');
      }

      if (typeof stored.customMobileNav === 'boolean') {
        navCfgStore.customMobile = stored.customMobileNav;
      }

      if (Array.isArray(stored.navConfigMobile)) {
        navCfgStore.mobileEntries = sanitizeNavEntries(stored.navConfigMobile, 'mobile');
      }

      applyStoredDashboardSettings(stored, dashCfgStore);

      if (stored.calendarSettings) {
        if (
          stored.calendarSettings.weekStart &&
          WEEK_START_OPTIONS.some((option) => option.value === stored.calendarSettings?.weekStart)
        ) {
          calSettingsStore.weekStart = stored.calendarSettings.weekStart;
        }

        if (
          stored.calendarSettings.dateFormat &&
          DATE_FORMAT_OPTIONS.some((option) => option.value === stored.calendarSettings?.dateFormat)
        ) {
          calSettingsStore.dateFormat = stored.calendarSettings.dateFormat;
        }
      }

      if (
        stored.homeCurrency &&
        HOME_CURRENCY_OPTIONS.some((option) => option.value === stored.homeCurrency)
      ) {
        homeCurrStore.currency = stored.homeCurrency;
      }

      if (typeof stored.hideCompletedPacking === 'boolean') {
        hideCompletedPacking.value = stored.hideCompletedPacking;
      }

      if (typeof stored.hideCompletedTodos === 'boolean') {
        hideCompletedTodos.value = stored.hideCompletedTodos;
      }

      if (typeof stored.hideCompletedShopping === 'boolean') {
        hideCompletedShopping.value = stored.hideCompletedShopping;
      }

      apply();
    } catch {
      // Offline/Netzwerkfehler: Lokale Werte behalten
    } finally {
      isInternalSync = false;
      loaded.value = true;
    }
  }

  function clearOnLogout() {
    loaded.value = false;
    // reset/reload when next user logs in
  }

  watch(showActivityToasts, (v) => {
    safeLocalStorageSet(SHOW_ACTIVITY_TOASTS_KEY, String(v));
    persist();
  });
  watch(showUpdateDialogs, (v) => {
    safeLocalStorageSet(SHOW_UPDATE_DIALOGS_KEY, String(v));
    persist();
  });
  watch(showHomeWeatherFullTrip, (v) => {
    safeLocalStorageSet(SHOW_HOME_WEATHER_FULL_TRIP_KEY, String(v));
    persist();
  });
  watch(toastTimeout, (v) => {
    safeLocalStorageSet(TOAST_TIMEOUT_KEY, String(v));
    persist();
  });
  watch(hideCompletedPacking, (v) => {
    safeLocalStorageSet(HIDE_COMPLETED_PACKING_KEY, String(v));
    persist();
  });
  watch(hideCompletedTodos, (v) => {
    safeLocalStorageSet(HIDE_COMPLETED_TODOS_KEY, String(v));
    persist();
  });
  watch(hideCompletedShopping, (v) => {
    safeLocalStorageSet(HIDE_COMPLETED_SHOPPING_KEY, String(v));
    persist();
  });

  watch(glassStyle, (v) => {
    safeLocalStorageSet(GLASS_STYLE_KEY, v);
    apply();
    persist();
  });

  watch(primaryColor, (v) => {
    safeLocalStorageSet(PRIMARY_COLOR_KEY, v);
    apply();
    persist();
  });
  watch(diaryFont, (v) => {
    safeLocalStorageSet(DIARY_FONT_KEY, v);
    apply();
    persist();
  });

  // Attach watchers to external stores so changes persist automatically
  const themeStore = useThemeStore();
  const navPosStore = useNavPositionStore();
  const navCfgStore = useNavConfigStore();
  const dashCfgStore = useDashboardConfigStore();
  const calSettingsStore = useCalendarSettingsStore();
  const homeCurrStore = useHomeCurrencyStore();

  watch(
    () => themeStore.mode,
    () => persist()
  );
  watch(
    () => navPosStore.desktop,
    () => persist()
  );
  watch(
    () => navPosStore.mobile,
    () => persist()
  );
  watch(
    () => navCfgStore.entries,
    () => persist(),
    { deep: true }
  );
  watch(
    () => navCfgStore.customMobile,
    () => persist()
  );
  watch(
    () => navCfgStore.mobileEntries,
    () => persist(),
    { deep: true }
  );
  watch(
    () => dashCfgStore.entries,
    () => persist(),
    { deep: true }
  );
  watch(
    () => dashCfgStore.weatherWidth,
    () => persist()
  );
  watch(
    () => dashCfgStore.weatherVisible,
    () => persist()
  );
  watch(
    () => calSettingsStore.weekStart,
    () => persist()
  );
  watch(
    () => calSettingsStore.dateFormat,
    () => persist()
  );
  watch(
    () => homeCurrStore.currency,
    () => persist()
  );

  return {
    showActivityToasts,
    showUpdateDialogs,
    showHomeWeatherFullTrip,
    toastTimeout,
    hideCompletedPacking,
    hideCompletedTodos,
    hideCompletedShopping,
    glassStyle,
    primaryColor,
    diaryFont,
    loaded,
    load,
    clearOnLogout,
    init,
    apply,
  };
});
