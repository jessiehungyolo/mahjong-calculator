import { isWinningHand, toCounts, waitingTiles } from './core/hand.ts';
import { parseTiles } from './core/notation.ts';
import { createWall, seededRandom, shuffle, tileLabel, type TileKind } from './core/tiles.ts';

// 骨架畫面：聽牌查詢 + 隨機發牌。之後換成正式的牌桌 UI 與練習模式。
const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('#app not found');

const label = (kind: TileKind) => tileLabel({ type: 'suit', kind });
const tilesHtml = (kinds: readonly TileKind[]) => kinds.map((k) => `<span class="tile">${label(k)}</span>`).join('');

app.innerHTML = `
  <h1>Mahjong Simulator</h1>
  <h2>聽牌查詢</h2>
  <p>用 mpsz 記牌法輸入手牌（m 萬、p 筒、s 條、z 字：1z 東 2z 南 3z 西 4z 北 5z 中 6z 發 7z 白）</p>
  <input id="hand" size="40" value="123m 456m 789m 123p 45p 11s" />
  <p id="hand-view"></p>
  <p id="result"></p>
  <h2>隨機發牌</h2>
  <p id="deal"></p>
  <button type="button" id="redeal">重新發牌</button>
`;

const input = app.querySelector<HTMLInputElement>('#hand')!;
const handView = app.querySelector<HTMLParagraphElement>('#hand-view')!;
const result = app.querySelector<HTMLParagraphElement>('#result')!;

function check(): void {
  try {
    const kinds = parseTiles(input.value);
    const counts = toCounts(kinds);
    handView.innerHTML = tilesHtml([...kinds].sort((a, b) => a - b));
    if (kinds.length === 17) {
      result.textContent = isWinningHand(counts) ? '胡牌' : '17 張，但沒有胡';
    } else if (kinds.length === 16) {
      const waits = waitingTiles(counts);
      result.innerHTML = waits.length > 0 ? `聽：${tilesHtml(waits)}` : '沒有聽牌';
    } else {
      result.textContent = `目前 ${kinds.length} 張；輸入 16 張查聽牌，17 張查胡牌（還沒支援吃碰槓）`;
    }
  } catch (e) {
    handView.textContent = '';
    result.textContent = e instanceof Error ? e.message : String(e);
  }
}

function deal(seed: number): void {
  const hand = shuffle(createWall(), seededRandom(seed))
    .filter((t) => t.type === 'suit')
    .slice(0, 16)
    .map((t) => t.kind)
    .sort((a, b) => a - b);
  const waits = waitingTiles(toCounts(hand));
  app!.querySelector('#deal')!.innerHTML =
    `${tilesHtml(hand)}<br />${waits.length > 0 ? `聽：${tilesHtml(waits)}` : '沒有聽牌'}`;
}

input.addEventListener('input', check);
app.querySelector('#redeal')!.addEventListener('click', () => deal(Date.now()));
check();
deal(Date.now());
