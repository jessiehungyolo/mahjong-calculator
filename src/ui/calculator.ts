import {
  availableSituations,
  calculate,
  canAdd,
  handSizeToWin,
  type AddMode,
  type CalcInput,
  type CalcResult,
  type Situation,
} from '../core/calculator.ts';
import { COMMON_RULES, type OpenMeld, type ScoringRules, type Wind } from '../core/scoring.ts';
import { FLOWER_COUNT, KIND_COUNT, type FlowerKind, type TileKind } from '../core/tiles.ts';
import { backHtml, flowerHtml, kindName, tileHtml } from './tile-face.ts';

type RuleKey = keyof ScoringRules;
type Mode = AddMode | 'flower';
type Mutable<T> = { -readonly [K in keyof T]: T[K] };

const SETTINGS_KEY = 'mahjong-calculator-settings';
const WINDS = ['東', '南', '西', '北'] as const;
const MODES: readonly (readonly [Mode, string])[] = [
  ['hand', '手牌'],
  ['chow', '吃'],
  ['pung', '碰'],
  ['kong', '明槓'],
  ['concealedKong', '暗槓'],
  ['flower', '花牌'],
];
const MODE_HINTS: Record<Mode, string> = {
  hand: '點牌加入手牌，點手牌可以移除',
  chow: '點順子最小的那張，例如點三萬 = 三四五萬',
  pung: '點要碰的牌',
  kong: '點要槓的牌',
  concealedKong: '點要暗槓的牌',
  flower: '點你拿到的花牌',
};
const SITUATIONS: Record<Situation, string> = {
  kongBloom: '槓上開花',
  lastTileDraw: '海底撈月',
  lastTileDiscard: '河底撈魚',
  robbingKong: '搶槓',
  heavenlyHand: '天胡',
  earthlyHand: '地胡',
  humanHand: '人胡',
  sevenRobOne: '七搶一',
};
const RULE_NAMES: Record<RuleKey, string> = {
  dealer: '莊家',
  dealerStreakPerRound: '連莊拉莊（每連一次）',
  selfDrawn: '自摸',
  concealedHand: '門清',
  concealedSelfDrawn: '門清自摸（合計）',
  allFromOthers: '全求人',
  singleWait: '獨聽',
  seatWindPung: '門風刻',
  roundWindPung: '圈風刻',
  dragonPung: '三元刻（每組）',
  seatFlower: '正花（每張）',
  flowerSet: '花槓（每組）',
  kongBloom: '槓上開花',
  lastTileDraw: '海底撈月',
  lastTileDiscard: '河底撈魚',
  robbingKong: '搶槓',
  allChows: '平胡',
  threeConcealedPungs: '三暗刻',
  fourConcealedPungs: '四暗刻',
  fiveConcealedPungs: '五暗刻',
  allPungs: '碰碰胡',
  halfFlush: '混一色',
  fullFlush: '清一色',
  littleDragons: '小三元',
  bigDragons: '大三元',
  littleWinds: '小四喜',
  bigWinds: '大四喜',
  allHonors: '字一色',
  heavenlyHand: '天胡',
  earthlyHand: '地胡',
  humanHand: '人胡',
  eightImmortals: '八仙過海',
  sevenRobOne: '七搶一',
  sevenPairsAndPung: '嚦咕嚦咕',
};
const RULE_KEYS = Object.keys(RULE_NAMES) as RuleKey[];

interface Settings {
  base: number;
  perTai: number;
  rules: Mutable<ScoringRules>;
}

const validAmount = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 100_000;

function loadSettings(): Settings {
  const settings: Settings = { base: 100, perTai: 20, rules: { ...COMMON_RULES } };
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<Settings>;
    if (validAmount(saved.base)) settings.base = saved.base;
    if (validAmount(saved.perTai)) settings.perTai = saved.perTai;
    for (const key of RULE_KEYS) {
      const value = saved.rules?.[key];
      if (validAmount(value)) settings.rules[key] = value;
    }
  } catch {
    return settings;
  }
  return settings;
}

export class Calculator {
  private readonly root: HTMLElement;
  private readonly settings = loadSettings();
  private mode: Mode = 'hand';
  private rulesOpen = false;
  private hand: TileKind[] = [];
  private melds: OpenMeld[] = [];
  private flowers: FlowerKind[] = [];
  private winningTile: TileKind | null = null;
  private selfDrawn = false;
  private seatWind: Wind = 0;
  private roundWind: Wind = 0;
  private loserIsDealer = false;
  private streak = 0;
  private situations: Situation[] = [];

  constructor(root: HTMLElement) {
    this.root = root;
    root.addEventListener('click', (e) => {
      const button = (e.target as Element).closest<HTMLButtonElement>('button[data-do]');
      if (button && !button.disabled) this.act(button.dataset.do!);
    });
    root.addEventListener('change', (e) => this.onChange(e.target as HTMLInputElement));
    root.addEventListener('toggle', (e) => (this.rulesOpen = (e.target as HTMLDetailsElement).open), true);
    this.render();
  }

