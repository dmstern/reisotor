import { beforeAll, describe, expect, it } from 'vitest';
import bcrypt from 'bcrypt';
import type { FastifyInstance } from 'fastify';
import { buildTestApp } from '../helpers/buildTestApp.js';

// Regressionsnetz für die serverseitige HTML-Sanitizing (routes/notes.ts, utils/sanitizeHtml.ts) -
// stellvertretend für alle Routen, die vom neuen WYSIWYG-Editor (RichTextEditor.vue) befülltes HTML
// entgegennehmen (siehe content_format/note_format-Spalten, db/index.ts). Verteidigung gegen
// Clients, die die clientseitige Sanitizing vor dem Absenden umgehen.
describe('notes route HTML sanitizing', () => {
  let app: FastifyInstance;
  let cookie: string;
  let tripId: number;

  beforeAll(async () => {
    const built = await buildTestApp();
    app = built.app;
    built.db
      .prepare('INSERT INTO users (username, password_hash, avatar) VALUES (?, ?, ?)')
      .run('sanitizetester', bcrypt.hashSync('correct-horse', 10), '🧪');

    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'sanitizetester', password: 'correct-horse' },
    });
    const setCookie = login.headers['set-cookie'];
    cookie = Array.isArray(setCookie) ? setCookie.join('; ') : String(setCookie);

    const tripRes = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie },
      payload: { name: 'Sanitize-Testreise', start_date: '2026-01-01', end_date: '2026-01-10' },
    });
    tripId = tripRes.json().id;
  });

  it('strips a <script> tag from HTML content before storing it', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/notes',
      headers: { cookie },
      payload: {
        trip_id: tripId,
        title: 'Sanitize-Test',
        content: '<p>Hallo</p><script>alert("xss")</script>',
        content_format: 'html',
      },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.content).not.toContain('<script>');
    expect(body.content).toContain('<p>Hallo</p>');
    expect(body.content_format).toBe('html');
  });

  it('keeps content untouched (no sanitizing/format flip) when content_format is not "html"', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/notes',
      headers: { cookie },
      payload: {
        trip_id: tripId,
        title: 'Legacy-Test',
        content: '**fett** und <script>bad()</script>',
      },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    // Legacy-Pfad speichert unverändert (wird nur beim Anzeigen über renderRichText() escaped) -
    // kein serverseitiges Sanitizing für Plain-Text-Inhalte nötig, die nie als HTML gerendert werden.
    expect(body.content).toBe('**fett** und <script>bad()</script>');
    expect(body.content_format).toBe('legacy');
  });
});

describe('notes route tags (#1056)', () => {
  let app: FastifyInstance;
  let cookie: string;
  let tripId: number;

  beforeAll(async () => {
    const built = await buildTestApp();
    app = built.app;
    built.db
      .prepare('INSERT INTO users (username, password_hash, avatar) VALUES (?, ?, ?)')
      .run('tagtester', bcrypt.hashSync('correct-horse', 10), '🧷');

    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { username: 'tagtester', password: 'correct-horse' },
    });
    const setCookie = login.headers['set-cookie'];
    cookie = Array.isArray(setCookie) ? setCookie.join('; ') : String(setCookie);

    const tripRes = await app.inject({
      method: 'POST',
      url: '/api/trips',
      headers: { cookie },
      payload: { name: 'Tag-Testreise', start_date: '2026-01-01', end_date: '2026-01-10' },
    });
    tripId = tripRes.json().id;
  });

  it('stores tags on create and returns them as a real array', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/notes',
      headers: { cookie },
      payload: {
        trip_id: tripId,
        content: '<p>Ausrüstung</p>',
        content_format: 'html',
        tags: ['Ausrüstung', 'Packen'],
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().tags).toEqual(['Ausrüstung', 'Packen']);
  });

  it('normalizes tags: trims, drops duplicates/non-strings/empties instead of rejecting', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/notes',
      headers: { cookie },
      payload: {
        trip_id: tripId,
        content: 'Wetter',
        tags: ['  Wetter  ', 'Wetter', '', 42, null, 'Regen'],
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().tags).toEqual(['Wetter', 'Regen']);
  });

  it('splits comma-containing entries so tags never contain the URL separator', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/notes',
      headers: { cookie },
      payload: {
        trip_id: tripId,
        content: 'Komma-Tags',
        tags: ['Packen, Wetter', 'Wetter'],
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().tags).toEqual(['Packen', 'Wetter']);
  });

  it('defaults tags to an empty array when not sent', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/notes',
      headers: { cookie },
      payload: { trip_id: tripId, content: 'Ohne Tags' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().tags).toEqual([]);
  });

  it('caps tags at 20 entries and 40 characters per tag', async () => {
    const manyTags = Array.from({ length: 25 }, (_, i) => `tag-${i + 1}`);
    const res = await app.inject({
      method: 'POST',
      url: '/api/notes',
      headers: { cookie },
      payload: { trip_id: tripId, content: 'Viele Tags', tags: [...manyTags, 'x'.repeat(41)] },
    });
    expect(res.statusCode).toBe(201);
    const tags = res.json().tags as string[];
    expect(tags).toHaveLength(20);
    expect(tags.every((tag) => tag.length <= 40)).toBe(true);
  });

  it('updates tags via PUT when sent explicitly', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/notes',
      headers: { cookie },
      payload: { trip_id: tripId, content: 'Update-Mich', tags: ['Alt'] },
    });
    const noteId = createRes.json().id;

    const res = await app.inject({
      method: 'PUT',
      url: `/api/notes/${noteId}`,
      headers: { cookie },
      payload: { content: 'Update-Mich', content_format: 'html', tags: ['Neu', 'Geprüft'] },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().tags).toEqual(['Neu', 'Geprüft']);

    const again = await app.inject({
      method: 'PUT',
      url: `/api/notes/${noteId}`,
      headers: { cookie },
      payload: { content: 'Update-Mich', content_format: 'html', tags: [] },
    });
    expect(again.json().tags).toEqual([]);
  });

  it('keeps existing tags on PUT when the field is not sent (older client path)', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/notes',
      headers: { cookie },
      payload: { trip_id: tripId, content: 'Checkliste', tags: ['Packen'] },
    });
    const noteId = createRes.json().id;

    // So speichert z. B. der Checklisten-Status in NotesView.vue (kein tags-Feld im Payload).
    const res = await app.inject({
      method: 'PUT',
      url: `/api/notes/${noteId}`,
      headers: { cookie },
      payload: { content: 'Checkliste [x]', content_format: 'html' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().tags).toEqual(['Packen']);
  });

  it('lists notes with parsed tags via GET', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/notes?trip_id=${tripId}`,
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    const notes = res.json() as { tags: string[] }[];
    expect(notes.length).toBeGreaterThan(0);
    expect(notes.every((note) => Array.isArray(note.tags))).toBe(true);
    const tagged = notes.find((note) => note.tags.includes('Packen'));
    expect(tagged).toBeTruthy();
  });
});
