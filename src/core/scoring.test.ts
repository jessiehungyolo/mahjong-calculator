import { describe, expect, it } from 'vitest';
import { parseTiles } from './notation.ts';
import { COMMON_RULES, scoreWin, type ScoreResult, type WinContext } from './scoring.ts';

const one = (text: string) => parseTiles(text)[0]!;

function ctx(hand: string, win: string, extra: Partial<WinContext> = {}): WinContext {
  return { concealed: parseTiles(hand), winningTile: one(win), selfDrawn: false, seatWind: 0, roundWind: 0, ...extra };
}

const table = (r: ScoreResult | null) => Object.fromEntries((r?.items ?? []).map((i) => [i.name, i.tai]));

describe('scoreWin', () => {
  it('dealer + concealed self-drawn + red dragon pung = 5', () => {
    // 兩面聽 2s / 5s，自摸 2s
    const r = scoreWin(ctx('123m 456m 789p 234s 555z 99s', '2s', { selfDrawn: true, dealer: { streak: 0 } }));
    expect(table(r)).toEqual({ 莊家: 1, 門清自摸: 3, '三元刻 ×1': 1 });
    expect(r?.total).toBe(5);
  });

  it('same hand won on a discard, not dealer: concealed + dragon = 2', () => {
    const r = scoreWin(ctx('123m 456m 789p 234s 555z 99s', '2s'));
    expect(table(r)).toEqual({ 門清: 1, '三元刻 ×1': 1 });
  });

  it('dealer streak: 連2拉2 adds 4', () => {
    const r = scoreWin(ctx('123m 456m 789p 234s 555z 99s', '2s', { dealer: { streak: 2 } }));
    expect(table(r)['連2拉2']).toBe(4);
    expect(r?.total).toBe(1 + 4 + 1 + 1);
  });

  it('all chows (平胡): all sequences, non-honor pair, no flowers, discard, two-sided wait', () => {
    const r = scoreWin(ctx('123m 456m 789p 234s 678s 55p', '2s'));
    expect(table(r)).toEqual({ 門清: 1, 平胡: 2 });
  });

  it('a non-seat flower breaks 平胡 and scores nothing itself', () => {
    const r = scoreWin(ctx('123m 456m 789p 234s 678s 55p', '2s', { flowers: [5] })); // 蘭：北家以外沒有台
    expect(table(r)).toEqual({ 門清: 1 });
  });

  it('seat flowers and a full flower set', () => {
    // 東家：春(0)、梅(4) 是正花；春夏秋冬湊齊是花槓
    const r = scoreWin(ctx('123m 456m 789p 234s 678s 55p', '2s', { flowers: [0, 1, 2, 3, 4] }));
    expect(table(r)).toMatchObject({ '正花 ×2': 2, '花槓（春夏秋冬）': 2 });
  });

  it('big three dragons replaces the individual dragon pungs', () => {
    // 12m 邊張只聽 3m → 獨聽；三組三元刻都在手上 → 三暗刻
    const r = scoreWin(ctx('555z 666z 777z 123m 456m 99p', '3m'));
    expect(table(r)).toEqual({ 門清: 1, 獨聽: 1, 三暗刻: 2, 大三元: 8 });
    expect(r?.total).toBe(12);
  });

  it('little four winds replaces wind pungs, and honors + one suit is a half flush', () => {
    const r = scoreWin(ctx('111z 222z 333z 44z 123m 456m', '3m'));
    expect(table(r)).toEqual({ 門清: 1, 獨聽: 1, 三暗刻: 2, 小四喜: 8, 混一色: 4 });
  });

  it('a pung completed by a discard is not concealed; by self-draw it is', () => {
    const openMelds = [
      { type: 'pung', kind: one('1m') },
      { type: 'pung', kind: one('9p') },
    ] as const;
    // 雙碰聽 2z / 3z，胡 2z
    const discard = scoreWin(ctx('555s 777s 222z 33z', '2z', { openMelds }));
    expect(table(discard)).toEqual({ 碰碰胡: 4 });

    const selfDrawn = scoreWin(ctx('555s 777s 222z 33z', '2z', { openMelds, selfDrawn: true }));
    expect(table(selfDrawn)).toEqual({ 自摸: 1, 三暗刻: 2, 碰碰胡: 4 });
  });

  it('全求人 includes the single wait, so 獨聽 is not added', () => {
    const r = scoreWin(
      ctx('77z', '7z', {
        openMelds: [
          { type: 'chow', kind: one('1m') },
          { type: 'chow', kind: one('4m') },
          { type: 'pung', kind: one('1p') },
          { type: 'chow', kind: one('1s') },
          { type: 'pung', kind: one('5z') },
        ],
      }),
    );
    expect(table(r)).toEqual({ 全求人: 2, '三元刻 ×1': 1 });
  });

  it('full flush (清一色)', () => {
    const r = scoreWin(ctx('111m 234m 345m 567m 999m 88m', '8m'));
    expect(table(r)['清一色']).toBe(8);
    expect(table(r)['混一色']).toBeUndefined();
  });

  it('seven pairs + one pung (嚦咕嚦咕), and turning it off makes the hand not a win', () => {
    const hand = '11m 22m 33m 44p 55p 66s 77s 111z';
    expect(table(scoreWin(ctx(hand, '7s')))).toEqual({ 嚦咕嚦咕: 8 });
    expect(scoreWin(ctx(hand, '7s'), { ...COMMON_RULES, sevenPairsAndPung: 0 })).toBeNull();
  });

  it('flower wins ignore the hand', () => {
    const r = scoreWin({ ...ctx('1m', '1m'), flowerWin: 'eight_immortals', dealer: { streak: 0 } });
    expect(table(r)).toEqual({ 莊家: 1, 八仙過海: 8 });
  });

  it('a different rule table changes the numbers without code changes', () => {
    const r = scoreWin(ctx('123m 456m 789p 234s 555z 99s', '2s', { selfDrawn: true }), {
      ...COMMON_RULES,
      concealedSelfDrawn: 2,
    });
    expect(table(r)['門清自摸']).toBe(2);
  });

  it('returns null for a non-winning hand and throws on impossible input', () => {
    expect(scoreWin(ctx('123m 456m 789p 234s 557z 99s', '2s'))).toBeNull();
    expect(() => scoreWin(ctx('123m 456m 789p 234s 555z 99s', '1p'))).toThrow(RangeError);
    expect(() =>
      scoreWin(ctx('111m 456m 789p 234s 555z 99s', '2s', { openMelds: [{ type: 'pung', kind: one('1m') }] })),
    ).toThrow(RangeError);
  });
});
