// mahjong-core：台灣 16 張麻將的牌組。純 TS，不依賴 DOM，AI、練習工具、之後的連線 server 共用。
//
// 牌的表示法：
// - 一般牌用 0–33 的索引（TileKind），方便胡牌判定時用長度 34 的計數陣列
//   0–8 萬子 1–9、9–17 筒子 1–9、18–26 條子 1–9、27–30 東南西北、31–33 中發白
// - 花牌另外用 FlowerKind（0–7：春夏秋冬梅蘭竹菊），不參與胡牌組合

export type TileKind = number;
export type FlowerKind = number;

export type Tile =
  | { readonly type: 'suit'; readonly kind: TileKind }
  | { readonly type: 'flower'; readonly kind: FlowerKind };

export const KIND_COUNT = 34;
export const FLOWER_COUNT = 8;
export const COPIES_PER_KIND = 4;
export const WALL_SIZE = KIND_COUNT * COPIES_PER_KIND + FLOWER_COUNT; // 144

const SUIT_NAMES = ['萬', '筒', '條'] as const;
const HONOR_NAMES = ['東', '南', '西', '北', '中', '發', '白'] as const;
const FLOWER_NAMES = ['春', '夏', '秋', '冬', '梅', '蘭', '竹', '菊'] as const;
const NUMERALS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'] as const;

export function isHonor(kind: TileKind): boolean {
  return kind >= 27;
}

export function suitOf(kind: TileKind): 0 | 1 | 2 | null {
  return isHonor(kind) ? null : (Math.floor(kind / 9) as 0 | 1 | 2);
}

/** 數牌的點數 1–9，字牌回傳 null */
export function rankOf(kind: TileKind): number | null {
  return isHonor(kind) ? null : (kind % 9) + 1;
}

export function tileLabel(tile: Tile): string {
  if (tile.type === 'flower') return FLOWER_NAMES[tile.kind] ?? '?';
  const suit = suitOf(tile.kind);
  if (suit === null) return HONOR_NAMES[tile.kind - 27] ?? '?';
  return `${NUMERALS[tile.kind % 9]}${SUIT_NAMES[suit]}`;
}

/** 依序排好、尚未洗牌的 144 張牌 */
export function createWall(): Tile[] {
  const wall: Tile[] = [];
  for (let kind = 0; kind < KIND_COUNT; kind++) {
    for (let i = 0; i < COPIES_PER_KIND; i++) wall.push({ type: 'suit', kind });
  }
  for (let kind = 0; kind < FLOWER_COUNT; kind++) wall.push({ type: 'flower', kind });
  return wall;
}

/** 可重現的亂數產生器（mulberry32）。同一個 seed 得到同一副牌，方便測試與重播。 */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates 洗牌，回傳新陣列，不修改原本的牌 */
export function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
