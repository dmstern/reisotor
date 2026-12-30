<script setup lang="ts">
import { computed, nextTick, ref, watch, onUnmounted, type ComponentPublicInstance } from 'vue';
import { useRouter } from 'vue-router';
import { IconBell, IconBellFilled } from '@tabler/icons-vue';
import {
  getFocusableElements,
  registerOverlayEscape,
  restoreFocusSafely,
} from '../utils/focusManagement';
import { useNotificationsStore } from '../stores/notifications';
import { useDrawersStore } from '../stores/drawers';
import { usePwaUpdateStore } from '../stores/pwaUpdate';
import { usePwaInstallStore } from '../stores/pwaInstall';
import { useAuthStore } from '../stores/auth';
import { useAdminMessagesStore } from '../stores/adminMessages';
import IconButton from './primitives/IconButton.vue';
import Button from './primitives/Button.vue';
import Badge from './primitives/Badge.vue';
import AppIcon from './AppIcon.vue';
import UnseenDot from './primitives/UnseenDot.vue';
import PwaInstallDialog from './PwaInstallDialog.vue';
import { useToast } from '../composables/useToast';
import type { NotificationItem } from '../api/types';
import { notificationTarget } from '../utils/notificationTarget';
import { formatDateTime } from '../utils/dateFormat';
import { ACTION_ICONS } from '../utils/actionIcons';

// Notification-Inbox (#97): GitHub-artiges Glocken-Icon im Header mit Dropdown der ungelesenen (und
// zuletzt gelesenen) Aktivitäten anderer Mitglieder sowie systemweiten Benachrichtigungen (PWA-Update,
// Offline-Bereitschaft, App-Installation) - Datenhaltung/Realtime-Anbindung siehe stores/notifications.ts
// und stores/pwaUpdate.ts. Gleiches Dropdown-Muster wie TripSwitcher.vue.
const notifications = useNotificationsStore();
const drawers = useDrawersStore();
const pwaUpdate = usePwaUpdateStore();
const pwaInstall = usePwaInstallStore();
const auth = useAuthStore();
const adminMessages = useAdminMessagesStore();
const router = useRouter();
const { showToast } = useToast();
const open = ref(false);
const showInstallDialog = ref(false);
const isReloading = ref(false);
const bellBtnRef = ref<ComponentPublicInstance | HTMLElement | null>(null);
const dropdownRef = ref<HTMLElement | null>(null);
let unregisterEscape: (() => void) | null = null;
let shouldRestoreFocusOnClose = true;

function handleReload() {
  isReloading.value = true;
  pwaUpdate.reload();
}

const BELL_ICON = { id: 'bell', emoji: '🔔', outline: IconBell, filled: IconBellFilled };

function openChangelog() {
  shouldRestoreFocusOnClose = false;
  close();
  restoreFocusSafely(resolveBellButtonEl());
  pwaUpdate.openChangelogDialog();
}

function openAdminMessages() {
  shouldRestoreFocusOnClose = false;
  close();
  router.push({ path: '/settings', query: { tab: 'admin' }, hash: '#admin-messages' });
}

const adminUnreadCount = computed(() => (auth.isAdmin ? adminMessages.unreadCount : 0));
const totalUnreadCount = computed(() => notifications.unreadCount + adminUnreadCount.value);
const hasAdminNotice = computed(() => adminUnreadCount.value > 0);

const hasSystemNotices = computed(() => {
  return (
    pwaUpdate.needRefresh ||
    pwaUpdate.updateRequired ||
    pwaUpdate.offlineReady ||
    (!pwaInstall.isStandalone && !pwaInstall.dismissed) ||
    pwaUpdate.showReleaseNotesNotice ||
    hasAdminNotice.value
  );
});

const hasUpdateNotice = computed(() => {
  return pwaUpdate.needRefresh || pwaUpdate.updateRequired || pwaUpdate.showReleaseNotesNotice;
});

