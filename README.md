# 籃球總經理模擬（nba-gm-sim）

手機優先的籃球總經理模擬 PWA。你不操作比賽，而是調整球員屬性、傾向與潛力，觀察戰績如何變化。

**這個 repo 和網站都不含任何球員資料。** 第一次開啟時由你匯入自己的 `players.csv`，資料只存在你裝置的瀏覽器（IndexedDB）裡。`data/` 與所有 `*.csv` 都在 `.gitignore` 中，部署流程也會檢查網站內容不含 CSV。

## 第一階段功能

- 匯入 `players.csv` 並驗證：缺欄位、空白、非整數、超出 0–99 都會列出來，不會自動補值或改值
- 球隊與球員瀏覽；球員編輯器（分類摺疊、步進按鈕與滑桿，單手可操作）
- 修改另外存一層，原始名單不動；可還原單一球員或全部
- 改能力值後 overall 重算：`CSV 原值 + (修改後 36 項平均 − 原始 36 項平均)`
- 自動輪替（依位置與 overall），可手動調整順序
- 賽季模擬在 Web Worker 中執行：82 場例行賽、附加賽、季後賽（七戰四勝，2-2-1-1-1）
- 模擬一天、一週、到例行賽結束、到賽季結束
- 戰績、季後賽對戰表、個人數據排行
- 存檔匯出 / 匯入（完整存檔，或只匯出修改）
- PWA：可加到主畫面、離線使用

## 開發

```bash
npm install
npm run dev        # 本機開發
npm test           # 單元測試（只用測試內產生的假資料）
npm run build      # 產生 dist/
```

### 用自己的名單校準引擎（只在本機）

把 CSV 放在 `data/players.csv`（不會進 git），然後：

```bash
npx vitest run scripts/calibrate.test.ts --silent=false
```

會印出每季的聯盟平均（得分、命中率、三分、失誤、主場勝率等）。

## 架構

- `src/engine/`：模擬引擎，純 TypeScript，不碰 DOM，可在 Worker 或 Node 執行
  - `csv.ts` 匯入驗證、`ratings.ts` 組合能力與 overall 重算、`rotation.ts` 輪替
  - `game.ts` 逐回合比賽模擬（常數集中在 `TUNING`）、`schedule.ts` 賽程、`season.ts` 賽季流程
- `src/worker.ts`：在 Web Worker 執行模擬
- `src/store/`：IndexedDB 與存檔格式
- `src/ui/`：Preact 介面（繁體中文）

## 部署

推到 `main` 後，GitHub Actions 會測試、建置並部署到 GitHub Pages。第一次需要在 repo 的 Settings → Pages 把 Source 設為「GitHub Actions」。
