# Find Your Life：給 Claude 的專案說明

## 使用者偏好
- 用**繁體中文**回覆。
- 匯出主要是貼到 **Samsung Notes**，所以用純文字，不要用 Markdown。
- 大功能先討論、對齊樣式之後再實作。小修改可以直接做。
- **不要直接在 `main` 上操作**：修改、commit 都在 `feat` 分支。
- 使用者說「Commit 並推送」才 commit 和 push，推到 `feat`。
- 使用者明確說要合併或上線時，才把 `feat` 合併到 `main`（推到 `main` 就會自動發佈到線上版）。
- 主要在三星手機上使用，所有畫面以手機為主（360px 寬）。

## 專案概要
- 純前端 PWA：`index.html`、`js/*.js`、`style.css`、`service-worker.js`、`manifest.json`，加上 `images/`、`fonts/` 和圖示。
- 沒有框架、沒有套件、沒有建置步驟。
- 線上版：https://yellow60708.github.io/Find-your-life/ ，由 GitHub Pages 從 `main` 自動發佈，push 後約 1 分鐘生效。
- 底部有 4 個分頁（`main.js` 的 `GROUPS`，按鈕是 `data-group`），裡面共 6 個畫面（`currentTab`，也是 `#pane-…` 的名字）：
  - 今日：`goals` → `renderToday`（習慣、待辦；完整版多短期目標）。內部 key 仍叫 `goals`。
  - 身體：`workout` → `renderWorkout`、`weight` → `renderWeight`
  - 心靈：`meditation` → `renderMeditation`、`journal` → `renderJournal`
  - 總覽：`data` → `renderData`（累計天數、月曆、備份、分享；完整版多打卡牆和統計）
  - 「身體」「心靈」用標題右邊的 `.seg` 切換；切換畫面一律用 `switchTab(畫面)`。
- **簡潔版／完整版**：`isFull()` 判斷，「總覽」右上角切換（`toggleView()`）。預設簡潔版。只影響顯示，不能影響紀錄。新功能先想清楚要不要出現在簡潔版。

## 程式結構（js/）
- ES5 寫法。各檔案用一般的 `<script>` 依序載入（順序寫在 `index.html`），**共用同一個全域範圍**，沒有 import／打包。
- 檔案與載入順序：
  1. `core.js`：小工具、toast、對話框、資料讀寫（一定要第一個）
  2. `export.js`：匯出純文字（`buildText`）
  3. `workout.js`：休息計時、訓練
  4. `weight.js`：體重
  5. `today.js`：今日（習慣、待辦）、目標
  6. `meditation.js`：冥想
  7. `journal.js`：日記
  8. `checkin.js`：打卡月曆、成長卡、打卡牆、彩帶
  9. `backup.js`：資料保護、安裝卡片、總覽頁（`renderData`）、備份還原
  10. `platform.js`：返回鍵、螢幕常亮、徽章、轉場、捷徑與分享進來、新版本（`WHATS_NEW`）、分頁同步
  11. `main.js`：分頁切換與啟動（一定要最後一個）
- 規則：
  - 函式只在被呼叫時才找名字，所以檔案之間可以互相呼叫；但**載入時就執行的程式（最外層的 `var x = f()`、`if`）只能用前面檔案的東西**。
  - 新增最外層的名字前先確認沒重複，也不要取 `name`、`status`、`open`、`close`、`top` 這類瀏覽器內建的全域名稱。
  - 判斷分頁名稱存不存在一律用 `isTab(t)`，不要用 `panes[t]`（`constructor` 這類物件內建名稱會被當成有效分頁，讓 App 變空白）。
  - `index.html` 有 CSP（`default-src 'self'`）：不能用行內 `<script>`、HTML 裡的 `style=""` 或 `onclick=""`、外部網址的檔案、`eval`。用 `h()` 設定 `style` 和事件沒問題。
  - 新增檔案要同時加進 `index.html` 和 `service-worker.js` 的 `APP_FILES`。
