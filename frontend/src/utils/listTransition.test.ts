// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearLeavingElementRect,
  createListHeightController,
  pinLeavingElementRect,
} from './listTransition';

function mockBox(
  el: HTMLElement,
  initial: { top: number; left: number; width: number; height: number }
) {
  let box = { ...initial };
  Object.defineProperty(el, 'offsetTop', {
    configurable: true,
    get: () => box.top,
  });
  Object.defineProperty(el, 'offsetLeft', {
    configurable: true,
    get: () => box.left,
  });
  Object.defineProperty(el, 'offsetWidth', {
    configurable: true,
    get: () => box.width,
  });
  Object.defineProperty(el, 'offsetHeight', {
    configurable: true,
    get: () => box.height,
  });
  return {
    update(next: Partial<typeof initial>) {
      box = { ...box, ...next };
    },
  };
}

describe('listTransition', () => {
  it('captures all sibling positions before the first leaving item triggers reflow', async () => {
    const parent = document.createElement('div');
    const first = document.createElement('div');
    const second = document.createElement('div');
    const third = document.createElement('div');
    parent.append(first, second, third);

    mockBox(first, { top: 0, left: 0, width: 320, height: 72 });
    const secondBox = mockBox(second, { top: 72, left: 0, width: 320, height: 84 });
    const thirdBox = mockBox(third, { top: 156, left: 0, width: 320, height: 64 });

    pinLeavingElementRect(first);
    // Simuliert Browser-Reflow: nachdem first position:absolute wurde, rutscht second auf top: 0
    secondBox.update({ top: 0 });
    thirdBox.update({ top: 84 });

    pinLeavingElementRect(second);

    expect(first.style.position).toBe('absolute');
    expect(first.style.top).toBe('0px');
    expect(first.style.height).toBe('72px');

    expect(second.style.position).toBe('absolute');
    expect(second.style.top).toBe('72px');
    expect(second.style.left).toBe('0px');
    expect(second.style.width).toBe('320px');
    expect(second.style.height).toBe('84px');
    expect(second.style.margin).toBe('0px');
    expect(second.style.boxSizing).toBe('border-box');
    expect(second.style.pointerEvents).toBe('none');

    // Nach Microtask-Flush wird ein neuer Batch frisch vermessen
    await Promise.resolve();
    pinLeavingElementRect(third);
    expect(third.style.top).toBe('84px');
  });

  it('respects an explicitly captured rect and resets styles on clearLeavingElementRect', () => {
    const row = document.createElement('div');
    mockBox(row, { top: 0, left: 0, width: 100, height: 40 });

    pinLeavingElementRect(row, { top: 120, left: 16, width: 280, height: 44 });
    expect(row.style.position).toBe('absolute');
    expect(row.style.top).toBe('120px');
    expect(row.style.left).toBe('16px');
    expect(row.style.width).toBe('280px');
    expect(row.style.height).toBe('44px');

    clearLeavingElementRect(row);
    expect(row.style.position).toBe('');
    expect(row.style.top).toBe('');
    expect(row.style.left).toBe('');
    expect(row.style.width).toBe('');
    expect(row.style.height).toBe('');
    expect(row.style.margin).toBe('');
    expect(row.style.boxSizing).toBe('');
    expect(row.style.pointerEvents).toBe('');
  });
});

function mockContainerRect(container: HTMLElement, heights: { current: number }) {
  vi.spyOn(container, 'getBoundingClientRect').mockImplementation(() => {
    const height =
      container.style.height === 'auto' || container.style.height === ''
        ? heights.current
        : parseFloat(container.style.height);

    return {
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 320,
      bottom: height,
      width: 320,
      height,
      toJSON: () => ({}),
    } as DOMRect;
  });
}

