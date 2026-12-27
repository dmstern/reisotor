<script setup lang="ts">
import { computed } from 'vue';
import type { Spot } from '../api/types';
import { parseContact } from '../utils/contact';
import { formatDate as formatDateShared } from '../utils/dateFormat';
import { ACTION_ICONS } from '../utils/actionIcons';
import { linkLabel } from '../utils/linkLabel';
import { travelTypeIconDef } from '../utils/travelTypeIcon';
import { formatTravelDuration } from '../utils/travelDuration';
import { formatEuroAmount } from '../utils/tourCosts';
import {
  formatSpotDistance,
  type SpotAccommodationDistanceInfo,
} from '../utils/spotAccommodationDistance';
import AppIcon from './AppIcon.vue';
import DetailRow from './primitives/DetailRow.vue';
import CopyButton from './primitives/CopyButton.vue';
import RichTextDisplay from './RichTextDisplay.vue';
import EntityRemindersControl from './EntityRemindersControl.vue';

const props = withDefaults(
  defineProps<{
    spot: Spot;
    isAccommodation: boolean;
    payerLabel?: string | null;
    hasMultipleMembers?: boolean;
    accommodationDistance?: SpotAccommodationDistanceInfo | null;
    hideSensitiveFields?: boolean;
    highlightedFields?: string[];
  }>(),
  {
    payerLabel: null,
    hasMultipleMembers: false,
    accommodationDistance: null,
    hideSensitiveFields: false,
    highlightedFields: () => [],
  }
);

function isFieldHighlighted(field: string): boolean {
  return props.highlightedFields.includes(field);
}

const hasSpotAmount = computed(
  () => !props.hideSensitiveFields && props.spot.amount != null && props.spot.amount > 0
);

const hasDetails = computed(
  () =>
    props.isAccommodation ||
    hasSpotAmount.value ||
    !!props.spot.address ||
    !!props.spot.link ||
    !!props.accommodationDistance
);

const showAccommodationReminders = computed(
  () =>
    props.isAccommodation && !!props.spot.start_date && props.spot.id > 0 && props.spot.trip_id > 0
);

function formatAccommodationDate(dateStr: string | null) {
  if (!dateStr) {
    return null;
  }

  return formatDateShared(dateStr);
}

const periodText = computed(() => {
  const start = formatAccommodationDate(props.spot.start_date);
  const end = formatAccommodationDate(props.spot.end_date);

  if (start && end) {
    return `${start} – ${end}`;
  }

  return start || end || '';
});

const checkinCheckoutText = computed(() => {
  if (props.spot.checkin && props.spot.checkout) {
    return `${props.spot.checkin} · ${props.spot.checkout}`;
  }

  return props.spot.checkin || props.spot.checkout || '';
});

/**
 * Zerlegt eine einzeilige Adresse an Kommas in zusammenhängende Segmente
 * (z. B. ["Av. 24 de Julho 49,", "1200-479 Lisboa"]), damit PLZ + Ort
 * nicht vor dem Komma an der Straße kleben bleiben und erst in sich umbrechen,
 * wenn ein einzelnes Segment breiter als die gesamte Spalte ist.
 */
const addressChunks = computed(() => {
  const raw = props.spot.address?.trim();

  if (!raw) {
    return [];
  }

  return raw
    .split(/,\s*/)
    .filter(Boolean)
    .map((part, index, list) => (index < list.length - 1 ? `${part},` : part));
});
</script>

