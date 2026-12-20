import { describe, expect, it } from 'vitest';
import {
  createWall,
  KIND_COUNT,
  rankOf,
  seededRandom,
  shuffle,
  suitOf,
  tileLabel,
  WALL_SIZE,
  type Tile,
} from './tiles.ts';

const key = (t: Tile) => `${t.type}:${t.kind}`;

describe('wall', () => {
  it('has 144 tiles: 4 copies of each of 34 kinds plus 8 flowers', () => {
    const wall = createWall();
    expect(wall).toHaveLength(WALL_SIZE);
    expect(WALL_SIZE).toBe(144);

    const counts = new Map<string, number>();
    for (const t of wall) counts.set(key(t), (counts.get(key(t)) ?? 0) + 1);
    for (let k = 0; k < KIND_COUNT; k++) expect(counts.get(`suit:${k}`)).toBe(4);
    for (let f = 0; f < 8; f++) expect(counts.get(`flower:${f}`)).toBe(1);
  });

  it('shuffle with the same seed gives the same order, and keeps every tile', () => {
    const wall = createWall();
    const a = shuffle(wall, seededRandom(42));
    const b = shuffle(wall, seededRandom(42));
    const c = shuffle(wall, seededRandom(43));
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect(a.map(key).sort()).toEqual(wall.map(key).sort());
  });

  it('shuffle does not mutate its input', () => {
    const wall = createWall();
    const before = [...wall];
    shuffle(wall, seededRandom(1));
    expect(wall).toEqual(before);
  });
});

describe('tile helpers', () => {
  it('labels tiles in Chinese', () => {
    expect(tileLabel({ type: 'suit', kind: 0 })).toBe('一萬');
    expect(tileLabel({ type: 'suit', kind: 13 })).toBe('五筒');
    expect(tileLabel({ type: 'suit', kind: 26 })).toBe('九條');
    expect(tileLabel({ type: 'suit', kind: 27 })).toBe('東');
    expect(tileLabel({ type: 'suit', kind: 33 })).toBe('白');
    expect(tileLabel({ type: 'flower', kind: 4 })).toBe('梅');
  });

  it('knows suit and rank of number tiles, and null for honors', () => {
    expect(suitOf(10)).toBe(1);
    expect(rankOf(10)).toBe(2);
    expect(suitOf(31)).toBeNull();
    expect(rankOf(31)).toBeNull();
  });
});
