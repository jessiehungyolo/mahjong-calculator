import { toCounts } from './hand.ts';
import { scoreWin, type OpenMeld, type ScoreResult, type WinContext, type Wind } from './scoring.ts';
import {
  createWall,
  FLOWER_COUNT,
  isHonor,
  KIND_COUNT,
  seededRandom,
  shuffle,
  type FlowerKind,
  type Tile,
  type TileKind,
} from './tiles.ts';

export const PLAYER_COUNT = 4;
export const HAND_SIZE = 16;
export const DEAD_WALL = 16;
export const BASE_POINTS = 100;
export const POINTS_PER_TAI = 20;

export type Seat = 0 | 1 | 2 | 3;
export const SEATS: readonly Seat[] = [0, 1, 2, 3];

export interface PlayerState {
  hand: TileKind[];
  drawn: TileKind | null;
  melds: OpenMeld[];
  flowers: FlowerKind[];
  discards: TileKind[];
  drawCount: number;
}

export type Claim =
  | { readonly type: 'win' }
  | { readonly type: 'kong' }
  | { readonly type: 'pung' }
  | { readonly type: 'chow'; readonly start: TileKind }
  | { readonly type: 'pass' };

export interface HandResult {
  readonly winner: Seat | null;
  readonly from: Seat | null;
  readonly winningTile: TileKind | null;
  readonly score: ScoreResult | null;
  readonly dealerScore: ScoreResult | null;
  readonly deltas: readonly number[];
}

interface ClaimPhase {
  readonly type: 'claim';
  readonly tile: TileKind;
  readonly from: Seat;
  readonly robbingKong: boolean;
  readonly options: readonly (readonly Claim[])[];
  readonly responses: (Claim | null)[];
}

export type Phase =
  | { readonly type: 'turn'; readonly player: Seat }
  | ClaimPhase
  | { readonly type: 'over'; readonly result: HandResult };

export interface GameOptions {
  readonly seed: number;
  readonly dealer?: Seat;
  readonly streak?: number;
  readonly roundWind?: Wind;
  readonly wall?: readonly Tile[];
}

export interface GameEvent {
  readonly player: Seat;
  readonly label: string;
}

export const seatAfter = (seat: Seat, steps = 1): Seat => ((seat + steps) % PLAYER_COUNT) as Seat;
const distance = (from: Seat, to: Seat) => (to - from + PLAYER_COUNT) % PLAYER_COUNT;
const byKind = (a: number, b: number) => a - b;

export class Game {
  readonly dealer: Seat;
  readonly streak: number;
  readonly roundWind: Wind;
  readonly players: PlayerState[];
  readonly events: GameEvent[] = [];
  phase: Phase;
  private readonly wall: Tile[];
  private anyCall = false;
  private afterKong = false;

  constructor(options: GameOptions) {
    this.dealer = options.dealer ?? 0;
    this.streak = options.streak ?? 0;
    this.roundWind = options.roundWind ?? 0;
    this.wall = options.wall ? [...options.wall] : shuffle(createWall(), seededRandom(options.seed));
    this.players = SEATS.map(() => ({ hand: [], drawn: null, melds: [], flowers: [], discards: [], drawCount: 0 }));
    this.phase = { type: 'turn', player: this.dealer };
    this.deal();
  }

  get tilesLeft(): number {
    return Math.max(0, this.wall.length - DEAD_WALL);
  }

  seatWind(player: Seat): Wind {
    return distance(this.dealer, player) as Wind;
  }

  canSelfDrawWin(): boolean {
    if (this.phase.type !== 'turn') return false;
    const { player } = this.phase;
    const { drawn } = this.players[player]!;
    return drawn !== null && this.score(player, drawn, null) !== null;
  }

  kongOptions(): TileKind[] {
    if (this.phase.type !== 'turn' || this.tilesLeft === 0) return [];
    const p = this.players[this.phase.player]!;
    if (p.drawn === null) return [];
    const counts = toCounts(p.hand);
    const concealed = counts.flatMap((n, kind) => (n === 4 ? [kind] : []));
    const added = p.melds.filter((m) => m.type === 'pung' && counts[m.kind]! > 0).map((m) => m.kind);
    return [...concealed, ...added];
  }

