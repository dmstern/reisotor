<script setup lang="ts">
import { imageDisplayUrl } from '../../utils/imageDisplayUrl';
import { computed } from 'vue';
import type { Trip } from '../../api/types';
import type { DepartureCountdown, VacationPhase } from '../../utils/departureCountdown';
import { formatTripDateRange } from '../../utils/dateFormat';
import { ACTION_ICONS } from '../../utils/actionIcons';
import { FORM_FIELD_ICONS } from '../../utils/formFieldIcons';
import { isTripAdmin } from '../../utils/tripRoles';
import AppIcon from '../AppIcon.vue';
import Badge from '../primitives/Badge.vue';
import Button from '../primitives/Button.vue';

const props = defineProps<{
  trip?: Trip | null;
  departureCountdown?: DepartureCountdown | null;
  vacationPhase?: VacationPhase | null;
  isTripOver?: boolean;
  isGuestView?: boolean;
  isGuestPreview?: boolean;
  leaving?: boolean;
  customizing?: boolean;
}>();

defineEmits<{
  (e: 'edit'): void;
  (e: 'share'): void;
  (e: 'members'): void;
  (e: 'leave'): void;
  (e: 'customize'): void;
}>();

const canAdmin = computed(() => !props.isGuestView && isTripAdmin(props.trip));

const heroStyle = computed(() => {
  if (!props.trip?.image_url) {
    return {};
  }

  return {
    backgroundImage: [
      'linear-gradient(95deg, rgba(0, 0, 0, 0.56) 0%, rgba(0, 0, 0, 0.42) 55%, rgba(0, 0, 0, 0.18) 100%)',
      'linear-gradient(180deg, rgba(0, 0, 0, 0.28) 0%, rgba(0, 0, 0, 0.12) 55%, rgba(0, 0, 0, 0.32) 100%)',
      `url(${imageDisplayUrl(props.trip.image_url)})`,
    ].join(', '),
  };
});
</script>

<template>
  <header class="hero card" :style="heroStyle" :class="{ 'has-image': trip?.image_url }">
    <div class="hero-header">
      <div class="hero-title-group">
        <h1>{{ trip?.name || 'Euer Urlaub' }}</h1>
        <Badge v-if="isGuestView" variant="default" size="sm" class="guest-role-badge">
          Gast · kann zuschauen
        </Badge>
      </div>
      <div class="banner-actions">
        <Button
          v-if="!isGuestView && trip"
          variant="overlay"
          size="md"
          :icon="customizing ? ACTION_ICONS.check : ACTION_ICONS.filterSettings"
          :active="customizing"
          class="banner-action-btn"
          :title="customizing ? 'Anpassen beenden' : 'Dashboard anpassen'"
          :aria-label="customizing ? 'Anpassen beenden' : 'Dashboard anpassen'"
          @click="$emit('customize')"
        >
          <span class="banner-action-label">{{ customizing ? 'Fertig' : 'Anpassen' }}</span>
        </Button>
        <template v-if="isGuestView && trip">
          <Button
            variant="overlay"
            size="md"
            :icon="ACTION_ICONS.logout"
            class="banner-action-btn"
            :loading="leaving"
            :disabled="leaving || isGuestPreview"
            :title="isGuestPreview ? 'In der Gast-Vorschau deaktiviert' : 'Diesen Urlaub verlassen'"
            aria-label="Urlaub verlassen"
            @click="$emit('leave')"
          >
            <span class="banner-action-label">Urlaub verlassen</span>
          </Button>
        </template>
        <template v-else-if="canAdmin">
          <Button
            variant="overlay"
            size="md"
            :icon="ACTION_ICONS.share"
            class="banner-action-btn"
            title="Urlaub teilen"
            aria-label="Urlaub teilen"
            @click="$emit('share')"
          >
            <span class="banner-action-label">Teilen</span>
          </Button>
          <Button
            variant="overlay"
            size="md"
            :icon="ACTION_ICONS.edit"
            class="banner-action-btn"
            title="Urlaub bearbeiten"
            aria-label="Urlaub bearbeiten"
            @click="$emit('edit')"
          >
            <span class="banner-action-label">Bearbeiten</span>
          </Button>
        </template>
        <Button
          v-else-if="trip"
          variant="overlay"
          size="md"
          :icon="ACTION_ICONS.shared"
          class="banner-action-btn"
          title="Mitglieder anzeigen"
          aria-label="Mitglieder anzeigen"
          @click="$emit('members')"
        >
          <span class="banner-action-label">Mitglieder</span>
        </Button>
      </div>
    </div>
    <div class="hero-details">
      <p v-if="trip?.destination" class="hero-location">
        <AppIcon :icon="FORM_FIELD_ICONS.location" :size="14" group="formFields" />
        {{ trip.destination }}
      </p>
      <p v-if="trip">{{ formatTripDateRange(trip.start_date, trip.end_date) }}</p>
      <p v-if="departureCountdown?.phase === 'days'" class="countdown">
        Noch
        <span class="nobr"
          >{{ departureCountdown.days }}&nbsp;{{
            departureCountdown.days === 1 ? 'Tag' : 'Tage'
          }}</span
        >
        bis zur Abreise 🎒
      </p>
      <p v-else-if="departureCountdown?.phase === 'hours'" class="countdown">
        Noch
        <span class="nobr"
          >{{ departureCountdown.hours }}&nbsp;{{
            departureCountdown.hours === 1 ? 'Stunde' : 'Stunden'
          }}</span
        >
        bis zur Abreise 🎒
      </p>
      <p v-else-if="vacationPhase?.phase === 'arrived'" class="countdown">
        Der Urlaub hat begonnen! 🌴
      </p>
      <p v-else-if="vacationPhase?.phase === 'ongoing'" class="countdown">
        Genießt euren Urlaub! Noch
        <span class="nobr"
          >{{ vacationPhase.daysLeft }}&nbsp;{{
            vacationPhase.daysLeft === 1 ? 'Tag' : 'Tage'
          }}</span
        >
        🏖️
      </p>
      <p v-else-if="vacationPhase?.phase === 'lastDay'" class="countdown">Letzter Urlaubstag 🌅</p>
      <p v-else-if="isTripOver" class="countdown">Der Urlaub ist vorbei 👋</p>
    </div>
  </header>
