// mpsz 記牌法：數字後面接花色。m 萬、p 筒、s 條、z 字牌。
// 字牌順序跟 tiles.ts 一致：1z 東、2z 南、3z 西、4z 北、5z 中、6z 發、7z 白。
// （注意：日麻常見的 z 順序是 5z 白、7z 中，跟這裡相反。）
// 例：「123m 456p 789s 111z 55z」，空白可有可無。

import type { TileKind } from './tiles.ts';

const SUIT_OFFSET = { m: 0, p: 9, s: 18, z: 27 } as const;
const SUIT_SIZE = { m: 9, p: 9, s: 9, z: 7 } as const;

export function parseTiles(text: string): TileKind[] {
  const kinds: TileKind[] = [];
  let digits: number[] = [];
  for (const ch of text.replace(/\s+/g, '')) {
    if (ch >= '1' && ch <= '9') {
      digits.push(Number(ch));
    } else if (ch === 'm' || ch === 'p' || ch === 's' || ch === 'z') {
      if (digits.length === 0) throw new SyntaxError(`suit "${ch}" has no digits before it in "${text}"`);
      for (const d of digits) {
        if (d > SUIT_SIZE[ch]) throw new SyntaxError(`${d}${ch} does not exist`);
        kinds.push(SUIT_OFFSET[ch] + d - 1);
      }
      digits = [];
    } else {
      throw new SyntaxError(`unexpected "${ch}" in "${text}"`);
    }
  }
  if (digits.length > 0) throw new SyntaxError(`digits without a suit at the end of "${text}"`);
  return kinds;
}

export function formatTiles(kinds: readonly TileKind[]): string {
  const groups: Record<'m' | 'p' | 's' | 'z', number[]> = { m: [], p: [], s: [], z: [] };
  for (const k of [...kinds].sort((a, b) => a - b)) {
    const suit = k < 9 ? 'm' : k < 18 ? 'p' : k < 27 ? 's' : 'z';
    groups[suit].push(k - SUIT_OFFSET[suit] + 1);
  }
  return (['m', 'p', 's', 'z'] as const)
    .filter((s) => groups[s].length > 0)
    .map((s) => groups[s].join('') + s)
    .join(' ');
}
