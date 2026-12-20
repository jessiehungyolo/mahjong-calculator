import { createWall, seededRandom, shuffle, tileLabel } from './core/tiles.ts';

// 骨架畫面：洗一副牌，發 16 張給玩家看。之後換成正式的牌桌 UI。
const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('#app not found');

function deal(seed: number): void {
  const wall = shuffle(createWall(), seededRandom(seed));
  const hand = wall.slice(0, 16).map(tileLabel);
  app!.innerHTML = `
    <h1>Mahjong Simulator</h1>
    <p>seed ${seed}</p>
    <p class="hand">${hand.map((t) => `<span class="tile">${t}</span>`).join('')}</p>
    <button type="button">重新發牌</button>
  `;
  app!.querySelector('button')?.addEventListener('click', () => deal(Date.now()));
}

deal(Date.now());
