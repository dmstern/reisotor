<script setup lang="ts">
import Card from '../primitives/Card.vue';
import Button from '../primitives/Button.vue';
import CheckboxCard from '../primitives/CheckboxCard.vue';
import Accordion from '../primitives/Accordion.vue';
import ThemeModeSelect from '../ThemeModeSelect.vue';
import AccentColorSettings from '../AccentColorSettings.vue';
import GlassSettings from '../GlassSettings.vue';
import IconStyleSettings from '../IconStyleSettings.vue';
import DiaryFontSettings from '../DiaryFontSettings.vue';
import AppIcon from '../AppIcon.vue';
import SettingsCardHeader from './SettingsCardHeader.vue';
import ReorderableConfigList from './ReorderableConfigList.vue';
import SegmentedToggle from '../SegmentedToggle.vue';
import { IconPuzzle } from '@tabler/icons-vue';
import type { IconDef } from '../../utils/icon';
import { useNavConfigStore } from '../../stores/navConfig';
import {
  useDashboardConfigStore,
  DASHBOARD_WEATHER_WIDTH_OPTIONS,
  type DashboardWeatherWidth,
} from '../../stores/dashboardConfig';
import { useAppSettingsReset } from '../../composables/useAppSettingsReset';
import { ACTION_ICONS } from '../../utils/actionIcons';

const DASHBOARD_TILES_ICON: IconDef = { id: 'puzzle', emoji: '🧩', outline: IconPuzzle };

const navConfig = useNavConfigStore();
const dashboardConfig = useDashboardConfigStore();

const {
  navLinkLabel,
  navLinkIcon,
  dashboardTileLabel,
  dashboardTileIcon,
  isThemeDefault,
  resetTheme,
  isNavDefault,
  resetNav,
  isDashboardDefault,
  resetDashboard,
  isAllAppDefault,
  resetAllAppSettings,
} = useAppSettingsReset();
</script>