  private get input(): CalcInput {
    const { hand, melds, flowers, winningTile, selfDrawn, seatWind, roundWind, loserIsDealer, streak, situations } = this;
    return { hand, melds, flowers, winningTile, selfDrawn, seatWind, roundWind, loserIsDealer, streak, situations };
  }

  private act(command: string): void {
    const [name, value = ''] = command.split(':');
    const n = Number(value);
    if (name === 'mode') this.mode = value as Mode;
    else if (name === 'add') this.add(n);
    else if (name === 'wait') {
      this.hand.push(n);
      this.winningTile = n;
    } else if (name === 'flower') {
      this.flowers = this.flowers.includes(n) ? this.flowers.filter((f) => f !== n) : [...this.flowers, n].sort((a, b) => a - b);
    } else if (name === 'remove') {
      this.hand.splice(n, 1);
      this.winningTile = null;
    } else if (name === 'unmeld') this.melds.splice(n, 1);
    else if (name === 'win') this.winningTile = n;
    else if (name === 'drawn') this.selfDrawn = value === 'yes';
    else if (name === 'seat') this.seatWind = n as Wind;
    else if (name === 'round') this.roundWind = n as Wind;
    else if (name === 'loser') this.loserIsDealer = !this.loserIsDealer;
    else if (name === 'streak') this.streak = Math.max(0, this.streak + n);
    else if (name === 'situation') {
      const s = value as Situation;
      this.situations = this.situations.includes(s) ? this.situations.filter((x) => x !== s) : [...this.situations, s];
    } else if (name === 'clear') {
      this.hand = [];
      this.melds = [];
      this.flowers = [];
      this.winningTile = null;
      this.situations = [];
      this.loserIsDealer = false;
      this.mode = 'hand';
    } else if (name === 'reset-rules') {
      this.settings.rules = { ...COMMON_RULES };
      this.save();
    }
    this.render(command);
  }

  private add(kind: TileKind): void {
    if (this.mode === 'flower' || !canAdd(this.input, this.mode, kind)) return;
    if (this.mode === 'hand') {
      this.hand.push(kind);
      this.winningTile = kind;
      return;
    }
    if (this.mode === 'concealedKong') this.melds.push({ type: 'kong', kind, concealed: true });
    else this.melds.push({ type: this.mode, kind });
    this.mode = 'hand';
  }

  private onChange(field: HTMLInputElement): void {
    const value = Math.floor(Number(field.value));
    if (field.value !== '' && validAmount(value)) {
      if (field.name === 'base') this.settings.base = value;
      else if (field.name === 'perTai') this.settings.perTai = value;
      else if (field.name in RULE_NAMES) this.settings.rules[field.name as RuleKey] = value;
      this.save();
    }
    this.render();
  }