// Ungelesene Aktivitäten oder Admin-Nachrichten zeigen einen Zähler-Badge. Liegen stattdessen System-Benachrichtigungen
// (Update verfügbar, Offline-Bereitschaft, App-Installation) vor, lenkt der rote Punkt (UnseenDot)
// Nutzer:innen zur Glocke.
const bellAriaLabel = computed(() => {
  if (totalUnreadCount.value > 0) {
    return `Benachrichtigungen (${totalUnreadCount.value} ungelesen)`;
  }

  if (hasSystemNotices.value) {
    return 'Benachrichtigungen (Neuigkeiten verfügbar)';
  }

  return 'Benachrichtigungen';
});

function openInstallDialog() {
  shouldRestoreFocusOnClose = false;
  close();
  restoreFocusSafely(resolveBellButtonEl());
  showInstallDialog.value = true;
}

// Domäne → Emoji, rein für die Wiedererkennung in der Liste (dieselben Zuordnungen wie
// utils/sectionIcons.ts, dessen SectionKey-Schlüssel aber teils anders benannt sind als die
// activity.ts-Domänen ('todo' vs. 'todos', 'excursions' vs. 'ideas'/'spots') - eigene, kleine Map
// statt dort eine zweite Schlüsselwelt einzuführen.
const DOMAIN_EMOJI: Record<string, string> = {
  schedule: '📅',
  packing: '🧳',
  shopping: '🛒',
  todos: '📋',
  spots: '🗺️',
  ideas: '🎒',
  travel: '✈️',
  budget: '🐷',
  diary: '📔',
  photos: '📷',
  notes: '📝',
  members: '👥',
  departure: '✈️',
  weather: '🌦️',
};

function toggle() {
  open.value = !open.value;
}

function close() {
  open.value = false;
}

function resolveBellButtonEl(): HTMLElement | null {
  return (
    ((bellBtnRef.value as ComponentPublicInstance | null)?.$el as HTMLElement | null) ??
    (bellBtnRef.value as HTMLElement | null)
  );
}

watch(open, (isOpen) => {
  if (isOpen) {
    shouldRestoreFocusOnClose = true;

    if (auth.isAdmin) {
      adminMessages.loadUnreadCount();
    }

    window.addEventListener('resize', close, { passive: true });
    unregisterEscape = registerOverlayEscape(close);
    nextTick(() => {
      const focusables = getFocusableElements(dropdownRef.value);
      (focusables[0] ?? dropdownRef.value)?.focus({ preventScroll: true });
    });
  } else {
    window.removeEventListener('resize', close);
    unregisterEscape?.();
    unregisterEscape = null;

    if (shouldRestoreFocusOnClose) {
      const dropdownElBeforeClose = dropdownRef.value;
      const wasInsideOrBody =
        !document.activeElement ||
        document.activeElement === document.body ||
        document.activeElement === document.documentElement ||
        Boolean(dropdownElBeforeClose?.contains(document.activeElement));

      nextTick(() => {
        if (!wasInsideOrBody) {
          return;
        }

        const active = document.activeElement as HTMLElement | null;
        const stillInsideOrBody =
          !active ||
          active === document.body ||
          active === document.documentElement ||
          Boolean(dropdownElBeforeClose?.contains(active));

        if (stillInsideOrBody) {
          restoreFocusSafely(resolveBellButtonEl());
        }
      });
    }
  }
});

onUnmounted(() => {
  window.removeEventListener('resize', close);
  unregisterEscape?.();
  unregisterEscape = null;
});

function resolveHighlightFields(notification: NotificationItem): string[] {
  if (notification.changed_fields && notification.changed_fields.length > 0) {
    return notification.changed_fields;
  }

  if (notification.action === 'attachment_added') {
    return ['attachments'];
  }

  if (notification.action === 'commented') {
    return ['comments'];
  }

  return [];
}

async function selectNotification(notification: NotificationItem) {
  shouldRestoreFocusOnClose = false;
  notifications.markRead(notification.id, notification.kind ?? 'activity');
  close();

  const highlightFields = resolveHighlightFields(notification);

  if (notification.entity_id != null && highlightFields.length > 0) {
    notifications.setDetailFieldHighlight(
      notification.domain,
      notification.entity_id,
      highlightFields
    );
  } else {
    notifications.clearDetailFieldHighlight();
  }

  if (notification.domain === 'schedule') {
    drawers.openCalendar();
    return;
  }

  if (notification.kind === 'reminder' && notification.target_url) {
    router.push(notification.target_url);
    return;
  }

  const target = notificationTarget(notification);

  if (target) {
    router.push(target);
  }
}

