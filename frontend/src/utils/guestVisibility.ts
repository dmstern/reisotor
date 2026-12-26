import type { DiaryImage, DiaryImageItem, Trip } from '../api/types';
import type { AttachmentPreviewItem } from './attachment';

export type GuestVisibilityFilter = 'all' | 'guests' | 'group';

export const GUEST_VISIBILITY_BADGE_LABEL = 'Für Gäste sichtbar';
export const GUEST_VISIBILITY_GROUP_ONLY_LABEL = 'Nur Reisegruppe';

export const GUEST_VISIBILITY_FILTER_LABELS: Record<GuestVisibilityFilter, string> = {
  all: 'Alle',
  guests: GUEST_VISIBILITY_BADGE_LABEL,
  group: GUEST_VISIBILITY_GROUP_ONLY_LABEL,
};

export function isGuestVisible(value?: number | boolean | null): boolean {
  return Boolean(value);
}

export function isDiaryImageGuestVisible(
  image: DiaryImage | AttachmentPreviewItem | string | null | undefined
): boolean {
  if (!image || typeof image !== 'object') {
    return true;
  }

  return image.guest_visible !== false;
}

export function setDiaryImageGuestVisibility(image: DiaryImage, visible: boolean): DiaryImageItem {
  if (typeof image === 'string') {
    return {
      url: image,
      guest_visible: visible,
    };
  }

  return {
    ...image,
    guest_visible: visible,
  };
}

export function toggleDiaryImageGuestVisibility(image: DiaryImage): DiaryImageItem {
  return setDiaryImageGuestVisibility(image, !isDiaryImageGuestVisible(image));
}

export function matchesGuestVisibilityFilter(
  guestVisible: number | boolean | null | undefined,
  filter: GuestVisibilityFilter
): boolean {
  if (filter === 'all') {
    return true;
  }

  const visible = isGuestVisible(guestVisible);
  return filter === 'guests' ? visible : !visible;
}

/**
 * Sowohl Trip-Admins als auch reguläre Mitreisende dürfen Gast-Freigaben verwalten
 * und den Sichtbarkeits-Filter nutzen; Gäste selbst sehen diese Steuerelemente nicht.
 */
export function canManageGuestVisibility(trip?: Pick<Trip, 'my_role'> | null): boolean {
  if (!trip) {
    return true;
  }

  return (trip.my_role ?? 'admin') !== 'guest';
}