  private save(): void {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      return;
    }
  }

  private render(focus?: string): void {
    const result = calculate(this.input, this.settings.rules, this.settings);
    this.root.innerHTML = `
      <main class="calc">
        <header><h1>台數計算機</h1><a href="?play">和電腦打一局</a></header>
        <section class="summary" aria-live="polite">${this.summaryHtml(result)}</section>
        <div class="columns">
          <div>
            ${this.handHtml()}
            <section>
              <div class="choices">${MODES.map(([m, label]) => this.choice(`mode:${m}`, label, this.mode === m)).join('')}</div>
              <p class="hint">${MODE_HINTS[this.mode]}</p>
              ${this.pickerHtml()}
            </section>
          </div>
          <div>
            ${this.conditionsHtml()}
            ${this.detailHtml(result)}
            ${this.settingsHtml()}
          </div>
        </div>
      </main>`;
    if (focus) this.root.querySelector<HTMLElement>(`[data-do="${focus}"]`)?.focus({ preventScroll: true });
  }

  private choice(command: string, label: string, on: boolean): string {
    return `<button type="button" class="choice" data-do="${command}" aria-pressed="${on}">${label}</button>`;
  }

  private summaryHtml(result: CalcResult): string {
    if (result.type === 'win') {
      return `<strong>${result.score.total} 台</strong><span>共收 ${result.income.toLocaleString()}</span>`;
    }
    if (result.type === 'not-winning') return '<span>牌數夠了，但這樣沒有胡</span>';
    if (result.waits.length > 0) {
      return `<span>聽</span>${result.waits
        .map((w) => `<button type="button" class="wait" data-do="wait:${w.kind}" aria-label="胡${kindName(w.kind)}，${w.tai} 台">${tileHtml(w.kind)}<small>${w.tai} 台</small></button>`)
        .join('')}`;
    }
    return `<span>還差 ${result.missing} 張${result.missing === 1 ? '，還沒聽牌' : ''}</span>`;
  }

  private handHtml(): string {
    const order = this.hand.map((kind, index) => ({ kind, index })).sort((a, b) => a.kind - b.kind);
    const tiles = order
      .map(({ kind, index }) => `<button type="button" class="pick" data-do="remove:${index}" aria-label="移除${kindName(kind)}">${tileHtml(kind)}</button>`)
      .join('');
    const melds = this.melds
      .map((m, i) => `<button type="button" class="pick meld" data-do="unmeld:${i}" aria-label="移除這組">${this.meldTiles(m)}</button>`)
      .join('');
    const size = handSizeToWin(this.melds);
    const kinds = [...new Set(this.hand)].sort((a, b) => a - b);
    const winner =
      this.hand.length === size
        ? `<h2>胡哪一張</h2><div class="tiles">${kinds
            .map((k) => `<button type="button" class="pick" data-do="win:${k}" aria-pressed="${k === this.winningTile}" aria-label="胡${kindName(k)}">${tileHtml(k)}</button>`)
            .join('')}</div>`
        : '';
    return `<section>
      <div class="row"><h2>手牌 ${this.hand.length} / ${size}</h2><button type="button" class="choice" data-do="clear">清空</button></div>
      <div class="tiles mine">${tiles || '<span class="hint">還沒有牌</span>'}</div>
      ${melds || this.flowers.length > 0 ? `<div class="tiles">${melds}${this.flowers.map(flowerHtml).join('')}</div>` : ''}
      ${winner}
    </section>`;
  }

  private meldTiles(m: OpenMeld): string {
    if (m.type === 'chow') return [m.kind, m.kind + 1, m.kind + 2].map((k) => tileHtml(k)).join('');
    if (m.concealed) return backHtml + tileHtml(m.kind).repeat(2) + backHtml;
    return tileHtml(m.kind).repeat(m.type === 'kong' ? 4 : 3);
  }

  private pickerHtml(): string {
    const { mode } = this;
    if (mode === 'flower') {
      const flowers = Array.from({ length: FLOWER_COUNT }, (_, f) => `<button type="button" class="pick" data-do="flower:${f}" aria-pressed="${this.flowers.includes(f)}">${flowerHtml(f)}</button>`);
      return `<div class="picker">${flowers.join('')}</div>`;
    }
    const tiles = Array.from({ length: KIND_COUNT }, (_, k) => `<button type="button" class="pick" data-do="add:${k}" aria-label="加入${kindName(k)}" ${canAdd(this.input, mode, k) ? '' : 'disabled'}>${tileHtml(k)}</button>`);
    return `<div class="picker">${tiles.join('')}</div>`;
  }

  private conditionsHtml(): string {
    const winds = (name: string, current: Wind) => WINDS.map((w, i) => this.choice(`${name}:${i}`, w, i === current)).join('');
    const loser = !this.selfDrawn && this.seatWind !== 0 ? this.choice('loser', '放槍的是莊家', this.loserIsDealer) : '';
    const situations = availableSituations(this.input)
      .map((s) => this.choice(`situation:${s}`, SITUATIONS[s], this.situations.includes(s)))
      .join('');
    return `<section>
      <h2>怎麼胡的</h2>
      <div class="choices">${this.choice('drawn:no', '別人放槍', !this.selfDrawn)}${this.choice('drawn:yes', '自摸', this.selfDrawn)}${loser}</div>
      <div class="field"><span>門風</span><div class="choices">${winds('seat', this.seatWind)}</div></div>
      <div class="field"><span>圈風</span><div class="choices">${winds('round', this.roundWind)}</div></div>
      <div class="field"><span>連莊</span><div class="choices"><button type="button" class="choice" data-do="streak:-1" aria-label="連莊減一" ${this.streak === 0 ? 'disabled' : ''}>−</button><output>${this.streak}</output><button type="button" class="choice" data-do="streak:1" aria-label="連莊加一">+</button></div></div>
      <p class="hint">門風東 = 你是莊家</p>
      <div class="choices">${situations}</div>
    </section>`;
  }

  private detailHtml(result: CalcResult): string {
    if (result.type !== 'win') return '';
    const items = result.score.items.map((i) => `<li><span>${i.name}</span><span>${i.tai} 台</span></li>`).join('');
    const payments = result.payments
      .map((p) => `<li><span>${p.who}（${p.tai} 台）</span><span>${p.points.toLocaleString()}</span></li>`)
      .join('');
    return `<section><h2>台數明細</h2><ul class="list">${items || '<li>沒有台</li>'}</ul><h2>怎麼付</h2><ul class="list">${payments}</ul></section>`;
  }

  private settingsHtml(): string {
    const number = (name: string, label: string, value: number) =>
      `<label class="number"><span>${label}</span><input type="number" inputmode="numeric" min="0" step="1" name="${name}" value="${value}" /></label>`;
    return `<section>
      <div class="stakes">${number('base', '底', this.settings.base)}${number('perTai', '每台', this.settings.perTai)}</div>
      <details ${this.rulesOpen ? 'open' : ''}>
        <summary>我們這桌的台數表</summary>
        <p class="hint">設成 0 就是不算。會記在這支手機或電腦上。</p>
        <div class="rules">${RULE_KEYS.map((k) => number(k, RULE_NAMES[k], this.settings.rules[k])).join('')}</div>
        <button type="button" class="choice" data-do="reset-rules">恢復預設台數</button>
      </details>
    </section>`;
  }
}