function markAllRead() {
  notifications.markAllRead();
}

function dismissPwaInstall() {
  pwaInstall.dismiss();
  showToast({
    message: 'Hinweis ausgeblendet. Du findest die Option jederzeit in den Einstellungen.',
    type: 'info',
    duration: 8000,
    action: {
      label: 'Zu den Einstellungen',
      to: { path: '/settings', query: { tab: 'about' } },
    },
  });
}
</script>

<template>
  <div class="notification-inbox">
    <div class="bell-btn-wrap">
      <IconButton
        ref="bellBtnRef"
        variant="glass"
        shape="circle"
        :icon="BELL_ICON"
        title="Benachrichtigungen"
        :aria-label="bellAriaLabel"
        :aria-expanded="open"
        aria-haspopup="dialog"
        class="bell-btn"
        @click="toggle"
      />
      <Badge v-if="totalUnreadCount > 0" variant="danger" class="unread-badge" aria-hidden="true">{{
        totalUnreadCount > 9 ? '9+' : totalUnreadCount
      }}</Badge>
      <UnseenDot
        v-else-if="hasSystemNotices"
        class="bell-dot"
        aria-label="Neuigkeiten verfügbar"
        :variant="hasUpdateNotice ? 'success' : 'danger'"
        :sparkle="hasUpdateNotice"
      />
    </div>

    <Teleport to="body">
      <Transition name="fade">
        <!-- eslint-disable-next-line vuejs-accessibility/click-events-have-key-events, vuejs-accessibility/no-static-element-interactions -->
        <div v-if="open" class="backdrop notification-backdrop" aria-hidden="true" @click="close" />
      </Transition>
      <Transition name="dropdown-unfold">
        <div
          v-if="open"
          ref="dropdownRef"
          class="dropdown notification-dropdown"
          role="dialog"
          aria-label="Benachrichtigungen"
          tabindex="-1"
          @click.stop
        >
          <div class="dropdown-header">
            <span class="dropdown-title">Benachrichtigungen</span>
            <Button
              v-if="notifications.unreadCount > 0"
              type="button"
              variant="ghost"
              size="xs"
              class="mark-all-btn"
              title="Alle als gelesen markieren"
              aria-label="Alle als gelesen markieren"
              @click="markAllRead"
            >
              Alle als gelesen markieren
            </Button>
          </div>
          <div class="notification-list">
            <!-- System-Benachrichtigungen (PWA-Update, Offline-Bereitschaft, App-Installation) -->
            <div v-if="hasSystemNotices" class="system-notices">
              <!-- 1. Neues Update verfügbar / Aktualisierung erforderlich -->
              <div
                v-if="pwaUpdate.needRefresh || pwaUpdate.updateRequired"
                class="system-notice update pwa-pill update"
              >
                <div class="notice-icon update-icon" aria-hidden="true">
                  <AppIcon :icon="ACTION_ICONS.refresh" :size="16" group="actions" />
                </div>
                <div class="notice-body">
                  <span class="notice-title">{{
                    pwaUpdate.updateRequired
                      ? 'Aktualisierung erforderlich'
                      : 'Neues Update verfügbar'
                  }}</span>
                  <span class="notice-desc">{{
                    pwaUpdate.updateRequired
                      ? 'Bitte lade die App neu, um weiterzuarbeiten.'
                      : 'Eine neuere Version von Reisotor steht bereit.'
                  }}</span>
                </div>
                <Button
                  type="button"
                  variant="primary"
                  size="xs"
                  shape="pill"
                  class="pwa-pill-btn reload-btn"
                  :loading="isReloading"
                  @click="handleReload"
                >
                  {{ isReloading ? 'Wird geladen…' : 'Neu laden' }}
                </Button>
              </div>

              <!-- 2. Offline verfügbar -->
              <div v-else-if="pwaUpdate.offlineReady" class="system-notice ready pwa-pill ready">
                <div class="notice-icon ready-icon" aria-hidden="true">
                  <AppIcon :icon="ACTION_ICONS.done" :size="16" group="actions" />
                </div>
                <div class="notice-body">
                  <span class="notice-title">Offline verfügbar</span>
                  <span class="notice-desc">Die App lädt jetzt auch ohne Internetverbindung.</span>
                </div>
                <IconButton
                  variant="ghost"
                  size="sm"
                  :icon="ACTION_ICONS.close"
                  aria-label="Hinweis schließen"
                  title="Hinweis schließen"
                  class="dismiss-btn"
                  @click="pwaUpdate.dismissOfflineReady"
                />
              </div>

              <!-- 3. Als App installierbar -->
              <div
                v-if="!pwaInstall.isStandalone && !pwaInstall.dismissed"
                class="system-notice install pwa-pill install"
              >
                <div class="notice-icon install-icon" aria-hidden="true">
                  <AppIcon :icon="ACTION_ICONS.installApp" :size="16" group="actions" />
                </div>
                <div class="notice-body">
                  <span class="notice-title">Als App installierbar</span>
                  <span class="notice-desc">Reisotor zum Startbildschirm hinzufügen.</span>
                </div>
                <div class="notice-actions">
                  <Button
                    variant="secondary"
                    size="sm"
                    class="pwa-pill-trigger install-btn"
                    @click="openInstallDialog"
                  >
                    Installieren
                  </Button>
                  <IconButton
                    variant="ghost"
                    size="sm"
                    class="pwa-pill-dismiss-btn dismiss-btn"
                    :icon="ACTION_ICONS.close"
                    aria-label="Hinweis schließen"
                    title="Hinweis schließen"
                    @click="dismissPwaInstall"
                  />
                </div>
              </div>

              <!-- 4. Neu installiert -->
              <div v-if="pwaUpdate.showReleaseNotesNotice" class="system-notice update pwa-pill">
                <div class="notice-icon update-icon" aria-hidden="true">
                  <AppIcon :icon="ACTION_ICONS.sparkles" :size="16" group="actions" />
                </div>
                <div class="notice-body">
                  <span class="notice-title">v{{ pwaUpdate.currentVersion }} installiert! 🎉</span>
                  <span class="notice-desc">Sieh dir an, was neu ist.</span>
                </div>
                <div class="notice-actions">
                  <Button
                    variant="secondary"
                    size="sm"
                    class="pwa-pill-trigger"
                    @click="openChangelog"
                  >
                    Ansehen
                  </Button>
                  <IconButton
                    variant="ghost"
                    size="sm"
                    class="pwa-pill-dismiss-btn dismiss-btn"
                    :icon="ACTION_ICONS.close"
                    aria-label="Hinweis schließen"
                    title="Hinweis schließen"
                    @click="pwaUpdate.dismissReleaseNotesNotice"
                  />
                </div>
              </div>

              <!-- 5. Admin: Neue Kontaktanfragen -->
              <div v-if="hasAdminNotice" class="system-notice admin-notice pwa-pill">
                <div class="notice-icon admin-icon" aria-hidden="true">
                  <AppIcon :icon="ACTION_ICONS.mail" :size="16" group="actions" />
                </div>
                <div class="notice-body">
                  <span class="notice-title">
                    {{
                      adminUnreadCount === 1
                        ? '1 neue Kontaktanfrage'
                        : `${adminUnreadCount} neue Kontaktanfragen`
                    }}
                  </span>
                  <span class="notice-desc">Anmeldeproblem oder Hilfegesuch im Admin-Bereich</span>
                </div>
                <div class="notice-actions">
                  <Button
                    variant="secondary"
                    size="sm"
                    class="pwa-pill-trigger"
                    @click="openAdminMessages"
                  >
                    Ansehen
                  </Button>
                </div>
              </div>
            </div>

            <div
              v-if="hasSystemNotices && notifications.items.length > 0"
              class="system-divider"
              aria-hidden="true"
            ></div>

            <!-- Aktivitäts-Benachrichtigungen & persönliche Erinnerungen -->
            <button
              v-for="n in notifications.items"
              :key="`${n.kind ?? 'activity'}-${n.id}`"
              type="button"
              class="notification-row"
              :class="{ unread: !n.read, reminder: n.kind === 'reminder' }"
              @click="selectNotification(n)"
            >
              <span class="row-emoji" aria-hidden="true">{{ DOMAIN_EMOJI[n.domain] ?? '🔔' }}</span>
              <span class="row-body">
                <template v-if="n.kind === 'reminder'">
                  <span class="row-text reminder-title">
                    <strong>{{ n.title }}</strong>
                  </span>
                  <span v-if="n.body" class="row-reminder-body">{{ n.body }}</span>
                </template>
                <span
                  v-else
                  class="row-text"
                  :title="
                    n.changed_field_labels?.length
                      ? `Geänderte Eigenschaften: ${n.changed_field_labels.join(', ')}`
                      : undefined
                  "
                >
                  <strong>{{ n.actor?.username }}</strong> hat {{ n.action_label }}
                  <span class="row-domain">· {{ n.domain_label }}</span>
                </span>
                <span class="row-time">{{ formatDateTime(n.created_at) }}</span>
              </span>
              <span v-if="!n.read" class="unread-dot" aria-hidden="true"></span>
            </button>
            <p
              v-if="notifications.loaded && !notifications.items.length && !hasSystemNotices"
              class="empty"
            >
              Keine Benachrichtigungen.
            </p>
          </div>
        </div>
      </Transition>
    </Teleport>
    <PwaInstallDialog v-model="showInstallDialog" />
  </div>
