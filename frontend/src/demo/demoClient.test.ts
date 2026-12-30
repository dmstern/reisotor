import { beforeEach, describe, expect, it, vi } from 'vitest';

// demoClient.ts nutzt localStorage (Browser-API) - der Testlauf läuft aber bewusst mit
// environment: 'node' (siehe vite.config.ts's test-Kommentar, kein DOM für plain-Function-Tests
// nötig). Ein einfacher In-Memory-Stub statt eines vollen jsdom-Setups reicht hier aus. Muss VOR
// dem (dynamischen) Import von demoClient.ts gesetzt sein, da das Modul beim Laden bereits
// loadStore() aufruft.
function createMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => (data.has(key) ? (data.get(key) as string) : null),
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
    clear: () => data.clear(),
    key: (index: number) => Array.from(data.keys())[index] ?? null,
    get length() {
      return data.size;
    },
  } as Storage;
}

vi.stubGlobal('localStorage', createMemoryStorage());

const { demoRequest, resetDemoStore } = await import('./demoClient');

describe('demoClient (Issue #172: backend-loser Demo-Build)', () => {
  beforeEach(() => {
    resetDemoStore();
  });

  it('liefert /auth/me einen festen Demo-User, ohne dass eine Session nötig ist', async () => {
    const user = await demoRequest<{ id: number; username: string }>('/auth/me');
    expect(user.id).toBe(1);
    expect(user.username).toBeTruthy();
  });

  it('liefert /trips/:id/region-info als Objekt statt der generischen []-Fallback-Antwort (Regressionsschutz: DashboardView.vue liest regionInfo.languages.length)', async () => {
    const info = await demoRequest<{ languages: string[]; currency: { code: string } | null }>(
      '/trips/1/region-info?home_currency=EUR'
    );
    expect(Array.isArray(info)).toBe(false);
    expect(info.languages.length).toBeGreaterThan(0);
  });

  it('GET auf eine bekannte Sammlung liefert den vorbefüllten Demo-Datensatz', async () => {
    const todos = await demoRequest<Array<{ id: number; title: string }>>('/todos?trip_id=1');
    expect(todos.length).toBeGreaterThan(0);
  });

  it('POST legt einen neuen Eintrag mit id an und macht ihn über ein folgendes GET sichtbar', async () => {
    const created = await demoRequest<{ id: number; title: string }>('/todos?trip_id=1', {
      method: 'POST',
      body: JSON.stringify({ title: 'Neuer Punkt', trip_id: 1 }),
    });
    expect(created.id).toBeDefined();

    const todos = await demoRequest<Array<{ id: number; title: string }>>('/todos?trip_id=1');
    expect(todos.some((t) => t.id === created.id && t.title === 'Neuer Punkt')).toBe(true);
  });

  it('PUT aktualisiert einen bestehenden Eintrag anhand seiner id in der URL', async () => {
    const [first] = await demoRequest<Array<{ id: number; title: string }>>('/todos?trip_id=1');
    const updated = await demoRequest<{ id: number; title: string }>(`/todos/${first.id}`, {
      method: 'PUT',
      body: JSON.stringify({ title: 'Geändert' }),
    });
    expect(updated.title).toBe('Geändert');
  });

  it('DELETE entfernt einen Eintrag aus der Sammlung', async () => {
    const [first] = await demoRequest<Array<{ id: number }>>('/todos?trip_id=1');
    await demoRequest(`/todos/${first.id}`, { method: 'DELETE' });
    const remaining = await demoRequest<Array<{ id: number }>>('/todos?trip_id=1');
    expect(remaining.some((t) => t.id === first.id)).toBe(false);
  });

  it('resetDemoStore() macht eine zuvor angelegte Änderung rückgängig', async () => {
    await demoRequest('/todos?trip_id=1', {
      method: 'POST',
      body: JSON.stringify({ title: 'Wird zurückgesetzt' }),
    });
    resetDemoStore();
    const todos = await demoRequest<Array<{ title: string }>>('/todos?trip_id=1');
    expect(todos.some((t) => t.title === 'Wird zurückgesetzt')).toBe(false);
  });

  it('unbekannte Pfade schlagen nie fehl (GET liefert [], Mutationen no-op)', async () => {
    const result = await demoRequest<unknown[]>('/push/preferences');
    expect(result).toEqual([]);
    await expect(
      demoRequest('/push/subscribe', { method: 'POST', body: '{}' })
    ).resolves.toBeUndefined();
  });

  it('unterstützt /reminders/settings GET/PUT und /notifications/reminders/:id/read im Demo-Modus (#1029)', async () => {
    const initial = await demoRequest<{ daily_time: string; timed_event_offsets: number[] }>(
      '/reminders/settings'
    );
    expect(initial.daily_time).toBe('08:30');
    expect(initial.timed_event_offsets).toEqual([60]);

    const updated = await demoRequest<{
      daily_time: string;
      channels: { todos: { email: boolean } };
    }>('/reminders/settings', {
      method: 'PUT',
      body: JSON.stringify({
        daily_time: '09:15',
        channels: { todos: { email: true } },
      }),
    });
    expect(updated.daily_time).toBe('09:15');
    expect(updated.channels.todos.email).toBe(true);

    await expect(
      demoRequest('/notifications/reminders/1/read', { method: 'POST' })
    ).resolves.toBeUndefined();
  });

  it('erlaubt das Ändern von Avatar und Benutzername in der Demo (Issue #234)', async () => {
    const updatedAvatar = await demoRequest<{ avatar: string }>('/users/me/avatar', {
      method: 'PUT',
      body: JSON.stringify({ avatar: '🦊' }),
    });
    expect(updatedAvatar.avatar).toBe('🦊');

    const me = await demoRequest<{ avatar: string; username: string }>('/auth/me');
    expect(me.avatar).toBe('🦊');

    const updatedUser = await demoRequest<{ username: string }>('/users/me/username', {
      method: 'PUT',
      body: JSON.stringify({ username: 'NeuerName' }),
    });
    expect(updatedUser.username).toBe('NeuerName');
  });

  it('unterstützt Liken und Kommentieren ohne Fehler (Issue #234)', async () => {
    const likeRes = await demoRequest<{ liked: boolean }>('/spots/1/like', { method: 'POST' });
    expect(likeRes.liked).toBeDefined();

    const comment = await demoRequest<{ id: number; content: string; spot_id: number }>(
      '/spots/1/comments',
      {
        method: 'POST',
        body: JSON.stringify({ content: 'Toller Ort!' }),
      }
    );
    expect(comment.id).toBeDefined();
    expect(comment.content).toBe('Toller Ort!');
    expect(comment.spot_id).toBe(1);

    const comments = await demoRequest<Array<{ content: string }>>('/spots/comments?trip_id=1');
    expect(comments.some((c) => c.content === 'Toller Ort!')).toBe(true);
  });

  it('unterstützt Weg-Aufzeichnung inkl. Start/Stop/Punkte (Issue #234)', async () => {
    const createdTrack = await demoRequest<{ id: number; started_at: string }>('/tracks', {
      method: 'POST',
      body: JSON.stringify({ trip_id: 1, visibility: 'private' }),
    });
    expect(createdTrack.id).toBeDefined();
    expect(createdTrack.started_at).toBeTruthy();

    const points = await demoRequest<Array<{ id: number; lat: number; lng: number }>>(
      `/tracks/${createdTrack.id}/points`,
      {
        method: 'POST',
        body: JSON.stringify({
          points: [{ lat: 38.7, lng: -9.1, recorded_at: new Date().toISOString() }],
        }),
      }
    );
    expect(points.length).toBe(1);

    const fetchedPoints = await demoRequest<Array<{ lat: number }>>(
      `/tracks/${createdTrack.id}/points`
    );
    expect(fetchedPoints.length).toBe(1);

    const stoppedTrack = await demoRequest<{ ended_at: string }>(
      `/tracks/${createdTrack.id}/stop`,
      { method: 'POST' }
    );
    expect(stoppedTrack.ended_at).toBeTruthy();
  });

  it('filtert Daten nach trip_id – ein neu angelegter Urlaub ist initial leer (Issue #234)', async () => {
    const newTrip = await demoRequest<{ id: number }>('/trips', {
      method: 'POST',
      body: JSON.stringify({ name: 'Neuer leerer Urlaub', destination: 'Paris' }),
    });
    expect(newTrip.id).toBeDefined();

    const spotsNewTrip = await demoRequest<unknown[]>(`/spots?trip_id=${newTrip.id}`);
    expect(spotsNewTrip).toEqual([]);

    const spotsDemoTrip = await demoRequest<unknown[]>('/spots?trip_id=1');
    expect(spotsDemoTrip.length).toBeGreaterThan(0);
  });

  it('unterstützt Feedback-Absenden in der Demo (Issue #234)', async () => {
    const res = await demoRequest<{ issueUrl: string }>('/feedback', {
      method: 'POST',
      body: JSON.stringify({ title: 'Test Feedback', description: 'Bug report' }),
    });
    expect(res.issueUrl).toBeTruthy();
  });

  it('generiert relative Urlaubsdaten in der nahen Zukunft (relativ zu heute)', async () => {
    const [trip] = await demoRequest<Array<{ start_date: string; end_date: string }>>('/trips');
    const today = new Date();
    const expectedStart = new Date(today);
    expectedStart.setDate(expectedStart.getDate() + 3);
    const expectedEnd = new Date(today);
    expectedEnd.setDate(expectedEnd.getDate() + 10);

    expect(trip.start_date).toBe(expectedStart.toISOString().slice(0, 10));
    expect(trip.end_date).toBe(expectedEnd.toISOString().slice(0, 10));
  });

  it('räumt veraltete Demo-Store-Einträge aus dem localStorage ab', async () => {
    localStorage.setItem(
      'reisotor-demo-store',
      JSON.stringify({
        '/trips': [{ id: 1, name: 'Alt', start_date: '2026-08-01', end_date: '2026-08-10' }],
      })
    );
    resetDemoStore();
    expect(localStorage.getItem('reisotor-demo-store')).toBeNull();

    const [trip] = await demoRequest<Array<{ start_date: string }>>('/trips');
    expect(trip.start_date).not.toBe('2026-08-01');
  });

  it('erlaubt das Generieren relativ zu einem benutzerdefinierten Datum', async () => {
    const customDate = new Date('2027-05-01T12:00:00Z');
    resetDemoStore(customDate);

    const [trip] = await demoRequest<Array<{ start_date: string; end_date: string }>>('/trips');
    expect(trip.start_date).toBe('2027-05-04');
    expect(trip.end_date).toBe('2027-05-11');
  });

  it('erstellt Tagebucheinträge mit allen Pflichtfeldern inklusive editor_ids (Issue #654)', async () => {
    const created = await demoRequest<{
      id: number;
      author_id: number;
      author_username: string;
      editor_ids: number[];
      excursion_ids: number[];
      spot_ids: number[];
      images: unknown[];
      is_draft: number;
    }>('/diary', {
      method: 'POST',
      body: JSON.stringify({
        trip_id: 1,
        title: 'Erster Tagebucheintrag',
        content: '<p>Toller Tag</p>',
        content_format: 'html',
        images: [],
        date: '2026-07-04',
      }),
    });

    expect(created.id).toBeDefined();
    expect(created.author_id).toBe(1);
    expect(created.author_username).toBeTruthy();
    expect(created.editor_ids).toEqual([]);
    expect(created.excursion_ids).toEqual([]);
    expect(created.spot_ids).toEqual([]);
    expect(created.images).toEqual([]);
    expect(created.is_draft).toBe(0);

    const updated = await demoRequest<{
      id: number;
      title: string;
      editor_ids: number[];
    }>(`/diary/${created.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        title: 'Aktualisierter Titel',
      }),
    });

    expect(updated.title).toBe('Aktualisierter Titel');
    expect(updated.editor_ids).toEqual([]);
  });

  it('unterstützt Notizen-Erstellung und -Bearbeitung mit vollständigen Metadaten', async () => {
    const created = await demoRequest<{
      id: number;
      created_by: number;
      author_username: string;
      created_at: string;
      updated_at: string | null;
    }>('/notes', {
      method: 'POST',
      body: JSON.stringify({
        trip_id: 1,
        title: 'Packtipps',
        content: '<p>Sonnencreme nicht vergessen</p>',
      }),
    });

    expect(created.id).toBeDefined();
    expect(created.created_by).toBe(1);
    expect(created.author_username).toBeTruthy();
    expect(created.created_at).toBeTruthy();
    expect(created.updated_at).toBeNull();

    const updated = await demoRequest<{
      id: number;
      updated_at: string | null;
    }>(`/notes/${created.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        title: 'Packtipps aktualisiert',
      }),
    });

    expect(updated.updated_at).toBeTruthy();
  });

  it('unterstützt Trip-Kategorien-CRUD in der Demo', async () => {
    const initial = await demoRequest<{ categories: unknown[] }>('/trips/1/categories');
    expect(Array.isArray(initial.categories)).toBe(true);

    const created = await demoRequest<{
      id: number;
      trip_id: number;
      type: string;
      name: string;
    }>('/trips/1/categories', {
      method: 'POST',
      body: JSON.stringify({
        type: 'spot',
        name: 'Strände',
        icon: 'beach',
        emoji: '🏖️',
      }),
    });

    expect(created.id).toBeDefined();
    expect(created.name).toBe('Strände');
    expect(created.type).toBe('spot');

    const updated = await demoRequest<{
      id: number;
      name: string;
    }>(`/trips/1/categories/${created.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        name: 'Traumstrände',
      }),
    });
    expect(updated.name).toBe('Traumstrände');

    const list = await demoRequest<{ categories: Array<{ id: number; name: string }> }>(
      '/trips/1/categories'
    );
    expect(list.categories.some((c) => c.id === created.id && c.name === 'Traumstrände')).toBe(
      true
    );

    await demoRequest(`/trips/1/categories/${created.id}`, {
      method: 'DELETE',
    });
    const afterDelete = await demoRequest<{ categories: Array<{ id: number }> }>(
      '/trips/1/categories'
    );
    expect(afterDelete.categories.some((c) => c.id === created.id)).toBe(false);
  });

  it('liefert VAPID-Public-Key für Push-Benachrichtigungen', async () => {
    const res = await demoRequest<{ publicKey: string }>('/push/vapid-public-key');
    expect(res.publicKey).toBeTruthy();
  });

  it('unterstützt Spot-Besuchstage (/spots/:id/dates) mit vollständigem Antwort-Contract (#800)', async () => {
    const spots = await demoRequest<Array<{ id: number }>>('/spots?trip_id=1');
    const spotId = spots[0].id;

    const added = await demoRequest<{
      entry: { id: number; date: string; done: number };
      dates: Array<{ id: number; date: string; done: number }>;
      spot_done: boolean;
    }>(`/spots/${spotId}/dates`, {
      method: 'POST',
      body: JSON.stringify({ date: '2026-08-18', done: false }),
    });

    expect(added.entry.date).toBe('2026-08-18');
    expect(added.dates.some((entry) => entry.id === added.entry.id)).toBe(true);

    const patched = await demoRequest<{
      entry: { id: number; date: string; done: number };
      dates: Array<{ id: number; date: string; done: number }>;
      spot_done: boolean;
    }>(`/spots/${spotId}/dates/${added.entry.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ date: '2026-08-19', done: true }),
    });

    expect(patched.entry).toMatchObject({ id: added.entry.id, date: '2026-08-19', done: 1 });
    expect(patched.spot_done).toBe(true);
    expect(patched.dates.some((entry) => entry.date === '2026-08-19' && entry.done === 1)).toBe(
      true
    );

    await demoRequest(`/spots/${spotId}/dates/${added.entry.id}`, { method: 'DELETE' });
    const reloaded =
      await demoRequest<Array<{ id: number; dates?: Array<{ id: number }> }>>('/spots?trip_id=1');
    const updatedSpot = reloaded.find((spot) => spot.id === spotId);
    expect(updatedSpot?.dates?.some((entry) => entry.id === added.entry.id)).toBe(false);
  });

  it('normalisiert done und dates bei PUT /spots/:id sowie POST/PUT /ideas in der Demo', async () => {
    const spots = await demoRequest<Array<{ id: number; title: string }>>('/spots?trip_id=1');
    const spotId = spots[0].id;

    const updatedSpot = await demoRequest<{
      id: number;
      done: number;
      dates: Array<{ date: string; done: number }>;
    }>(`/spots/${spotId}`, {
      method: 'PUT',
      body: JSON.stringify({
        title: spots[0].title,
        done: true,
        dates: [{ date: '2026-08-21', done: true }],
      }),
    });
    expect(updatedSpot.done).toBe(1);
    expect(updatedSpot.dates).toHaveLength(1);
    expect(updatedSpot.dates[0]).toMatchObject({ date: '2026-08-21', done: 1 });

    const createdTour = await demoRequest<{ id: number; done: number }>('/ideas', {
      method: 'POST',
      body: JSON.stringify({ trip_id: 1, title: 'Demo-Tour', done: true }),
    });
    expect(createdTour.done).toBe(1);

    const updatedTour = await demoRequest<{ id: number; done: number }>(
      `/ideas/${createdTour.id}`,
      {
        method: 'PUT',
        body: JSON.stringify({ title: 'Demo-Tour', done: false }),
      }
    );
    expect(updatedTour.done).toBe(0);
  });

  it('unterstützt POST /schedule/:id/done und synchronisiert diary_ids bei POST/PUT /spots und /ideas', async () => {
    const scheduleItems =
      await demoRequest<Array<{ id: number; done?: number }>>('/schedule?trip_id=1');
    const firstScheduleId = scheduleItems[0].id;

    const doneRes = await demoRequest<{ done: boolean }>(`/schedule/${firstScheduleId}/done`, {
      method: 'POST',
      body: JSON.stringify({ done: true }),
    });
    expect(doneRes).toEqual({ done: true });

    const diaryEntries =
      await demoRequest<
        Array<{ id: number; is_draft?: number; spot_ids: number[]; excursion_ids: number[] }>
      >('/diary?trip_id=1');
    const publishedEntry = diaryEntries.find((entry) => !entry.is_draft)!;
    expect(publishedEntry).toBeDefined();

    const createdSpot = await demoRequest<{ id: number; diary_ids?: number[] }>('/spots', {
      method: 'POST',
      body: JSON.stringify({
        trip_id: 1,
        title: 'Verknüpfter Demo-Spot',
        diary_ids: [publishedEntry.id],
      }),
    });
    expect(createdSpot.diary_ids).toBeUndefined();

    const createdTour = await demoRequest<{ id: number; diary_ids?: number[] }>('/ideas', {
      method: 'POST',
      body: JSON.stringify({
        trip_id: 1,
        title: 'Verknüpfte Demo-Tour',
        diary_ids: [publishedEntry.id],
      }),
    });
    expect(createdTour.diary_ids).toBeUndefined();

    let updatedDiary =
      await demoRequest<Array<{ id: number; spot_ids: number[]; excursion_ids: number[] }>>(
        '/diary?trip_id=1'
      );
    let targetEntry = updatedDiary.find((entry) => entry.id === publishedEntry.id)!;
    expect(targetEntry.spot_ids).toContain(createdSpot.id);
    expect(targetEntry.excursion_ids).toContain(createdTour.id);

    await demoRequest(`/spots/${createdSpot.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        title: 'Verknüpfter Demo-Spot',
        diary_ids: [],
      }),
    });
    await demoRequest(`/ideas/${createdTour.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        title: 'Verknüpfte Demo-Tour',
        diary_ids: [],
      }),
    });

    updatedDiary =
      await demoRequest<Array<{ id: number; spot_ids: number[]; excursion_ids: number[] }>>(
        '/diary?trip_id=1'
      );
    targetEntry = updatedDiary.find((entry) => entry.id === publishedEntry.id)!;
    expect(targetEntry.spot_ids).not.toContain(createdSpot.id);
    expect(targetEntry.excursion_ids).not.toContain(createdTour.id);
  });

  it('liefert und speichert Trip-User-Präferenzen (/trips/:id/preferences) im Demo-Modus (#928)', async () => {
    const initial = await demoRequest<{
      spots_view_mode: string;
      spots_group_by: string;
      spots_sort_mode: string;
      spots_category_filter: string[];
      spots_status_filter: string[];
      spots_tour_role_filter: string[];
    }>('/trips/1/preferences');

    expect(initial).toEqual({
      spots_view_mode: 'list',
      spots_group_by: 'none',
      spots_sort_mode: 'date',
      spots_category_filter: [],
      spots_status_filter: [],
      spots_tour_role_filter: [],
    });

    const updated = await demoRequest<typeof initial>('/trips/1/preferences', {
      method: 'PUT',
      body: JSON.stringify({
        spots_view_mode: 'cards',
        spots_group_by: 'none',
        spots_status_filter: ['planned'],
      }),
    });

    expect(updated).toEqual({
      spots_view_mode: 'cards',
      spots_group_by: 'none',
      spots_sort_mode: 'date',
      spots_category_filter: [],
      spots_status_filter: ['planned'],
      spots_tour_role_filter: [],
    });

    const reloaded = await demoRequest<typeof initial>('/trips/1/preferences');
    expect(reloaded).toEqual(updated);
  });

  it('unterstützt /reminders/entities GET/PUT/DELETE im Demo-Modus (#1032)', async () => {
    const initial = await demoRequest<unknown[]>('/reminders/entities?trip_id=1');
    expect(initial).toEqual([]);

    const saved = await demoRequest<{
      domain: string;
      entity_id: number;
      trip_id: number;
      reminders: Array<{ type: string; minutes?: number }>;
    }>('/reminders/entities/schedule/42', {
      method: 'PUT',
      body: JSON.stringify({
        trip_id: 1,
        reminders: [{ type: 'offset_minutes', minutes: 180 }],
      }),
    });
    expect(saved.domain).toBe('schedule');
    expect(saved.entity_id).toBe(42);
    expect(saved.reminders).toEqual([{ type: 'offset_minutes', minutes: 180 }]);

    const list = await demoRequest<Array<{ entity_id: number }>>('/reminders/entities?trip_id=1');
    expect(list).toHaveLength(1);
    expect(list[0].entity_id).toBe(42);

    await demoRequest('/reminders/entities/schedule/42', { method: 'DELETE' });
    const afterDelete = await demoRequest<unknown[]>('/reminders/entities?trip_id=1');
    expect(afterDelete).toEqual([]);
  });

  it('liefert 12 vorbefüllte Demo-Fotos und markiert neue Uploads sofort als heruntergeladen (#1054)', async () => {
    const photos =
      await demoRequest<Array<{ id: number; uploaded_by: number; downloaded: boolean }>>(
        '/photos?trip_id=1'
      );
    expect(photos).toHaveLength(12);
    expect(photos.filter((p) => p.uploaded_by === 1).every((p) => p.downloaded)).toBe(true);
    expect(photos.filter((p) => p.uploaded_by !== 1 && !p.downloaded)).toHaveLength(5);

    const created = await demoRequest<{ id: number; downloaded: boolean; downloaded_at: string }>(
      '/photos',
      {
        method: 'POST',
        body: JSON.stringify({
          trip_id: 1,
          filename: 'neu.png',
          data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=',
        }),
      }
    );
    expect(created.downloaded).toBe(true);
    expect(created.downloaded_at).toBeTruthy();
  });
});
