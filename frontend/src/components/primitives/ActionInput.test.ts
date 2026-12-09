// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createPinia, setActivePinia, type Pinia } from 'pinia';
import ActionInput from './ActionInput.vue';
import { ACTION_ICONS } from '../../utils/actionIcons';

describe('ActionInput', () => {
  let container: HTMLDivElement;
  let pinia: Pinia;

  beforeEach(() => {
    vi.useFakeTimers();
    pinia = createPinia();
    setActivePinia(pinia);
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  function mountActionInput(
    props: Partial<InstanceType<typeof ActionInput>['$props']> = {},
    listeners: Record<string, unknown> = {}
  ) {
    const app = createApp({
      render: () => h(ActionInput, { ...props, ...listeners }),
    });
    app.use(pinia);
    app.mount(container);

    return {
      cleanUp: () => {
        app.unmount();
      },
    };
  }

  it('starts collapsed with inert action container in idle state', () => {
    const { cleanUp } = mountActionInput({ placeholder: 'Schreiben…' });
    const root = container.querySelector('.action-input')!;
    const actionWrap = container.querySelector('.action-input__action')!;
    const btn = container.querySelector('.action-input__btn') as HTMLButtonElement;

    expect(root.classList.contains('action-input--expanded')).toBe(false);
    expect(actionWrap.hasAttribute('inert')).toBe(true);
    expect(btn.tabIndex).toBe(-1);
    cleanUp();
  });

  it('expands on focus with tonal disabled button when empty, and switches to primary when filled', async () => {
    const currentValue = ref('');
    const app = createApp({
      render: () =>
        h(ActionInput, {
          modelValue: currentValue.value,
          placeholder: 'Artikel…',
          'onUpdate:modelValue': (val: string) => {
            currentValue.value = val;
          },
        }),
    });
    app.use(pinia);
    app.mount(container);

    const root = container.querySelector('.action-input')!;
    const input = container.querySelector('input') as HTMLInputElement;
    const actionWrap = container.querySelector('.action-input__action')!;
    const btn = container.querySelector('.action-input__btn') as HTMLButtonElement;

    input.focus();
    input.dispatchEvent(new FocusEvent('focus'));
    await nextTick();

    expect(root.classList.contains('action-input--expanded')).toBe(true);
    expect(actionWrap.hasAttribute('inert')).toBe(false);
    expect(btn.disabled).toBe(true);
    expect(btn.classList.contains('btn--tonal')).toBe(true);

    // Simulate typing
    input.value = 'Kaffee';
    input.dispatchEvent(new Event('input'));
    await nextTick();

    expect(btn.disabled).toBe(false);
    expect(btn.classList.contains('btn--primary')).toBe(true);
    expect(btn.classList.contains('action-input__btn--ready')).toBe(true);

    app.unmount();
  });

  it('collapses after blur when empty, but stays expanded when text is present', async () => {
    const { cleanUp } = mountActionInput({ modelValue: '' });
    const root = container.querySelector('.action-input')!;
    const input = container.querySelector('input') as HTMLInputElement;

    input.dispatchEvent(new FocusEvent('focus'));
    await nextTick();
    expect(root.classList.contains('action-input--expanded')).toBe(true);

    root.dispatchEvent(new FocusEvent('focusout', { relatedTarget: null }));
    vi.advanceTimersByTime(150);
    await nextTick();
    expect(root.classList.contains('action-input--expanded')).toBe(false);
    cleanUp();

    // Now with text
    const second = mountActionInput({ modelValue: 'Text bleibt' });
    const root2 = container.querySelector('.action-input')!;
    root2.dispatchEvent(new FocusEvent('focusout', { relatedTarget: null }));
    vi.advanceTimersByTime(150);
    await nextTick();
    expect(root2.classList.contains('action-input--expanded')).toBe(true);
    second.cleanUp();
  });

  it('respects forceExpanded, size, subtle, icon, and id props', () => {
    const { cleanUp } = mountActionInput({
      id: 'custom-field-id',
      size: 'sm',
      subtle: true,
      forceExpanded: true,
      icon: ACTION_ICONS.add,
      submitIcon: ACTION_ICONS.send,
      submitLabel: 'Senden',
    });

    const root = container.querySelector('.action-input')!;
    const input = container.querySelector('input') as HTMLInputElement;
    const btn = container.querySelector('.action-input__btn') as HTMLButtonElement;

    expect(root.classList.contains('action-input--sm')).toBe(true);
    expect(root.classList.contains('action-input--subtle')).toBe(true);
    expect(root.classList.contains('action-input--expanded')).toBe(true);
    expect(input.id).toBe('custom-field-id');
    expect(container.querySelector('.action-input__leading-icon')).not.toBeNull();
    expect(btn.getAttribute('aria-label')).toBe('Senden');
    cleanUp();
  });

  it('emits submit on Enter/click in button mode and guards against IME composition', async () => {
    const onSubmit = vi.fn();
    const { cleanUp } = mountActionInput(
      {
        modelValue: 'Hallo Welt',
        submitType: 'button',
      },
      { onSubmit }
    );

    const input = container.querySelector('input') as HTMLInputElement;
    const btn = container.querySelector('.action-input__btn') as HTMLButtonElement;

    // IME composing Enter should NOT submit
    const composingEvent = new KeyboardEvent('keydown', {
      key: 'Enter',
      isComposing: true,
      cancelable: true,
    });
    input.dispatchEvent(composingEvent);
    await nextTick();
    expect(onSubmit).not.toHaveBeenCalled();

    // Regular Enter should submit
    const enterEvent = new KeyboardEvent('keydown', {
      key: 'Enter',
      isComposing: false,
      cancelable: true,
    });
    input.dispatchEvent(enterEvent);
    await nextTick();
    expect(onSubmit).toHaveBeenCalledWith('Hallo Welt');

    // Button click should also submit
    btn.click();
    await nextTick();
    expect(onSubmit).toHaveBeenCalledTimes(2);
    cleanUp();
  });

  it('collapses after clicking submit button clears modelValue, while staying expanded when input stays focused', async () => {
    const currentValue = ref('Hallo');
    const app = createApp({
      render: () =>
        h(ActionInput, {
          modelValue: currentValue.value,
          submitType: 'button',
          'onUpdate:modelValue': (val: string) => {
            currentValue.value = val;
          },
          onSubmit: () => {
            currentValue.value = '';
          },
        }),
    });
    app.use(pinia);
    app.mount(container);

    const root = container.querySelector('.action-input')!;
    const input = container.querySelector('input') as HTMLInputElement;
    const btn = container.querySelector('.action-input__btn') as HTMLButtonElement;

    input.focus();
    input.dispatchEvent(new FocusEvent('focus'));
    await nextTick();
    expect(root.classList.contains('action-input--expanded')).toBe(true);

    // Move focus to submit button and click it
    btn.focus();
    root.dispatchEvent(new FocusEvent('focusout', { relatedTarget: btn }));
    btn.click();
    await nextTick();

    expect(currentValue.value).toBe('');
    expect(root.classList.contains('action-input--expanded')).toBe(false);

    // Refocus input, type, and submit via Enter -> stays expanded because input retains focus
    input.focus();
    input.dispatchEvent(new FocusEvent('focus'));
    input.value = 'Noch eins';
    input.dispatchEvent(new Event('input'));
    await nextTick();

    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', isComposing: false, cancelable: true })
    );
    await nextTick();

    expect(currentValue.value).toBe('');
    expect(root.classList.contains('action-input--expanded')).toBe(true);

    app.unmount();
  });

  it('resets expanded focus state when disabled becomes true', async () => {
    const isDisabled = ref(false);
    const app = createApp({
      render: () =>
        h(ActionInput, {
          modelValue: '',
          disabled: isDisabled.value,
        }),
    });
    app.use(pinia);
    app.mount(container);

    const root = container.querySelector('.action-input')!;
    const input = container.querySelector('input') as HTMLInputElement;

    input.focus();
    input.dispatchEvent(new FocusEvent('focus'));
    await nextTick();
    expect(root.classList.contains('action-input--expanded')).toBe(true);

    isDisabled.value = true;
    await nextTick();
    expect(root.classList.contains('action-input--expanded')).toBe(false);

    input.blur();
    isDisabled.value = false;
    await nextTick();
    expect(root.classList.contains('action-input--expanded')).toBe(false);

    app.unmount();
  });
});
