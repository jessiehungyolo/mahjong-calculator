import { MAX_COPIES, toCounts } from './hand.ts';
import { scoreWin, type OpenMeld, type ScoreResult, type ScoringRules, type WinContext, type Wind } from './scoring.ts';
import { FLOWER_COUNT, isHonor, KIND_COUNT, type FlowerKind, type TileKind } from './tiles.ts';

export type Situation =
  | 'kongBloom'
  | 'lastTileDraw'
  | 'lastTileDiscard'
  | 'robbingKong'
  | 'heavenlyHand'
  | 'earthlyHand'
  | 'humanHand'
  | 'sevenRobOne';

export interface CalcInput {
  readonly hand: readonly TileKind[];
  readonly melds: readonly OpenMeld[];
  readonly flowers: readonly FlowerKind[];
  readonly winningTile: TileKind | null;
  readonly selfDrawn: boolean;
  readonly seatWind: Wind;
  readonly roundWind: Wind;
  readonly loserIsDealer: boolean;
  readonly streak: number;
  readonly situations: readonly Situation[];
}

export interface Stakes {
  readonly base: number;
  readonly perTai: number;
}

export interface Payment {
  readonly who: string;
  readonly tai: number;
  readonly points: number;
}

export type CalcResult =
  | { readonly type: 'incomplete'; readonly missing: number; readonly waits: readonly { kind: TileKind; tai: number }[] }
  | { readonly type: 'not-winning' }
  | { readonly type: 'win'; readonly score: ScoreResult; readonly payments: readonly Payment[]; readonly income: number };

export function handSizeToWin(melds: readonly OpenMeld[]): number {
  return 17 - melds.length * 3;
}

export function usedCounts(input: Pick<CalcInput, 'hand' | 'melds'>): number[] {
  const used = toCounts(input.hand);
  for (const m of input.melds) {
    if (m.type === 'chow') for (let i = 0; i < 3; i++) used[m.kind + i]! += 1;
    else used[m.kind]! += m.type === 'kong' ? 4 : 3;
  }
  return used;
}

export type AddMode = 'hand' | 'chow' | 'pung' | 'kong' | 'concealedKong';

export function canAdd(input: Pick<CalcInput, 'hand' | 'melds'>, mode: AddMode, kind: TileKind): boolean {
  const used = usedCounts(input);
  const room = handSizeToWin(input.melds) - input.hand.length;
  if (mode === 'hand') return room >= 1 && used[kind]! < MAX_COPIES;
  if (room < 3) return false;
  if (mode === 'chow') {
    return !isHonor(kind) && kind % 9 <= 6 && [0, 1, 2].every((i) => used[kind + i]! < MAX_COPIES);
  }
  return used[kind]! + (mode === 'pung' ? 3 : 4) <= MAX_COPIES;
}

export function availableSituations(input: CalcInput): Situation[] {
  const isDealer = input.seatWind === 0;
  const untouched = input.melds.length === 0;
  const list: Situation[] = [];
  if (input.selfDrawn) {
    if (input.melds.some((m) => m.type === 'kong')) list.push('kongBloom');
    list.push('lastTileDraw');
    if (untouched) list.push(isDealer ? 'heavenlyHand' : 'earthlyHand');
  } else {
    list.push('lastTileDiscard', 'robbingKong');
    if (untouched && !isDealer) list.push('humanHand');
  }
  if (input.flowers.length === FLOWER_COUNT - 1) list.push('sevenRobOne');
  return list;
}

function evaluate(
  input: CalcInput,
  hand: readonly TileKind[],
  winningTile: TileKind,
  withDealer: boolean,
  rules: Readonly<ScoringRules>,
): ScoreResult | null {
  const allowed = availableSituations(input);
  const on = (s: Situation) => input.situations.includes(s) && allowed.includes(s);
  const flowerWin: WinContext['flowerWin'] =
    input.flowers.length === FLOWER_COUNT ? 'eight_immortals' : on('sevenRobOne') ? 'seven_rob_one' : undefined;
  return scoreWin(
    {
      concealed: hand,
      winningTile,
      openMelds: input.melds,
      flowers: input.flowers,
      selfDrawn: input.selfDrawn,
      seatWind: input.seatWind,
      roundWind: input.roundWind,
      kongBloom: on('kongBloom'),
      lastTileDraw: on('lastTileDraw'),
      lastTileDiscard: on('lastTileDiscard'),
      robbingKong: on('robbingKong'),
      heavenlyHand: on('heavenlyHand'),
      earthlyHand: on('earthlyHand'),
      humanHand: on('humanHand'),
      ...(withDealer ? { dealer: { streak: input.streak } } : {}),
      ...(flowerWin ? { flowerWin } : {}),
    },
    rules,
  );
}

export function calculate(input: CalcInput, rules: Readonly<ScoringRules>, stakes: Stakes): CalcResult {
  const isDealer = input.seatWind === 0;
  const eight = input.flowers.length === FLOWER_COUNT && rules.eightImmortals > 0;
  const seven =
    input.flowers.length === FLOWER_COUNT - 1 && input.situations.includes('sevenRobOne') && rules.sevenRobOne > 0;
  const selfDrawn = eight || (!seven && input.selfDrawn);
  const missing = handSizeToWin(input.melds) - input.hand.length;

  if (!eight && !seven && missing > 0) {
    const waits: { kind: TileKind; tai: number }[] = [];
    if (missing === 1) {
      const used = usedCounts(input);
      for (let kind = 0; kind < KIND_COUNT; kind++) {
        if (used[kind]! >= MAX_COPIES) continue;
        const score = evaluate(input, [...input.hand, kind], kind, isDealer || (!selfDrawn && input.loserIsDealer), rules);
        if (score) waits.push({ kind, tai: score.total });
      }
    }
    return { type: 'incomplete', missing, waits };
  }

  const winningTile = input.winningTile ?? input.hand.at(-1) ?? 0;
  const score = (withDealer: boolean) => evaluate(input, input.hand, winningTile, withDealer, rules);
  const plain = score(false);
  const dealer = score(true);
  if (!plain || !dealer) return { type: 'not-winning' };

  const pay = (who: string, s: ScoreResult): Payment => ({
    who,
    tai: s.total,
    points: stakes.base + stakes.perTai * s.total,
  });
  if (selfDrawn) {
    if (isDealer) {
      const each = pay('三家各付', dealer);
      return { type: 'win', score: dealer, payments: [each], income: each.points * 3 };
    }
    const payments = [pay('莊家付', dealer), pay('另外兩家各付', plain)];
    return { type: 'win', score: plain, payments, income: payments[0]!.points + payments[1]!.points * 2 };
  }
  const used = isDealer || input.loserIsDealer ? dealer : plain;
  const only = pay('放槍的人付', used);
  return { type: 'win', score: used, payments: [only], income: only.points };
}
