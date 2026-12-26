import { chooseClaim, chooseTurn } from '../core/ai.ts';
import { Game, nextHandOptions, SEATS, type Claim, type HandResult, type Seat } from '../core/game.ts';
import type { OpenMeld, ScoreResult } from '../core/scoring.ts';
import type { TileKind } from '../core/tiles.ts';
import { backHtml, flowerHtml, tileButtonHtml, tileHtml } from './tile-face.ts';

const HUMAN: Seat = 0;
const NAMES = ['你', '下家', '對家', '上家'] as const;
const WINDS = ['東', '南', '西', '北'] as const;
const AI_DELAY = 650;
const CALL_DELAY = 1000;

interface Action {
  readonly label: string;
  readonly tiles: readonly TileKind[];
  readonly primary: boolean;
  readonly run: () => void;
}

export class Table {
  private readonly root: HTMLElement;
  private readonly fixedSeed: number | null;
  private game: Game;
  private handNumber = 0;
  private readonly scores = [0, 0, 0, 0];
  private settled = false;
  private seenEvents = 0;
  private selected: number | null = null;
  private actions: Action[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(root: HTMLElement, fixedSeed: number | null) {
    this.root = root;
    this.fixedSeed = fixedSeed;
    this.game = new Game({ seed: this.nextSeed() });
    root.addEventListener('click', (e) => this.onClick(e as PointerEvent));
    this.update();
  }

  private nextSeed(): number {
    const seed = this.fixedSeed === null ? Math.floor(Math.random() * 2 ** 32) : this.fixedSeed + this.handNumber;
    this.handNumber += 1;
    return seed;
  }

  private onClick(e: PointerEvent): void {
    const button = (e.target as Element).closest<HTMLButtonElement>('button');
    if (!button || button.disabled) return;
    if (button.dataset.action !== undefined) {
      this.actions[Number(button.dataset.action)]?.run();
      this.update();
    } else if (button.dataset.next !== undefined) {
      this.game = new Game(nextHandOptions(this.game, this.nextSeed()));
      this.settled = false;
      this.seenEvents = 0;
      this.update();
    } else if (button.dataset.index !== undefined) {
      const index = Number(button.dataset.index);
      if (e.pointerType === 'touch' && this.selected !== index) {
        this.selected = index;
        this.render(null);
        return;
      }
      this.game.discard(Number(button.dataset.kind));
      this.update();
    }
  }

  private update(): void {
    clearTimeout(this.timer);
    this.selected = null;
    const { game } = this;
    if (game.phase.type === 'claim') {
      for (const seat of SEATS) {
        if (seat !== HUMAN && game.claimOptions(seat).length > 0) game.respond(seat, chooseClaim(game, seat));
      }
    }
    if (game.phase.type === 'over' && !this.settled) {
      this.settled = true;
      for (const seat of SEATS) this.scores[seat]! += game.phase.result.deltas[seat]!;
    }
    this.actions = this.humanActions();
    const fresh = game.events.slice(this.seenEvents);
    this.seenEvents = game.events.length;
    this.render(fresh.at(-1) ?? null);

    if (game.phase.type === 'turn' && game.phase.player !== HUMAN) {
      const { player } = game.phase;
      this.timer = setTimeout(() => {
        const action = chooseTurn(game, player);
        if (action.type === 'win') game.declareWin();
        else if (action.type === 'kong') game.declareKong(action.kind);
        else game.discard(action.kind);
        this.update();
      }, fresh.length > 0 ? CALL_DELAY : AI_DELAY);
    }
  }

  private humanActions(): Action[] {
    const { game } = this;
    if (game.phase.type === 'turn' && game.phase.player === HUMAN) {
      const actions: Action[] = [];
      if (game.canSelfDrawWin()) actions.push({ label: '自摸', tiles: [], primary: true, run: () => game.declareWin() });
      for (const kind of game.kongOptions()) {
        actions.push({ label: '槓', tiles: [kind], primary: false, run: () => game.declareKong(kind) });
      }
      return actions;
    }
    if (game.phase.type !== 'claim') return [];
    const { tile } = game.phase;
    const options = game.claimOptions(HUMAN);
    if (options.length === 0) return [];
    const respond = (claim: Claim) => () => game.respond(HUMAN, claim);
    const actions = options.map((claim): Action => {
      if (claim.type === 'win') return { label: '胡', tiles: [tile], primary: true, run: respond(claim) };
      if (claim.type === 'chow') {
        return { label: '吃', tiles: [claim.start, claim.start + 1, claim.start + 2], primary: false, run: respond(claim) };
      }
      const count = claim.type === 'kong' ? 4 : 3;
      return { label: claim.type === 'kong' ? '槓' : '碰', tiles: new Array<TileKind>(count).fill(tile), primary: false, run: respond(claim) };
    });
    return [...actions, { label: '過', tiles: [], primary: false, run: respond({ type: 'pass' }) }];
  }

  private render(call: { player: Seat; label: string } | null): void {
    const { game } = this;
    const over = game.phase.type === 'over';
    this.root.innerHTML = `
      <main class="table">
        ${SEATS.filter((s) => s !== HUMAN).map((s) => this.opponentHtml(s, over)).join('')}
        <section class="center">
          ${SEATS.map((s) => this.riverHtml(s)).join('')}
          <div class="info">
            <strong>${WINDS[game.roundWind]}風${WINDS[game.dealer]}局</strong>
            <span>${game.streak > 0 ? `連${game.streak}` : '&nbsp;'}</span>
            <span>剩 ${game.tilesLeft} 張</span>
            <a href="./">算台</a>
          </div>
        </section>
        <section class="me ${this.isActive(HUMAN) ? 'active' : ''}">
          <div class="me-top">${this.labelHtml(HUMAN)}${this.meldsHtml(HUMAN, true)}${this.waitsHtml()}</div>
          <div class="actions" aria-live="polite">${this.actions
            .map((a, i) => `<button type="button" class="action ${a.primary ? 'primary' : ''}" data-action="${i}">${a.label}${a.tiles.map((k) => tileHtml(k, 'mini')).join('')}</button>`)
            .join('')}</div>
          <div class="hand">${this.handHtml()}</div>
        </section>
        ${call ? `<div class="call seat-${call.player}">${call.label}</div>` : ''}
        ${game.phase.type === 'over' ? this.resultHtml(game.phase.result) : ''}
      </main>`;
  }

  private isActive(seat: Seat): boolean {
    const { phase } = this.game;
    return phase.type === 'turn' ? phase.player === seat : phase.type === 'claim' && this.game.claimOptions(seat).length > 0;
  }

  private labelHtml(seat: Seat): string {
    const dealer = seat === this.game.dealer ? '<b class="dealer">莊</b>' : '';
    return `<div class="label"><span class="wind">${WINDS[this.game.seatWind(seat)]}</span>${NAMES[seat]}${dealer}<span class="score">${this.scores[seat]}</span></div>`;
  }

  private meldsHtml(seat: Seat, reveal: boolean): string {
    const p = this.game.players[seat]!;
    const meld = (m: OpenMeld): string => {
      if (m.type === 'chow') return [m.kind, m.kind + 1, m.kind + 2].map((k) => tileHtml(k)).join('');
      if (m.concealed) return backHtml + (reveal ? tileHtml(m.kind).repeat(2) : backHtml.repeat(2)) + backHtml;
      return tileHtml(m.kind).repeat(m.type === 'kong' ? 4 : 3);
    };
    const flowers = p.flowers.length > 0 ? `<span class="meld flowers">${p.flowers.map(flowerHtml).join('')}</span>` : '';
    return `<div class="melds">${p.melds.map((m) => `<span class="meld">${meld(m)}</span>`).join('')}${flowers}</div>`;
  }

  private opponentHtml(seat: Seat, over: boolean): string {
    const { hand } = this.game.players[seat]!;
    return `<section class="opponent seat-${seat} ${this.isActive(seat) ? 'active' : ''}">
      ${this.labelHtml(seat)}
      <div class="concealed">${over ? hand.map((k) => tileHtml(k)).join('') : backHtml.repeat(hand.length)}</div>
      ${this.meldsHtml(seat, over)}
    </section>`;
  }

  private riverHtml(seat: Seat): string {
    const { phase } = this.game;
    const { discards } = this.game.players[seat]!;
    const live = phase.type === 'claim' && !phase.robbingKong && phase.from === seat;
    return `<div class="river seat-${seat}" aria-label="${NAMES[seat]}的牌河">${discards
      .map((k, i) => tileHtml(k, live && i === discards.length - 1 ? 'live' : ''))
      .join('')}</div>`;
  }

  private handHtml(): string {
    const { hand, drawn } = this.game.players[HUMAN]!;
    const enabled = this.game.phase.type === 'turn' && this.game.phase.player === HUMAN;
    const tiles = [...hand];
    if (drawn !== null) {
      tiles.splice(tiles.lastIndexOf(drawn), 1);
      tiles.push(drawn);
    }
    return tiles
      .map((kind, i) => {
        const classes = [drawn !== null && i === tiles.length - 1 ? 'drawn' : '', this.selected === i ? 'selected' : ''].join(' ');
        return tileButtonHtml(kind, classes, enabled).replace('<button', `<button data-index="${i}"`);
      })
      .join('');
  }

  private waitsHtml(): string {
    if (this.game.phase.type === 'over') return '';
    const waits = this.game.waits(HUMAN);
    return waits.length > 0 ? `<div class="waits">聽 ${waits.map((k) => tileHtml(k, 'mini')).join('')}</div>` : '';
  }

  private resultHtml(result: HandResult): string {
    const items = (score: ScoreResult) =>
      score.items.map((i) => `<li><span>${i.name}</span><span>${i.tai} 台</span></li>`).join('');
    let title = '流局';
    let detail = '<p>牌摸完了，沒有人胡。莊家連莊。</p>';
    if (result.winner !== null && result.score) {
      title = `${NAMES[result.winner]}${result.from === null ? '自摸' : '胡牌'}`;
      const from = result.from === null ? '' : `<p>${NAMES[result.from]}放槍</p>`;
      const extra = result.dealerScore ? `<p class="note">莊家另加莊家台，共 ${result.dealerScore.total} 台</p>` : '';
      const tile = result.winningTile === null ? '' : `<p class="winning">${tileHtml(result.winningTile)}</p>`;
      detail = `${from}${tile}<ul>${items(result.score)}</ul><p class="total">${result.score.total} 台</p>${extra}`;
    }
    const deltas = SEATS.map((s) => {
      const d = result.deltas[s]!;
      return `<li class="${d > 0 ? 'plus' : d < 0 ? 'minus' : ''}"><span>${NAMES[s]}</span><span>${d > 0 ? '+' : ''}${d}</span></li>`;
    }).join('');
    return `<div class="result" role="dialog" aria-label="${title}">
      <h2>${title}</h2>${detail}<ul class="deltas">${deltas}</ul>
      <button type="button" class="action primary" data-next>下一局</button>
    </div>`;
  }
}
