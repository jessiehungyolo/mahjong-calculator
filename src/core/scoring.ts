// mahjong-core：台數計算。
//
// ⚠ 台數表還沒確認：COMMON_RULES 是「常見版本」，不是任何一桌的正式規則。
//   某一項設成 0 = 這桌不玩那一項。改規則只要改數字，不用改程式。
//
// 互斥與包含（只算大的，不重複加）：
// - 門清自摸 取代 門清 + 自摸
// - 全求人 包含 單吊，所以不另算獨聽
// - 大三元 / 小三元 包含個別的三元刻
// - 大四喜 / 小四喜 包含圈風、門風刻
// - 字一色 包含 混一色
// - 八仙過海 / 七搶一 是花牌胡，不看手牌組合，也不另算正花、花槓
// - 嚦咕嚦咕（7 對 + 1 刻）本身就是門清，不另算門清
// 同一手牌有多種拆法時，取總台數最高的拆法。

import { decompose, toCounts, waitingTiles, type Counts, type Decomposition, type Meld } from './hand.ts';
import { isHonor, KIND_COUNT, suitOf, type FlowerKind, type TileKind } from './tiles.ts';

export interface ScoringRules {
  dealer: number; // 莊家
  dealerStreakPerRound: number; // 連莊拉莊：每連一次加幾台（連 1 拉 1 = 2）
  selfDrawn: number; // 自摸
  concealedHand: number; // 門清
  concealedSelfDrawn: number; // 門清自摸（取代門清 + 自摸）
  allFromOthers: number; // 全求人
  singleWait: number; // 獨聽：只聽一種牌（邊張、中洞、單吊）
  seatWindPung: number; // 門風刻
  roundWindPung: number; // 圈風刻
  dragonPung: number; // 三元刻（中發白），每組
  seatFlower: number; // 正花，每張
  flowerSet: number; // 花槓：春夏秋冬或梅蘭竹菊湊齊一組
  kongBloom: number; // 槓上開花
  lastTileDraw: number; // 海底撈月
  lastTileDiscard: number; // 河底撈魚
  robbingKong: number; // 搶槓
  allChows: number; // 平胡
  threeConcealedPungs: number; // 三暗刻
  fourConcealedPungs: number; // 四暗刻
  fiveConcealedPungs: number; // 五暗刻
  allPungs: number; // 碰碰胡
  halfFlush: number; // 混一色
  fullFlush: number; // 清一色
  littleDragons: number; // 小三元
  bigDragons: number; // 大三元
  littleWinds: number; // 小四喜
  bigWinds: number; // 大四喜
  allHonors: number; // 字一色
  heavenlyHand: number; // 天胡
  earthlyHand: number; // 地胡
  humanHand: number; // 人胡
  eightImmortals: number; // 八仙過海
  sevenRobOne: number; // 七搶一
  sevenPairsAndPung: number; // 嚦咕嚦咕（0 = 不玩）
}

/** 常見版本，待確認。見 README「確認台數表」。 */
export const COMMON_RULES: Readonly<ScoringRules> = {
  dealer: 1,
  dealerStreakPerRound: 2,
  selfDrawn: 1,
  concealedHand: 1,
  concealedSelfDrawn: 3,
  allFromOthers: 2,
  singleWait: 1,
  seatWindPung: 1,
  roundWindPung: 1,
  dragonPung: 1,
  seatFlower: 1,
  flowerSet: 2,
  kongBloom: 1,
  lastTileDraw: 1,
  lastTileDiscard: 1,
  robbingKong: 1,
  allChows: 2,
  threeConcealedPungs: 2,
  fourConcealedPungs: 5,
  fiveConcealedPungs: 8,
  allPungs: 4,
  halfFlush: 4,
  fullFlush: 8,
  littleDragons: 4,
  bigDragons: 8,
  littleWinds: 8,
  bigWinds: 16,
  allHonors: 16,
  heavenlyHand: 24,
  earthlyHand: 16,
  humanHand: 8,
  eightImmortals: 8,
  sevenRobOne: 8,
  sevenPairsAndPung: 8,
};

