import { computed, ref } from 'vue';
import type { DiaryImage } from '../api/types';

export interface DiaryPreviewGuestVisibilityOptions {
  enabled: boolean;
  onToggle: (idx: number) => void;
}

export interface DiaryPreviewOpenOptions {
  editable?: boolean;
  onRemove?: (idx: number) => void;
  guestVisibility?: DiaryPreviewGuestVisibilityOptions;
}

export type DiaryPreviewImagesSource = DiaryImage[] | (() => DiaryImage[]);

export function useDiaryPreview() {
  const diaryPreviewOpen = ref(false);
  const diaryPreviewImagesSource = ref<() => DiaryImage[]>(() => []);
  const diaryPreviewImages = computed<DiaryImage[]>(() => diaryPreviewImagesSource.value());
  const diaryPreviewIndex = ref(0);
  const diaryPreviewEditable = ref(false);
  const diaryPreviewOnRemove = ref<((idx: number) => void) | null>(null);
  const diaryPreviewShowGuestToggle = ref(false);
  const diaryPreviewOnToggleGuestVisibility = ref<((idx: number) => void) | null>(null);

  function openDiaryPreview(
    images: DiaryPreviewImagesSource,
    index: number,
    options: DiaryPreviewOpenOptions = {}
  ) {
    diaryPreviewImagesSource.value = typeof images === 'function' ? images : () => images;
    diaryPreviewIndex.value = index;
    diaryPreviewEditable.value = Boolean(options.editable);
    diaryPreviewOnRemove.value = options.onRemove ?? null;
    diaryPreviewShowGuestToggle.value = Boolean(options.guestVisibility?.enabled);
    diaryPreviewOnToggleGuestVisibility.value = options.guestVisibility?.onToggle ?? null;
    diaryPreviewOpen.value = true;
  }

  function handleDiaryPreviewRemove(index: number) {
    if (diaryPreviewOnRemove.value) {
      diaryPreviewOnRemove.value(index);
    }
  }

  function handleDiaryPreviewToggleGuestVisibility(index: number) {
    if (diaryPreviewOnToggleGuestVisibility.value) {
      diaryPreviewOnToggleGuestVisibility.value(index);
    }
  }

  return {
    diaryPreviewOpen,
    diaryPreviewImages,
    diaryPreviewIndex,
    diaryPreviewEditable,
    diaryPreviewShowGuestToggle,
    diaryPreviewOnRemove,
    openDiaryPreview,
    handleDiaryPreviewRemove,
    handleDiaryPreviewToggleGuestVisibility,
  };
}
