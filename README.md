# mahjong simulator

台灣 16 張麻將。可以單人對 AI 打，也可以當聽牌、算台的練習工具。

- 人數：單人（對 AI）
- 畫面：2D 網頁
- 技術：TypeScript
- 發行：itch.io 網頁版 + portfolio 內嵌

## Demo 範圍

- [x] `mahjong-core` 牌組：144 張牌、可重現洗牌
- [x] `mahjong-core` 胡牌判定與聽牌（5 面子 + 1 眼，支援已亮出的吃碰槓數量）
- [ ] `mahjong-core` 特殊胡牌型（嚦咕嚦咕、八仙過海等）：**等台數表決定要支援哪些**
- [ ] `mahjong-core` 台數計算：**等台數表**
- [ ] 對 AI 打一將
- [ ] 練習模式：聽牌練習、算台練習

## 之後

- [ ] 連線和朋友打（接 `game_backend_kit` 的 realtime-gateway）

## 架構原則

規則引擎和畫面分開。AI、練習工具、之後的連線 server 都共用同一份 `mahjong-core`。

## 開發

需要 [mise](https://mise.jdx.dev)（會自動使用 `mise.toml` 指定的 Node 版本）。

```sh
npm install
npm run dev     # 開發伺服器
npm test        # src/core 的單元測試
npm run build   # 型別檢查 + 產出 dist/
```

| 路徑 | 內容 |
|---|---|
| `src/core/tiles.ts` | 牌組：144 張牌、可重現的洗牌（seed） |
| `src/core/hand.ts` | 胡牌判定、所有拆法（算台用）、聽牌 |
| `src/core/notation.ts` | mpsz 記牌法，例如 `123m 456p 11z`。字牌順序：1z 東 2z 南 3z 西 4z 北 5z 中 6z 發 7z 白（和日麻的 5z 白、7z 中相反） |

`hand.test.ts` 除了固定牌例，還用固定 seed 產生 2000 手必胡的牌，檢查每一種拆法都拼得回原本的牌，以及拿掉任一張後一定聽那張。