/** 0 東、1 南、2 西、3 北 */
export type Wind = 0 | 1 | 2 | 3;

/** 已經亮出來的面子。暗槓也放這裡，concealed: true。 */
export interface OpenMeld {
  readonly type: 'chow' | 'pung' | 'kong';
  /** 順子是第一張；刻子、槓子是那一種牌 */
  readonly kind: TileKind;
  readonly concealed?: boolean;
}

export interface WinContext {
  /** 手上還沒亮出來的牌，包含胡的那一張 */
  readonly concealed: readonly TileKind[];
  readonly winningTile: TileKind;
  readonly openMelds?: readonly OpenMeld[];
  readonly flowers?: readonly FlowerKind[];
  readonly selfDrawn: boolean;
  readonly seatWind: Wind;
  readonly roundWind: Wind;
  /** 莊家有參與這把（莊家胡，或莊家放槍 / 被自摸）時才給；streak 是連莊次數 */
  readonly dealer?: { readonly streak: number };
  readonly kongBloom?: boolean;
  readonly lastTileDraw?: boolean;
  readonly lastTileDiscard?: boolean;
  readonly robbingKong?: boolean;
  readonly heavenlyHand?: boolean;
  readonly earthlyHand?: boolean;
  readonly humanHand?: boolean;
  /** 花牌胡：不看手牌組合 */
  readonly flowerWin?: 'eight_immortals' | 'seven_rob_one';
}

export interface ScoreItem {
  readonly name: string;
  readonly tai: number;
}

export interface ScoreResult {
  readonly total: number;
  readonly items: readonly ScoreItem[];
}

const DRAGONS = [31, 32, 33] as const;
const windKind = (w: number): TileKind => 27 + w;

/** 算台。不是胡牌就回傳 null。 */
export function scoreWin(ctx: WinContext, rules: Readonly<ScoringRules> = COMMON_RULES): ScoreResult | null {
  const openMelds = ctx.openMelds ?? [];
  const flowers = ctx.flowers ?? [];
  if (!ctx.flowerWin) validate(ctx, openMelds);

  const base: ScoreItem[] = [];
  if (ctx.dealer) {
    add(base, '莊家', rules.dealer);
    if (ctx.dealer.streak > 0) add(base, `連${ctx.dealer.streak}拉${ctx.dealer.streak}`, rules.dealerStreakPerRound * ctx.dealer.streak);
  }

  if (ctx.flowerWin) {
    const value = ctx.flowerWin === 'eight_immortals' ? rules.eightImmortals : rules.sevenRobOne;
    if (value <= 0) return null;
    add(base, ctx.flowerWin === 'eight_immortals' ? '八仙過海' : '七搶一', value);
    return finish(base);
  }

  const common = [...base, ...flowerItems(flowers, ctx.seatWind, rules), ...situationItems(ctx, rules)];
  const concealed = toCounts(ctx.concealed);
  const candidates: ScoreItem[][] = [];

  for (const d of decompose(concealed, openMelds.length)) {
    candidates.push([...common, ...handItems(ctx, d, openMelds, concealed, rules)]);
  }
  if (rules.sevenPairsAndPung > 0 && openMelds.length === 0 && isSevenPairsAndPung(concealed)) {
    const items = [...common];
    add(items, '嚦咕嚦咕', rules.sevenPairsAndPung);
    if (ctx.selfDrawn) add(items, '自摸', rules.selfDrawn);
    candidates.push(items);
  }
  if (candidates.length === 0) return null;

  return candidates.map(finish).reduce((best, r) => (r.total > best.total ? r : best));
}

function add(items: ScoreItem[], name: string, tai: number): void {
  if (tai > 0) items.push({ name, tai });
}

function finish(items: ScoreItem[]): ScoreResult {
  return { total: items.reduce((sum, i) => sum + i.tai, 0), items };
}