</template>

<style lang="scss" scoped>
.notification-inbox {
  position: relative;
  display: flex;
}

.bell-btn-wrap {
  position: relative;
  display: inline-flex;
}

.bell-btn-wrap :deep(.bell-dot),
.bell-dot {
  top: 5px;
  right: 5px;
  pointer-events: none;
}

.unread-badge {
  position: absolute;
  top: 2px;
  right: 2px;
  min-width: 15px;
  height: 15px;
  padding: 0 3px;
  font-size: var(--font-size-xs);
  font-weight: 700;
  border: 1.5px solid var(--color-surface);
  /* #195: line-height-basiertes Zentrieren (line-height == height) setzt die Ziffer optisch auf die
     Zeilen-Baseline statt die vertikale Mitte der Glyphe selbst zu treffen - je nach Schriftmetrik
     wirkt die Zahl dadurch leicht nach unten verschoben. display:flex zentriert stattdessen die
     tatsächliche Glyphen-Box, unabhängig von Font-Metriken. */
  display: flex;
  align-items: center;
  justify-content: center;
}

.backdrop {
  position: fixed;
  inset: 0;
  z-index: var(--z-modal, 1000);
  background: transparent;
}

/* position:fixed statt (wie TripSwitcher.vue's .dropdown) absolut relativ zum eigenen Wrapper: die
   Glocke sitzt selbst NICHT am rechten Header-Rand (PresenceAvatars/Theme-Toggle/Avatar
   folgen noch danach), ein "right:0" relativ zum Wrapper würde das Dropdown dadurch zu weit nach
   links schieben (auf schmalen Viewports bis über den linken Bildschirmrand hinaus). --app-header-
   height wird von AppHeader.vue bereits gepflegt (siehe dortiger ResizeObserver), right per
   --space-4 spiegelt dessen .header-row-Padding. */
