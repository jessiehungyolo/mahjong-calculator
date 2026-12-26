import { MELDS_TO_WIN, type Counts } from './hand.ts';

type Table = readonly (readonly number[])[];

const NONE = -1;
const cache = new Map<string, Table>();

function blankTable(): number[][] {
  return [0, 1].map(() => new Array<number>(MELDS_TO_WIN + 1).fill(NONE));
}

function groupTable(group: readonly number[], allowChows: boolean): Table {
  const key = (allowChows ? 's' : 'h') + group.join('');
  const cached = cache.get(key);
  if (cached) return cached;

  const table = blankTable();
  const c = [...group];
  const at = (i: number) => c[i] ?? 0;

  const walk = (i: number, melds: number, partials: number, pair: 0 | 1): void => {
    while (i < c.length && c[i] === 0) i++;
    if (i >= c.length) {
      const row = table[pair]!;
      if (melds <= MELDS_TO_WIN) row[melds] = Math.max(row[melds]!, partials);
      return;
    }
    const take = (tiles: readonly number[], next: () => void) => {
      for (const t of tiles) c[t]! -= 1;
      next();
      for (const t of tiles) c[t]! += 1;
    };
    if (at(i) >= 3) take([i, i, i], () => walk(i, melds + 1, partials, pair));
    if (at(i) >= 2) {
      if (pair === 0) take([i, i], () => walk(i, melds, partials, 1));
      take([i, i], () => walk(i, melds, partials + 1, pair));
    }
    if (allowChows) {
      if (at(i + 1) > 0 && at(i + 2) > 0) take([i, i + 1, i + 2], () => walk(i, melds + 1, partials, pair));
      if (at(i + 1) > 0) take([i, i + 1], () => walk(i, melds, partials + 1, pair));
      if (at(i + 2) > 0) take([i, i + 2], () => walk(i, melds, partials + 1, pair));
    }
    walk(i + 1, melds, partials, pair);
  };

  walk(0, 0, 0, 0);
  if (cache.size > 200_000) cache.clear();
  cache.set(key, table);
  return table;
}

function combine(a: Table, b: Table): Table {
  const out = blankTable();
  for (let pa = 0; pa <= 1; pa++) {
    for (let pb = 0; pa + pb <= 1; pb++) {
      for (let ma = 0; ma <= MELDS_TO_WIN; ma++) {
        const x = a[pa]![ma]!;
        if (x === NONE) continue;
        for (let mb = 0; ma + mb <= MELDS_TO_WIN; mb++) {
          const y = b[pb]![mb]!;
          if (y === NONE) continue;
          const row = out[pa + pb]!;
          row[ma + mb] = Math.max(row[ma + mb]!, x + y);
        }
      }
    }
  }
  return out;
}

export function shanten(concealed: Counts, exposedMelds = 0): number {
  const need = MELDS_TO_WIN - exposedMelds;
  const table = [
    groupTable(concealed.slice(0, 9), true),
    groupTable(concealed.slice(9, 18), true),
    groupTable(concealed.slice(18, 27), true),
    groupTable(concealed.slice(27, 34), false),
  ].reduce(combine);

  let best = 2 * need;
  for (let pair = 0; pair <= 1; pair++) {
    for (let melds = 0; melds <= need; melds++) {
      const partials = table[pair]![melds]!;
      if (partials === NONE) continue;
      best = Math.min(best, 2 * (need - melds) - Math.min(partials, need - melds) - pair);
    }
  }
  return best;
}
