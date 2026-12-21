// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createPinia } from 'pinia';
import PickerMenu from './PickerMenu.vue';
import Modal from '../Modal.vue';

describe('PickerMenu', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('focuses first focusable item on mount, navigates with arrow keys, and restores focus on Escape', async () => {
    const isOpen = ref(false);
    const container = document.createElement('div');
    document.body.appendChild(container);

    const app = createApp({
      render: () =>
        h('div', [
          h(
            'button',
            {
              type: 'button',
              class: 'trigger-btn',
              onClick: () => {
                isOpen.value = true;
              },
            },
            'Menü öffnen'
          ),
          isOpen.value
            ? h(
                PickerMenu,
                {
                  onClose: () => {
                    isOpen.value = false;
                  },
                },
                () => [
                  h('button', { type: 'button', class: 'item-1' }, 'Erster Eintrag'),
                  h('button', { type: 'button', class: 'item-2' }, 'Zweiter Eintrag'),
                  h('button', { type: 'button', class: 'item-3' }, 'Dritter Eintrag'),
                ]
              )
            : null,
        ]),
    });
    app.mount(container);

    const trigger = container.querySelector('.trigger-btn') as HTMLButtonElement;
    trigger.focus();
    trigger.click();
    await nextTick();
    await nextTick();

    const backdrop = document.querySelector('.picker-backdrop') as HTMLElement;
    expect(backdrop).toBeTruthy();
    expect(backdrop.getAttribute('aria-hidden')).toBe('true');
    expect(backdrop.getAttribute('tabindex')).toBeNull();

    const item1 = document.querySelector('.item-1') as HTMLButtonElement;
    const item2 = document.querySelector('.item-2') as HTMLButtonElement;
    const item3 = document.querySelector('.item-3') as HTMLButtonElement;
    expect(document.activeElement).toBe(item1);

    const menuEl = document.querySelector('.picker-menu') as HTMLElement;
    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(item2);

    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    expect(document.activeElement).toBe(item3);

    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(document.activeElement).toBe(item1);

    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(document.activeElement).toBe(item3);

    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    );
    await nextTick();

    expect(isOpen.value).toBe(false);
    expect(document.activeElement).toBe(trigger);

    app.unmount();
    container.remove();
  });

  it('closes only the nested PickerMenu on Escape inside a Modal without closing the Modal', async () => {
    const modalOpen = ref(true);
    const menuOpen = ref(false);
    const pinia = createPinia();
    const container = document.createElement('div');
    document.body.appendChild(container);

    const app = createApp({
      render: () =>
        h(
          Modal,
          {
            modelValue: modalOpen.value,
            title: 'Test-Modal',
            'onUpdate:modelValue': (val: boolean) => {
              modalOpen.value = val;
            },
          },
          {
            default: () =>
              h('div', [
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'inside-trigger',
                    onClick: () => {
                      menuOpen.value = true;
                    },
                  },
                  'Popover öffnen'
                ),
                menuOpen.value
                  ? h(
                      PickerMenu,
                      {
                        onClose: () => {
                          menuOpen.value = false;
                        },
                      },
                      () => [h('button', { type: 'button', class: 'menu-action' }, 'Aktion')]
                    )
                  : null,
              ]),
          }
        ),
    });
    app.use(pinia);
    app.mount(container);
    await nextTick();

    const insideTrigger = document.querySelector('.inside-trigger') as HTMLButtonElement;
    insideTrigger.focus();
    insideTrigger.click();
    await nextTick();
    await nextTick();

    expect(menuOpen.value).toBe(true);
    expect(modalOpen.value).toBe(true);
    expect(document.activeElement).toBe(document.querySelector('.menu-action'));

    // Erstes Escape: nur das Popover schließt, Modal bleibt offen, Fokus zurück auf Trigger im Modal
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    );
    await nextTick();

    expect(menuOpen.value).toBe(false);
    expect(modalOpen.value).toBe(true);
    expect(document.activeElement).toBe(insideTrigger);

    // Zweites Escape: jetzt schließt das Modal
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    );
    await nextTick();

    expect(modalOpen.value).toBe(false);

    app.unmount();
    container.remove();
  });

  it('supports persistent :open prop for mount/unmount transitions and immediate Escape focus restore', async () => {
    const isOpen = ref(false);
    const container = document.createElement('div');
    document.body.appendChild(container);

    const app = createApp({
      render: () =>
        h('div', [
          h(
            'button',
            {
              type: 'button',
              class: 'persistent-trigger',
              onClick: () => {
                isOpen.value = true;
              },
            },
            'Menü öffnen'
          ),
          h(
            PickerMenu,
            {
              open: isOpen.value,
              onClose: () => {
                isOpen.value = false;
              },
            },
            () => [h('button', { type: 'button', class: 'persistent-item-1' }, 'Erster Eintrag')]
          ),
        ]),
    });
    app.mount(container);
    await nextTick();

    expect(document.querySelector('.picker-menu')).toBeNull();

    const trigger = container.querySelector('.persistent-trigger') as HTMLButtonElement;
    trigger.focus();
    trigger.click();
    await nextTick();
    await nextTick();

    expect(document.querySelector('.picker-menu')).toBeTruthy();
    expect(document.activeElement).toBe(document.querySelector('.persistent-item-1'));

    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    );
    await nextTick();

    expect(isOpen.value).toBe(false);
    expect(document.activeElement).toBe(trigger);

    app.unmount();
    container.remove();
  });
});
