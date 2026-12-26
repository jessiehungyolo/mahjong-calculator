import { describe, expect, it } from 'vitest';
import { chooseClaim, chooseTurn } from './ai.ts';
import { Game, nextHandOptions, SEATS, type GameOptions, type Seat } from './game.ts';
import { parseTiles } from './notation.ts';
import { createWall, type Tile, type TileKind } from './tiles.ts';

const one = (text: string) => parseTiles(text)[0]!;

function rigged(hands: readonly string[], draws: string, options: Partial<GameOptions> = {}, back = ''): Game {
  const rest: Tile[] = createWall().filter((t) => t.type === 'suit');
  const take = (kinds: TileKind[]): Tile[] =>
    kinds.map((kind) => {
      const index = rest.findIndex((t) => t.kind === kind);
      if (index < 0) throw new Error(`no copy left of ${kind}`);
      return rest.splice(index, 1)[0]!;
    });
  const front = [...hands.flatMap((h) => take(parseTiles(h))), ...take(parseTiles(draws))];
  const tail = take(parseTiles(back)).reverse();
  return new Game({ seed: 0, ...options, wall: [...front, ...rest, ...tail] });
}

function step(game: Game): void {
  const { phase } = game;
  if (phase.type === 'turn') {
    const action = chooseTurn(game, phase.player);
    if (action.type === 'win') game.declareWin();
    else if (action.type === 'kong') game.declareKong(action.kind);
    else game.discard(action.kind);
  } else if (phase.type === 'claim') {
    const seat = SEATS.find((s) => game.claimOptions(s).length > 0)!;
    game.respond(seat, chooseClaim(game, seat));
  }
}

function tileTotal(game: Game): number {
  const wall = (game as unknown as { wall: Tile[] }).wall.length;
  return game.players.reduce(
    (n, p) =>
      n + p.hand.length + p.discards.length + p.flowers.length + p.melds.reduce((m, x) => m + (x.type === 'kong' ? 4 : 3), 0),
    wall,
  );
}

const JUNK = ['147m 258p 369s 1234567z', '147m 258p 369s 1234567z', '147m 258p 369s 1234567z'];

describe('Game', () => {
  it('deals 16 tiles each, 17 to the dealer, with flowers replaced', () => {
    const game = new Game({ seed: 7, dealer: 2 });
    expect(game.players.map((p) => p.hand.length)).toEqual([16, 16, 17, 16]);
    expect(game.phase).toEqual({ type: 'turn', player: 2 });
    expect(tileTotal(game)).toBe(144);
  });

  it('heavenly hand: every opponent pays, and dealer tai applies to all', () => {
    const game = rigged(['123m 456m 789m 123p 45p 88s', ...JUNK], '6p');
    expect(game.canSelfDrawWin()).toBe(true);
    game.declareWin();
    if (game.phase.type !== 'over') throw new Error('expected over');
    const { result } = game.phase;
    const names = result.score!.items.map((i) => i.name);
    expect(names).toContain('天胡');
    expect(names).toContain('莊家');
    const each = 100 + 20 * result.score!.total;
    expect(result.deltas).toEqual([each * 3, -each, -each, -each]);
  });

  it('only the next player may chow, and a pung outranks a chow', () => {
    const game = rigged(
      ['5m 147p 258s 1234567z 99p', '46m 147p 258s 1234567z 9m', '55m 147p 258s 123456z 99s', '46m 147p 369s 1234567z 9m'],
      '9s',
    );
    game.discard(one('5m'));
    expect(game.claimOptions(1).map((c) => c.type)).toEqual(['chow']);
    expect(game.claimOptions(2).map((c) => c.type)).toEqual(['pung']);
    expect(game.claimOptions(3)).toEqual([]);
    game.respond(1, { type: 'chow', start: one('4m') });
    expect(game.phase.type).toBe('claim');
    game.respond(2, { type: 'pung' });
    expect(game.phase).toEqual({ type: 'turn', player: 2 });
    expect(game.players[2]!.melds).toEqual([{ type: 'pung', kind: one('5m') }]);
    expect(game.players[0]!.discards).toEqual([]);
    expect(game.canSelfDrawWin()).toBe(false);
  });

  it('when two players can win on one discard, the nearer one takes it', () => {
    const game = rigged(
      ['6p 147m 258s 1234567z 99s', '123m 456m 789m 123p 45p 22s', '147m 258p 369s 1234567z', '123m 456m 789m 789p 45p 33s'],
      '9s',
    );
    game.discard(one('6p'));
    game.respond(3, { type: 'win' });
    expect(game.phase.type).toBe('claim');
    game.respond(1, { type: 'win' });
    if (game.phase.type !== 'over') throw new Error('expected over');
    expect(game.phase.result.winner).toBe(1);
    expect(game.phase.result.from).toBe(0);
    expect(game.phase.result.score!.items.map((i) => i.name)).toContain('莊家');
    expect(game.phase.result.deltas[3]).toBe(0);
  });

  it('a concealed kong draws a replacement from the back and can win as 槓上開花', () => {
    const game = rigged(['5555z 123m 456m 789m 45p 8s', ...JUNK.map(() => '147m 258p 369s 123467z 9p')], '8s', {}, '6p');
    expect(game.kongOptions()).toEqual([one('5z')]);
    game.declareKong(one('5z'));
    expect(game.players[0]!.drawn).toBe(one('6p'));
    game.declareWin();
    if (game.phase.type !== 'over') throw new Error('expected over');
    const names = game.phase.result.score!.items.map((i) => i.name);
    expect(names).toContain('槓上開花');
    expect(names).not.toContain('天胡');
  });

  it('the dealer stays after a win or a draw, and the wind turns after seat 3', () => {
    const over = (dealer: Seat, winner: Seat | null) => {
      const game = new Game({ seed: 1, dealer });
      game.phase = {
        type: 'over',
        result: { winner, from: null, winningTile: null, score: null, dealerScore: null, deltas: [0, 0, 0, 0] },
      };
      return nextHandOptions(game, 9);
    };
    expect(over(1, 1)).toMatchObject({ dealer: 1, streak: 1, roundWind: 0 });
    expect(over(1, null)).toMatchObject({ dealer: 1, streak: 1, roundWind: 0 });
    expect(over(1, 2)).toMatchObject({ dealer: 2, streak: 0, roundWind: 0 });
    expect(over(3, 0)).toMatchObject({ dealer: 0, streak: 0, roundWind: 1 });
  });

  it('300 AI hands all finish, keep 144 tiles and balance to zero', () => {
    let wins = 0;
    const calls = new Set<string>();
    for (let seed = 0; seed < 300; seed++) {
      const game = new Game({ seed, dealer: (seed % 4) as Seat });
      for (let steps = 0; game.phase.type !== 'over'; steps++) {
        if (steps > 1000) throw new Error(`seed ${seed} never finished`);
        step(game);
        if (game.phase.type === 'turn') expect(tileTotal(game)).toBe(144);
      }
      for (const e of game.events) calls.add(e.label);
      expect(game.phase.result.deltas.reduce((a, b) => a + b, 0)).toBe(0);
      if (game.phase.result.winner !== null) wins++;
    }
    expect(wins).toBeGreaterThan(150);
    for (const label of ['吃', '碰', '槓', '暗槓', '加槓', '胡', '自摸']) expect(calls).toContain(label);
  }, 60_000);
});