<template>
  <div class="app-tab">
    <Card>
      <SettingsCardHeader
        title="Darstellung"
        show-reset
        :is-default="isThemeDefault"
        :reset-title="
          isThemeDefault ? 'Bereits auf Standard-Darstellung' : 'Auf Standard zurücksetzen'
        "
        @reset="resetTheme"
      />
      <p class="hint">
        Wähle zwischen hellem, dunklem oder an das Betriebssystem angepasstem Farbschema.
      </p>
      <ThemeModeSelect variant="block" />
    </Card>

    <AccentColorSettings />

    <GlassSettings />

    <IconStyleSettings />

    <DiaryFontSettings />

    <Card>
      <SettingsCardHeader
        title="Navigation"
        show-reset
        :is-default="isNavDefault"
        :reset-title="
          isNavDefault ? 'Bereits auf Standard-Navigation' : 'Auf Standard zurücksetzen'
        "
        @reset="resetNav"
      />

      <p class="hint">
        Reihenfolge und Sichtbarkeit der übrigen Einträge ("Übersicht" bleibt immer an erster
        Stelle).
      </p>
      <ReorderableConfigList
        :items="navConfig.entries"
        :label-for="navLinkLabel"
        :icon-for="navLinkIcon"
        id-prefix="nav-visible-"
        list-class="nav-config-list"
        row-class="nav-config-row"
        :checkbox-aria-label-for="(key) => `${navLinkLabel(key)} in der Navigation anzeigen`"
        @reorder="({ fromIndex, toIndex }) => navConfig.moveTo(fromIndex, toIndex, 'desktop')"
        @toggle-visible="({ key, visible }) => navConfig.setVisible(key, visible, 'desktop')"
      />

      <div class="mobile-nav-panel" :class="{ 'is-expanded': navConfig.customMobile }">
        <div class="mobile-nav-panel__header">
          <CheckboxCard
            id="nav-custom-mobile-toggle"
            class="mobile-nav-panel__toggle"
            :model-value="navConfig.customMobile"
            label="Mobile Navigation separat anpassen"
            description="Reihenfolge und Sichtbarkeit der Menüpunkte für Smartphones und schmale Bildschirme unabhängig von Desktop festlegen."
            :icon="ACTION_ICONS.deviceMobile"
            variant="row"
            @update:model-value="navConfig.setCustomMobile"
          />
        </div>

        <Accordion :expanded="navConfig.customMobile">
          <div class="mobile-nav-config-section">
            <p class="hint mobile-nav-hint">
              Reihenfolge und Sichtbarkeit auf Mobilgeräten ("Übersicht" bleibt immer an erster
              Stelle):
            </p>
            <ReorderableConfigList
              :items="navConfig.mobileEntries"
              :label-for="navLinkLabel"
              :icon-for="navLinkIcon"
              id-prefix="nav-mobile-visible-"
              list-class="mobile-nav-config-list"
              row-class="mobile-nav-config-row"
              :checkbox-aria-label-for="
                (key) => `${navLinkLabel(key)} in der mobilen Navigation anzeigen`
              "
              @reorder="({ fromIndex, toIndex }) => navConfig.moveTo(fromIndex, toIndex, 'mobile')"
              @toggle-visible="({ key, visible }) => navConfig.setVisible(key, visible, 'mobile')"
            />
          </div>
        </Accordion>
      </div>
    </Card>

    <Card>
      <SettingsCardHeader
        title="Dashboard-Kacheln"
        :icon="DASHBOARD_TILES_ICON"
        show-reset
        :is-default="isDashboardDefault"
        :reset-title="
          isDashboardDefault
            ? 'Bereits auf Standard-Dashboard-Kacheln'
            : 'Auf Standard zurücksetzen'
        "
        @reset="resetDashboard"
      />
      <p class="hint">
        Reihenfolge und Sichtbarkeit der Dashboard-Kacheln. Tipp: Direkt auf dem Dashboard kannst du
        Kacheln und Wetter-Widget über „Anpassen“ oder langes Drücken per Drag &amp; Drop sortieren
        und ein- oder ausblenden.
      </p>
      <div class="dashboard-weather-config">
        <CheckboxCard
          id="dashboard-weather-visible"
          class="dashboard-weather-config__toggle"
          :model-value="dashboardConfig.weatherVisible"
          label="Wetter-Widget anzeigen"
          description="Oben links im Dashboard-Raster verankert."
          :icon="ACTION_ICONS.sun"
          variant="row"
          @update:model-value="(val) => dashboardConfig.setWeatherVisible(Boolean(val))"
        />
        <div class="dashboard-weather-config__width">
          <span class="dashboard-weather-config__label">Breite auf großen Bildschirmen</span>
          <SegmentedToggle
            size="sm"
            auto-width
            :model-value="dashboardConfig.weatherWidth"
            :options="[...DASHBOARD_WEATHER_WIDTH_OPTIONS]"
            :disabled="!dashboardConfig.weatherVisible"
            @update:model-value="
              (val) => dashboardConfig.setWeatherWidth(val as DashboardWeatherWidth)
            "
          />
        </div>
      </div>
      <ReorderableConfigList
        :items="dashboardConfig.entries"
        :label-for="dashboardTileLabel"
        :icon-for="dashboardTileIcon"
        id-prefix="dashboard-tile-visible-"
        list-class="dashboard-config-list"
        row-class="dashboard-config-row"
        :checkbox-aria-label-for="(key) => `${dashboardTileLabel(key)} auf dem Dashboard anzeigen`"
        @reorder="({ fromIndex, toIndex }) => dashboardConfig.moveTo(fromIndex, toIndex)"
        @toggle-visible="({ key, visible }) => dashboardConfig.setVisible(key, visible)"
      />
    </Card>

    <Card class="factory-reset-card">
      <div class="factory-reset-inner">
        <div class="factory-reset-info">
          <div class="factory-reset-title-row">
            <AppIcon :icon="ACTION_ICONS.restore" :size="20" group="actions" />
            <h2>Werkseinstellungen</h2>
          </div>
          <p class="hint factory-reset-hint">
            Setzt alle persönlichen App-Einstellungen (Darstellung, Farben, Glas-Effekt, Icons,
            Schriftart, Navigation und Dashboard-Kacheln) auf die Standardwerte zurück.
          </p>
        </div>
        <div class="factory-reset-action">
          <Button
            variant="secondary"
            size="md"
            :icon="ACTION_ICONS.restore"
            :disabled="isAllAppDefault"
            :title="
              isAllAppDefault
                ? 'Bereits alle App-Einstellungen auf Standardwerten'
                : 'Alle App-Einstellungen auf Werkseinstellungen zurücksetzen'
            "
            class="factory-reset-btn"
            @click="resetAllAppSettings"
          >
            <span class="factory-reset-btn-label">Auf Werkseinstellungen zurücksetzen</span>
          </Button>
        </div>
      </div>
    </Card>
  </div>
