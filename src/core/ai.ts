import { SEATS, type Claim, type Game, type Seat } from './game.ts';
import { toCounts, type Counts } from './hand.ts';
import { shanten } from './shanten.ts';
import { isHonor, KIND_COUNT, type TileKind } from './tiles.ts';

export type TurnAction =
  | { readonly type: 'win' }
  | { readonly type: 'kong'; readonly kind: TileKind }
  | { readonly type: 'discard'; readonly kind: TileKind };

interface DiscardPlan {
  readonly kind: TileKind;
  readonly shanten: number;
}

export function visibleCounts(game: Game, viewer: Seat): Counts {
  const seen = toCounts(game.players[viewer]!.hand);
  for (const seat of SEATS) {
    const p = game.players[seat]!;
    for (const k of p.discards) seen[k]! += 1;
    for (const m of p.melds) {
      if (m.concealed && seat !== viewer) continue;
      if (m.type === 'chow') for (let i = 0; i < 3; i++) seen[m.kind + i]! += 1;
      else seen[m.kind]! += m.type === 'kong' ? 4 : 3;
    }
  }
  return seen;
}

function keepValue(kind: TileKind, counts: Counts, valuable: ReadonlySet<TileKind>): number {
  if (isHonor(kind)) return valuable.has(kind) ? 1 : 0;
  const rank = kind % 9;
  let value = 2 + Math.min(rank, 8 - rank);
  for (const offset of [-2, -1, 1, 2]) {
    if (rank + offset >= 0 && rank + offset <= 8 && counts[kind + offset]! > 0) value += 2;
  }
  return value;
}

function valuableHonors(game: Game, player: Seat): Set<TileKind> {
  return new Set([31, 32, 33, 27 + game.seatWind(player), 27 + game.roundWind]);
}

function planDiscard(hand: Counts, melds: number, seen: Counts, valuable: ReadonlySet<TileKind>): DiscardPlan {
  let best: (DiscardPlan & { ukeire: number; keep: number }) | null = null;
  const candidates = hand.flatMap((n, kind) => (n > 0 ? [kind] : []));
  const after = candidates.map((kind) => {
    hand[kind]! -= 1;
    const s = shanten(hand, melds);
    hand[kind]! += 1;
    return s;
  });
  const lowest = Math.min(...after);
  for (const [i, kind] of candidates.entries()) {
    if (after[i] !== lowest) continue;
    hand[kind]! -= 1;
    let ukeire = 0;
    for (let k = 0; k < KIND_COUNT; k++) {
      const left = 4 - seen[k]!;
      if (left <= 0 || hand[k]! >= 4) continue;
      hand[k]! += 1;
      if (shanten(hand, melds) < lowest) ukeire += left;
      hand[k]! -= 1;
    }
    const keep = keepValue(kind, hand, valuable);
    hand[kind]! += 1;
    if (!best || ukeire > best.ukeire || (ukeire === best.ukeire && keep < best.keep)) {
      best = { kind, shanten: lowest, ukeire, keep };
    }
  }
  if (!best) throw new Error('no tile to discard');
  return best;
}

export function chooseTurn(game: Game, player: Seat): TurnAction {
  if (game.canSelfDrawWin()) return { type: 'win' };
  const p = game.players[player]!;
  const hand = toCounts(p.hand);
  const plan = planDiscard(hand, p.melds.length, visibleCounts(game, player), valuableHonors(game, player));
  for (const kind of game.kongOptions()) {
    const concealed = hand[kind] === 4;
    const rest = [...hand];
    rest[kind] = concealed ? 0 : rest[kind]! - 1;
    if (shanten(rest, p.melds.length + (concealed ? 1 : 0)) <= plan.shanten) return { type: 'kong', kind };
  }
  return { type: 'discard', kind: plan.kind };
}

export function chooseClaim(game: Game, player: Seat): Claim {
  const options = game.claimOptions(player);
  if (game.phase.type !== 'claim' || options.length === 0) return { type: 'pass' };
  if (options.some((o) => o.type === 'win')) return { type: 'win' };

  const { tile } = game.phase;
  const p = game.players[player]!;
  const hand = toCounts(p.hand);
  const seen = visibleCounts(game, player);
  const valuable = valuableHonors(game, player);
  const current = shanten(hand, p.melds.length);

  let best: { claim: Claim; shanten: number } | null = null;
  for (const claim of options) {
    const rest = [...hand];
    let result: number;
    if (claim.type === 'kong') {
      rest[tile]! -= 3;
      result = shanten(rest, p.melds.length + 1);
      if (result > current) continue;
    } else {
      if (claim.type === 'pung') rest[tile]! -= 2;
      else if (claim.type === 'chow') {
        for (const k of [claim.start, claim.start + 1, claim.start + 2]) if (k !== tile) rest[k]! -= 1;
      } else continue;
      result = planDiscard(rest, p.melds.length + 1, seen, valuable).shanten;
      const wanted = claim.type === 'pung' && valuable.has(tile) ? current : current - 1;
      if (result > wanted) continue;
    }
    if (!best || result < best.shanten) best = { claim, shanten: result };
  }
  return best?.claim ?? { type: 'pass' };
}