function mockReducedMotion(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)' ? matches : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe('createListHeightController', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('smoothly animates container shrink on leave and cleans up on transitionend', async () => {
    mockReducedMotion(false);
    const container = document.createElement('div');
    const heights = { current: 240 };
    mockContainerRect(container, heights);

    const controller = createListHeightController();
    controller.prepareTransition(container);
    expect(container.style.height).toBe('240px');

    // Simuliert Entfernen des Items aus dem Layout-Fluss (natural height sinkt auf 160px)
    heights.current = 160;
    await Promise.resolve();

    expect(container.classList.contains('animated-list--height-transitioning')).toBe(true);
    expect(container.style.height).toBe('160px');

    const event = new Event('transitionend');
    Object.defineProperty(event, 'propertyName', { value: 'height' });
    container.dispatchEvent(event);

    expect(container.classList.contains('animated-list--height-transitioning')).toBe(false);
    expect(container.style.height).toBe('');
  });

  it('captures height before update and animates container growth on enter', async () => {
    mockReducedMotion(false);
    const container = document.createElement('div');
    const heights = { current: 120 };
    mockContainerRect(container, heights);

    const controller = createListHeightController();
    controller.captureBeforeUpdate(container);

    // Neues Item wird gerendert bevor before-enter feuert
    heights.current = 200;
    controller.prepareTransition(container);
    expect(container.style.height).toBe('120px');

    await Promise.resolve();

    expect(container.classList.contains('animated-list--height-transitioning')).toBe(true);
    expect(container.style.height).toBe('200px');

    controller.dispose();
  });

  it('cancels previous transition cleanly when interrupted mid-flight', async () => {
    mockReducedMotion(false);
    const container = document.createElement('div');
    const heights = { current: 240 };
    mockContainerRect(container, heights);

    const controller = createListHeightController();
    controller.prepareTransition(container);
    heights.current = 160;
    await Promise.resolve();

    expect(container.style.height).toBe('160px');

    // Unterbrechung während laufender Transition (z. B. bei 190px)
    vi.spyOn(container, 'getBoundingClientRect').mockImplementationOnce(
      () =>
        ({
          height: 190,
        }) as DOMRect
    );
    controller.prepareTransition(container);
    expect(container.style.height).toBe('190px');

    heights.current = 80;
    await Promise.resolve();

    expect(container.classList.contains('animated-list--height-transitioning')).toBe(true);
    expect(container.style.height).toBe('80px');
    controller.dispose();
  });

  it('does nothing when prefers-reduced-motion is enabled', async () => {
    mockReducedMotion(true);
    const container = document.createElement('div');
    const heights = { current: 200 };
    mockContainerRect(container, heights);

    const controller = createListHeightController();
    controller.captureBeforeUpdate(container);
    heights.current = 100;
    controller.prepareTransition(container);
    await Promise.resolve();

    expect(container.classList.contains('animated-list--height-transitioning')).toBe(false);
    expect(container.style.height).toBe('');
  });

  it('cleans up via fallback timeout if transitionend never fires', async () => {
    vi.useFakeTimers();
    mockReducedMotion(false);
    const container = document.createElement('div');
    const heights = { current: 200 };
    mockContainerRect(container, heights);

    const controller = createListHeightController();
    controller.prepareTransition(container);
    heights.current = 120;
    await Promise.resolve();

    expect(container.classList.contains('animated-list--height-transitioning')).toBe(true);
    vi.advanceTimersByTime(850);

    expect(container.classList.contains('animated-list--height-transitioning')).toBe(false);
    expect(container.style.height).toBe('');
  });

  it('disposes cleanly when unmounted before queued microtask commits', async () => {
    vi.useFakeTimers();
    mockReducedMotion(false);
    const container = document.createElement('div');
    const heights = { current: 200 };
    mockContainerRect(container, heights);

    const controller = createListHeightController();
    controller.prepareTransition(container);
    expect(container.style.height).toBe('200px');

    controller.dispose();
    heights.current = 120;
    await Promise.resolve();
    vi.advanceTimersByTime(500);

    expect(container.classList.contains('animated-list--height-transitioning')).toBe(false);
    expect(container.style.height).toBe('');
    expect(container.style.transition).toBe('');
  });
});