  claimOptions(player: Seat): readonly Claim[] {
    if (this.phase.type !== 'claim' || this.phase.responses[player] !== null) return [];
    return this.phase.options[player]!;
  }

  waits(player: Seat): TileKind[] {
    const p = this.players[player]!;
    if (p.hand.length % 3 !== 1) return [];
    const held = toCounts(p.hand);
    for (const m of p.melds) if (m.type !== 'chow') held[m.kind]! += m.type === 'kong' ? 4 : 3;
    for (const m of p.melds) if (m.type === 'chow') for (let i = 0; i < 3; i++) held[m.kind + i]! += 1;
    const waits: TileKind[] = [];
    for (let k = 0; k < KIND_COUNT; k++) {
      if (held[k]! < 4 && scoreWin(this.context(player, k, null, false)) !== null) waits.push(k);
    }
    return waits;
  }

  discard(kind: TileKind): void {
    const player = this.requireTurn();
    const p = this.players[player]!;
    this.removeFromHand(p, kind, 1);
    p.drawn = null;
    p.discards.push(kind);
    this.afterKong = false;
    this.openClaims(kind, player, false);
  }

  declareWin(): void {
    const player = this.requireTurn();
    if (!this.canSelfDrawWin()) throw new Error('hand is not complete');
    this.finishWin(player, this.players[player]!.drawn!, null);
  }

  declareKong(kind: TileKind): void {
    const player = this.requireTurn();
    if (!this.kongOptions().includes(kind)) throw new Error(`cannot kong ${kind}`);
    const p = this.players[player]!;
    p.drawn = null;
    if (toCounts(p.hand)[kind] === 4) {
      this.removeFromHand(p, kind, 4);
      p.melds.push({ type: 'kong', kind, concealed: true });
      this.announce(player, '暗槓');
      this.anyCall = true;
      this.drawAfterKong(player);
      return;
    }
    this.removeFromHand(p, kind, 1);
    this.announce(player, '加槓');
    this.openClaims(kind, player, true);
  }

  respond(player: Seat, claim: Claim): void {
    const options = this.claimOptions(player);
    const legal =
      options.length > 0 &&
      (claim.type === 'pass' ||
        options.some((o) => o.type === claim.type && (o.type !== 'chow' || (claim.type === 'chow' && o.start === claim.start))));
    if (!legal || this.phase.type !== 'claim') throw new Error(`illegal claim ${claim.type} by ${player}`);
    this.phase.responses[player] = claim;
    this.settleClaims(this.phase);
  }

  private deal(): void {
    const order = SEATS.map((i) => seatAfter(this.dealer, i));
    const dealt = order.map(() => this.wall.splice(0, HAND_SIZE));
    for (const [i, seat] of order.entries()) {
      for (const tile of dealt[i]!) {
        if (tile.type === 'suit') this.players[seat]!.hand.push(tile.kind);
        else if (this.revealFlower(seat, tile.kind)) return;
      }
    }
    for (const seat of order) {
      const p = this.players[seat]!;
      while (p.hand.length < HAND_SIZE) {
        const kind = this.takeTile(seat, true);
        if (kind === null) return;
        p.hand.push(kind);
      }
      p.hand.sort(byKind);
    }
    this.draw(this.dealer, false);
  }

  private revealFlower(player: Seat, flower: FlowerKind): boolean {
    this.players[player]!.flowers.push(flower);
    const revealed = this.players.reduce((n, p) => n + p.flowers.length, 0);
    if (revealed < FLOWER_COUNT) return false;
    if (this.players[player]!.flowers.length === FLOWER_COUNT) {
      this.finishWin(player, null, null, 'eight_immortals');
      return true;
    }
    const robber = SEATS.find((s) => this.players[s]!.flowers.length === FLOWER_COUNT - 1);
    if (robber === undefined) return false;
    this.finishWin(robber, null, player, 'seven_rob_one');
    return true;
  }

  private takeTile(player: Seat, fromBack: boolean): TileKind | null {
    let back = fromBack;
    for (;;) {
      if (this.tilesLeft === 0) {
        this.phase = {
          type: 'over',
          result: { winner: null, from: null, winningTile: null, score: null, dealerScore: null, deltas: [0, 0, 0, 0] },
        };
        return null;
      }
      const tile = (back ? this.wall.pop() : this.wall.shift())!;
      if (tile.type === 'suit') return tile.kind;
      if (this.revealFlower(player, tile.kind)) return null;
      back = true;
    }
  }