function validate(ctx: WinContext, openMelds: readonly OpenMeld[]): void {
  if (!ctx.concealed.includes(ctx.winningTile)) throw new RangeError('winningTile must be part of concealed');
  const all: TileKind[] = [...ctx.concealed];
  for (const m of openMelds) {
    if (m.type === 'chow') {
      if (isHonor(m.kind) || m.kind % 9 > 6) throw new RangeError(`invalid chow starting at ${m.kind}`);
      all.push(m.kind, m.kind + 1, m.kind + 2);
    } else {
      all.push(...new Array<TileKind>(m.type === 'kong' ? 4 : 3).fill(m.kind));
    }
    if (m.concealed && m.type !== 'kong') throw new RangeError('only kongs can be concealed open melds');
  }
  toCounts(all); // 每種牌不超過 4 張，否則丟 RangeError
  const flowers = ctx.flowers ?? [];
  if (new Set(flowers).size !== flowers.length || flowers.some((f) => f < 0 || f > 7)) {
    throw new RangeError('invalid flowers');
  }
}

function flowerItems(flowers: readonly FlowerKind[], seat: Wind, rules: Readonly<ScoringRules>): ScoreItem[] {
  const items: ScoreItem[] = [];
  // 正花：東家是春、梅；南家夏、蘭；西家秋、竹；北家冬、菊
  const seatFlowers = flowers.filter((f) => f === seat || f === seat + 4).length;
  add(items, `正花 ×${seatFlowers}`, rules.seatFlower * seatFlowers);
  const seasons = [0, 1, 2, 3].every((f) => flowers.includes(f));
  const plants = [4, 5, 6, 7].every((f) => flowers.includes(f));
  add(items, '花槓（春夏秋冬）', seasons ? rules.flowerSet : 0);
  add(items, '花槓（梅蘭竹菊）', plants ? rules.flowerSet : 0);
  return items;
}

function situationItems(ctx: WinContext, rules: Readonly<ScoringRules>): ScoreItem[] {
  const items: ScoreItem[] = [];
  add(items, '槓上開花', ctx.kongBloom ? rules.kongBloom : 0);
  add(items, '海底撈月', ctx.lastTileDraw ? rules.lastTileDraw : 0);
  add(items, '河底撈魚', ctx.lastTileDiscard ? rules.lastTileDiscard : 0);
  add(items, '搶槓', ctx.robbingKong ? rules.robbingKong : 0);
  add(items, '天胡', ctx.heavenlyHand ? rules.heavenlyHand : 0);
  add(items, '地胡', ctx.earthlyHand ? rules.earthlyHand : 0);
  add(items, '人胡', ctx.humanHand ? rules.humanHand : 0);
  return items;
}

