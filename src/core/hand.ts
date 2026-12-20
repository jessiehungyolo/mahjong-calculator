// mahjong-core：胡牌判定與聽牌。台灣 16 張：胡牌 = 5 組面子 + 1 對眼，共 17 張。
//
// 這裡只處理「手上還沒亮出來的牌」（concealed）。已經吃、碰、槓（含暗槓）的面子
// 在外面另外記錄，用 exposedMelds 告訴這裡還需要湊幾組面子。花牌不參與組合。
//
// 刻意不在這裡處理的（各地規則不同，等台數表決定）：
// - 嚦咕嚦咕（7 對 + 1 刻）等特殊胡牌型
// - 八仙過海、七搶一等花牌胡
// - 台數計算（另一個模組，會用到 decompose() 回傳的所有拆法）

import { isHonor, KIND_COUNT, type TileKind } from './tiles.ts';

export const MELDS_TO_WIN = 5;
export const MAX_COPIES = 4;

/** 長度 34 的計數陣列：counts[kind] = 手上這種牌有幾張 */
export type Counts = number[];

export type Meld =
  | { readonly type: 'pung'; readonly kind: TileKind } // 刻子：三張一樣
  | { readonly type: 'chow'; readonly kind: TileKind }; // 順子：kind、kind+1、kind+2

export interface Decomposition {
  readonly pair: TileKind;
  readonly melds: readonly Meld[];
}

export function emptyCounts(): Counts {
  return new Array<number>(KIND_COUNT).fill(0);
}

export function toCounts(kinds: readonly TileKind[]): Counts {
  const counts = emptyCounts();
  for (const k of kinds) {
    if (!Number.isInteger(k) || k < 0 || k >= KIND_COUNT) throw new RangeError(`invalid tile kind: ${k}`);
    counts[k]! += 1;
  }
  assertValidCounts(counts);
  return counts;
}

function assertValidCounts(counts: Counts): void {
  if (counts.length !== KIND_COUNT) throw new RangeError(`counts must have length ${KIND_COUNT}`);
  for (let k = 0; k < KIND_COUNT; k++) {
    const n = counts[k]!;
    if (!Number.isInteger(n) || n < 0 || n > MAX_COPIES) throw new RangeError(`invalid count ${n} for kind ${k}`);
  }
}

function total(counts: Counts): number {
  return counts.reduce((a, b) => a + b, 0);
}

/** 可以當順子開頭的牌：數牌且點數 ≤ 7 */
function canStartChow(kind: TileKind): boolean {
  return !isHonor(kind) && kind % 9 <= 6;
}

/** 把 counts 全部拆成面子；每次都從最小的牌開始拆，所以同一種拆法只會出現一次。 */
function meldsOnly(counts: Counts, start: number, acc: Meld[], out: Meld[][]): void {
  let i = start;
  while (i < KIND_COUNT && counts[i] === 0) i++;
  if (i === KIND_COUNT) {
    out.push([...acc]);
    return;
  }

  if (counts[i]! >= 3) {
    counts[i]! -= 3;
    acc.push({ type: 'pung', kind: i });
    meldsOnly(counts, i, acc, out);
    acc.pop();
    counts[i]! += 3;
  }

  if (canStartChow(i) && counts[i + 1]! > 0 && counts[i + 2]! > 0) {
    counts[i]! -= 1;
    counts[i + 1]! -= 1;
    counts[i + 2]! -= 1;
    acc.push({ type: 'chow', kind: i });
    meldsOnly(counts, i, acc, out);
    acc.pop();
    counts[i]! += 1;
    counts[i + 1]! += 1;
    counts[i + 2]! += 1;
  }
}

/**
 * 所有合法的胡牌拆法（一對眼 + 剩下全部拆成面子）。不能胡就回傳空陣列。
 * 算台時需要全部拆法，因為同一手牌不同拆法可能台數不同，要取最高的。
 */
export function decompose(concealed: Counts, exposedMelds = 0): Decomposition[] {
  assertValidCounts(concealed);
  const meldsNeeded = MELDS_TO_WIN - exposedMelds;
  if (meldsNeeded < 0 || total(concealed) !== meldsNeeded * 3 + 2) return [];

  const counts = [...concealed];
  const result: Decomposition[] = [];
  for (let pair = 0; pair < KIND_COUNT; pair++) {
    if (counts[pair]! < 2) continue;
    counts[pair]! -= 2;
    const meldSets: Meld[][] = [];
    meldsOnly(counts, 0, [], meldSets);
    for (const melds of meldSets) result.push({ pair, melds });
    counts[pair]! += 2;
  }
  return result;
}

export function isWinningHand(concealed: Counts, exposedMelds = 0): boolean {
  return decompose(concealed, exposedMelds).length > 0;
}

/**
 * 聽哪些牌：手上（concealed）是 3n+1 張時，摸進或胡哪一種牌可以胡。
 * 手上已經有 4 張的牌不算（第 5 張不存在）。
 * 這裡只看自己的手牌；牌桌上已經全部出現、實際上聽不到的牌（絕張），由呼叫端另外過濾。
 */
export function waitingTiles(concealed: Counts, exposedMelds = 0): TileKind[] {
  assertValidCounts(concealed);
  const meldsNeeded = MELDS_TO_WIN - exposedMelds;
  if (meldsNeeded < 0 || total(concealed) !== meldsNeeded * 3 + 1) return [];

  const waits: TileKind[] = [];
  const counts = [...concealed];
  for (let k = 0; k < KIND_COUNT; k++) {
    if (counts[k]! >= MAX_COPIES) continue;
    counts[k]! += 1;
    if (isWinningHand(counts, exposedMelds)) waits.push(k);
    counts[k]! -= 1;
  }
  return waits;
}