  private draw(player: Seat, fromBack: boolean): void {
    const kind = this.takeTile(player, fromBack);
    if (kind === null) return;
    const p = this.players[player]!;
    p.hand.push(kind);
    p.hand.sort(byKind);
    p.drawn = kind;
    p.drawCount += 1;
    this.phase = { type: 'turn', player };
  }

  private drawAfterKong(player: Seat): void {
    this.afterKong = true;
    this.draw(player, true);
  }

  private openClaims(tile: TileKind, from: Seat, robbingKong: boolean): void {
    const options = SEATS.map((seat) => (seat === from ? [] : this.findClaims(seat, tile, from, robbingKong)));
    const phase: ClaimPhase = { type: 'claim', tile, from, robbingKong, options, responses: [null, null, null, null] };
    this.phase = phase;
    this.settleClaims(phase);
  }

  private findClaims(player: Seat, tile: TileKind, from: Seat, robbingKong: boolean): Claim[] {
    const claims: Claim[] = [];
    if (scoreWin(this.context(player, tile, from, robbingKong)) !== null) claims.push({ type: 'win' });
    if (robbingKong || this.tilesLeft === 0) return claims;
    const counts = toCounts(this.players[player]!.hand);
    if (counts[tile]! >= 3) claims.push({ type: 'kong' });
    if (counts[tile]! >= 2) claims.push({ type: 'pung' });
    if (player === seatAfter(from) && !isHonor(tile)) {
      for (let start = tile - 2; start <= tile; start++) {
        if (start < 0 || Math.floor(start / 9) !== Math.floor(tile / 9) || start % 9 > 6) continue;
        const needed = [start, start + 1, start + 2].filter((k) => k !== tile);
        if (needed.every((k) => counts[k]! > 0)) claims.push({ type: 'chow', start });
      }
    }
    return claims;
  }

  private settleClaims(phase: ClaimPhase): void {
    const rank = (seat: Seat, claim: Claim): number => {
      if (claim.type === 'win') return 30 - distance(phase.from, seat);
      if (claim.type === 'kong' || claim.type === 'pung') return 20;
      return claim.type === 'chow' ? 10 : 0;
    };
    let best: { seat: Seat; claim: Claim; rank: number } | null = null;
    let pending = 0;
    for (const seat of SEATS) {
      const response = phase.responses[seat] ?? null;
      if (response) {
        const r = rank(seat, response);
        if (r > (best?.rank ?? 0)) best = { seat, claim: response, rank: r };
      } else {
        for (const option of phase.options[seat]!) pending = Math.max(pending, rank(seat, option));
      }
    }
    if (pending > (best?.rank ?? 0)) return;
    if (best) this.applyClaim(phase, best.seat, best.claim);
    else if (phase.robbingKong) this.completeAddedKong(phase.from, phase.tile);
    else this.draw(seatAfter(phase.from), false);
  }

  private completeAddedKong(player: Seat, kind: TileKind): void {
    const p = this.players[player]!;
    const index = p.melds.findIndex((m) => m.type === 'pung' && m.kind === kind);
    p.melds[index] = { type: 'kong', kind };
    this.anyCall = true;
    this.drawAfterKong(player);
  }

  private applyClaim(phase: ClaimPhase, player: Seat, claim: Claim): void {
    const { tile, from } = phase;
    if (claim.type === 'win') {
      this.finishWin(player, tile, from);
      return;
    }
    const p = this.players[player]!;
    this.players[from]!.discards.pop();
    this.anyCall = true;
    if (claim.type === 'chow') {
      for (const k of [claim.start, claim.start + 1, claim.start + 2]) if (k !== tile) this.removeFromHand(p, k, 1);
      p.melds.push({ type: 'chow', kind: claim.start });
      this.announce(player, '吃');
    } else if (claim.type === 'pung') {
      this.removeFromHand(p, tile, 2);
      p.melds.push({ type: 'pung', kind: tile });
      this.announce(player, '碰');
    } else {
      this.removeFromHand(p, tile, 3);
      p.melds.push({ type: 'kong', kind: tile });
      this.announce(player, '槓');
      this.drawAfterKong(player);
      return;
    }
    this.phase = { type: 'turn', player };
  }

