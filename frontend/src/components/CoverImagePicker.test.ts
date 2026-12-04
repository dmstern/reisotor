// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { createPinia } from 'pinia';
import CoverImagePicker, { buildDefaultImageSearchQuery } from './CoverImagePicker.vue';
import { api } from '../api/client';

vi.mock('../api/client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

function mountComponent(props: Record<string, unknown> = {}) {
  const pinia = createPinia();
  const container = document.createElement('div');
  document.body.appendChild(container);
  const app = createApp({
    render: () => h(CoverImagePicker, props),
  });
  app.use(pinia);
  app.mount(container);
  return {
    app,
    container,
    cleanUp: () => {
      app.unmount();
      container.remove();
      document.body.innerHTML = '';
    },
  };
}

describe('CoverImagePicker component', () => {
  it('renders placeholder when no image is set and button says "Bild hinzufügen"', () => {
    const { container, cleanUp } = mountComponent({
      modelValue: '',
      previewImage: null,
    });

    const btn = container.querySelector('.banner-edit-btn');
    expect(btn?.textContent).toContain('Bild hinzufügen');
    expect(container.querySelector('.placeholder')).not.toBeNull();

    cleanUp();
  });

  it('renders background style and button says "Bild bearbeiten" when modelValue is present', () => {
    const { container, cleanUp } = mountComponent({
      modelValue: 'https://example.com/banner.jpg',
    });

    const btn = container.querySelector('.banner-edit-btn');
    expect(btn?.textContent).toContain('Bild bearbeiten');
    const banner = container.querySelector('.form-image-banner') as HTMLElement;
    expect(banner.style.backgroundImage).toContain(
      '/api/images/proxy?url=' + encodeURIComponent('https://example.com/banner.jpg')
    );

    cleanUp();
  });

  it('opens modal on edit button click and shows delete and done buttons', async () => {
    const { container, cleanUp } = mountComponent({
      modelValue: 'https://example.com/banner.jpg',
    });

    const editBtn = container.querySelector('.banner-edit-btn') as HTMLButtonElement;
    editBtn.click();
    await nextTick();

    const deleteBtn = document.querySelector(
      '.image-submodal button.btn--danger'
    ) as HTMLButtonElement;
    expect(deleteBtn).not.toBeNull();
    expect(deleteBtn.textContent).toContain('Entfernen');
    expect(deleteBtn.getAttribute('aria-label')).toBe('Bild entfernen');
    expect(deleteBtn.disabled).toBe(false);

    const doneButtons = Array.from(
      document.querySelectorAll('.image-submodal button')
    ) as HTMLButtonElement[];
    const doneBtn = doneButtons.find((b) => b.textContent?.includes('Fertig'));
    expect(doneBtn).toBeDefined();
    expect(doneBtn?.disabled).toBe(false);

    cleanUp();
  });

  it('disables delete and done buttons when an upload is in progress', async () => {
    const onUpdateUploading = vi.fn();
    const { container, cleanUp } = mountComponent({
      modelValue: 'https://example.com/banner.jpg',
      'onUpdate:uploading': onUpdateUploading,
    });

    const editBtn = container.querySelector('.banner-edit-btn') as HTMLButtonElement;
    editBtn.click();
    await nextTick();

    const fileInput = document.querySelector(
      '.image-submodal input[type="file"]'
    ) as HTMLInputElement;
    expect(fileInput).not.toBeNull();

    const testFile = new File(['content'], 'test.png', { type: 'image/png' });
    Object.defineProperty(fileInput, 'files', {
      value: [testFile],
      configurable: true,
    });
    fileInput.dispatchEvent(new Event('change'));
    await nextTick();

    expect(onUpdateUploading).toHaveBeenCalledWith(true);

    const deleteBtn = document.querySelector(
      '.image-submodal button.btn--danger'
    ) as HTMLButtonElement;
    expect(deleteBtn.disabled).toBe(true);

    const doneButtons = Array.from(
      document.querySelectorAll('.image-submodal button')
    ) as HTMLButtonElement[];
    const doneBtn = doneButtons.find((b) => b.textContent?.includes('Fertig'));
    expect(doneBtn?.disabled).toBe(true);

    cleanUp();
  });

  it('browses through initialSuggestions with next and prev buttons', async () => {
    const onUpdateModelValue = vi.fn();
    const suggestions = [
      'https://example.com/photo1.jpg',
      'https://example.com/photo2.jpg',
      'https://example.com/photo3.jpg',
    ];
    const { container, cleanUp } = mountComponent({
      modelValue: suggestions[0],
      initialSuggestions: suggestions,
      'onUpdate:modelValue': onUpdateModelValue,
    });

    const editBtn = container.querySelector('.banner-edit-btn') as HTMLButtonElement;
    editBtn.click();
    await nextTick();

    const browseBar = document.querySelector('.suggestion-browse-bar');
    expect(browseBar).not.toBeNull();
    expect(document.querySelector('.browse-counter')?.textContent).toContain('Vorschlag 1 von 3');

    // Prev button should be disabled at first item
    const prevBtn = document.querySelector(
      '.browse-buttons button[title*="vorherigen"]'
    ) as HTMLButtonElement;
    expect(prevBtn.disabled).toBe(true);
    expect(prevBtn.textContent).toContain('Vorheriges Bild');

    const nextBtn = document.querySelector(
      '.browse-buttons button[title*="Nächstes Bild"]'
    ) as HTMLButtonElement;
    expect(nextBtn.disabled).toBe(false);
    expect(nextBtn.textContent).toContain('Nächstes Bild');

    // Click next -> advances to suggestion 2
    nextBtn.click();
    await nextTick();
    expect(onUpdateModelValue).toHaveBeenCalledWith(suggestions[1]);

    cleanUp();
  });

  it('displays modified state and allows resetting image via reset button', async () => {
    const onUpdateModelValue = vi.fn();
    const { container, cleanUp } = mountComponent({
      modelValue: 'https://example.com/new.jpg',
      initialValue: 'https://example.com/original.jpg',
      'onUpdate:modelValue': onUpdateModelValue,
    });

    // Banner should be marked modified
    const banner = container.querySelector('.form-image-banner');
    expect(banner?.classList.contains('is-modified')).toBe(true);
    expect(banner?.querySelector('.banner-badge-modified')?.textContent).toContain('Bild geändert');

    // Banner reset button
    const bannerResetBtn = banner?.querySelector('.banner-reset-btn') as HTMLButtonElement;
    expect(bannerResetBtn).not.toBeNull();
    bannerResetBtn.click();
    expect(onUpdateModelValue).toHaveBeenCalledWith('https://example.com/original.jpg');

    // Open modal
    const editBtn = container.querySelector('.banner-edit-btn') as HTMLButtonElement;
    editBtn.click();
    await nextTick();

    // Dialog should have preview badge and modal reset button
    expect(document.querySelector('.dialog-preview-badge')?.textContent).toContain('Bild geändert');
    const modalResetBtn = Array.from(document.querySelectorAll('.image-submodal button')).find(
      (b) => b.textContent?.includes('Zurücksetzen')
    ) as HTMLButtonElement;
    expect(modalResetBtn).toBeDefined();
    expect(modalResetBtn.getAttribute('aria-label')).toBe('Änderungen am Bild zurücksetzen');

    const actionButtons = Array.from(
      document.querySelectorAll('.image-submodal .actions-row button')
    ) as HTMLButtonElement[];
    expect(actionButtons.map((b) => b.textContent?.trim())).toEqual([
      'Entfernen',
      'Zurücksetzen',
      'Fertig',
    ]);

    modalResetBtn.click();
    expect(onUpdateModelValue).toHaveBeenCalledWith('https://example.com/original.jpg');

    cleanUp();
  });

  it('fetches suggestions from API when searchContext is provided', async () => {
    const onUpdateModelValue = vi.fn();
    vi.mocked(api.get).mockResolvedValueOnce({
      name: 'Eiffel Tower',
      imageUrl: 'https://example.com/eiffel1.jpg',
      images: ['https://example.com/eiffel1.jpg', 'https://example.com/eiffel2.jpg'],
    });

    const { container, cleanUp } = mountComponent({
      modelValue: '',
      searchContext: { name: 'Eiffel Tower' },
      'onUpdate:modelValue': onUpdateModelValue,
    });

    const editBtn = container.querySelector('.banner-edit-btn') as HTMLButtonElement;
    editBtn.click();
    await nextTick();

    const nextBtn = document.querySelector(
      '.browse-buttons button[title*="Nächstes Bild"]'
    ) as HTMLButtonElement;
    expect(nextBtn).not.toBeNull();

    await nextBtn.click();
    await nextTick();

    expect(api.get).toHaveBeenCalledWith(
      expect.stringContaining('/spots/preview?name=Eiffel+Tower')
    );
    expect(api.get).toHaveBeenCalledWith(expect.stringContaining('variant=banner'));
    expect(onUpdateModelValue).toHaveBeenCalledWith('https://example.com/eiffel1.jpg');

    cleanUp();
  });

  it('passes variant=polaroid when configured as polaroid variant', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      name: 'Colosseum',
      imageUrl: 'https://example.com/colosseum.jpg',
      images: ['https://example.com/colosseum.jpg'],
    });

    const { container, cleanUp } = mountComponent({
      modelValue: '',
      variant: 'polaroid',
      searchContext: { name: 'Colosseum' },
    });

    const editBtn = container.querySelector('.banner-edit-btn') as HTMLButtonElement;
    editBtn.click();
    await nextTick();

    const nextBtn = document.querySelector(
      '.browse-buttons button[title*="Nächstes Bild"]'
    ) as HTMLButtonElement;
    await nextBtn.click();
    await nextTick();

    expect(api.get).toHaveBeenCalledWith(expect.stringContaining('variant=polaroid'));

    cleanUp();
  });

  it('pre-fills search input with searchContext name and allows executing custom search', async () => {
    const onUpdateModelValue = vi.fn();
    vi.mocked(api.get).mockResolvedValueOnce({
      name: 'Louvre',
      imageUrl: 'https://example.com/louvre1.jpg',
      images: ['https://example.com/louvre1.jpg', 'https://example.com/louvre2.jpg'],
    });

    const { container, cleanUp } = mountComponent({
      modelValue: '',
      searchContext: { name: 'Eiffel Tower', city: 'Paris' },
      'onUpdate:modelValue': onUpdateModelValue,
    });

    const editBtn = container.querySelector('.banner-edit-btn') as HTMLButtonElement;
    editBtn.click();
    await nextTick();

    const searchInput = document.querySelector('.browse-search-input') as HTMLInputElement;
    expect(searchInput).not.toBeNull();
    expect(searchInput.value).toBe('Eiffel Tower Paris');

    searchInput.value = 'Louvre';
    searchInput.dispatchEvent(new Event('input'));
    await nextTick();

    const searchBtn = Array.from(document.querySelectorAll('.browse-search-row button')).find((b) =>
      b.textContent?.includes('Suchen')
    ) as HTMLButtonElement;
    expect(searchBtn).toBeDefined();

    searchBtn.click();
    await nextTick();
    await nextTick();

    expect(api.get).toHaveBeenCalledWith(
      expect.stringContaining('/spots/preview?name=Louvre&city=Paris')
    );
    expect(onUpdateModelValue).toHaveBeenCalledWith('https://example.com/louvre1.jpg');
    expect(document.querySelector('.browse-counter')?.textContent).toContain('Vorschlag 1 von 2');

    cleanUp();
  });

  it('switches search button variant dynamically between secondary and primary when query changes', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      name: 'Louvre',
      imageUrl: 'https://example.com/louvre.jpg',
      images: ['https://example.com/louvre.jpg'],
    });

    const { container, cleanUp } = mountComponent({
      modelValue: '',
      searchContext: { name: 'Eiffel Tower' },
      initialSuggestions: ['https://example.com/eiffel.jpg'],
    });

    const editBtn = container.querySelector('.banner-edit-btn') as HTMLButtonElement;
    editBtn.click();
    await nextTick();

    const searchBtn = Array.from(document.querySelectorAll('.browse-search-row button')).find((b) =>
      b.textContent?.includes('Suchen')
    ) as HTMLButtonElement;
    expect(searchBtn).toBeDefined();

    // With initial suggestions matching the default search query, the button is secondary
    expect(searchBtn.classList.contains('btn--secondary')).toBe(true);
    expect(searchBtn.classList.contains('btn--primary')).toBe(false);

    // When the user edits the search query, the button becomes primary
    const searchInput = document.querySelector('.browse-search-input') as HTMLInputElement;
    searchInput.value = 'Louvre';
    searchInput.dispatchEvent(new Event('input'));
    await nextTick();

    expect(searchBtn.classList.contains('btn--primary')).toBe(true);
    expect(searchBtn.classList.contains('btn--secondary')).toBe(false);

    // After running the search, it reverts back to secondary
    searchBtn.click();
    await nextTick();
    await nextTick();

    expect(searchBtn.classList.contains('btn--secondary')).toBe(true);
    expect(searchBtn.classList.contains('btn--primary')).toBe(false);

    cleanUp();
  });

  it('starts search button as secondary and preserves existing image when initialSuggestions is empty', async () => {
    const onUpdateModelValue = vi.fn();
    vi.mocked(api.get).mockResolvedValueOnce({
      name: 'Lissabon, Portugal',
      imageUrl: 'https://example.com/lissabon2.jpg',
      images: ['https://example.com/lissabon2.jpg'],
    });

    const { container, cleanUp } = mountComponent({
      modelValue: '/demo/lissabon.jpg',
      searchContext: { name: 'Lissabon, Portugal' },
      'onUpdate:modelValue': onUpdateModelValue,
    });

    const editBtn = container.querySelector('.banner-edit-btn') as HTMLButtonElement;
    editBtn.click();
    await nextTick();

    const searchBtn = document.querySelector('.browse-search-btn') as HTMLButtonElement;
    expect(searchBtn).not.toBeNull();
    expect(searchBtn.classList.contains('btn--secondary')).toBe(true);
    expect(searchBtn.classList.contains('btn--primary')).toBe(false);

    const searchInput = document.querySelector('.browse-search-input') as HTMLInputElement;
    searchInput.value = 'Lissabon Küste';
    searchInput.dispatchEvent(new Event('input'));
    await nextTick();

    expect(searchBtn.classList.contains('btn--primary')).toBe(true);
    expect(searchBtn.classList.contains('btn--secondary')).toBe(false);

    searchInput.value = 'Lissabon, Portugal';
    searchInput.dispatchEvent(new Event('input'));
    await nextTick();

    expect(searchBtn.classList.contains('btn--secondary')).toBe(true);

    const nextBtn = document.querySelector(
      '.browse-buttons button[title*="Nächstes Bild"]'
    ) as HTMLButtonElement;
    await nextBtn.click();
    await nextTick();
    await nextTick();

    expect(onUpdateModelValue).toHaveBeenCalledWith('https://example.com/lissabon2.jpg');

    const prevBtn = document.querySelector(
      '.browse-buttons button[title*="vorherigen"]'
    ) as HTMLButtonElement;
    expect(prevBtn.disabled).toBe(false);
    await prevBtn.click();
    await nextTick();

    expect(onUpdateModelValue).toHaveBeenCalledWith('/demo/lissabon.jpg');

    cleanUp();
  });

  it('triggers custom search when search query changed and user clicks next suggestion', async () => {
    const onUpdateModelValue = vi.fn();
    vi.mocked(api.get).mockResolvedValueOnce({
      name: 'Arc de Triomphe',
      imageUrl: 'https://example.com/arc1.jpg',
      images: ['https://example.com/arc1.jpg'],
    });

    const { container, cleanUp } = mountComponent({
      modelValue: '',
      searchContext: { name: 'Eiffel Tower' },
      'onUpdate:modelValue': onUpdateModelValue,
    });

    const editBtn = container.querySelector('.banner-edit-btn') as HTMLButtonElement;
    editBtn.click();
    await nextTick();

    const searchInput = document.querySelector('.browse-search-input') as HTMLInputElement;
    searchInput.value = 'Arc de Triomphe';
    searchInput.dispatchEvent(new Event('input'));
    await nextTick();

    const nextBtn = document.querySelector(
      '.browse-buttons button[title*="Nächstes Bild"]'
    ) as HTMLButtonElement;
    await nextBtn.click();
    await nextTick();
    await nextTick();

    expect(api.get).toHaveBeenCalledWith(
      expect.stringContaining('/spots/preview?name=Arc+de+Triomphe')
    );
    expect(onUpdateModelValue).toHaveBeenCalledWith('https://example.com/arc1.jpg');

    cleanUp();
  });

  it('triggers custom search when search query changed and user clicks prev suggestion', async () => {
    const onUpdateModelValue = vi.fn();
    vi.mocked(api.get).mockResolvedValueOnce({
      name: 'Flughafen Lissabon',
      imageUrl: 'https://example.com/lisbon_airport.jpg',
      images: ['https://example.com/lisbon_airport.jpg'],
    });

    const { container, cleanUp } = mountComponent({
      modelValue: 'https://example.com/item2.jpg',
      initialSuggestions: ['https://example.com/item1.jpg', 'https://example.com/item2.jpg'],
      searchContext: { name: 'Lissabon (LIS)' },
      'onUpdate:modelValue': onUpdateModelValue,
    });

    const editBtn = container.querySelector('.banner-edit-btn') as HTMLButtonElement;
    editBtn.click();
    await nextTick();

    const searchInput = document.querySelector('.browse-search-input') as HTMLInputElement;
    searchInput.value = 'Lissabon (LIS) Flughafen';
    searchInput.dispatchEvent(new Event('input'));
    await nextTick();

    const prevBtn = document.querySelector(
      '.browse-buttons button[title*="vorherigen"]'
    ) as HTMLButtonElement;
    await prevBtn.click();
    await nextTick();
    await nextTick();

    expect(api.get).toHaveBeenCalledWith(
      expect.stringContaining('/spots/preview?name=Lissabon+%28LIS%29+Flughafen')
    );
    expect(onUpdateModelValue).toHaveBeenCalledWith('https://example.com/lisbon_airport.jpg');

    cleanUp();
  });

  it('displays message when search finds no images', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      name: 'UnbekannterOrtXYZ',
      imageUrl: null,
      images: [],
    });

    const { container, cleanUp } = mountComponent({
      modelValue: 'https://example.com/existing.jpg',
      searchContext: { name: 'Eiffel' },
    });

    const editBtn = container.querySelector('.banner-edit-btn') as HTMLButtonElement;
    editBtn.click();
    await nextTick();

    const searchInput = document.querySelector('.browse-search-input') as HTMLInputElement;
    searchInput.value = 'UnbekannterOrtXYZ';
    searchInput.dispatchEvent(new Event('input'));
    await nextTick();

    const searchBtn = Array.from(document.querySelectorAll('.browse-search-row button')).find((b) =>
      b.textContent?.includes('Suchen')
    ) as HTMLButtonElement;
    await searchBtn.click();
    await nextTick();
    await nextTick();

    const msg = document.querySelector('.browse-msg');
    expect(msg?.textContent).toContain('Keine Bilder für „UnbekannterOrtXYZ“ gefunden.');

    cleanUp();
  });

  it('renders loading overlay with spinner and default text when loading is true', () => {
    const { container, cleanUp } = mountComponent({
      modelValue: '',
      loading: true,
    });

    const overlay = container.querySelector('.banner-loading-overlay');
    expect(overlay).not.toBeNull();
    expect(overlay?.textContent).toContain('Bild wird gesucht…');
    expect(container.querySelector('.banner-edit-btn')).toBeNull();

    cleanUp();
  });

  it('customizes loadingText when provided', () => {
    const { container, cleanUp } = mountComponent({
      modelValue: '',
      loading: true,
      loadingText: 'Flughafenbild wird geladen…',
    });

    const overlay = container.querySelector('.banner-loading-overlay');
    expect(overlay?.textContent).toContain('Flughafenbild wird geladen…');

    cleanUp();
  });

  describe('buildDefaultImageSearchQuery', () => {
    it('combines name, city, and category without duplicates', () => {
      expect(
        buildDefaultImageSearchQuery({
          name: 'Trinkteufel',
          city: 'Berlin',
          category: 'Nachtleben',
        })
      ).toBe('Trinkteufel Berlin Nachtleben');

      expect(
        buildDefaultImageSearchQuery({
          name: 'Flughafen Berlin Brandenburg',
          city: 'Berlin',
          category: 'Flughafen',
        })
      ).toBe('Flughafen Berlin Brandenburg');

      expect(buildDefaultImageSearchQuery({ name: 'Sesamstraße' })).toBe('Sesamstraße');
      expect(buildDefaultImageSearchQuery(undefined)).toBe('');
    });
  });
});
