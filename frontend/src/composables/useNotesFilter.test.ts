import { describe, it, expect, beforeEach } from 'vitest';
import { nextTick, ref } from 'vue';
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router';
import { useNotesFilter } from './useNotesFilter';
import type { Note } from '../api/types';

function createMockNote(partial: Partial<Note>): Note {
  return partial as unknown as Note;
}

describe('useNotesFilter', () => {
  // Reaktiver Query-Stand: der echte Router liefert ein reaktives route-Objekt, im Test muss die
  // Abhängigkeit des route.query-Watchers über einen ref()-Getter auflösbar sein.
  let query = ref<Record<string, string | string[] | undefined>>({});
  let replaceCalls: { query: Record<string, string>; hash: string }[];
  let route: RouteLocationNormalizedLoaded;
  let router: Router;

  beforeEach(() => {
    query = ref({});
    replaceCalls = [];
    route = {
      path: '/trip/1/notes',
      get query() {
        return query.value;
      },
      hash: '',
    } as unknown as RouteLocationNormalizedLoaded;
    router = {
      replace: (to: { query: Record<string, string>; hash: string }) => {
        replaceCalls.push(to);
        query.value = { ...to.query };
        return Promise.resolve();
      },
    } as unknown as Router;
  });

  function setupFilter(notes: Note[]) {
    return useNotesFilter({ route, router, notes: ref(notes) });
  }

  const notes = [
    createMockNote({ id: 1, tags: ['Packen', 'Ausrüstung'] }),
    createMockNote({ id: 2, tags: ['Wetter'] }),
    createMockNote({ id: 3, tags: [] }),
    createMockNote({ id: 4, tags: ['Packen'] }),
  ];

  it('sammelt alle Tags alphabetisch ohne Duplikate', () => {
    const { allTags } = setupFilter(notes);
    expect(allTags.value).toEqual(['Ausrüstung', 'Packen', 'Wetter']);
  });

  it('filtert mit Oder-Semantik und zeigt ohne Filter alles', () => {
    const { filteredNotes, toggleTagFilter } = setupFilter(notes);

    expect(filteredNotes.value).toHaveLength(4);

    toggleTagFilter('Wetter');
    expect(filteredNotes.value.map((note) => note.id)).toEqual([2]);

    toggleTagFilter('Packen');
    expect(filteredNotes.value.map((note) => note.id)).toEqual([1, 2, 4]);

    toggleTagFilter('Wetter');
    expect(filteredNotes.value.map((note) => note.id)).toEqual([1, 4]);
  });

  it('kennt den aktiven Filter-Zustand und je Tag', () => {
    const { hasActiveTagFilter, isTagFiltered, toggleTagFilter } = setupFilter(notes);

    expect(hasActiveTagFilter.value).toBe(false);
    expect(isTagFiltered('Packen')).toBe(false);

    toggleTagFilter('Packen');
    expect(hasActiveTagFilter.value).toBe(true);
    expect(isTagFiltered('Packen')).toBe(true);
    expect(isTagFiltered('Wetter')).toBe(false);
  });

  it('gruppiert nur im tags-Modus: Notizen erscheinen pro Tag, ungetaggte unter "Ohne Tags"', () => {
    const { groupMode, groupedNotes, toggleTagFilter } = setupFilter(notes);

    expect(groupMode.value).toBe('none');
    expect(groupedNotes.value).toEqual([]);

    groupMode.value = 'tags';
    expect(groupedNotes.value.map((group) => group.label)).toEqual([
      'Ausrüstung',
      'Packen',
      'Wetter',
      'Ohne Tags',
    ]);
    expect(groupedNotes.value.find((group) => group.label === 'Packen')?.notes).toHaveLength(2);
    expect(groupedNotes.value.find((group) => group.label === 'Ohne Tags')?.notes).toHaveLength(1);

    // Aktiver Filter schlägt auf die Gruppierung durch - leere Gruppen entfallen.
    toggleTagFilter('Wetter');
    expect(groupedNotes.value.map((group) => group.label)).toEqual(['Wetter']);
  });

  it('liest Gruppierung und Filter aus den URL-Parametern (Deeplink)', () => {
    query.value = { group: 'tags', tags: 'Packen,Wetter' };
    const { groupMode, tagFilter, filteredNotes } = setupFilter(notes);

    expect(groupMode.value).toBe('tags');
    expect(tagFilter.value).toEqual(['Packen', 'Wetter']);
    expect(filteredNotes.value.map((note) => note.id)).toEqual([1, 2, 4]);
  });

  it('schreibt Änderungen in die URL-Parameter zurück (router.replace)', async () => {
    const { groupMode, toggleTagFilter } = setupFilter(notes);

    // Setup.Sync-Guard (siehe useNotesFilter.ts) erst nach dem ersten Flush freigeben lassen.
    await nextTick();

    toggleTagFilter('Wetter');
    await nextTick();
    expect(replaceCalls).toHaveLength(1);
    expect(replaceCalls[0].query).toEqual({ tags: 'Wetter' });

    toggleTagFilter('Packen');
    await nextTick();
    expect(replaceCalls[1].query).toEqual({ tags: 'Packen,Wetter' });

    groupMode.value = 'tags';
    await nextTick();
    expect(replaceCalls[2].query).toEqual({ group: 'tags', tags: 'Packen,Wetter' });

    // Beide Toggles landen im selben Flush -> ein einziger replace mit dem Endergebnis.
    toggleTagFilter('Packen');
    toggleTagFilter('Wetter');
    await nextTick();
    expect(replaceCalls[3].query).toEqual({ group: 'tags' });
  });

  it('reagiert auf externe Query-Änderungen (z. B. Zurück-Button)', async () => {
    const { tagFilter, groupMode } = setupFilter(notes);
    await nextTick();

    query.value = { group: 'tags', tags: 'Wetter' };
    await nextTick();

    expect(tagFilter.value).toEqual(['Wetter']);
    expect(groupMode.value).toBe('tags');
  });

  it('behält fremde Query-Parameter beim Schreiben', async () => {
    query.value = { comment: '42' };
    const { toggleTagFilter } = setupFilter(notes);
    await nextTick();

    toggleTagFilter('Packen');
    await nextTick();
    expect(replaceCalls[0].query).toEqual({ comment: '42', tags: 'Packen' });
  });
});