</template>

<style lang="scss" scoped>
.app-tab {
  display: flex;
  flex-direction: column;
  gap: var(--space-xl);
}

.mobile-nav-panel {
  margin-top: var(--space-xl);
  @include surface-sunken-box;
  --mobile-nav-panel-inner-radius: calc(
    max(var(--concentric-child-radius, var(--radius-sm)), var(--radius-sm)) *
      var(--squircle-factor, 1) - 1px
  );
  transition:
    border-color 0.2s ease,
    background-color 0.2s ease;
}

.mobile-nav-panel.is-expanded {
  border-color: color-mix(in srgb, var(--color-primary) 45%, var(--color-border-divider));
}

.mobile-nav-panel__header {
  border-radius: var(--mobile-nav-panel-inner-radius);
  corner-shape: squircle;
  transition: background-color 0.2s ease;
}

.mobile-nav-panel__header > .mobile-nav-panel__toggle {
  padding: var(--space-md) var(--space-lg);
  margin: 0;
  border-radius: inherit;
  corner-shape: squircle;
}

.mobile-nav-panel.is-expanded .mobile-nav-panel__header {
  border-bottom-left-radius: 0;
  border-bottom-right-radius: 0;
  background: color-mix(in srgb, var(--color-primary-tint) 38%, transparent);
  @include divider-engraved('bottom');
}

.mobile-nav-config-section {
  padding: var(--space-lg);
}

.mobile-nav-hint {
  margin-top: 0;
  margin-bottom: var(--space-md);
}

.dashboard-weather-config {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  margin-bottom: var(--space-lg);
  @include surface-sunken-box;
  padding: var(--space-md) var(--space-lg);
}

.dashboard-weather-config__toggle {
  margin: 0;
  padding: 0;
}

.dashboard-weather-config__width {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-sm);
  padding-top: var(--space-md);
  @include divider-engraved('top');
}

.dashboard-weather-config__label {
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
  font-weight: 500;
}

.factory-reset-card {
  margin-top: var(--space-sm);
}

.factory-reset-inner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-xl);
}

.factory-reset-info {
  flex: 1 1 320px;
}

.factory-reset-title-row {
  display: flex;
  align-items: center;
  gap: var(--space-sm);
  margin-bottom: var(--space-sm);
}

.factory-reset-title-row h2 {
  margin: 0;
  min-width: 0;
  word-break: break-word;
}

.factory-reset-hint {
  margin: 0;
}

.factory-reset-action {
  flex-shrink: 0;
}

@include container-app-main-down('tablet-sm') {
  .factory-reset-inner {
    flex-direction: column;
    align-items: stretch;
    gap: var(--space-lg);
  }

  .factory-reset-action {
    width: 100%;
  }

  .factory-reset-action :deep(.btn),
  .factory-reset-btn {
    width: 100%;
    justify-content: center;
  }
}
</style>
