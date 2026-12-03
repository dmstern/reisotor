// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { clearLeavingElementRect, pinLeavingElementRect } from './listTransition';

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