  private context(
    player: Seat,
    tile: TileKind,
    from: Seat | null,
    robbingKong: boolean,
    withDealer = false,
  ): WinContext {
    const p = this.players[player]!;
    const selfDrawn = from === null && p.drawn !== null;
    const isDealer = player === this.dealer;
    const lastTile = this.tilesLeft === 0;
    return {
      concealed: selfDrawn ? p.hand : [...p.hand, tile],
      winningTile: tile,
      openMelds: p.melds,
      flowers: p.flowers,
      selfDrawn,
      seatWind: this.seatWind(player),
      roundWind: this.roundWind,
      ...(withDealer ? { dealer: { streak: this.streak } } : {}),
      kongBloom: selfDrawn && this.afterKong,
      lastTileDraw: selfDrawn && lastTile,
      lastTileDiscard: !selfDrawn && lastTile && !robbingKong,
      robbingKong,
      heavenlyHand: selfDrawn && isDealer && p.drawCount === 1 && !this.anyCall,
      earthlyHand: selfDrawn && !isDealer && p.drawCount === 1 && !this.anyCall,
      humanHand: !selfDrawn && !isDealer && p.drawCount === 0 && !this.anyCall,
    };
  }

  private score(
    player: Seat,
    tile: TileKind | null,
    from: Seat | null,
    withDealer = false,
    flowerWin?: 'eight_immortals' | 'seven_rob_one',
  ): ScoreResult | null {
    if (flowerWin) {
      return scoreWin({
        concealed: [],
        winningTile: 0,
        selfDrawn: from === null,
        seatWind: this.seatWind(player),
        roundWind: this.roundWind,
        flowerWin,
        ...(withDealer ? { dealer: { streak: this.streak } } : {}),
      });
    }
    const robbing = this.phase.type === 'claim' && this.phase.robbingKong;
    return scoreWin(this.context(player, tile!, from, robbing, withDealer));
  }

  private finishWin(
    winner: Seat,
    tile: TileKind | null,
    from: Seat | null,
    flowerWin?: 'eight_immortals' | 'seven_rob_one',
  ): void {
    const plain = this.score(winner, tile, from, false, flowerWin)!;
    const withDealer = this.score(winner, tile, from, true, flowerWin)!;
    const dealerInvolved = winner === this.dealer || from === this.dealer;
    const deltas = [0, 0, 0, 0];
    for (const payer of from === null ? SEATS.filter((s) => s !== winner) : [from]) {
      const { total } = winner === this.dealer || payer === this.dealer ? withDealer : plain;
      const points = BASE_POINTS + POINTS_PER_TAI * total;
      deltas[payer]! -= points;
      deltas[winner]! += points;
    }
    this.announce(winner, from === null ? '自摸' : '胡');
    this.phase = {
      type: 'over',
      result: {
        winner,
        from,
        winningTile: tile,
        score: dealerInvolved ? withDealer : plain,
        dealerScore: from === null && !dealerInvolved ? withDealer : null,
        deltas,
      },
    };
  }

  private requireTurn(): Seat {
    if (this.phase.type !== 'turn') throw new Error(`not a turn: ${this.phase.type}`);
    return this.phase.player;
  }

  private removeFromHand(p: PlayerState, kind: TileKind, count: number): void {
    for (let i = 0; i < count; i++) {
      const index = p.hand.indexOf(kind);
      if (index < 0) throw new Error(`tile ${kind} is not in hand`);
      p.hand.splice(index, 1);
    }
  }

  private announce(player: Seat, label: string): void {
    this.events.push({ player, label });
  }
}

export function nextHandOptions(game: Game, seed: number): GameOptions {
  if (game.phase.type !== 'over') throw new Error('hand is not over');
  const { winner } = game.phase.result;
  if (winner === null || winner === game.dealer) {
    return { seed, dealer: game.dealer, streak: game.streak + 1, roundWind: game.roundWind };
  }
  const dealer = seatAfter(game.dealer);
  const roundWind = (dealer === 0 ? (game.roundWind + 1) % 4 : game.roundWind) as Wind;
  return { seed, dealer, streak: 0, roundWind };
}