- 用 `h(tag, props, ...children)` 建立 DOM，`append()` 會略過 null。
- `svgEl()` 建立 SVG 元素，用在體重曲線和進度環。
- 確認、提示一律用 `confirmAsk()`／`notice()`／`sheet()`（`<dialog>`，回傳 Promise），不要再用 `confirm()`、`alert()`。
- 有「編輯畫面」的分頁，render 函式最後要呼叫 `syncLayer(tab, 是否開著, 關閉函式)`，手機返回鍵才會關閉它而不是跳出 App。
- 訓練編輯畫面開著時會用 Wake Lock 讓螢幕常亮（`syncWakeLock()`）。
- 按 Enter 送出一律用 `onEnter(input, fn)`，它會略過中文輸入法選字時的 Enter。
- `toast()` 只放短暫的確認訊息、不放按鈕；對話框開著時會等它關掉才顯示，並用 `ariaNotify()`（備案 `#sr-status`）唸給螢幕閱讀器。

## 資料（localStorage）
- **`fyl_data_v2`**：主要資料。**不要改這個 key**；要改格式就寫轉換程式。欄位有：
  - `workouts`、`goals`、`journal`
  - `weights[{date,kg}]`，每天一筆；`weightGoal`
  - `habits[{id,name,icon,color,days[0-6],createdAt}]`、`habitsInit`、`habitLog{date:[habitId]}`
  - `todos[{text,date,done,doneAt}]`
  - `activeDays[]`、`checkins{date:0|1|2}`
  - `meditations[{id,name}]`（順序就是第幾個）、`meditationLog[{medId,date,createdAt,ticked}]`（一筆 = 完成一次，`ticked` 表示這筆順便勾了習慣，刪掉時要一起取消）
  - `meditationHabit`：連動的習慣 id，`''` 不連動，`null` 還沒選（自動找名稱有「冥想」的習慣）
  - `view{mode:'simple'|'full', changed}`：簡潔版或完整版
- `save()` 會把今天記成有使用（點亮淺綠燈）；只改顯示或設定時用 `persist()`。
- **新增欄位時**，三個地方都要改：
  1. `normalize()` 要驗證新欄位並補預設值。
  2. `restoreBackup()` 要合併新欄位。
  3. `buildText()`（分享到筆記）視需要加入。
- **其他 key**：
  - `fyl_tab`：目前分頁
  - `fyl_rest_seconds`：組間休息秒數
  - `fyl_journal_draft`：日記草稿
  - `fyl_last_backup`：上次備份時間，超過 14 天會提醒
  - `fyl_seen_version`：看過哪一版的「新功能」說明
  - `fyl_wake_lock`：訓練時螢幕常亮，`'0'` 是關閉
  - `fyl_resume`（sessionStorage）：按「立即更新」重新載入後回到原本畫面
- 舊版資料（`simple_logs_*` 等）沒有轉換，不要動它。

## 打卡邏輯
- 燈號：0 = 沒打卡，1 = 淺綠，2 = 綠。手動點過的以手動為準（`checkins`）。
- **失敗**：起算日之後、今天之前，燈號是 0 的日子（`isFailed()`）。是算出來的，沒有另外存。
- **不能補打卡**：`toggleDay()` 只接受今天，過去的日子點了只會顯示內容。
  - 事後補寫（`createdAt` 不是當天）的訓練、日記、體重不會點亮過去的日子（`countsFor()`）；`NO_BACKFILL_FROM`（2026-12-22）以前就寫好的舊紀錄照舊。
  - 今天手動關燈後又記錄了新東西，`save()` 會清掉手動的 0，恢復自動判斷。只有手動打卡用 `save(true)`。
- 自動判斷：
  - 當天有記錄任何東西 → 1。
  - 有訓練，或排定的習慣全部完成 → 2。
- 起算日 `startDate()`：最早的一筆紀錄，但不早於 2026-01-01。打卡牆從起算的那個月開始畫。
- 成長卡：累計點亮 1／7／30／100 天，對應 `images/grow-1~4.webp`。

## 發佈新版本（每次改程式或圖片都要做）
1. `index.html` 裡所有的 `?v=N`（`style.css` 和每個 `js/*.js`），`N` 加 1。
2. `service-worker.js` 裡的 `CACHE_NAME = 'find-your-life-vN'` 和 `APP_FILES` 裡所有的 `?v=N`，改成同一個數字。（兩個檔案直接把 `?v=舊` 全部取代成 `?v=新`）
3. 新增的圖片要加進 `APP_FILES`。
4. 有新功能就在 `js/platform.js` 的 `WHATS_NEW` 加上這一版的說明（版本號是從 `core.js?v=N` 自動讀的）。

