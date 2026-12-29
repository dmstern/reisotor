// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import { renderToString } from 'vue/server-renderer';
import { ACTION_ICONS } from '../../utils/actionIcons';
import ToggleSwitchCard from './ToggleSwitchCard.vue';

describe('ToggleSwitchCard primitive', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    setActivePinia(createPinia());
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
    document.body.innerHTML = '';
  });

  it('renders variants field, card and row with label, description and icon', async () => {
    const appField = createApp({
      render: () =>
        h(ToggleSwitchCard, {
          variant: 'field',
          label: 'Gemacht',
        }),
    });
    const htmlField = await renderToString(appField);
    expect(htmlField).toContain('toggle-switch-card--field');
    expect(htmlField).toContain('Gemacht');

    const appCard = createApp({
      render: () =>
        h(ToggleSwitchCard, {
          variant: 'card',
          label: 'Benachrichtigungen',
          description: 'Bei Änderungen sofort informieren',
          icon: ACTION_ICONS.done,
        }),
    });
    appCard.use(createPinia());
    const htmlCard = await renderToString(appCard);
    expect(htmlCard).toContain('toggle-switch-card--card');
    expect(htmlCard).toContain('Benachrichtigungen');
    expect(htmlCard).toContain('Bei Änderungen sofort informieren');
    expect(htmlCard).toContain('toggle-switch-card__icon');

    const appRow = createApp({
      render: () =>
        h(ToggleSwitchCard, {
          variant: 'row',
          label: 'Kompakte Zeile',
        }),
    });
    const htmlRow = await renderToString(appRow);
    expect(htmlRow).toContain('toggle-switch-card--row');
    expect(htmlRow).toContain('Kompakte Zeile');
  });

  it('toggles exactly once when clicking the inner switch button or the label', async () => {
    const model = ref(false);
    let updateCount = 0;

    const app = createApp({
      render: () =>
        h(ToggleSwitchCard, {
          id: 'test-switch-card',
          label: 'Gemacht',
          modelValue: model.value,
          'onUpdate:modelValue': (val: boolean) => {
            updateCount += 1;
            model.value = val;
          },
        }),
    });
    app.mount(container);
    await nextTick();

    const switchBtn = container.querySelector<HTMLButtonElement>('button[role="switch"]')!;
    const labelEl = container.querySelector<HTMLLabelElement>('label.toggle-switch-card')!;
    const labelTextEl = container.querySelector<HTMLElement>('.toggle-switch-card__label')!;

    expect(switchBtn).not.toBeNull();
    expect(labelEl.getAttribute('for')).toBe('test-switch-card');
    expect(switchBtn.getAttribute('aria-checked')).toBe('false');

    switchBtn.click();
    await nextTick();
    expect(updateCount).toBe(1);
    expect(model.value).toBe(true);
    expect(switchBtn.getAttribute('aria-checked')).toBe('true');

    labelTextEl.click();
    await nextTick();
    expect(updateCount).toBe(2);
    expect(model.value).toBe(false);
    expect(switchBtn.getAttribute('aria-checked')).toBe('false');

    app.unmount();
  });

  it('blocks toggling when disabled', async () => {
    const model = ref(false);
    let updateCount = 0;

    const app = createApp({
      render: () =>
        h(ToggleSwitchCard, {
          label: 'Gesperrt',
          disabled: true,
          modelValue: model.value,
          'onUpdate:modelValue': (val: boolean) => {
            updateCount += 1;
            model.value = val;
          },
        }),
    });
    app.mount(container);
    await nextTick();

    const switchBtn = container.querySelector<HTMLButtonElement>('button[role="switch"]')!;
    const labelTextEl = container.querySelector<HTMLElement>('.toggle-switch-card__label')!;
    expect(switchBtn.disabled).toBe(true);

    switchBtn.click();
    labelTextEl.click();
    await nextTick();

    expect(updateCount).toBe(0);
    expect(model.value).toBe(false);
    app.unmount();
  });

  it('sets is-modified and hides duplicate modified-dot in field variant', async () => {
    const appCard = createApp({
      render: () =>
        h(ToggleSwitchCard, {
          variant: 'card',
          label: 'Option',
          modified: true,
        }),
    });
    const htmlCard = await renderToString(appCard);
    expect(htmlCard).toContain('is-modified');
    expect(htmlCard).toContain('modified-dot');

    const appField = createApp({
      render: () =>
        h(ToggleSwitchCard, {
          variant: 'field',
          label: 'Gemacht',
          modified: true,
        }),
    });
    const htmlField = await renderToString(appField);
    expect(htmlField).toContain('is-modified');
    expect(htmlField).not.toContain('modified-dot');
  });

  it('links description, note and external hint to inner switch in reading order via aria-describedby', async () => {
    const app = createApp({
      render: () =>
        h(ToggleSwitchCard, {
          id: 'desc-switch',
          label: 'Mit Erklärung',
          description: 'Hilfetext für den Schalter',
          note: 'Zusätzlicher Datenschutzhinweis',
          ariaDescribedby: 'external-hint',
          noMargin: true,
        }),
    });
    const html = await renderToString(app);
    expect(html).toContain('toggle-switch-card--no-margin');
    expect(html).toContain('id="desc-switch-desc"');
    expect(html).toContain('id="desc-switch-note"');
    expect(html).toContain('Zusätzlicher Datenschutzhinweis');
    expect(html).toContain('aria-describedby="desc-switch-desc desc-switch-note external-hint"');
  });
});
