import { describe, expect, it } from 'vitest';
import { availableSituations, calculate, canAdd, type CalcInput } from './calculator.ts';
import { parseTiles } from './notation.ts';
import { COMMON_RULES } from './scoring.ts';

const one = (text: string) => parseTiles(text)[0]!;
const STAKES = { base: 100, perTai: 20 };
const input = (hand: string, extra: Partial<CalcInput> = {}): CalcInput => ({
  hand: parseTiles(hand),
  melds: [],
  flowers: [],
  winningTile: null,
  selfDrawn: false,
  seatWind: 1,
  roundWind: 0,
  loserIsDealer: false,
  streak: 0,
  situations: [],
  ...extra,
});
const FULL = '123m 456m 789p 34s 555z 99s 2s';

describe('calculate', () => {
  it('discard win: the loser pays base plus tai, dealer tai only when the loser is dealer', () => {
    expect(calculate(input(FULL), COMMON_RULES, STAKES)).toMatchObject({ type: 'win', score: { total: 2 }, income: 140 });
    expect(calculate(input(FULL, { loserIsDealer: true, streak: 1 }), COMMON_RULES, STAKES)).toMatchObject({
      score: { total: 5 },
      income: 200,
    });
  });

  it('self-draw by a non-dealer: only the dealer pays the dealer tai', () => {
    const r = calculate(input(FULL, { selfDrawn: true, streak: 2 }), COMMON_RULES, STAKES);
    if (r.type !== 'win') throw new Error(r.type);
    expect(r.payments.map((p) => p.tai)).toEqual([9, 4]);
    expect(r.income).toBe(280 + 180 * 2);
  });

  it('self-draw by the dealer: all three pay the dealer tai', () => {
    const r = calculate(input(FULL, { selfDrawn: true, seatWind: 0 }), COMMON_RULES, STAKES);
    expect(r).toMatchObject({ score: { total: 5 }, income: 600 });
  });

  it('one tile short: lists every wait with its tai', () => {
    const r = calculate(input('123m 456m 789p 34s 555z 99s'), COMMON_RULES, STAKES);
    expect(r).toEqual({ type: 'incomplete', missing: 1, waits: [{ kind: one('2s'), tai: 2 }, { kind: one('5s'), tai: 2 }] });
  });

  it('a full hand that does not win', () => {
    expect(calculate(input('123m 456m 789p 34s 555z 99s 9m'), COMMON_RULES, STAKES).type).toBe('not-winning');
  });

  it('flower wins ignore the hand; seven rob one is paid by one player', () => {
    const eight = calculate(input('', { flowers: [0, 1, 2, 3, 4, 5, 6, 7] }), COMMON_RULES, STAKES);
    expect(eight).toMatchObject({ type: 'win', score: { total: 8 } });
    const seven = calculate(
      input('', { flowers: [0, 1, 2, 3, 4, 5, 6], selfDrawn: true, situations: ['sevenRobOne'] }),
      COMMON_RULES,
      STAKES,
    );
    expect(seven).toMatchObject({ type: 'win', income: 260 });
  });

  it('ignores situations that no longer apply', () => {
    const drawn = input(FULL, { selfDrawn: true, situations: ['robbingKong', 'humanHand', 'heavenlyHand'] });
    expect(calculate(drawn, COMMON_RULES, STAKES)).toMatchObject({ score: { total: 4 } });
    expect(availableSituations(drawn)).toEqual(['lastTileDraw', 'earthlyHand']);
  });

  it('uses the edited rule table', () => {
    const rules = { ...COMMON_RULES, dragonPung: 3 };
    expect(calculate(input(FULL), rules, STAKES)).toMatchObject({ score: { total: 4 } });
  });
});

describe('canAdd', () => {
  it('limits copies, hand size and chow starts', () => {
    const state = { hand: parseTiles('1111m'), melds: [{ type: 'pung' as const, kind: one('5z') }] };
    expect(canAdd(state, 'hand', one('1m'))).toBe(false);
    expect(canAdd(state, 'hand', one('5z'))).toBe(true);
    expect(canAdd(state, 'kong', one('5z'))).toBe(false);
    expect(canAdd(state, 'chow', one('1m'))).toBe(false);
    expect(canAdd(state, 'chow', one('8p'))).toBe(false);
    expect(canAdd(state, 'chow', one('7p'))).toBe(true);
    expect(canAdd({ hand: parseTiles(FULL), melds: [] }, 'hand', one('9m'))).toBe(false);
  });
});