function handItems(
  ctx: WinContext,
  d: Decomposition,
  openMelds: readonly OpenMeld[],
  concealed: Counts,
  rules: Readonly<ScoringRules>,
): ScoreItem[] {
  const items: ScoreItem[] = [];
  const isConcealedHand = openMelds.every((m) => m.concealed);
  const allFromOthers = !ctx.selfDrawn && openMelds.length === 5 && openMelds.every((m) => !m.concealed);

  const beforeWin = [...concealed];
  beforeWin[ctx.winningTile]! -= 1;
  const singleWait = waitingTiles(beforeWin, openMelds.length).length === 1;

  // 門清、自摸、全求人、獨聽
  if (isConcealedHand && ctx.selfDrawn) add(items, '門清自摸', rules.concealedSelfDrawn);
  else {
    add(items, '門清', isConcealedHand ? rules.concealedHand : 0);
    add(items, '自摸', ctx.selfDrawn ? rules.selfDrawn : 0);
  }
  add(items, '全求人', allFromOthers ? rules.allFromOthers : 0);
  add(items, '獨聽', singleWait && !allFromOthers ? rules.singleWait : 0);

  // 所有面子（手上拆出來的 + 亮出來的）
  type AnyMeld = { type: 'chow' | 'pung'; kind: TileKind; concealed: boolean };
  const winTileCanGoElsewhere =
    d.pair === ctx.winningTile ||
    d.melds.some((m) => m.type === 'chow' && ctx.winningTile >= m.kind && ctx.winningTile <= m.kind + 2);
  let usedWinTile = false;
  const melds: AnyMeld[] = d.melds.map((m: Meld) => {
    // 胡別人打的牌湊成的刻子不算暗刻；但如果那張牌可以算在眼或順子裡，就算在那裡（對玩家有利）
    let isConcealed = true;
    if (m.type === 'pung' && m.kind === ctx.winningTile && !ctx.selfDrawn && !winTileCanGoElsewhere && !usedWinTile) {
      isConcealed = false;
      usedWinTile = true;
    }
    return { type: m.type, kind: m.kind, concealed: isConcealed };
  });
  for (const m of openMelds) {
    melds.push({ type: m.type === 'chow' ? 'chow' : 'pung', kind: m.kind, concealed: m.concealed === true });
  }
  const pungKinds = melds.filter((m) => m.type === 'pung').map((m) => m.kind);
  const hasPung = (k: TileKind) => pungKinds.includes(k);

  // 暗刻
  const concealedPungs = melds.filter((m) => m.type === 'pung' && m.concealed).length;
  if (concealedPungs >= 5) add(items, '五暗刻', rules.fiveConcealedPungs);
  else if (concealedPungs === 4) add(items, '四暗刻', rules.fourConcealedPungs);
  else if (concealedPungs === 3) add(items, '三暗刻', rules.threeConcealedPungs);

  // 碰碰胡、平胡
  const allPungs = melds.every((m) => m.type === 'pung');
  add(items, '碰碰胡', allPungs ? rules.allPungs : 0);
  // 平胡（常見定義）：5 組都是順子、眼不是字牌、沒有花、不是自摸、不是獨聽
  const allChows =
    melds.every((m) => m.type === 'chow') &&
    !isHonor(d.pair) &&
    (ctx.flowers ?? []).length === 0 &&
    !ctx.selfDrawn &&
    !singleWait;
  add(items, '平胡', allChows ? rules.allChows : 0);

  // 三元
  const dragonPungs = DRAGONS.filter(hasPung).length;
  if (dragonPungs === 3) add(items, '大三元', rules.bigDragons);
  else if (dragonPungs === 2 && (DRAGONS as readonly number[]).includes(d.pair)) add(items, '小三元', rules.littleDragons);
  else add(items, `三元刻 ×${dragonPungs}`, rules.dragonPung * dragonPungs);

  // 四喜與風刻
  const windPungs = [0, 1, 2, 3].filter((w) => hasPung(windKind(w))).length;
  const windPair = d.pair >= 27 && d.pair <= 30;
  if (windPungs === 4) add(items, '大四喜', rules.bigWinds);
  else if (windPungs === 3 && windPair) add(items, '小四喜', rules.littleWinds);
  else {
    add(items, '門風刻', hasPung(windKind(ctx.seatWind)) ? rules.seatWindPung : 0);
    add(items, '圈風刻', hasPung(windKind(ctx.roundWind)) ? rules.roundWindPung : 0);
  }

  // 一色
  const kinds = [d.pair, ...melds.map((m) => m.kind)];
  const suits = new Set(kinds.filter((k) => !isHonor(k)).map(suitOf));
  const hasHonor = kinds.some(isHonor);
  if (suits.size === 0) add(items, '字一色', rules.allHonors);
  else if (suits.size === 1 && !hasHonor) add(items, '清一色', rules.fullFlush);
  else if (suits.size === 1 && hasHonor) add(items, '混一色', rules.halfFlush);

  return items;
}

/** 嚦咕嚦咕：17 張 = 7 對 + 1 刻。4 張一樣的算 2 對。 */
function isSevenPairsAndPung(counts: Counts): boolean {
  if (counts.reduce((a, b) => a + b, 0) !== 17) return false;
  let pairs = 0;
  let pungs = 0;
  for (let k = 0; k < KIND_COUNT; k++) {
    const n = counts[k]!;
    if (n === 2) pairs += 1;
    else if (n === 4) pairs += 2;
    else if (n === 3) pungs += 1;
    else if (n !== 0) return false;
  }
  return pairs === 7 && pungs === 1;
}
