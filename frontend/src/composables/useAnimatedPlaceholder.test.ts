import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ref, nextTick } from 'vue';
import {
  DEFAULT_DRAWER_SPOT_PLACEHOLDER_PHRASES,
  useAnimatedPlaceholder,
} from './useAnimatedPlaceholder';

describe('useAnimatedPlaceholder', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts ghost typing and progresses letter by letter', () => {
    const phrases = ref(['Ort suchen...']);
    const { placeholder } = useAnimatedPlaceholder(phrases, {
      typingSpeed: 10,
      animateInTest: true,
    });

    expect(placeholder.value).toBe('O');

    vi.advanceTimersByTime(10);
    expect(placeholder.value).toBe('Or');

    vi.advanceTimersByTime(10);
    expect(placeholder.value).toBe('Ort');

    vi.advanceTimersByTime(10);
    expect(placeholder.value).toBe('Ort ');
  });

  it('cycles through multiple phrases', () => {
    const phrases = ref(['Hi', 'Bye']);
    const { placeholder } = useAnimatedPlaceholder(phrases, {
      typingSpeed: 10,
      deletingSpeed: 10,
      pauseDelay: 50,
      betweenDelay: 20,
      animateInTest: true,
    });

    // Start with H -> Hi
    expect(placeholder.value).toBe('H');
    vi.advanceTimersByTime(10);
    expect(placeholder.value).toBe('Hi');

    // Pause delay
    vi.advanceTimersByTime(50);
    // Deleting H
    expect(placeholder.value).toBe('H');
    vi.advanceTimersByTime(10);
    expect(placeholder.value).toBe('');

    // Between delay
    vi.advanceTimersByTime(20);
    // Next phrase "Bye": B -> By -> Bye
    expect(placeholder.value).toBe('B');
    vi.advanceTimersByTime(10);
    expect(placeholder.value).toBe('By');
    vi.advanceTimersByTime(10);
    expect(placeholder.value).toBe('Bye');
  });

  it('shows fallback when disabled', () => {
    const phrases = ref(['Ort suchen...', 'Booking-Link einfügen...']);
    const isDisabled = ref(true);

    const { placeholder } = useAnimatedPlaceholder(phrases, {
      fallback: 'Fokussierter Platzhalter...',
      disabled: isDisabled,
    });

    expect(placeholder.value).toBe('Fokussierter Platzhalter...');
  });

  it('resets to the first phrase from character 0 when phrases change', async () => {
    const phrases = ref(['Ort suchen...', 'Adresse eingeben...']);
    const { placeholder } = useAnimatedPlaceholder(phrases, {
      typingSpeed: 10,
      deletingSpeed: 10,
      pauseDelay: 50,
      betweenDelay: 20,
      animateInTest: true,
    });

    expect(placeholder.value).toBe('O');
    vi.advanceTimersByTime(20);
    expect(placeholder.value).toBe('Ort');

    phrases.value = ['Booking.com-Link einfügen...', 'Airbnb-Link einfügen...'];
    await nextTick();

    expect(placeholder.value).toBe('B');
    vi.advanceTimersByTime(10);
    expect(placeholder.value).toBe('Bo');
  });

  it('provides drawer spot placeholder phrases with Spots/Orte and link hints', () => {
    expect(DEFAULT_DRAWER_SPOT_PLACEHOLDER_PHRASES[0]).toContain('Spots');
    expect(DEFAULT_DRAWER_SPOT_PLACEHOLDER_PHRASES).toContain(
      'Google Maps- oder Apple Maps-Link einfügen...'
    );
    expect(DEFAULT_DRAWER_SPOT_PLACEHOLDER_PHRASES).toContain('Booking.com-Link einfügen...');
    expect(DEFAULT_DRAWER_SPOT_PLACEHOLDER_PHRASES).toContain('Airbnb-Link einfügen...');
  });
});