<template>
  <div v-if="hasDetails" class="spot-details-wrap">
    <dl class="spot-details-list">
      <DetailRow
        v-if="isAccommodation && (spot.start_date || spot.end_date)"
        label="Zeitraum"
        icon="period"
        :class="{ 'detail-field-highlight': isFieldHighlighted('period') }"
      >
        <span class="detail-chunk">
          {{ formatAccommodationDate(spot.start_date) || '?' }} –
          {{ formatAccommodationDate(spot.end_date) || '?' }}
        </span>
        <template v-if="showAccommodationReminders || periodText" #actions>
          <EntityRemindersControl
            v-if="showAccommodationReminders"
            size="sm"
            align="right"
            :trip-id="spot.trip_id"
            domain="spots"
            :entity-id="spot.id"
            :has-time="!!spot.checkin"
            :has-date="!!spot.start_date"
          />
          <CopyButton
            v-if="periodText"
            size="lg"
            :text="periodText"
            label="Zeitraum kopieren"
            toast-message="Zeitraum in die Zwischenablage kopiert."
          />
        </template>
      </DetailRow>
      <DetailRow
        v-if="spot.address"
        label="Adresse"
        icon="location"
        :class="{ 'detail-field-highlight': isFieldHighlighted('address') }"
      >
        <template v-for="(chunk, idx) in addressChunks" :key="idx">
          <span class="detail-chunk">{{ chunk }}</span>{{
            idx < addressChunks.length - 1 ? ' ' : ''
          }}
        </template>
        <template #actions>
          <CopyButton
            size="lg"
            :text="spot.address"
            label="Adresse kopieren"
            toast-message="Adresse in die Zwischenablage kopiert."
          />
        </template>
      </DetailRow>
      <template v-if="isAccommodation">
        <DetailRow
          v-if="spot.checkin || spot.checkout"
          label="Check-in/-out"
          icon="time"
          :class="{ 'detail-field-highlight': isFieldHighlighted('checkin_checkout') }"
        >
          <span class="detail-chunk">{{ spot.checkin || '–' }} · {{ spot.checkout || '–' }}</span>
          <template v-if="checkinCheckoutText" #actions>
            <CopyButton
              size="lg"
              :text="checkinCheckoutText"
              label="Check-in/-out kopieren"
              toast-message="Check-in/-out in die Zwischenablage kopiert."
            />
          </template>
        </DetailRow>
        <DetailRow
          v-if="!hideSensitiveFields && spot.contact && parseContact(spot.contact).kind === 'phone'"
          label="Kontakt"
          icon="contact"
          :class="{ 'detail-field-highlight': isFieldHighlighted('contact') }"
        >
          <a :href="parseContact(spot.contact).href" @click.stop>{{ spot.contact }}</a>
          <template #actions>
            <CopyButton
              size="lg"
              :text="spot.contact"
              label="Telefonnummer kopieren"
              toast-message="Telefonnummer in die Zwischenablage kopiert."
            />
          </template>
        </DetailRow>
        <DetailRow
          v-else-if="
            !hideSensitiveFields && spot.contact && parseContact(spot.contact).kind === 'email'
          "
          label="Kontakt"
          icon="email"
          :class="{ 'detail-field-highlight': isFieldHighlighted('contact') }"
        >
          <a :href="parseContact(spot.contact).href" @click.stop>{{ spot.contact }}</a>
          <template #actions>
            <CopyButton
              size="lg"
              :text="spot.contact"
              label="E-Mail-Adresse kopieren"
              toast-message="E-Mail-Adresse in die Zwischenablage kopiert."
            />
          </template>
        </DetailRow>
        <DetailRow
          v-else-if="!hideSensitiveFields && spot.contact"
          label="Kontakt"
          icon="contact"
          :class="{ 'detail-field-highlight': isFieldHighlighted('contact') }"
        >
          <RichTextDisplay class="contact-text" :content="spot.contact" />
          <template #actions>
            <CopyButton
              size="lg"
              :text="spot.contact"
              label="Kontakt kopieren"
              toast-message="Kontakt in die Zwischenablage kopiert."
            />
          </template>
        </DetailRow>
      </template>
      <DetailRow
        v-if="hasSpotAmount"
        label="Kosten"
        icon="amount"
        :class="{ 'detail-field-highlight': isFieldHighlighted('costs') }"
      >
        <span class="nobr">{{ formatEuroAmount(spot.amount!) }}</span>
        <span
          v-if="hasMultipleMembers !== false && spot.paid_by_user_id && payerLabel"
          class="detail-chunk"
        >
          · bezahlt von {{ payerLabel }}</span
        >
        <span
          v-else-if="!isAccommodation && hasMultipleMembers === false && spot.paid_by_user_id"
          class="detail-chunk"
        >
          · bezahlt</span
        >
        <template #actions>
          <CopyButton
            size="lg"
            :text="formatEuroAmount(spot.amount!).replace('\u00A0', ' ')"
            label="Kosten kopieren"
            toast-message="Kosten in die Zwischenablage kopiert."
          />
        </template>
      </DetailRow>
      <DetailRow
        v-if="spot.link"
        :label="isAccommodation ? 'Buchung' : 'Website'"
        icon="link"
        :class="{ 'detail-field-highlight': isFieldHighlighted('link') }"
      >
        <a
          :href="spot.link"
          target="_blank"
          rel="noopener noreferrer"
          class="spot-external-link"
          @click.stop
        >
          <span>{{ linkLabel(spot.link) }}</span>
          <AppIcon :icon="ACTION_ICONS.externalLink" :size="12" group="actions" />
        </a>
        <template #actions>
          <CopyButton
            size="lg"
            :text="spot.link"
            :label="isAccommodation ? 'Buchungs-Link kopieren' : 'Link kopieren'"
            :toast-message="
              isAccommodation
                ? 'Buchungs-Link in die Zwischenablage kopiert.'
                : 'Link in die Zwischenablage kopiert.'
            "
          />
        </template>
      </DetailRow>
      <DetailRow
        v-if="!isAccommodation && accommodationDistance"
        label="Entfernung"
        :icon="ACTION_ICONS.distance"
        icon-group="actions"
        :class="{ 'detail-field-highlight': isFieldHighlighted('location') }"
      >
        <span class="detail-chunk">
          {{
            formatSpotDistance(
              accommodationDistance.distanceMeters,
              accommodationDistance.isFallback
            )
          }}
        </span>
        <span v-if="accommodationDistance.durationSeconds != null" class="detail-chunk">
          ·
          <AppIcon
            :icon="
              travelTypeIconDef(
                accommodationDistance.profile === 'foot-walking' ? 'zu Fuß' : 'Auto'
              )
            "
            :size="13"
            group="actions"
            force-style="icons"
            class="spot-distance-transport-icon"
          />
          ca.
          {{
            formatTravelDuration(
              Math.max(1, Math.round(accommodationDistance.durationSeconds / 60))
            )
          }}
        </span>
        <span v-else-if="accommodationDistance.isFallback" class="detail-chunk"> · Luftlinie </span>
        {{ ' '
        }}<span class="spot-accommodation-name detail-chunk"
          >(von {{ accommodationDistance.accommodationTitle }})</span
        >
      </DetailRow>
    </dl>
  </div>
</template>

<style scoped>
.spot-details-list {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  column-gap: var(--space-md);
  row-gap: var(--space-1-5);
  align-items: baseline;
  margin: 0;
}

.spot-details-list :deep(.detail-row) {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: subgrid;
  margin: 0;
}

.contact-text :deep(br:last-child) {
  display: none;
}

.nobr {
  white-space: nowrap;
}

.spot-external-link {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  color: var(--color-primary);
  text-decoration: underline;
  text-underline-offset: 2px;
  word-break: break-all;
}

.spot-external-link:hover {
  color: var(--color-primary-hover, var(--color-primary));
}

.spot-distance-transport-icon {
  vertical-align: -1px;
  margin-right: 1px;
}

.spot-accommodation-name {
  color: var(--color-text-muted);
}
</style>