</template>

<style lang="scss" scoped>
.hero {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  margin-bottom: var(--space-xl);
  background: linear-gradient(135deg, var(--color-primary-tint), var(--color-surface));
  background-size: cover;
  background-position: center;
}

.hero p {
  margin: 0;
}

.hero-location {
  display: flex;
  align-items: center;
  gap: var(--space-1-5);
}

.hero-details {
  display: flex;
  flex-direction: column;
  gap: var(--space-xs);
  min-width: 0;
}

.hero.has-image {
  color: #fff;
}

.hero.has-image h1,
.hero.has-image p,
.hero.has-image .countdown {
  /* Die globale p { color: var(--color-text-muted) }-Regel (style.css) setzt die Farbe direkt auf
     jedes <p> selbst – ein per Vererbung von .hero.has-image kommendes color:#fff greift dadurch
     NICHT (eine eigene Deklaration am Element schlägt Vererbung immer, unabhängig von der
     Spezifität des Vorfahren). Ort- und Datumszeile (reine <p> ohne eigene Klasse) waren deshalb
     bei hinterlegtem Bild weiterhin kontrastarm grau statt weiß. */
  color: #fff;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.65);
}

.hero.has-image p :deep(svg) {
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.65));
}

.hero-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-sm);
  margin-bottom: var(--space-sm);
}

.hero-title-group {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  min-width: 0;
  flex: 1 1 auto;
}

.hero-header h1 {
  margin: 0;
  min-width: 0;
  overflow-wrap: break-word;
  word-break: break-word;
  color: var(--color-primary-dark);
}

.guest-role-badge {
  flex-shrink: 0;
}

.banner-actions {
  display: flex;
  gap: var(--space-sm);
  flex-shrink: 0;
  align-items: flex-start;
}

.banner-action-btn {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex-shrink: 0;
}

.banner-action-label {
  display: inline;
}

@include container-app-main-down('desktop-sm') {
  .banner-action-label {
    display: none;
  }

  .banner-action-btn {
    padding: 0;
    gap: 0;
    width: var(--control-height-md, 46px);
    height: var(--control-height-md, 46px);
    min-width: var(--control-height-md, 46px);
    min-height: var(--control-height-md, 46px);
  }
}

@include container-app-main-down('mobile') {
  .hero {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--space-sm);
  }

  .hero-header {
    display: contents;
  }

  .hero-title-group {
    grid-column: 1;
    grid-row: 1;
  }

  .hero-details {
    grid-column: 1;
    grid-row: 2;
  }

  .banner-actions {
    grid-column: 2;
    grid-row: 1 / span 2;
    align-self: start;
    flex-direction: column-reverse;
    align-items: flex-end;
  }
}

.hero .countdown {
  margin-top: var(--space-sm);
  color: var(--color-accent);
  font-weight: 600;
}
</style>
