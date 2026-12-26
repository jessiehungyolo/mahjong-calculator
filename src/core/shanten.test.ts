import { describe, expect, it } from 'vitest';
import { toCounts, waitingTiles } from './hand.ts';
import { parseTiles } from './notation.ts';
import { shanten } from './shanten.ts';
import { createWall, seededRandom, shuffle } from './tiles.ts';

const of = (text: string, melds = 0) => shanten(toCounts(parseTiles(text)), melds);

describe('shanten', () => {
  it('complete, waiting and one away', () => {
    expect(of('123m 456m 789m 123p 456p 11s')).toBe(-1);
    expect(of('123m 456m 789m 123p 45p 11s')).toBe(0);
    expect(of('123m 456m 789m 123p 45p 1s 9s')).toBe(1);
  });

  it('counts exposed melds', () => {
    expect(of('45p 11s', 4)).toBe(0);
    expect(of('1s', 5)).toBe(0);
  });

  it('agrees with waitingTiles on hands drawn from a small tile pool', () => {
    let waiting = 0;
    for (let seed = 0; seed < 3000; seed++) {
      const pool = createWall().flatMap((t) => (t.type === 'suit' && t.kind < 9 ? [t.kind] : []));
      const counts = toCounts(shuffle(pool, seededRandom(seed)).slice(0, 7));
      const waits = waitingTiles(counts, 3);
      if (waits.length > 0) {
        waiting++;
        expect(shanten(counts, 3)).toBe(0);
      } else if (!counts.includes(4)) {
        expect(shanten(counts, 3)).toBeGreaterThan(0);
      }
    }
    expect(waiting).toBeGreaterThan(100);
  });
});
