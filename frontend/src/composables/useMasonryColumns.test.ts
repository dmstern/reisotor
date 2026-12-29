import { describe, it, expect } from 'vitest';
import {
  calculateMasonryColumnCount,
  distributeMasonryColumns,
  estimateNoteCardWeight,
} from './useMasonryColumns';

describe('calculateMasonryColumnCount', () => {
  it('gibt bei nicht-positiver Breite mindestens 1 Spalte zurück', () => {
    expect(calculateMasonryColumnCount(0)).toBe(1);
    expect(calculateMasonryColumnCount(-120)).toBe(1);
  });

  it('berechnet 1 Spalte auf schmalen Mobilgeräten', () => {
    expect(calculateMasonryColumnCount(320)).toBe(1);
    expect(calculateMasonryColumnCount(560)).toBe(1);
  });

  it('berechnet 2 Spalten auf Tablet-Breite', () => {
    expect(calculateMasonryColumnCount(572)).toBe(2);
    expect(calculateMasonryColumnCount(760)).toBe(2);
  });

  it('berechnet 3 bis 4 Spalten auf Desktop-Breite', () => {
    expect(calculateMasonryColumnCount(900)).toBe(3);
    expect(calculateMasonryColumnCount(1200)).toBe(4);
  });
});

describe('distributeMasonryColumns', () => {
  it('liefert leere Spalten für eine leere Liste', () => {
    expect(distributeMasonryColumns([], 3, () => 100)).toEqual([[], [], []]);
  });

  it('behält bei 1 Spalte die Reihenfolge bei', () => {
    const items = ['a', 'b', 'c'];
    const result = distributeMasonryColumns(items, 1, () => 50);

    expect(result).toEqual([
      [
        { item: 'a', originalIndex: 0 },
        { item: 'b', originalIndex: 1 },
        { item: 'c', originalIndex: 2 },
      ],
    ]);
  });

  it('füllt die erste Zeile von links nach rechts und stapelt danach in der kürzesten Spalte', () => {
    const items = [
      { id: 1, weight: 300 },
      { id: 2, weight: 100 },
      { id: 3, weight: 120 },
      { id: 4, weight: 80 },
      { id: 5, weight: 90 },
    ];

    const result = distributeMasonryColumns(items, 3, (entry) => entry.weight);

    expect(result.map((col) => col.map((entry) => entry.item.id))).toEqual([[1], [2, 4], [3, 5]]);
    expect(result.map((col) => col.map((entry) => entry.originalIndex))).toEqual([
      [0],
      [1, 3],
      [2, 4],
    ]);
  });
});

describe('estimateNoteCardWeight', () => {
  it('bewertet Titel und Tags zusätzlich zum Inhalt', () => {
    const base = estimateNoteCardWeight({ title: null, content: '<p>Kurz</p>', tags: [] });
    const withTitle = estimateNoteCardWeight({ title: 'Titel', content: '<p>Kurz</p>', tags: [] });
    const withTitleAndTags = estimateNoteCardWeight({
      title: 'Titel',
      content: '<p>Kurz</p>',
      tags: ['Packen'],
    });

    expect(withTitle).toBeGreaterThan(base);
    expect(withTitleAndTags).toBeGreaterThan(withTitle);
  });

  it('begrenzt sehr lange Inhalte nach oben', () => {
    const longText = `<p>${'Lorem ipsum dolor sit amet '.repeat(200)}</p>`;
    const hugeText = `<p>${'Lorem ipsum dolor sit amet '.repeat(1000)}</p>`;

    const longWeight = estimateNoteCardWeight({ title: 'Lang', content: longText, tags: [] });
    const hugeWeight = estimateNoteCardWeight({ title: 'Lang', content: hugeText, tags: [] });

    expect(longWeight).toBe(hugeWeight);
  });
});
