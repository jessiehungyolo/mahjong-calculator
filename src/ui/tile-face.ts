import { isHonor, suitOf, tileLabel, type FlowerKind, type TileKind } from '../core/tiles.ts';

type Spot = readonly [x: number, y: number, color: string];

const RED = '#c0392b';
const GREEN = '#1e7d4f';
const BLUE = '#1f4e8c';
const NUMERALS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];

const DOTS: readonly (readonly Spot[])[] = [
  [[30, 40, RED]],
  [[30, 20, GREEN], [30, 60, BLUE]],
  [[14, 17, BLUE], [30, 40, RED], [46, 63, GREEN]],
  [[17, 21, BLUE], [43, 21, GREEN], [17, 59, GREEN], [43, 59, BLUE]],
  [[15, 18, BLUE], [45, 18, GREEN], [30, 40, RED], [15, 62, GREEN], [45, 62, BLUE]],
  [[18, 17, GREEN], [42, 17, GREEN], [18, 43, RED], [42, 43, RED], [18, 64, RED], [42, 64, RED]],
  [[12, 12, GREEN], [30, 20, GREEN], [48, 28, GREEN], [18, 47, RED], [42, 47, RED], [18, 67, RED], [42, 67, RED]],
  [[18, 12, BLUE], [42, 12, BLUE], [18, 31, BLUE], [42, 31, BLUE], [18, 50, BLUE], [42, 50, BLUE], [18, 69, BLUE], [42, 69, BLUE]],
  [[12, 16, GREEN], [30, 16, GREEN], [48, 16, GREEN], [12, 40, RED], [30, 40, RED], [48, 40, RED], [12, 64, BLUE], [30, 64, BLUE], [48, 64, BLUE]],
];

const STICKS: readonly (readonly Spot[])[] = [
  [],
  [[30, 22, GREEN], [30, 58, BLUE]],
  [[30, 22, GREEN], [17, 58, BLUE], [43, 58, BLUE]],
  [[17, 22, GREEN], [43, 22, BLUE], [17, 58, BLUE], [43, 58, GREEN]],
  [[13, 22, GREEN], [47, 22, BLUE], [30, 40, RED], [13, 58, BLUE], [47, 58, GREEN]],
  [[13, 22, GREEN], [30, 22, GREEN], [47, 22, GREEN], [13, 58, BLUE], [30, 58, BLUE], [47, 58, BLUE]],
  [[30, 14, RED], [13, 40, GREEN], [30, 40, BLUE], [47, 40, GREEN], [13, 66, GREEN], [30, 66, BLUE], [47, 66, GREEN]],
  [[13, 14, GREEN], [30, 14, GREEN], [47, 14, GREEN], [20, 40, RED], [40, 40, RED], [13, 66, BLUE], [30, 66, BLUE], [47, 66, BLUE]],
  [[13, 14, RED], [30, 14, BLUE], [47, 14, GREEN], [13, 40, RED], [30, 40, BLUE], [47, 40, GREEN], [13, 66, RED], [30, 66, BLUE], [47, 66, GREEN]],
];

const FLOWER_COLORS = [GREEN, RED, '#b9770e', BLUE];

function text(x: number, y: number, size: number, color: string, value: string): string {
  return `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" text-anchor="middle" dominant-baseline="central">${value}</text>`;
}

function dots(rank: number): string {
  const spots = DOTS[rank - 1]!;
  const r = rank === 1 ? 20 : rank <= 2 ? 13 : rank <= 5 ? 10.5 : rank <= 7 ? 8.5 : 8;
  return spots
    .map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/><circle cx="${x}" cy="${y}" r="${r * 0.55}" fill="none" stroke="#fdfaf2" stroke-width="${r * 0.18}"/>`)
    .join('');
}

function sticks(rank: number): string {
  if (rank === 1) {
    return `<path d="M30 74V34" stroke="${GREEN}" stroke-width="7" stroke-linecap="round"/><path d="M30 50C10 48 8 30 12 18C24 22 30 34 30 50C30 34 36 22 48 18C52 30 50 48 30 50Z" fill="${GREEN}"/><circle cx="30" cy="17" r="9" fill="${RED}"/><circle cx="33" cy="15" r="2" fill="#fdfaf2"/>`;
  }
  const h = rank <= 6 ? 27 : 20;
  return STICKS[rank - 1]!
    .map(([x, y, c]) => `<rect x="${x - 4}" y="${y - h / 2}" width="8" height="${h}" rx="4" fill="${c}"/><path d="M${x - 5} ${y}h10" stroke="#fdfaf2" stroke-width="2"/>`)
    .join('');
}

function face(kind: TileKind): string {
  if (isHonor(kind)) {
    if (kind === 33) return `<rect x="12" y="14" width="36" height="52" rx="3" fill="none" stroke="${BLUE}" stroke-width="5"/>`;
    const color = kind === 31 ? RED : kind === 32 ? GREEN : '#22303c';
    return text(30, 42, 42, color, tileLabel({ type: 'suit', kind }));
  }
  const rank = (kind % 9) + 1;
  const suit = suitOf(kind);
  if (suit === 0) return text(30, 23, 30, '#22303c', NUMERALS[rank - 1]!) + text(30, 58, 32, RED, '萬');
  return suit === 1 ? dots(rank) : sticks(rank);
}

const svg = (body: string) => `<svg viewBox="0 0 60 80" aria-hidden="true">${body}</svg>`;

export const kindName = (kind: TileKind) => tileLabel({ type: 'suit', kind });

export function tileHtml(kind: TileKind, className = ''): string {
  return `<span class="tile ${className}" role="img" aria-label="${kindName(kind)}">${svg(face(kind))}</span>`;
}

export function flowerHtml(flower: FlowerKind): string {
  const name = tileLabel({ type: 'flower', kind: flower });
  const color = FLOWER_COLORS[flower % 4]!;
  return `<span class="tile" role="img" aria-label="${name}">${svg(text(30, 46, 38, color, name) + text(49, 13, 17, color, String((flower % 4) + 1)))}</span>`;
}

export const backHtml = '<span class="tile back"></span>';

export function tileButtonHtml(kind: TileKind, className: string, enabled: boolean): string {
  return `<button type="button" class="tile ${className}" data-kind="${kind}" aria-label="打${kindName(kind)}" ${enabled ? '' : 'disabled'}>${svg(face(kind))}</button>`;
}
