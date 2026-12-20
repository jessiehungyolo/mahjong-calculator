import { describe, expect, it } from 'vitest';
import { decompose, isWinningHand, toCounts, waitingTiles, type Counts, type Decomposition } from './hand.ts';
import { formatTiles, parseTiles } from './notation.ts';
import { KIND_COUNT, seededRandom, type TileKind } from './tiles.ts';

const hand = (text: string): Counts => toCounts(parseTiles(text));
const waits = (text: string, exposed = 0) => formatTiles(waitingTiles(hand(text), exposed));

describe('isWinningHand', () => {
  it('accepts 5 melds + 1 pair (17 tiles)', () => {
    expect(isWinningHand(hand('123m 456m 789m 123p 456p 11s'))).toBe(true);
    expect(isWinningHand(hand('111z 555z 234m 678p 999s 77z'))).toBe(true);
  });

  it('rejects hands that do not split into melds + pair', () => {
    expect(isWinningHand(hand('123m 456m 789m 123p 457p 11s'))).toBe(false);
  });

  it('honors never form sequences', () => {
    expect(isWinningHand(hand('123z 456m 789m 123p 456p 11s'))).toBe(false);
  });

  it('sequences do not wrap across suits (8m 9m 1p)', () => {
    expect(isWinningHand(hand('89m1p 456m 123s 123p 456p 11s'))).toBe(false);
  });

  it('needs exactly 3n+2 concealed tiles for the melds still missing', () => {
    expect(isWinningHand(hand('123m 456m 789m 123p 456p 1s'))).toBe(false); // 16 張
    // 已經亮出 2 組（吃 / 碰 / 槓），手上 11 張：3 組 + 1 對
    expect(isWinningHand(hand('123m 456m 789m 11p'), 2)).toBe(true);
    expect(isWinningHand(hand('123m 456m 789m 11p'), 0)).toBe(false);
    // 5 組都亮出來了，手上只剩單吊的一對
    expect(isWinningHand(hand('55z'), 5)).toBe(true);
  });

  it('rejects impossible inputs instead of guessing', () => {
    expect(() => hand('11111m')).toThrow(RangeError);
    expect(() => toCounts([34])).toThrow(RangeError);
  });
});

describe('decompose', () => {
  it('finds every distinct way to read the same hand', () => {
    // 111222333m 可以看成三組刻子，也可以看成三組 123m 順子
    const ds = decompose(hand('111222333m 456p 789p 55s'));
    const shapes = ds.map((d) => d.melds.map((m) => `${m.type}:${m.kind}`).sort().join(',')).sort();
    expect(shapes).toEqual([
      'chow:0,chow:0,chow:0,chow:12,chow:15',
      'chow:12,chow:15,pung:0,pung:1,pung:2',
    ]);
  });

  it('does not invent decompositions that leave tiles over', () => {
    // 111m 只能當刻子：拿 11m 當眼會剩一張 1m 落單
    const ds = decompose(hand('111m 123p 456p 789p 234s 22z'));
    expect(ds).toHaveLength(1);
    expect(ds[0]?.pair).toBe(28); // 南
  });
});

describe('waitingTiles', () => {
  it('two-sided wait (兩面聽)', () => {
    expect(waits('123m 456m 789m 123p 45p 11s')).toBe('36p');
  });

  it('nine gates shape waits on all nine (九蓮寶燈形)', () => {
    expect(waits('1112345678999m 123p')).toBe('123456789m');
  });

  it('single wait on a pair tile (單吊)', () => {
    expect(waits('123m 456m 789m 123p 456p 7z')).toBe('7z');
  });

  it('never waits on a fifth copy', () => {
    // 1111234m：摸 4m 可以拆成 111m + 123m + 44m。
    // 摸 1m 理論上也能拆成 111m + 11m + 234m，但第 5 張 1m 不存在，所以不算聽。
    expect(waits('1111234m 789p 123s 456s')).toBe('4m');
  });

  it('returns nothing when the tile count is wrong', () => {
    expect(waits('123m 456m 789m 123p 456p 11s')).toBe('');
  });
});

// 用亂數產生大量「一定能胡」的手牌，確認判定不會漏，而且每一種拆法都真的拼得回原本的牌。
describe('property: generated winning hands', () => {
  const random = seededRandom(20261220);
  const pick = (n: number) => Math.floor(random() * n);

  function randomWinningHand(): Counts | null {
    const counts = new Array<number>(KIND_COUNT).fill(0);
    const add = (k: TileKind, n = 1) => (counts[k]! += n);
    for (let m = 0; m < 5; m++) {
      if (random() < 0.5) {
        add(pick(KIND_COUNT), 3);
      } else {
        const suit = pick(3);
        const start = suit * 9 + pick(7);
        add(start);
        add(start + 1);
        add(start + 2);
      }
    }
    add(pick(KIND_COUNT), 2);
    return counts.every((n) => n <= 4) ? counts : null;
  }

  function reassemble(d: Decomposition): Counts {
    const counts = new Array<number>(KIND_COUNT).fill(0);
    counts[d.pair]! += 2;
    for (const m of d.melds) {
      if (m.type === 'pung') counts[m.kind]! += 3;
      else for (let i = 0; i < 3; i++) counts[m.kind + i]! += 1;
    }
    return counts;
  }

  it('2000 generated hands all win, and every decomposition is exact', () => {
    let checked = 0;
    while (checked < 2000) {
      const counts = randomWinningHand();
      if (!counts) continue;
      const ds = decompose(counts);
      expect(ds.length).toBeGreaterThan(0);
      for (const d of ds) {
        expect(d.melds).toHaveLength(5);
        expect(reassemble(d)).toEqual(counts);
      }
      checked++;
    }
  });

  it('removing any one tile from a winning hand leaves a hand that waits on it', () => {
    let checked = 0;
    while (checked < 500) {
      const counts = randomWinningHand();
      if (!counts) continue;
      const kinds = counts.flatMap((n, k) => (n > 0 ? [k] : []));
      const removed = kinds[pick(kinds.length)]!;
      counts[removed]! -= 1;
      expect(waitingTiles(counts)).toContain(removed);
      checked++;
    }
  });
});
