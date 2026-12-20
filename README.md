# mahjong simulator

台灣 16 張麻將。可以單人對 AI 打，也可以當聽牌、算台的練習工具。

- 人數：單人（對 AI）
- 畫面：2D 網頁
- 技術：TypeScript
- 發行：itch.io 網頁版 + portfolio 內嵌

## Demo 範圍

- [ ] `mahjong-core`：純 TS 規則引擎（牌組、胡牌判定、台數計算），附完整單元測試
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
