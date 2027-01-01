<script setup lang="ts">
import { computed, inject } from 'vue';
import { routeLocationKey } from 'vue-router';
import { getActivePinia } from 'pinia';
import { useToast, type ToastItem } from '../composables/useToast';
import { useErrorNotifier } from '../composables/useErrorNotifier';
import { useTripStore } from '../stores/trip';
import AppIcon from './AppIcon.vue';
import BackgroundTransferOverlay from './BackgroundTransferOverlay.vue';
import Card from './primitives/Card.vue';
import IconButton from './primitives/IconButton.vue';
import { ACTION_ICONS } from '../utils/actionIcons';

const TOAST_LINK_ICON_SIZE = 14;

const { toasts, removeToast } = useToast();

const hasPinia = computed(() => Boolean(getActivePinia()));
const hasRouter = Boolean(inject(routeLocationKey, null));

const trashRoute = computed(() => {
  if (getActivePinia()) {
    try {
      const tripStore = useTripStore();

      if (tripStore.currentTripId != null) {
        return `/trip/${tripStore.currentTripId}/trash`;
      }
    } catch {
      // Fallback
    }
  }

  return '/trash';
});

interface MessageSegment {
  text: string;
  isTrashLink: boolean;
  trailingPunctuation?: string;
}

function parseMessageSegments(message: string): MessageSegment[] {
  if (!message.includes('Papierkorb')) {
    return [{ text: message, isTrashLink: false }];
  }

  const segments: MessageSegment[] = [];
  const regex = /(Papierkorb)([.,!?;:]*)/g;
  let lastIndex = 0;

  for (const match of message.matchAll(regex)) {
    const matchIndex = match.index ?? 0;

    if (matchIndex > lastIndex) {
      segments.push({
        text: message.slice(lastIndex, matchIndex),
        isTrashLink: false,
      });
    }

    segments.push({
      text: match[1] ?? 'Papierkorb',
      isTrashLink: true,
      trailingPunctuation: match[2] || undefined,
    });

    lastIndex = matchIndex + match[0].length;
  }

  if (lastIndex < message.length) {
    segments.push({
      text: message.slice(lastIndex),
      isTrashLink: false,
    });
  }

  return segments;
}

function handleErrorDetailsClick(toast: ToastItem) {
  useErrorNotifier().openErrorModal(toast.message);
  removeToast(toast.id);
}

async function handleActionClick(toast: ToastItem) {
  try {
    await toast.action?.onClick?.();
  } catch {
    useToast().showToast({
      message: 'Wiederherstellen fehlgeschlagen. Bitte erneut versuchen.',
      type: 'error',
    });
  } finally {
    removeToast(toast.id);
  }
}
</script>

<template>
  <Teleport to="body">
    <div class="toast-container">
      <BackgroundTransferOverlay v-if="hasPinia && hasRouter" />
      <div class="toast-live-region" aria-live="polite" aria-atomic="false">
        <TransitionGroup name="toast-list">
          <Card
            v-for="toast in toasts"
            :key="toast.id"
            variant="elevated"
            class="toast-item"
            :class="`toast-${toast.type}`"
            :role="toast.type === 'error' ? 'alert' : 'status'"
          >
            <div class="toast-content">
              <span class="toast-message">
                <template v-for="(seg, idx) in parseMessageSegments(toast.message)" :key="idx">
                  <span v-if="seg.isTrashLink" class="toast-inline-link-group"
                    ><RouterLink
                      :to="trashRoute"
                      class="toast-inline-link"
                      @click="removeToast(toast.id)"
                    >
                      <AppIcon
                        :icon="ACTION_ICONS.delete"
                        :size="TOAST_LINK_ICON_SIZE"
                        group="actions"
                      />
                      <span class="toast-link-label">{{ seg.text }}</span></RouterLink
                    >{{ seg.trailingPunctuation }}</span
                  >
                  <template v-else>{{ seg.text }}</template>
                </template>
              </span>
              <RouterLink
                v-if="toast.action && toast.action.to"
                :to="toast.action.to"
                class="toast-action"
                @click="handleActionClick(toast)"
              >
                <AppIcon
                  v-if="toast.action.icon"
                  :icon="ACTION_ICONS[toast.action.icon]"
                  :size="TOAST_LINK_ICON_SIZE"
                  group="actions"
                />
                <span class="toast-link-label">{{ toast.action.label }}</span>
              </RouterLink>
              <button
                v-else-if="toast.action"
                type="button"
                class="toast-action toast-action-btn"
                @click="handleActionClick(toast)"
              >
                <AppIcon
                  v-if="toast.action.icon"
                  :icon="ACTION_ICONS[toast.action.icon]"
                  :size="TOAST_LINK_ICON_SIZE"
                  group="actions"
                />
                <span class="toast-link-label">{{ toast.action.label }}</span>
              </button>
              <button
                v-else-if="toast.type === 'error'"
                type="button"
                class="toast-action toast-action-btn"
                @click="handleErrorDetailsClick(toast)"
              >
                <span class="toast-link-label">Details anzeigen</span>
              </button>
            </div>
            <IconButton
              variant="ghost"
              size="xs"
              :icon="ACTION_ICONS.close"
              class="toast-close"
              aria-label="Schließen"
              title="Schließen"
              @click="removeToast(toast.id)"
            />
          </Card>
        </TransitionGroup>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.toast-container {
  position: fixed;
  bottom: calc(
    var(--space-4) + var(--navbar-bottom-offset, 0px) + env(safe-area-inset-bottom, 0px)
  );
  right: var(--space-4);
  z-index: 9999;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  max-width: 400px;
  width: calc(100% - (2 * var(--space-4)));
  pointer-events: none;
}