Service Worker 是**快取優先**：打開 App 直接用手機裡的檔案，不等網路。所以**改了任何檔案（包括圖片）都一定要換版本號**，不然使用者會一直停在舊版。`index.html` 和 `CACHE_NAME` 的版本不同時，新版會拒絕安裝。

Service Worker 不會自動接手：新版本裝好後畫面下方會出現「有新版本・立即更新」。

目前版本是 **v16**。

## 設計
- 使用者要的簡潔是「東西少、有質感」，**不是把字放大**。頁面標題 21px、重點數字 25px、內文 15px、輔助 12.5px。
- 變數都在 `style.css` 的 `:root`：米色底 `--bg`、白卡片 `--card`、柔和的綠 `--primary`；暖黃 `--today` 只用在「今天」。
- 每頁只有一個焦點和一個主要按鈕；同一件事不要重複顯示。
- 插畫和圖示都是使用者提供的，屬於同一套風格（鼠尾草綠、米色、手繪感）。去背後放在 `images/`。
- 底部分頁列用 inline SVG 線條圖示，不用 emoji。習慣的圖示可以用 emoji。
- 卡片是白底圓角，沒有外框、陰影、漸層。間距由 `.pane`／`.flow`／`.stack` 的 `gap` 決定，不要用 margin。
- 清單每一列都用 `.line`，小標題用 `label()`，依月份分組用 `monthGroups()` + `dayMark()`。紀錄列點了用 `sheet()` 選編輯或刪除。
- 標題和重點數字用明體 `--serif`。`fonts/title-serif.woff2` 是 Noto Serif TC 700 的子集（授權在 `fonts/OFL.txt`），只有分頁名稱、數字和幾個單位字；新增標題文字時要用 Google Fonts 的 `text=` 參數重新產生。
- 觸控目標至少 46px，輸入框字級 16px（避免手機自動放大）。

## 測試方式
- 在專案資料夾執行 `python -m http.server 8765`（`.claude/launch.json` 裡的 `static`）。電腦上沒有 Node。
- 在 360×780 檢查：
  - 有沒有水平捲動（`scrollWidth` 是否等於 360）。
  - console 有沒有錯誤。
- 測試前先把 `fyl_data_v2` 存進 sessionStorage，測完要還原。
- 測完把視窗設回 desktop。

## 現代網頁規範（v10 用 Modern Web Guidance 檢查過）
- 對話框：不要改 `html`／`body` 的 `overflow` 來鎖捲動，用 `dialog:modal` 和 `::backdrop` 的 `overscroll-behavior: contain`。
- 動畫：位移、縮放放在 `@media (prefers-reduced-motion: no-preference)` 裡；不要用全域的 `animation-duration: 0.01ms`。
- 進出最上層（dialog、popover）的動畫要一起轉場 `display` 和 `overlay`，`transition-behavior: allow-discrete` 要分開寫。
- 分頁轉場用 `startViewTransition({ update, types })` 配 `:active-view-transition-type()`。
- `content-visibility: auto` 只加在第一個畫面以外的卡片（`CV_FROM`）。
- 底部選單是 `nav`，目前頁面用 `aria-current="page"`，不要用 `aria-selected`。

## 已經做的平台功能（v9）
- 主畫面捷徑（`manifest.json` 的 `shortcuts`，網址 `?tab=…&do=start|log|write`）。
- 分享進 App（`share_target`，網址 `?share_title=…&share_text=…&share_url=…`），可存成日記、待辦或目標。
- 安裝卡片（`beforeinstallprompt`）、主畫面圖示徽章（今天剩幾個習慣）。
- 備份用分享選單送出檔案（不支援 `.json` 時改 `.txt`），還原前先顯示內容摘要。
- 同時開兩個分頁時，用 `storage` 事件同步資料。

## 討論過、還沒做的點子
- 個人紀錄 🏆 和動作進步曲線。
- 每週回顧卡片。
- 刻意不做：推播提醒、深色模式。