.dropdown {
  @include control-menu-surface;
  position: fixed;
  top: var(--app-header-height, 56px);
  right: var(--space-4);
  transform-origin: top right;
  width: min(360px, calc(100vw - 2 * var(--space-4)));
  max-height: min(70vh, 480px);
  border: var(--border-width) solid var(--color-border);
  border-radius: var(--radius-md-squircle);
  corner-shape: squircle;
  z-index: var(--z-popover, 1100);
  display: flex;
  flex-direction: column;

  &:focus:not(:focus-visible) {
    outline: none;
  }

  &:focus-visible {
    outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-focus-ring));
    outline-offset: var(--focus-ring-offset, 2px);
  }
}

@include media-down('tablet-sm') {
  .dropdown {
    right: var(--space-2);
    width: min(360px, calc(100vw - 2 * var(--space-2)));
  }
}

.dropdown-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  @include divider-engraved('bottom');
  flex-shrink: 0;
}

.dropdown-title {
  font-weight: 700;
  font-size: var(--font-size-sm);
}

.mark-all-btn {
  color: var(--color-primary-dark);
  font-size: var(--font-size-xs);
  font-weight: 600;
}

@include can-hover {
  .mark-all-btn:hover:not(:disabled) {
    text-decoration: underline;
  }
}

