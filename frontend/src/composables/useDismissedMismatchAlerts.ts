import { ref, watch } from 'vue';
import { useAuthStore } from '../stores/auth';
import { useToast } from './useToast';
import {
  addDismissedMismatchKeys,
  loadDismissedMismatchKeys,
  removeDismissedMismatchKeys,
} from '../utils/dismissedMismatchAlerts';

const DISMISS_TOAST_DURATION_MS = 8000;

export function useDismissedMismatchAlerts() {
  const auth = useAuthStore();
  const { showToast } = useToast();
  const dismissedKeys = ref<Set<string>>(loadDismissedMismatchKeys(auth.user?.id));

  watch(
    () => auth.user?.id,
    (userId) => {
      dismissedKeys.value = loadDismissedMismatchKeys(userId);
    }
  );

  function reload() {
    dismissedKeys.value = loadDismissedMismatchKeys(auth.user?.id);
  }

  function isDismissed(key: string): boolean {
    return dismissedKeys.value.has(key);
  }

  function dismiss(keys: string[]) {
    if (keys.length === 0) {
      return;
    }

    dismissedKeys.value = addDismissedMismatchKeys(keys, auth.user?.id);
    showToast({
      message: 'Datums-Hinweis für diese Zuordnung ausgeblendet.',
      type: 'info',
      duration: DISMISS_TOAST_DURATION_MS,
      action: {
        label: 'Wieder anzeigen',
        onClick: () => {
          dismissedKeys.value = removeDismissedMismatchKeys(keys, auth.user?.id);
        },
      },
    });
  }

  return { dismissedKeys, isDismissed, dismiss, reload };
}
