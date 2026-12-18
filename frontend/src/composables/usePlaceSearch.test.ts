// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import {
  detectWheelchairQueryKeyword,
  usePlaceSearch,
  type PlaceSearchResult,
} from './usePlaceSearch';
import { useErrorNotifier } from './useErrorNotifier';

describe('usePlaceSearch', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
    useErrorNotifier().clearErrors();
  });

  afterEach(() => {
    useErrorNotifier().clearErrors();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('initializes with default state', () => {
    const search = usePlaceSearch();
    expect(search.inputText.value).toBe('');
    expect(search.isSearching.value).toBe(false);
    expect(search.isOpen.value).toBe(false);
    expect(search.results.value).toEqual([]);
    expect(search.activeIndex.value).toBe(-1);
    expect(search.selectedPlace.value).toBeNull();
    expect(search.shortlinkDetected.value).toBe(false);
  });

  it('recognizes maps link with coordinates and calls onMapsLinkResolved', () => {
    const onMapsLinkResolved = vi.fn();
    const onMapsLinkInput = vi.fn();
    const search = usePlaceSearch({ onMapsLinkResolved, onMapsLinkInput });

    search.handleInput('https://maps.google.com/?q=48.2082,16.3738');

    expect(onMapsLinkInput).toHaveBeenCalledWith('https://maps.google.com/?q=48.2082,16.3738');
    expect(onMapsLinkResolved).toHaveBeenCalledWith(
      { lat: 48.2082, lng: 16.3738 },
      'https://maps.google.com/?q=48.2082,16.3738'
    );
    expect(search.isSearching.value).toBe(false);
    expect(search.isOpen.value).toBe(false);
  });

  it('detects shortlinks without calling places API', () => {
    const search = usePlaceSearch();
    search.handleInput('https://maps.app.goo.gl/xyz123');

    expect(search.shortlinkDetected.value).toBe(true);
    expect(search.isSearching.value).toBe(false);
  });

  it('detects booking links, sets bookingLinkDetected and notifies callbacks (issue #607)', () => {
    const onMapsLinkInput = vi.fn();
    const onBookingLinkInput = vi.fn();
    const search = usePlaceSearch({ onMapsLinkInput, onBookingLinkInput });
    const bookingUrl = 'https://www.booking.com/hotel/at/hotel-sacher-wien.html';

    search.handleInput(bookingUrl);

    expect(search.bookingLinkDetected.value).toBe(true);
    expect(search.shortlinkDetected.value).toBe(false);
    expect(search.isSearching.value).toBe(false);
    expect(onBookingLinkInput).toHaveBeenCalledWith(bookingUrl);
    expect(onMapsLinkInput).toHaveBeenCalledWith(bookingUrl);
  });

  it('detects HappyCow place links, sets detectedPlaceLink and skips place search (issue #974)', () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy;
    const onMapsLinkInput = vi.fn();
    const onPlaceLinkInput = vi.fn();
    const search = usePlaceSearch({ onMapsLinkInput, onPlaceLinkInput });
    const happyCowUrl = 'https://www.happycow.net/reviews/vielsinn-wismar-341900';

    search.handleInput(happyCowUrl);
    vi.advanceTimersByTime(500);

    expect(search.detectedPlaceLink.value).toEqual({
      provider: 'happycow',
      label: 'HappyCow',
    });
    expect(search.bookingLinkDetected.value).toBe(false);
    expect(search.isSearching.value).toBe(false);
    expect(onPlaceLinkInput).toHaveBeenCalledWith(happyCowUrl, 'happycow');
    expect(onMapsLinkInput).toHaveBeenCalledWith(happyCowUrl);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('does not trigger search for inputs under 2 chars', () => {
    const search = usePlaceSearch();
    search.handleInput('a');
    vi.advanceTimersByTime(500);

    expect(search.isSearching.value).toBe(false);
    expect(search.results.value).toEqual([]);
  });

  it('debounces place search by 300ms', async () => {
    const mockResults: PlaceSearchResult[] = [
      { name: 'Wien', formatted_address: 'Wien, Österreich', lat: 48.2, lng: 16.37 },
    ];
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockResults,
    } as unknown as Response);

    const search = usePlaceSearch();
    search.handleInput('Wien');

    expect(search.isSearching.value).toBe(true);
    expect(globalThis.fetch).not.toHaveBeenCalled();

    vi.advanceTimersByTime(300);
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/places/search?q=Wien'),
      expect.any(Object)
    );

    await vi.advanceTimersByTimeAsync(0);
    expect(search.results.value).toEqual(mockResults);
    expect(search.isOpen.value).toBe(true);
    expect(search.isSearching.value).toBe(false);
  });

  it('handles keyboard navigation: ArrowDown, ArrowUp, Enter, Escape', () => {
    const onSelectPlace = vi.fn();
    const search = usePlaceSearch({ onSelectPlace });

    const mockPlace: PlaceSearchResult = {
      name: 'Stephansdom',
      formatted_address: 'Stephansplatz 1',
      lat: 48.2085,
      lng: 16.3731,
    };
    search.results.value = [mockPlace];

    // ArrowDown when closed opens dropdown
    search.onKeydown(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    expect(search.isOpen.value).toBe(true);
    expect(search.activeIndex.value).toBe(0);

    // Escape closes dropdown
    search.onKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(search.isOpen.value).toBe(false);

    // Reopen and press Enter to select
    search.isOpen.value = true;
    search.activeIndex.value = 0;
    search.onKeydown(new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(onSelectPlace).toHaveBeenCalledWith(mockPlace);
    expect(search.selectedPlace.value).toEqual(mockPlace);
    expect(search.isOpen.value).toBe(false);
    expect(search.inputText.value).toBe('');
  });

  it('clears state on resetSearch and clearSearch', () => {
    const search = usePlaceSearch();
    search.inputText.value = 'Wien';
    search.isOpen.value = true;
    search.results.value = [{ name: 'Wien', formatted_address: 'Wien', lat: 48, lng: 16 }];
    search.shortlinkDetected.value = true;

    search.clearSearch();

    expect(search.inputText.value).toBe('');
    expect(search.isOpen.value).toBe(false);
    expect(search.results.value).toEqual([]);
    expect(search.shortlinkDetected.value).toBe(false);
    expect(search.hasMore.value).toBe(false);
    expect(search.isLoadingMore.value).toBe(false);
  });

  it('supports lazy loading with hasMore and loadMore', async () => {
    const page1 = Array.from({ length: 10 }, (_, i) => ({
      id: `id-${i}`,
      name: `Cafe ${i}`,
      formatted_address: `Address ${i}`,
      lat: 52 + i * 0.01,
      lng: 13 + i * 0.01,
    }));
    const page2 = Array.from({ length: 5 }, (_, i) => ({
      id: `id-${i + 10}`,
      name: `Cafe ${i + 10}`,
      formatted_address: `Address ${i + 10}`,
      lat: 52.2 + i * 0.01,
      lng: 13.2 + i * 0.01,
    }));

    const requestedUrls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        requestedUrls.push(url);

        if (url.includes('offset=10')) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve(page2),
          });
        }

        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(page1),
        });
      })
    );

    const search = usePlaceSearch();
    search.handleInput('cafe berlin', true);

    await vi.waitFor(() => {
      expect(search.results.value.length).toBe(10);
      expect(search.hasMore.value).toBe(true);
    });

    expect(requestedUrls[0]).toContain('/api/places/search?q=cafe%20berlin&limit=10');

    await search.loadMore();

    expect(requestedUrls[1]).toContain('/api/places/search?q=cafe%20berlin&limit=10&offset=10');
    expect(search.results.value.length).toBe(15);
    expect(search.hasMore.value).toBe(false); // second batch had 5 (<10)
  });

  it('keeps isSearching true when an earlier in-flight request is aborted by a newer query', async () => {
    let resolveFirstFetch: ((value: Response) => void) | null = null;
    let callCount = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => {
        callCount++;

        if (callCount === 1) {
          return new Promise<Response>((resolve, reject) => {
            resolveFirstFetch = resolve;
            init?.signal?.addEventListener('abort', () => {
              reject(new DOMException('The operation was aborted.', 'AbortError'));
            });
          });
        }

        return Promise.resolve({
          ok: true,
          json: async () => [
            { name: 'Wismar', formatted_address: 'Wismar, Deutschland', lat: 53.89, lng: 11.46 },
          ],
        } as unknown as Response);
      })
    );

    const search = usePlaceSearch();
    search.handleInput('wis', true);
    expect(search.isSearching.value).toBe(true);

    // User continues typing while the first request is still in-flight
    search.handleInput('wismar');
    expect(search.isSearching.value).toBe(true);

    // Flush microtasks for aborted first fetch's catch/finally
    await vi.advanceTimersByTimeAsync(0);
    expect(search.isSearching.value).toBe(true);
    expect(resolveFirstFetch).not.toBeNull();

    // Advance debounce for second query and finish
    await vi.advanceTimersByTimeAsync(300);
    expect(search.isSearching.value).toBe(false);
    expect(search.results.value).toHaveLength(1);
    expect(search.results.value[0].name).toBe('Wismar');
  });

  it('captures X-Places-Error outage, notifies useErrorNotifier, and opens feedback on reportSearchError', async () => {
    const { recentErrors, isFeedbackModalOpen } = useErrorNotifier();

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        headers: new Headers({ 'X-Places-Error': 'photon:timeout;nominatim:http_503' }),
        json: async () => [],
      })
    );

    const search = usePlaceSearch();
    search.handleInput('Wismar', true);
    await vi.advanceTimersByTimeAsync(0);

    expect(search.results.value).toEqual([]);
    expect(search.isOpen.value).toBe(true);
    expect(search.searchError.value).not.toBeNull();
    expect(search.searchError.value?.summary).toBe('Ortssuche momentan nicht erreichbar');
    expect(recentErrors.value.length).toBeGreaterThanOrEqual(1);

    search.reportSearchError();
    expect(isFeedbackModalOpen.value).toBe(true);
  });

  it('captures HTTP 500 or network failure, opens dropdown, and clears error on subsequent success', async () => {
    let shouldFail = true;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        if (shouldFail) {
          return Promise.reject(new Error('Network down'));
        }

        return Promise.resolve({
          ok: true,
          headers: new Headers(),
          json: async () => [
            { name: 'Wismar', formatted_address: 'Wismar, Deutschland', lat: 53.89, lng: 11.46 },
          ],
        });
      })
    );

    const search = usePlaceSearch();
    search.handleInput('Wismar', true);
    await vi.advanceTimersByTimeAsync(0);

    expect(search.searchError.value).not.toBeNull();
    expect(search.isOpen.value).toBe(true);

    shouldFail = false;
    search.handleInput('Wismar', true);
    await vi.advanceTimersByTimeAsync(0);

    expect(search.searchError.value).toBeNull();
    expect(search.results.value).toHaveLength(1);
  });

  it('ignores HTTP 401 without setting searchError or notifying useErrorNotifier', async () => {
    const { recentErrors } = useErrorNotifier();

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        headers: new Headers(),
      })
    );

    const search = usePlaceSearch();
    search.handleInput('Wismar', true);
    await vi.advanceTimersByTimeAsync(0);

    expect(search.results.value).toEqual([]);
    expect(search.isOpen.value).toBe(false);
    expect(search.searchError.value).toBeNull();
    expect(recentErrors.value).toEqual([]);
  });

  it('appends vegan=yes / vegan=only when veganFilter is set or vegan=true on keyword and supports empty proximity search', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers(),
      json: async () => [
        {
          id: 'osm:1',
          name: 'Green Leaf Bistro',
          formatted_address: 'Hauptstr. 1, Berlin',
          lat: 52.52,
          lng: 13.4,
          category: 'Restaurant',
          vegan: 'only',
        },
      ],
    });
    vi.stubGlobal('fetch', fetchMock);

    const search = usePlaceSearch({
      proximityBias: ref({ lat: 52.52, lng: 13.4 }),
    });

    search.setVeganFilter('yes');
    await vi.advanceTimersByTimeAsync(0);

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/places/search?q=&limit=10&vegan=yes&lat=52.52&lng=13.4',
      expect.any(Object)
    );
    expect(search.isVeganSearchActive.value).toBe(true);
    expect(search.results.value[0]?.vegan).toBe('only');

    search.hasMore.value = true;
    await search.loadMore();
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/places/search?q=&limit=10&offset=1&vegan=yes&lat=52.52&lng=13.4'
    );

    search.setVeganFilter('only');
    await vi.advanceTimersByTimeAsync(0);
    expect(search.isOpen.value).toBe(true);
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/places/search?q=&limit=10&vegan=only&lat=52.52&lng=13.4',
      expect.any(Object)
    );

    search.setVeganFilter('all');
    expect(search.results.value).toEqual([]);
    expect(search.isOpen.value).toBe(false);

    search.handleInput('veganes Café', true);
    await vi.advanceTimersByTimeAsync(0);
    expect(search.isVeganSearchActive.value).toBe(true);
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/places/search?q=veganes%20Caf%C3%A9&limit=10&vegan=true&lat=52.52&lng=13.4',
      expect.any(Object)
    );

    search.resetSearch();
    expect(search.veganFilter.value).toBe('all');
    expect(search.isVeganSearchActive.value).toBe(false);
  });

  it('keeps dropdown open with prompt when veganFilter is set without query or proximityBias', () => {
    const search = usePlaceSearch();
    search.setVeganFilter('yes');

    expect(search.isOpen.value).toBe(true);
    expect(search.hasSearched.value).toBe(false);
    expect(search.results.value).toEqual([]);
  });

  it('closes dropdown cleanly and discards stale loadMore responses after setVeganFilter("all")', async () => {
    let resolveLoadMore!: (value: unknown) => void;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        headers: new Headers(),
        json: async () => [
          {
            id: 'osm:1',
            name: 'Green Leaf Bistro',
            formatted_address: 'Hauptstr. 1, Berlin',
            lat: 52.52,
            lng: 13.4,
            vegan: 'only',
          },
        ],
      })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveLoadMore = resolve;
          })
      );
    vi.stubGlobal('fetch', fetchMock);

    const search = usePlaceSearch({
      proximityBias: ref({ lat: 52.52, lng: 13.4 }),
    });

    search.setVeganFilter('yes');
    await vi.advanceTimersByTimeAsync(0);
    search.activeIndex.value = 0;
    search.closeDropdown();
    expect(search.isOpen.value).toBe(false);
    expect(search.activeIndex.value).toBe(-1);

    search.hasMore.value = true;
    const loadMorePromise = search.loadMore();
    expect(search.isLoadingMore.value).toBe(true);

    search.setVeganFilter('all');
    expect(search.results.value).toEqual([]);

    resolveLoadMore({
      ok: true,
      json: async () => [
        {
          id: 'osm:2',
          name: 'Late Place',
          formatted_address: 'Spätstr. 2, Berlin',
          lat: 52.53,
          lng: 13.41,
          vegan: 'yes',
        },
      ],
    });
    await loadMorePromise;

    expect(search.results.value).toEqual([]);
    expect(search.isLoadingMore.value).toBe(false);
  });

  it('keeps activeIndex at -1 instead of NaN on ArrowDown/ArrowUp when open with empty results and navigates once results arrive', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers(),
      json: async () => [
        {
          id: 'osm:10',
          name: 'Veggie Eis',
          formatted_address: 'Eisweg 1, Berlin',
          lat: 52.52,
          lng: 13.4,
          vegan: 'yes',
        },
        {
          id: 'osm:11',
          name: 'Green Bowl',
          formatted_address: 'Grünstr. 2, Berlin',
          lat: 52.521,
          lng: 13.401,
          vegan: 'only',
        },
      ],
    });
    vi.stubGlobal('fetch', fetchMock);

    const search = usePlaceSearch();
    search.setVeganFilter('yes');
    expect(search.isOpen.value).toBe(true);
    expect(search.results.value).toEqual([]);
    expect(search.activeIndex.value).toBe(-1);

    search.onKeydown(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    expect(search.activeIndex.value).toBe(-1);
    expect(Number.isNaN(search.activeIndex.value)).toBe(false);

    search.onKeydown(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    expect(search.activeIndex.value).toBe(-1);
    expect(Number.isNaN(search.activeIndex.value)).toBe(false);

    search.handleInput('Berlin', true);
    await vi.advanceTimersByTimeAsync(0);
    expect(search.results.value).toHaveLength(2);

    search.onKeydown(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    expect(search.activeIndex.value).toBe(0);

    search.onKeydown(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    expect(search.activeIndex.value).toBe(1);
  });

  it('detects wheelchair keywords and supports combined vegan + wheelchair filters with proximity search', async () => {
    expect(detectWheelchairQueryKeyword('barrierefreies Café Berlin')).toBe(true);
    expect(detectWheelchairQueryKeyword('rollstuhlgerecht Museum')).toBe(true);
    expect(detectWheelchairQueryKeyword('stufenlos Eingang')).toBe(true);
    expect(detectWheelchairQueryKeyword('wheelchair-accessible')).toBe(true);
    expect(detectWheelchairQueryKeyword('Café Berlin')).toBe(false);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers(),
      json: async () => [
        {
          id: 'osm:20',
          name: 'Barrierefreies Bistro',
          formatted_address: 'Allee 5, Berlin',
          lat: 52.52,
          lng: 13.4,
          vegan: 'only',
          wheelchair: 'yes',
        },
      ],
    });
    vi.stubGlobal('fetch', fetchMock);

    const proximityBias = ref<{ lat: number; lng: number } | null>({ lat: 52.52, lng: 13.4 });
    const search = usePlaceSearch({ proximityBias });

    search.setWheelchairFilter('limited');
    await vi.advanceTimersByTimeAsync(0);
    expect(search.isOpen.value).toBe(true);
    expect(search.isWheelchairSearchActive.value).toBe(true);
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/places/search?q=&limit=10&wheelchair=limited&lat=52.52&lng=13.4',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );

    search.setVeganFilter('only');
    search.setWheelchairFilter('yes');
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/places/search?q=&limit=10&vegan=only&wheelchair=yes&lat=52.52&lng=13.4',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );

    // Clearing vegan keeps dropdown open and re-searches with wheelchair filter still active
    search.setVeganFilter('all');
    await vi.advanceTimersByTimeAsync(0);
    expect(search.isOpen.value).toBe(true);
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/places/search?q=&limit=10&wheelchair=yes&lat=52.52&lng=13.4',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );

    search.resetSearch();
    expect(search.wheelchairFilter.value).toBe('all');
    expect(search.isWheelchairSearchActive.value).toBe(false);
    expect(search.isOpen.value).toBe(false);
  });

  describe('Enter preview commit & clear lifecycle (#999)', () => {
    const sampleResults: PlaceSearchResult[] = [
      {
        id: 'osm:101',
        name: 'Pergamonmuseum',
        formatted_address: 'Bodestr. 1-3, Berlin',
        category: 'Museum',
        lat: 52.5212,
        lng: 13.3969,
      },
      {
        id: 'osm:102',
        name: 'Altes Museum',
        formatted_address: 'Am Lustgarten, Berlin',
        category: 'Museum',
        lat: 52.5194,
        lng: 13.3988,
      },
    ];

    it('commits preview results and closes dropdown on Enter when activeIndex is -1 while preserving results', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: true,
          headers: new Headers(),
          json: async () => sampleResults,
        })
      );

      const onCommitPreviewResults = vi.fn();
      const onClearPreviewResults = vi.fn();
      const search = usePlaceSearch({ onCommitPreviewResults, onClearPreviewResults });

      search.handleInput('Museum Berlin', true);
      await vi.advanceTimersByTimeAsync(0);

      expect(search.isOpen.value).toBe(true);
      expect(search.results.value).toEqual(sampleResults);

      const enterEvent = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
      search.onKeydown(enterEvent);

      expect(enterEvent.defaultPrevented).toBe(true);
      expect(search.isOpen.value).toBe(false);
      expect(search.results.value).toEqual(sampleResults);
      expect(onCommitPreviewResults).toHaveBeenCalledTimes(1);
      expect(onCommitPreviewResults).toHaveBeenCalledWith(sampleResults);
    });

    it('flushes active debounce immediately on Enter and commits preview results once loaded', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        headers: new Headers(),
        json: async () => sampleResults,
      });
      vi.stubGlobal('fetch', fetchMock);

      const onCommitPreviewResults = vi.fn();
      const search = usePlaceSearch({ onCommitPreviewResults });

      search.handleInput('Museum Berlin');
      expect(fetchMock).not.toHaveBeenCalled();

      const enterEvent = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
      search.onKeydown(enterEvent);

      expect(enterEvent.defaultPrevented).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(0);

      expect(search.isOpen.value).toBe(false);
      expect(search.results.value).toEqual(sampleResults);
      expect(onCommitPreviewResults).toHaveBeenCalledWith(sampleResults);
    });

    it('waits for in-flight search on Enter without restarting fetch and commits when results arrive', async () => {
      let resolveFetch!: (value: Response) => void;
      const fetchMock = vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveFetch = resolve;
          })
      );
      vi.stubGlobal('fetch', fetchMock);

      const onCommitPreviewResults = vi.fn();
      const search = usePlaceSearch({ onCommitPreviewResults });

      search.handleInput('Museum Berlin', true);
      expect(search.isSearching.value).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      const enterEvent = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
      search.onKeydown(enterEvent);

      expect(enterEvent.defaultPrevented).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      resolveFetch({
        ok: true,
        headers: new Headers(),
        json: async () => sampleResults,
      } as unknown as Response);
      await vi.advanceTimersByTimeAsync(0);

      expect(search.isOpen.value).toBe(false);
      expect(onCommitPreviewResults).toHaveBeenCalledWith(sampleResults);
    });

    it('keeps dropdown open and does not commit preview when in-flight search returns empty results', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: true,
          headers: new Headers(),
          json: async () => [],
        })
      );

      const onCommitPreviewResults = vi.fn();
      const onClearPreviewResults = vi.fn();
      const search = usePlaceSearch({ onCommitPreviewResults, onClearPreviewResults });

      search.handleInput('Unbekanntes Ziel');
      const enterEvent = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
      search.onKeydown(enterEvent);

      await vi.advanceTimersByTimeAsync(0);

      expect(search.isOpen.value).toBe(true);
      expect(onCommitPreviewResults).not.toHaveBeenCalled();
      expect(onClearPreviewResults).toHaveBeenCalled();
    });

    it('ignores Enter during IME composition (isComposing or keyCode 229)', () => {
      const onCommitPreviewResults = vi.fn();
      const search = usePlaceSearch({ onCommitPreviewResults });
      search.results.value = sampleResults;
      search.isOpen.value = true;

      const composingEvent = new KeyboardEvent('keydown', {
        key: 'Enter',
        isComposing: true,
        cancelable: true,
      });
      search.onKeydown(composingEvent);
      expect(composingEvent.defaultPrevented).toBe(false);
      expect(onCommitPreviewResults).not.toHaveBeenCalled();

      const keyCode229Event = new KeyboardEvent('keydown', {
        key: 'Enter',
        keyCode: 229,
        cancelable: true,
      });
      search.onKeydown(keyCode229Event);
      expect(keyCode229Event.defaultPrevented).toBe(false);
      expect(onCommitPreviewResults).not.toHaveBeenCalled();
    });

    it('clears preview results on selectPlace, clearSearch, resetSearch, and empty input', () => {
      const onClearPreviewResults = vi.fn();
      const onSelectPlace = vi.fn();
      const search = usePlaceSearch({ onSelectPlace, onClearPreviewResults });

      search.selectPlace(sampleResults[0]);
      expect(onClearPreviewResults).toHaveBeenCalledTimes(1);

      search.clearSearch();
      expect(onClearPreviewResults).toHaveBeenCalledTimes(2);

      search.resetSearch();
      expect(onClearPreviewResults).toHaveBeenCalledTimes(3);

      search.handleInput('');
      expect(onClearPreviewResults).toHaveBeenCalledTimes(4);
    });

    it('preserves existing no-op Enter behavior when onCommitPreviewResults is not provided', () => {
      const search = usePlaceSearch();
      search.results.value = sampleResults;
      search.isOpen.value = true;

      const enterEvent = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
      search.onKeydown(enterEvent);

      expect(enterEvent.defaultPrevented).toBe(false);
      expect(search.isOpen.value).toBe(true);
    });
  });
});
