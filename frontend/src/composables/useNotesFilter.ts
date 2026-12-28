import { computed, nextTick, ref, watch, type Ref } from 'vue';
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router';
import type { Note } from '../api/types';

/**
 * Tag-Gruppierung und Tag-Filter für Notizen (#1056) - bewusst als schlanke Entsprechung zu
 * useExcursionsFilter.ts: Zustand ist vollständig über URL-Parameter deeplink-bar (group=tags
 * bzw. tags=A,B), es gibt bewusst KEINE zusätzliche serverseitige Trip-User-Preferences-Persistenz,
 * weil Notizen-Filter kurzlebiger Natur sind und der Issue nur Deeplinks verlangt.
 */

export type NoteGroupMode = 'none' | 'tags';

export interface NoteTagGroup {
  /** Stabiler Gruppen-Schlüssel (Tag-Name bzw. '__untagged__'). */
  key: string;
  label: string;
  notes: Note[];
}

const UNGROUPED_GROUP_KEY = '__untagged__';
const UNGROUPED_GROUP_LABEL = 'Ohne Tags';

export interface UseNotesFilterOptions {
  route: RouteLocationNormalizedLoaded;
  router: Router;
  notes: Ref<Note[]>;
}

export function useNotesFilter(options: UseNotesFilterOptions) {
  const { route, router, notes } = options;

  const groupMode = ref<NoteGroupMode>('none');
  const tagFilter = ref<string[]>([]);

  /** Alle im Trip vorkommenden Tags (alphabetisch, ohne Duplikate) - speist das Einstellungs-Menü. */
  const allTags = computed(() => {
    const tags = new Set<string>();

    for (const note of notes.value) {
      for (const tag of note.tags ?? []) {
        tags.add(tag);
      }
    }

    return [...tags].sort((left, right) => left.localeCompare(right, 'de'));
  });

  /**
   * Tag-Filter mit Oder-Semantik (wie die Spot-Kategorie-Filter): eine Notiz ist sichtbar, wenn
   * sie MINDESTENS einen der gewählten Tags trägt.
   */
  const filteredNotes = computed(() => {
    if (tagFilter.value.length === 0) {
      return notes.value;
    }

    return notes.value.filter((note) =>
      (note.tags ?? []).some((tag) => tagFilter.value.includes(tag))
    );
  });

  /**
   * Gruppen für groupMode='tags': eine Notiz mit mehreren Tags erscheint pro Tag-Gruppe einmal
   * (ehrliche Tag-Gruppierung, wie Foto-Alben nach Stichwort), ungetaggte Notizen landen
   * gemeinsam in "Ohne Tags". Leere Gruppen (z. B. durch den Tag-Filter weggefiltert) werden
   * ausgelassen.
   */
  const groupedNotes = computed<NoteTagGroup[]>(() => {
    if (groupMode.value !== 'tags') {
      return [];
    }

    const groups = allTags.value
      .map((tag) => ({
        key: tag,
        label: tag,
        notes: filteredNotes.value.filter((note) => (note.tags ?? []).includes(tag)),
      }))
      .filter((group) => group.notes.length > 0);

    const untaggedNotes = filteredNotes.value.filter((note) => (note.tags ?? []).length === 0);

    if (untaggedNotes.length > 0) {
      groups.push({ key: UNGROUPED_GROUP_KEY, label: UNGROUPED_GROUP_LABEL, notes: untaggedNotes });
    }

    return groups;
  });

  const hasActiveTagFilter = computed(() => tagFilter.value.length > 0);

  function isTagFiltered(tag: string) {
    return tagFilter.value.includes(tag);
  }

  /** Tag-Pillen auf Notiz-Karten schalten den Filter für diesen Tag um (#1056). */
  function toggleTagFilter(tag: string) {
    const current = [...tagFilter.value];
    const index = current.indexOf(tag);

    if (index >= 0) {
      current.splice(index, 1);
    } else {
      current.push(tag);
    }

    tagFilter.value = current;
  }

  // Schreibt den URL-Stand in den lokalen Zustand und markiert die Synchronisierung: Unterdrückt
  // bis zum nächsten Tick den Rückweg (updateRouteQuery), damit der State->URL-Watcher den frisch
  // aus der URL übernommenen Zustand nicht sofort wieder in die URL zurückschreibt (Ping-Pong
  // bei externer Navigation wie dem Zurück-Button). Gleiches Muster wie useExcursionsFilter.ts.
  let isSyncingQuery = false;

  function applyRouteQuery() {
    isSyncingQuery = true;
    groupMode.value = route.query.group === 'tags' ? 'tags' : 'none';

    if (route.query.tags) {
      tagFilter.value = String(route.query.tags)
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean);
    } else {
      tagFilter.value = [];
    }

    nextTick(() => {
      isSyncingQuery = false;
    });
  }

  function updateRouteQuery() {
    if (isSyncingQuery) {
      return;
    }

    const newQuery: Record<string, string> = {};

    for (const [key, value] of Object.entries(route.query)) {
      if (value != null) {
        newQuery[key] = Array.isArray(value) ? value.join(',') : String(value);
      }
    }

    if (groupMode.value === 'tags') {
      newQuery.group = 'tags';
    } else {
      delete newQuery.group;
    }

    if (tagFilter.value.length > 0) {
      newQuery.tags = [...tagFilter.value]
        .sort((left, right) => left.localeCompare(right, 'de'))
        .join(',');
    } else {
      delete newQuery.tags;
    }

    const currentEntries = Object.entries(route.query);
    const newEntries = Object.entries(newQuery);
    const isDiff =
      currentEntries.length !== newEntries.length ||
      newEntries.some(([key, value]) => route.query[key] !== value);

    if (isDiff) {
      router.replace({ query: newQuery, hash: route.hash });
    }
  }

  watch([groupMode, tagFilter], () => {
    updateRouteQuery();
  });

  watch(
    () => route.query,
    () => {
      applyRouteQuery();
    }
  );

  applyRouteQuery();

  return {
    groupMode,
    tagFilter,
    allTags,
    filteredNotes,
    groupedNotes,
    hasActiveTagFilter,
    isTagFiltered,
    toggleTagFilter,
  };
}
