// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import {
  deriveAttributesFromPreview,
  deriveVeganFromPreview,
  deriveWheelchairFromPreview,
  useSpotForm,
} from './useSpotForm';

vi.mock('../api/client', () => ({
  api: {
    get: vi.fn().mockResolvedValue([]),
    post: vi.fn().mockResolvedValue({}),
    put: vi.fn().mockResolvedValue({}),
    delete: vi.fn().mockResolvedValue({}),
  },
}));

describe('useSpotForm - openSpotForm', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('leaves showSpotScheduleSection false when no tourTitles or scheduledDates exist', () => {
    const { openSpotForm, showSpotScheduleSection, showSpotForm } = useSpotForm({
      tripId: 1,
      users: ref([]),
      spotScheduledDates: ref(new Map()),
    });

    openSpotForm();

    expect(showSpotForm.value).toBe(true);
    expect(showSpotScheduleSection.value).toBe(false);
  });

  it('sets showSpotScheduleSection true when scheduledDates are present', () => {
    const { spotForm, openSpotForm, showSpotScheduleSection } = useSpotForm({
      tripId: 1,
      users: ref([]),
      spotScheduledDates: ref(new Map()),
    });

    spotForm.value.scheduledDates = ['2026-06-01'];
    openSpotForm();

    expect(showSpotScheduleSection.value).toBe(true);
  });

  it('migrates legacy scheduledDate and sets showSpotScheduleSection true', () => {
    const { spotForm, openSpotForm, showSpotScheduleSection } = useSpotForm({
      tripId: 1,
      users: ref([]),
      spotScheduledDates: ref(new Map()),
    });

    spotForm.value.scheduledDate = '2026-06-02';
    openSpotForm();

    expect(spotForm.value.scheduledDates).toEqual(['2026-06-02']);
    expect(showSpotScheduleSection.value).toBe(true);
  });

  it('sets showSpotScheduleSection true when tourTitles are present', () => {
    const { spotForm, openSpotForm, showSpotScheduleSection } = useSpotForm({
      tripId: 1,
      users: ref([]),
      spotScheduledDates: ref(new Map()),
    });

    spotForm.value.tourTitles = ['Bergwanderung'];
    openSpotForm();

    expect(showSpotScheduleSection.value).toBe(true);
  });

  it('sets category when initialCategory is passed to openSpotForm', () => {
    const { spotForm, openSpotForm, showSpotForm } = useSpotForm({
      tripId: 1,
      users: ref([]),
      spotScheduledDates: ref(new Map()),
    });

    openSpotForm('Unterkunft');

    expect(showSpotForm.value).toBe(true);
    expect(spotForm.value.category).toBe('Unterkunft');
  });

  it('does not mark form dirty on openSpotForm with category and resets category on subsequent openSpotForm without arg', () => {
    const { spotForm, openSpotForm, isSpotModalDirty } = useSpotForm({
      tripId: 1,
      users: ref([]),
      spotScheduledDates: ref(new Map()),
    });

    openSpotForm('Unterkunft');
    expect(spotForm.value.category).toBe('Unterkunft');
    expect(isSpotModalDirty.value).toBe(false);

    openSpotForm();
    expect(spotForm.value.category).toBe('');
    expect(isSpotModalDirty.value).toBe(false);
  });

  it('updates is_home when category changes between home and vacation categories', async () => {
    const { spotForm, showSpotLocationSection } = useSpotForm({
      tripId: 1,
      users: ref([]),
      spotScheduledDates: ref(new Map()),
    });

    expect(spotForm.value.is_home).toBe(false);

    // Wechsel zu Zuhause -> is_home = true
    spotForm.value.category = 'Zuhause';
    await new Promise((r) => setTimeout(r, 10));
    expect(spotForm.value.is_home).toBe(true);
    expect(showSpotLocationSection.value).toBe(true);

    // Wechsel zu Restaurant -> is_home = false
    spotForm.value.category = 'Restaurant';
    await new Promise((r) => setTimeout(r, 10));
    expect(spotForm.value.is_home).toBe(false);
  });

  it('updates editSpotForm.is_home when changing an existing home spot to vacation category', async () => {
    const { startEditSpot, editSpotForm } = useSpotForm({
      tripId: 1,
      users: ref([]),
      spotScheduledDates: ref(new Map()),
    });

    startEditSpot({
      id: 99,
      trip_id: 1,
      title: 'Heimathafen',
      category: 'Flughafen',
      is_home: 1,
      image_url: null,
      note: null,
      note_format: 'text',
      maps_link: null,
      lat: null,
      lng: null,
      created_by: 1,
      address: null,
      start_date: null,
      end_date: null,
      checkin: null,
      checkout: null,
      contact: null,
      amount: null,
      paid_by_user_id: null,
      budget_expense_id: null,
      done: 0,
    });

    expect(editSpotForm.value.is_home).toBe(true);

    // Wechsel von Transit/Home zu Unterkunft -> is_home = false
    editSpotForm.value.category = 'Unterkunft';
    await new Promise((r) => setTimeout(r, 10));
    expect(editSpotForm.value.is_home).toBe(false);
  });

  it('preserves manually set is_home when changing between generic and transit categories', async () => {
    const { startEditSpot, editSpotForm } = useSpotForm({
      tripId: 1,
      users: ref([]),
      spotScheduledDates: ref(new Map()),
    });

    startEditSpot({
      id: 100,
      trip_id: 1,
      title: 'P+R Parkhaus',
      category: 'Parkplatz',
      is_home: 1,
      image_url: null,
      note: null,
      note_format: 'text',
      maps_link: null,
      lat: null,
      lng: null,
      created_by: 1,
      address: null,
      start_date: null,
      end_date: null,
      checkin: null,
      checkout: null,
      contact: null,
      amount: null,
      paid_by_user_id: null,
      budget_expense_id: null,
      done: 0,
    });

    expect(editSpotForm.value.is_home).toBe(true);

    editSpotForm.value.category = 'Apotheke';
    await new Promise((r) => setTimeout(r, 10));
    expect(editSpotForm.value.is_home).toBe(true);

    editSpotForm.value.category = 'Agentur';
    await new Promise((r) => setTimeout(r, 10));
    expect(editSpotForm.value.is_home).toBe(true);
  });

  it('automatically populates title, category, image, address, amount, dates, checkin/checkout and pin from booking link (issue #607)', async () => {
    const { api } = await import('../api/client');
    vi.mocked(api.get).mockResolvedValueOnce({
      name: 'Grand Hotel Wien',
      imageUrl: 'https://images.example.com/hotel.jpg',
      images: ['https://images.example.com/hotel.jpg', 'https://images.example.com/room.jpg'],
      category: 'Unterkunft',
      address: 'Kärntner Ring 9, 1010 Wien',
      amount: 280,
      checkin: '15:00',
      checkout: '11:00',
      startDate: '2026-09-10',
      endDate: '2026-09-15',
      contact: '+43 1 515800',
      sourceUrl: 'https://www.booking.com/hotel/at/grand-hotel-wien.html',
      lat: 48.2014,
      lng: 16.3712,
    });

    const { spotForm, spotManualPin, onSpotMapsLinkUpdate } = useSpotForm({
      tripId: 1,
      users: ref([]),
      spotScheduledDates: ref(new Map()),
    });

    onSpotMapsLinkUpdate('https://www.booking.com/hotel/at/grand-hotel-wien.html');

    // Warten auf api.get Auflösung
    await new Promise((r) => setTimeout(r, 20));

    expect(spotForm.value.title).toBe('Grand Hotel Wien');
    expect(spotForm.value.category).toBe('Unterkunft');
    expect(spotForm.value.image_url).toBe('https://images.example.com/hotel.jpg');
    expect(spotForm.value.address).toBe('Kärntner Ring 9, 1010 Wien');
    expect(spotForm.value.amount).toBe('280');
    expect(spotForm.value.checkin).toBe('15:00');
    expect(spotForm.value.checkout).toBe('11:00');
    expect(spotForm.value.start_date).toBe('2026-09-10');
    expect(spotForm.value.end_date).toBe('2026-09-15');
    expect(spotForm.value.contact).toBe('+43 1 515800');
    expect(spotForm.value.link).toBe('https://www.booking.com/hotel/at/grand-hotel-wien.html');
    expect(spotManualPin.value).toEqual({ lat: 48.2014, lng: 16.3712 });
  });

  it('automatically populates title, category, image, address, contact, link and pin from HappyCow link (issue #974)', async () => {
    const { api } = await import('../api/client');
    vi.mocked(api.get).mockResolvedValueOnce({
      name: 'VielSinn',
      imageUrl: 'https://cdn.happycow.net/photos/vielsinn.jpg',
      images: ['https://cdn.happycow.net/photos/vielsinn.jpg'],
      category: 'Restaurant',
      address: 'Schatterau 16, 23966 Wismar, Deutschland',
      contact: '+49 3841 123456',
      sourceUrl: 'https://www.happycow.net/reviews/vielsinn-wismar-341900',
      provider: 'happycow',
      attributes: ['vegan'],
      lat: 53.8905474,
      lng: 11.4681203,
    });

    const { spotForm, spotManualPin, onSpotMapsLinkUpdate } = useSpotForm({
      tripId: 1,
      users: ref([]),
      spotScheduledDates: ref(new Map()),
    });

    onSpotMapsLinkUpdate(
      'https://www.happycow.net/reviews/vielsinn-wismar-341900?utm_source=share'
    );

    await new Promise((r) => setTimeout(r, 20));

    expect(spotForm.value.title).toBe('VielSinn');
    expect(spotForm.value.category).toBe('Restaurant');
    expect(spotForm.value.image_url).toBe('https://cdn.happycow.net/photos/vielsinn.jpg');
    expect(spotForm.value.address).toBe('Schatterau 16, 23966 Wismar, Deutschland');
    expect(spotForm.value.contact).toBe('+49 3841 123456');
    expect(spotForm.value.link).toBe('https://www.happycow.net/reviews/vielsinn-wismar-341900');
    expect(spotManualPin.value).toEqual({ lat: 53.8905474, lng: 11.4681203 });
  });

  it('updates both spotManualPin and editSpotManualPin when editing an existing spot (issue #607)', async () => {
    const { api } = await import('../api/client');
    vi.mocked(api.get).mockResolvedValueOnce({
      name: 'Adlon Berlin',
      imageUrl: 'https://images.example.com/adlon.jpg',
      category: 'Unterkunft',
      address: 'Unter den Linden 77, 10117 Berlin',
      amount: 450,
      lat: 52.516,
      lng: 13.38,
    });

    const { startEditSpot, editSpotForm, spotManualPin, editSpotManualPin, onSpotMapsLinkUpdate } =
      useSpotForm({
        tripId: 1,
        users: ref([]),
        spotScheduledDates: ref(new Map()),
      });

    startEditSpot({
      id: 5,
      trip_id: 1,
      title: 'Alte Unterkunft',
      category: 'Unterkunft',
      is_home: 0,
      image_url: null,
      note: null,
      note_format: 'text',
      maps_link: null,
      lat: null,
      lng: null,
      created_by: 1,
      address: null,
      start_date: null,
      end_date: null,
      checkin: null,
      checkout: null,
      contact: null,
      amount: null,
      paid_by_user_id: null,
      budget_expense_id: null,
      done: 0,
    });

    onSpotMapsLinkUpdate('https://www.trivago.de/de/srl/hotel-adlon-berlin');

    await new Promise((r) => setTimeout(r, 20));

    expect(editSpotForm.value.title).toBe('Adlon Berlin');
    expect(spotManualPin.value).toEqual({ lat: 52.516, lng: 13.38 });
    expect(editSpotManualPin.value).toEqual({ lat: 52.516, lng: 13.38 });
  });

  it('toggles individual visit-date done state and syncs form done flag across dates', () => {
    const {
      openSpotForm,
      spotForm,
      addScheduleDateVal,
      submitAddSpotToDate,
      toggleScheduledDateDone,
      isScheduledDateDone,
      removeScheduledDate,
    } = useSpotForm({
      tripId: 1,
      users: ref([]),
      spotScheduledDates: ref(new Map()),
    });

    openSpotForm();
    addScheduleDateVal.value = '2025-07-05';
    submitAddSpotToDate();
    addScheduleDateVal.value = '2025-07-07';
    submitAddSpotToDate();

    expect(isScheduledDateDone('2025-07-05')).toBe(false);
    expect(spotForm.value.done).toBe(false);

    toggleScheduledDateDone('2025-07-05');
    expect(isScheduledDateDone('2025-07-05')).toBe(true);
    expect(spotForm.value.done).toBe(true);

    removeScheduledDate('2025-07-05');
    expect(spotForm.value.scheduledDates).toEqual(['2025-07-07']);
    expect(spotForm.value.done).toBe(false);
  });

  it('prevents marking a future visit date as done while allowing unchecking already-done future dates', () => {
    const {
      openSpotForm,
      spotForm,
      addScheduleDateVal,
      submitAddSpotToDate,
      toggleScheduledDateDone,
      isScheduledDateDone,
    } = useSpotForm({
      tripId: 1,
      users: ref([]),
      spotScheduledDates: ref(new Map()),
    });

    openSpotForm();
    addScheduleDateVal.value = '2099-07-05';
    submitAddSpotToDate();

    toggleScheduledDateDone('2099-07-05');
    expect(isScheduledDateDone('2099-07-05')).toBe(false);
    expect(spotForm.value.done).toBe(false);

    // Bereits als besucht markierter Zukunftstermin kann abgewählt werden
    spotForm.value.scheduledDateDone = { '2099-07-05': true };
    spotForm.value.done = true;
    toggleScheduledDateDone('2099-07-05');
    expect(isScheduledDateDone('2099-07-05')).toBe(false);
    expect(spotForm.value.done).toBe(false);
  });

  it('does not inherit done state onto a newly added future date for an undated done spot', () => {
    const { openSpotForm, spotForm, addScheduleDateVal, submitAddSpotToDate, isScheduledDateDone } =
      useSpotForm({
        tripId: 1,
        users: ref([]),
        spotScheduledDates: ref(new Map()),
      });

    openSpotForm();
    spotForm.value.done = true;
    addScheduleDateVal.value = '2099-07-05';
    submitAddSpotToDate();

    expect(isScheduledDateDone('2099-07-05')).toBe(false);
    expect(spotForm.value.done).toBe(false);
  });

  it('initializes scheduledDates and scheduledDateDone from existing spot on startEditSpot', () => {
    const { startEditSpot, editSpotForm, isScheduledDateDone, toggleScheduledDateDone } =
      useSpotForm({
        tripId: 1,
        users: ref([]),
        spotScheduledDates: ref(new Map()),
      });

    startEditSpot({
      id: 12,
      trip_id: 1,
      title: 'Aussichtspunkt',
      category: 'Aussichtspunkt',
      is_home: 0,
      image_url: null,
      note: null,
      note_format: 'html',
      maps_link: null,
      lat: null,
      lng: null,
      created_by: 1,
      address: null,
      start_date: null,
      end_date: null,
      checkin: null,
      checkout: null,
      contact: null,
      amount: null,
      paid_by_user_id: null,
      budget_expense_id: null,
      done: 0,
      dates: [{ id: 1, trip_id: 1, spot_id: 12, date: '2025-07-10', done: 0, created_at: '' }],
    });

    expect(editSpotForm.value.scheduledDates).toEqual(['2025-07-10']);
    expect(isScheduledDateDone('2025-07-10')).toBe(false);

    toggleScheduledDateDone('2025-07-10');
    expect(isScheduledDateDone('2025-07-10')).toBe(true);
    expect(editSpotForm.value.done).toBe(true);
  });

  it('allows removing the last scheduled date on an edited spot without re-adding it via legacy scheduledDate on submit', async () => {
    const { api } = await import('../api/client');
    vi.mocked(api.put).mockClear();
    vi.mocked(api.put).mockResolvedValueOnce({
      id: 12,
      trip_id: 1,
      title: 'Aussichtspunkt',
      dates: [],
      done: 1,
    });

    const { startEditSpot, editSpotForm, removeScheduledDate, submitEditSpot } = useSpotForm({
      tripId: 1,
      users: ref([]),
      spotScheduledDates: ref(new Map([[12, '2026-07-10']])),
    });

    startEditSpot({
      id: 12,
      trip_id: 1,
      title: 'Aussichtspunkt',
      category: 'Aussichtspunkt',
      is_home: 0,
      image_url: null,
      note: null,
      note_format: 'html',
      maps_link: null,
      lat: 38.71,
      lng: -9.12,
      created_by: 1,
      address: null,
      start_date: null,
      end_date: null,
      checkin: null,
      checkout: null,
      contact: null,
      amount: null,
      paid_by_user_id: null,
      budget_expense_id: null,
      done: 1,
      dates: [{ id: 1, trip_id: 1, spot_id: 12, date: '2026-07-10', done: 1, created_at: '' }],
    });

    expect(editSpotForm.value.scheduledDates).toEqual(['2026-07-10']);

    removeScheduledDate('2026-07-10');
    expect(editSpotForm.value.scheduledDates).toEqual([]);

    await submitEditSpot();

    expect(api.put).toHaveBeenCalledWith(
      '/spots/12',
      expect.objectContaining({
        dates: [],
        done: true,
      })
    );
  });

  it('does not auto-default paid_by_user_id for non-accommodation spots and opens cost section when amount exists', async () => {
    const { api } = await import('../api/client');
    vi.mocked(api.post).mockClear();
    vi.mocked(api.post).mockResolvedValueOnce({ id: 88, trip_id: 1, title: 'Museum' });

    const { openSpotForm, spotForm, addSpot, showSpotCostSection, startEditSpot } = useSpotForm({
      tripId: 1,
      users: ref([{ id: 7, username: 'Max', avatar: '🦊', email: 'max@example.com' }]),
      spotScheduledDates: ref(new Map()),
    });

    openSpotForm('Museum');
    expect(showSpotCostSection.value).toBe(false);

    spotForm.value.title = 'Museum';
    spotForm.value.amount = '19.5';
    await addSpot();

    expect(api.post).toHaveBeenCalledWith(
      '/spots',
      expect.objectContaining({
        title: 'Museum',
        amount: 19.5,
        paid_by_user_id: null,
      })
    );

    startEditSpot({
      id: 188,
      trip_id: 1,
      title: 'Museum',
      category: 'Museum',
      is_home: 0,
      image_url: null,
      note: null,
      note_format: 'text',
      maps_link: null,
      lat: null,
      lng: null,
      created_by: 7,
      address: null,
      start_date: null,
      end_date: null,
      checkin: null,
      checkout: null,
      contact: null,
      amount: 19.5,
      paid_by_user_id: null,
      budget_expense_id: null,
      done: 0,
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(showSpotCostSection.value).toBe(true);
  });

  it('populates vegan from place selection and HappyCow preview attributes and resets stale auto-populated state', async () => {
    expect(deriveVeganFromPreview({ vegan: 'yes' })).toBe('yes');
    expect(deriveVeganFromPreview({ attributes: ['vegan'] })).toBe('only');
    expect(deriveVeganFromPreview({ attributes: ['veg_options'] })).toBe('yes');
    expect(deriveVeganFromPreview({ attributes: ['vegetarian'] })).toBe('yes');
    expect(deriveVeganFromPreview({ attributes: [] })).toBeNull();

    const { api } = await import('../api/client');
    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url.includes('happycow.net')) {
        return {
          name: 'VielSinn',
          imageUrl: null,
          category: 'Restaurant',
          address: 'Schatterau 16, Wismar',
          attributes: ['vegan'],
        };
      }

      return {};
    });
    vi.mocked(api.post).mockResolvedValueOnce({
      id: 200,
      trip_id: 1,
      title: 'VielSinn',
      vegan: 'only',
    });

    const {
      openSpotForm,
      spotForm,
      onSpotLocationSelect,
      onSpotMapsLinkUpdate,
      addSpot,
      startEditSpot,
      editSpotForm,
      resetEditSpotLocation,
      isEditSpotVeganModified,
    } = useSpotForm({
      tripId: 1,
      users: ref([]),
      spotScheduledDates: ref(new Map()),
    });

    openSpotForm();
    onSpotLocationSelect({
      name: 'Green Bistro',
      formatted_address: 'Markt 1',
      lat: 53.89,
      lng: 11.46,
      category: 'Restaurant',
      vegan: 'yes',
    });
    expect(spotForm.value.vegan).toBe('yes');

    // Switching to a non-vegan place resets auto-populated vegan back to null
    onSpotLocationSelect({
      name: 'Marktplatz',
      formatted_address: 'Markt 2',
      lat: 53.9,
      lng: 11.47,
      category: 'Sehenswürdigkeit',
    });
    expect(spotForm.value.vegan).toBeNull();

    // HappyCow preview link populates vegan from attributes
    onSpotMapsLinkUpdate('https://www.happycow.net/reviews/vielsinn-wismar-123');
    await new Promise((r) => setTimeout(r, 10));
    expect(spotForm.value.vegan).toBe('only');

    await addSpot();
    expect(api.post).toHaveBeenCalledWith(
      '/spots',
      expect.objectContaining({
        vegan: 'only',
      })
    );

    startEditSpot({
      id: 201,
      trip_id: 1,
      title: 'Test',
      category: 'Restaurant',
      is_home: 0,
      image_url: null,
      note: null,
      note_format: 'text',
      maps_link: null,
      lat: null,
      lng: null,
      created_by: 1,
      address: null,
      start_date: null,
      end_date: null,
      checkin: null,
      checkout: null,
      contact: null,
      amount: null,
      paid_by_user_id: null,
      budget_expense_id: null,
      done: 0,
      vegan: 'yes',
    });
    expect(editSpotForm.value.vegan).toBe('yes');
    expect(isEditSpotVeganModified.value).toBe(false);

    editSpotForm.value.vegan = 'only';
    expect(isEditSpotVeganModified.value).toBe(true);

    resetEditSpotLocation();
    expect(editSpotForm.value.vegan).toBe('yes');
    expect(isEditSpotVeganModified.value).toBe(false);
  });

  it('populates wheelchair from place selection and Wheelmap preview attributes and resets stale auto-populated state', async () => {
    expect(deriveWheelchairFromPreview({ wheelchair: 'yes' })).toBe('yes');
    expect(deriveWheelchairFromPreview({ attributes: ['wheelchair_accessible'] })).toBe('yes');
    expect(deriveWheelchairFromPreview({ attributes: ['wheelchair_limited'] })).toBe('limited');
    expect(deriveWheelchairFromPreview({ attributes: [] })).toBeNull();
    expect(
      deriveAttributesFromPreview({
        attributes: ['vegan', 'wheelchair_limited'],
      })
    ).toEqual({ vegan: 'only', wheelchair: 'limited' });

    const { api } = await import('../api/client');
    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url.includes('wheelmap.org')) {
        return {
          name: 'Barrierefreies Museum',
          imageUrl: null,
          address: 'Museumsweg 1, Berlin',
          category: 'Museum',
          sourceUrl: 'https://wheelmap.org/nodes/12345',
          attributes: ['wheelchair_accessible'],
          wheelchair: 'yes',
        };
      }

      return { name: null, imageUrl: null };
    });

    vi.mocked(api.post).mockResolvedValueOnce({
      id: 202,
      trip_id: 1,
      title: 'Barrierefreies Museum',
      category: 'Museum',
      lat: null,
      lng: null,
      wheelchair: 'yes',
    });

    const {
      spotForm,
      editSpotForm,
      openSpotForm,
      onSpotLocationSelect,
      onSpotMapsLinkUpdate,
      addSpot,
      startEditSpot,
      resetEditSpotLocation,
      isEditSpotWheelchairModified,
    } = useSpotForm({
      tripId: 1,
      users: ref([]),
      spotScheduledDates: ref(new Map()),
    });

    openSpotForm();
    onSpotLocationSelect({
      name: 'Stufenloses Café',
      formatted_address: 'Allee 1',
      lat: 52.52,
      lng: 13.4,
      category: 'Café',
      wheelchair: 'limited',
    });
    expect(spotForm.value.wheelchair).toBe('limited');

    // Switching to a place without wheelchair resets auto-populated wheelchair back to null
    onSpotLocationSelect({
      name: 'Alter Turm',
      formatted_address: 'Markt 2',
      lat: 52.53,
      lng: 13.41,
      category: 'Sehenswürdigkeit',
    });
    expect(spotForm.value.wheelchair).toBeNull();

    // Wheelmap preview link populates wheelchair from preview
    onSpotMapsLinkUpdate('https://wheelmap.org/nodes/12345');
    await new Promise((r) => setTimeout(r, 10));
    expect(spotForm.value.wheelchair).toBe('yes');

    await addSpot();
    expect(api.post).toHaveBeenCalledWith(
      '/spots',
      expect.objectContaining({
        wheelchair: 'yes',
      })
    );

    startEditSpot({
      id: 203,
      trip_id: 1,
      title: 'Test',
      category: 'Museum',
      is_home: 0,
      image_url: null,
      note: null,
      note_format: 'text',
      maps_link: null,
      lat: null,
      lng: null,
      created_by: 1,
      address: null,
      start_date: null,
      end_date: null,
      checkin: null,
      checkout: null,
      contact: null,
      amount: null,
      paid_by_user_id: null,
      budget_expense_id: null,
      done: 0,
      wheelchair: 'limited',
    });
    expect(editSpotForm.value.wheelchair).toBe('limited');
    expect(isEditSpotWheelchairModified.value).toBe(false);

    editSpotForm.value.wheelchair = 'yes';
    expect(isEditSpotWheelchairModified.value).toBe(true);

    resetEditSpotLocation();
    expect(editSpotForm.value.wheelchair).toBe('limited');
    expect(isEditSpotWheelchairModified.value).toBe(false);
  });
});