.toast-live-region {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.toast-live-region:empty {
  display: none;
}

.toast-item {
  --card-radius: var(--radius-lg);
  --card-padding: var(--space-md);

  pointer-events: auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-md);
  padding: var(--card-padding) var(--card-padding) var(--card-padding) var(--space-lg);
  color: var(--color-text, #1e293b);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-snug);
}

.toast-item.toast-info {
  border-left: 4px solid var(--color-primary, #9141ac);
}

.toast-item.toast-success {
  border-left: 4px solid var(--color-success, #10b981);
}

.toast-item.toast-warning {
  border-left: 4px solid var(--color-warning, #f59e0b);
}

.toast-item.toast-error {
  border-left: 4px solid var(--color-danger, #ef4444);
}

.toast-content {
  flex: 1;
  min-width: 0;
  word-break: break-word;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.toast-inline-link-group {
  white-space: nowrap;
}

.toast-inline-link {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  vertical-align: -0.15em;
  font-weight: 600;
  color: var(--color-primary, #9141ac);
  text-decoration: none;
  cursor: pointer;
}

.toast-link-label {
  text-decoration: underline;
  text-underline-offset: 2px;
}

.toast-inline-link:hover .toast-link-label {
  text-decoration: none;
}

.toast-inline-link:focus-visible {
  outline: 2px solid var(--color-primary, #9141ac);
  outline-offset: 2px;
  border-radius: var(--radius-xs, 2px);
}

.toast-action {
  display: inline-flex;
  align-items: center;
  gap: var(--space-xs);
  font-weight: 600;
  color: var(--color-primary, #9141ac);
  text-decoration: none;
  align-self: flex-start;
  margin-top: var(--space-2xs);
  cursor: pointer;
  transition: opacity 0.15s ease;
}

.toast-action-btn {
  background: transparent;
  border: none;
  padding: 0;
  font-family: inherit;
  font-size: inherit;
  cursor: pointer;
  text-align: left;
}

.toast-action:hover {
  opacity: 0.85;
}

.toast-action:hover .toast-link-label {
  text-decoration: none;
}

.toast-action:focus-visible {
  outline: 2px solid var(--color-primary, #9141ac);
  outline-offset: 2px;
  border-radius: var(--radius-xs, 2px);
}

.toast-item.toast-error .toast-action {
  color: var(--color-danger, #ef4444);
}

.toast-close {
  color: var(--color-text-muted, #64748b);
  @include concentric-child(
    $fallback: var(--control-radius-sm),
    $min: var(--control-radius-xs),
    $squircle: true
  );
}

/* Animations */
.toast-list-enter-active,
.toast-list-leave-active {
  transition: all 0.25s ease;
}

.toast-list-enter-from {
  opacity: 0;
  transform: translateY(12px) scale(0.96);
}

.toast-list-leave-to {
  opacity: 0;
  transform: translateY(-8px) scale(0.96);
}
</style>
