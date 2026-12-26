import { describe, expect, it } from 'vitest';
import {
  canManageGuestVisibility,
  isDiaryImageGuestVisible,
  isGuestVisible,
  matchesGuestVisibilityFilter,
  setDiaryImageGuestVisibility,
  toggleDiaryImageGuestVisibility,
} from './guestVisibility';

describe('guestVisibility helpers', () => {
  it('interprets numeric and boolean guest_visible flags', () => {
    expect(isGuestVisible(1)).toBe(true);
    expect(isGuestVisible(true)).toBe(true);
    expect(isGuestVisible(0)).toBe(false);
    expect(isGuestVisible(false)).toBe(false);
    expect(isGuestVisible(null)).toBe(false);
    expect(isGuestVisible(undefined)).toBe(false);
  });

  it('treats diary images without explicit false flag as visible by default', () => {
    expect(isDiaryImageGuestVisible('/api/uploads/a.jpg')).toBe(true);
    expect(isDiaryImageGuestVisible({ url: '/api/uploads/a.jpg' })).toBe(true);
    expect(isDiaryImageGuestVisible({ url: '/api/uploads/a.jpg', guest_visible: true })).toBe(true);
    expect(isDiaryImageGuestVisible({ url: '/api/uploads/a.jpg', guest_visible: false })).toBe(
      false
    );
  });

  it('toggles string and object diary images cleanly', () => {
    const hiddenFromString = toggleDiaryImageGuestVisibility('/api/uploads/photo.jpg');
    expect(hiddenFromString).toEqual({
      url: '/api/uploads/photo.jpg',
      guest_visible: false,
    });

    const restored = toggleDiaryImageGuestVisibility(hiddenFromString);
    expect(restored).toEqual({
      url: '/api/uploads/photo.jpg',
      guest_visible: true,
    });

    const withName = setDiaryImageGuestVisibility(
      { url: '/api/uploads/b.jpg', original_name: 'strand.jpg' },
      false
    );
    expect(withName).toEqual({
      url: '/api/uploads/b.jpg',
      original_name: 'strand.jpg',
      guest_visible: false,
    });
  });

  it('filters items by all, guests, and group', () => {
    expect(matchesGuestVisibilityFilter(1, 'all')).toBe(true);
    expect(matchesGuestVisibilityFilter(0, 'all')).toBe(true);
    expect(matchesGuestVisibilityFilter(1, 'guests')).toBe(true);
    expect(matchesGuestVisibilityFilter(0, 'guests')).toBe(false);
    expect(matchesGuestVisibilityFilter(1, 'group')).toBe(false);
    expect(matchesGuestVisibilityFilter(0, 'group')).toBe(true);
  });

  it('allows admin and member to manage guest visibility, but blocks guest', () => {
    expect(canManageGuestVisibility({ my_role: 'admin' })).toBe(true);
    expect(canManageGuestVisibility({ my_role: 'member' })).toBe(true);
    expect(canManageGuestVisibility({ my_role: 'guest' })).toBe(false);
    expect(canManageGuestVisibility({})).toBe(true);
    expect(canManageGuestVisibility(null)).toBe(true);
  });
});