.notification-list {
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  padding: var(--space-1);
}

.notification-row {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  width: 100%;
  text-align: left;
  background: none;
  border: none;
  padding: var(--space-2);
  border-radius: var(--radius-sm-squircle);
  corner-shape: squircle;
  cursor: pointer;
  position: relative;
  transition: background 0.15s ease;
}

.notification-row:hover {
  background: var(--color-hover);
}

.notification-row:focus-visible {
  outline: var(--focus-ring-width, 3px) solid var(--focus-ring-color, var(--color-primary));
  outline-offset: -3px;
}

.notification-row.unread {
  background: var(--color-primary-tint);
}

.notification-row.unread:hover {
  background: var(--color-hover);
}

.row-emoji {
  font-size: var(--font-size-lg);
  line-height: var(--line-height-snug);
  flex-shrink: 0;
}

.row-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  min-width: 0;
  flex: 1;
}

.row-text {
  font-size: var(--font-size-sm);
  color: var(--color-text);
}

.row-domain {
  color: var(--color-text-muted);
}

.row-reminder-body {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  line-height: var(--line-height-snug);
}

.row-time {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
}

.unread-dot {
  align-self: center;
  width: 8px;
  height: 8px;
  border-radius: var(--radius-pill);
  background: var(--color-danger);
  flex-shrink: 0;
}

.empty {
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
  padding: var(--space-3);
  text-align: center;
}

.system-notices {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-1);
}

.system-notice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2);
  border-radius: var(--radius-md-squircle);
  corner-shape: squircle;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  position: relative;
}

.system-notice.update {
  background: color-mix(in srgb, var(--color-success) 12%, var(--color-surface));
  border-color: color-mix(in srgb, var(--color-success) 40%, var(--color-border));
}

.system-notice.ready {
  background: color-mix(in srgb, var(--color-success) 8%, var(--color-surface));
  border-color: color-mix(in srgb, var(--color-success) 30%, var(--color-border));
}

.system-notice.install {
  background: var(--color-primary-tint);
  border-color: color-mix(in srgb, var(--color-primary) 30%, var(--color-border));
}

.system-notice.admin-notice {
  background: color-mix(in srgb, var(--color-warning) 12%, var(--color-surface));
  border-color: color-mix(in srgb, var(--color-warning) 40%, var(--color-border));
}

.notice-icon {
  width: 28px;
  height: 28px;
  border-radius: var(--radius-pill);
  corner-shape: round;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.notice-icon.update-icon,
.notice-icon.ready-icon {
  background: color-mix(in srgb, var(--color-success) 20%, var(--color-surface));
  color: var(--color-success);
}

.notice-icon.install-icon {
  background: color-mix(in srgb, var(--color-primary) 20%, var(--color-surface));
  color: var(--color-primary-dark);
}

.notice-icon.admin-icon {
  background: color-mix(in srgb, var(--color-warning) 20%, var(--color-surface));
  color: var(--color-warning-dark, var(--color-warning));
}

.notice-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-2xs);
  min-width: min(140px, 100%);
  flex: 1 1 140px;
}

.notice-title {
  font-size: var(--font-size-sm);
  font-weight: 700;
  color: var(--color-text);
  line-height: var(--line-height-tight);
}

.notice-desc {
  font-size: var(--font-size-xs);
  color: var(--color-text-muted);
  line-height: var(--line-height-tight);
}

.notice-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2xs);
  flex-shrink: 0;
  margin-left: auto;
}

.reload-btn {
  flex-shrink: 0;
  margin-left: auto;
  white-space: nowrap;
  background-color: var(--color-success);
  color: #fff;
}

@include can-hover {
  .reload-btn.btn--primary:hover:not(:disabled):not(.is-disabled) {
    background-color: color-mix(in srgb, var(--color-success) 88%, #000);
  }
}

.reload-btn.btn--primary:active:not(:disabled):not(.is-disabled) {
  background-color: color-mix(in srgb, var(--color-success) 82%, #000);
}

.system-divider {
  height: 1px;
  background: var(--color-border-divider);
  margin: var(--space-1) var(--space-2);
}
</style>
