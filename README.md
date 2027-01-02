# DeckJSON

<img src="docs/images/new-year-2027.png" alt="Happy New Year 2027. May the good things line up for you this year." width="220" align="right">

Open and edit `.deck` slide files inside Obsidian, show their slides in your notes, and export them
as PowerPoint files. Everything runs on your computer; the plugin makes no network requests.

A `.deck` file is a slide deck stored as JSON (inside a small zip container, so pictures are kept
once and the file stays compact). The editor is a full slide editor, not a viewer: text boxes,
shapes, tables, pictures, charts, equations and video placeholders, with a layer panel, a master
slide, templates, snapshots and undo.

中文說明在本文後半（[繁體中文](#繁體中文)）。

![A deck open in the slide editor](docs/images/editor.png)

## What it does

### Make a new deck

Right-click a folder in the file explorer and choose **New deck**, or run the command **New deck**,
which puts it where Obsidian puts new notes. You get one blank slide with the settings you kept as the
default for new decks, already open. A name already taken gets a number.

### Open and edit `.deck` files

Click a `.deck` file in the file explorer and it opens in a tab with the slide editor. You can drag
the tab into its own window; the editor's keys follow it.
A deck has one tab only: opening it again goes to the tab it is already in.

- **Objects:** text boxes with rich text, shapes (including an editable path editor and a pen),
  tables (paste a table from Excel, PowerPoint, Word or a web page and it stays an editable table),
  pictures (with cropping), charts, equations (LaTeX), and video placeholders.
- **Layout:** drag, resize and rotate with snapping, align and distribute, group, layer panel,
  format painter, colour swatches, view zoom and grid.
- **Slides:** a slide sorter to see and reorder all slides at once (also several together, or a whole
  section), page panel with background, transitions (fade, push, wipe, morph), sections, a
  master slide you can edit, a template library, merging other decks, and a JSON panel for the
  current slide.
- **Help:** the editor has its own help panel (English or Chinese, following Obsidian's language)
  listing every control.

Keys (Mod is Cmd on macOS, Ctrl elsewhere), only while a deck tab is in front and the keyboard
belongs to it:

| Key | Action |
|---|---|
| Mod+S | Save the deck |
| Mod+Z, Mod+Shift+Z | Undo, redo |
| Delete, Backspace | Delete the selected objects |
| Mod+D | Duplicate the selected objects |
| Arrow keys, Shift+arrow keys | Move the selection by 1 px, by 10 px |
| Esc | Clear the selection or leave text editing; Enter finishes a crop |

The editor's toolbar starts with Undo, Redo and Save buttons that do the same as these keys.

In any other tab, and while an Obsidian dialog, menu or the command palette is open, Obsidian's own
keys behave exactly as they do without the plugin.

### Slide show

The **Slide show** button on the editor's toolbar, or the command **Start slide show**, shows the slides full
screen, starting with the current one. The arrow keys, Space or a click change the slide; Esc goes back to the
editor. Slides hidden in the slide show are skipped. Transitions play, with morph as a fade. Videos show only
their cover. A click on a link goes to its slide or opens its web, email or phone address; links to files and
to other programs are not opened, and a line on the screen says why.

### Slides in notes

`![[talk.deck]]` shows the first slide of the deck in a note, `![[talk.deck#page=3]]` the third.
`![[talk.deck|600]]` sets the width in pixels (`|600x400` sets both). Without a width the slide
shrinks to the width of the note and is never enlarged. Slides are drawn in Reading view and in Live
Preview, and drawn again when the deck file changes.

![A slide shown in a note](docs/images/note.png)

### Saving and working copies

Nothing is written until you save: **Mod+S** or the command **Save deck**. The tab title shows a
mark while there are unsaved changes. Saving checks what it wrote by reading the file back, and puts
the old file back if the write fails.

While you edit, an unsaved working copy is kept in the plugin's own folder
(`<vault>/.obsidian/plugins/deckjson/recovery/`) a couple of seconds after your last change. If
Obsidian or the computer stops before you saved, the next time you open the deck the plugin asks
whether to restore it. Closing a tab with unsaved changes asks first; if the file changed on disk
while you were editing, you are asked whether to keep your version or load the file.

### Export to PowerPoint

The download button at the top right of a deck tab, or the command **Export to PowerPoint**,
writes a `.pptx` of what the tab shows now (saved or not) into the vault. The file is never
overwritten: a name already taken gets a number. The notice says what could not be carried over
as it is (a chart that became a picture, an equation that became text, a local video that kept only
its cover).

**Charts.** Tick "Export as native chart" for a chart, and PowerPoint gets a real chart whose numbers can be
edited there. That works for the kinds in the first row; every other chart is exported as a picture.

| In PowerPoint | Charts | Why |
|---|---|---|
| Editable chart | column, bar, line, area, pie, doughnut, scatter, bubble, radar | the kinds that the library that writes the file ([PptxGenJS](https://github.com/gitbrent/PptxGenJS)) can write |
| Picture, for now | stock, treemap, sunburst, box plot, funnel, waterfall, map and others | PowerPoint has them, the library cannot write them yet |
| Always a picture | Sankey, gauge, heatmap, network graph and others | PowerPoint has no such chart |

A few charts of the first row are pictures too, such as one that mixes two kinds, or a radar chart whose items have
different maximum values.

It works in one direction: the plugin cannot open or import `.pptx` files.

### Settings

Settings → DeckJSON:

- **Export location:** same as new attachments (default), same folder as the deck, or a folder you
  name. The folder is created when needed.
- The editor's grid and "set as default for new decks" are stored by the editor's own panels and
  are kept in the plugin's `data.json`.

The interface follows Obsidian's language: Chinese for any `zh` language, English otherwise.

## Safety

A `.deck` file from someone else is treated as data, never as code:

- Nothing in a deck is run. Text is drawn as text; embedded HTML and chart options are cleaned
  before they reach the page.
- **Links** in slides are kept as written, the way PowerPoint keeps them (web addresses, `mailto`,
  `tel`, jumps to another slide, paths to files, any other protocol), with one exception: addresses
  starting with `javascript:`, `vbscript:` or `data:` are removed when a deck is opened or pasted,
  refused in the link field, and so they are also missing from an exported file. The plugin
  opens a link only when you click it in the slide show, and then only a web, email or phone address.
- Pictures, chart images and map definitions in a deck are never loaded from the network.
- A deck that unpacks to more than 64 MiB of JSON or 256 MiB in total is refused.

## Disclosures

- **Network use:** none. The plugin does not contact any server and has no telemetry, accounts,
  payment or ads. A link on a slide is never fetched by the plugin; clicking a web link
  in the slide show opens it in your browser.
- **Files outside the vault:** only the ones you choose. Commands such as inserting a picture or
  importing a map open the system's file window, and the plugin reads that one file. It never
  looks at other places.
- **Files it writes:** `.deck` files you make or save, `.pptx` and snapshot files you export (inside the
  vault, in the folder set above), and its own `data.json` and `recovery/` folder in
  `<vault>/.obsidian/plugins/deckjson/`.

## Known limits

- **Tested on macOS with Obsidian 1.13.7 only.** Windows, Linux, mobile and older Obsidian versions
  (the plugin installs from 1.8.7 on) have not been tried. The plugin does not use Node.js or Electron
  APIs, so it is not marked desktop-only. Reports from other systems are welcome.
- **Embeds use an undocumented part of Obsidian** (`app.embedRegistry`, which Obsidian itself uses
  for PDF embeds). If a future Obsidian version changes it, slides stop showing in notes; opening and
  editing decks is not affected. Dragging a picture from Obsidian's file list onto a slide uses another
  one (`app.dragManager`); without it that drag does nothing, and the other ways to insert a picture work.
- **Only one plugin can handle `.deck` files.** If another enabled plugin handles them too,
  DeckJSON takes the extension over when it loads and says so once; it gives it back when you
  disable DeckJSON.
- **No PowerPoint import:** `.pptx` files can be written but not opened or imported. A table copied in
  PowerPoint can be pasted, and stays an editable table.
- **PowerPoint export:** a chart that cannot be an editable one (see the table above) is exported as a
  picture, an equation that PowerPoint cannot take becomes text, and a local video keeps only its cover frame
  (the slide list in the export notice tells you which). Morph transitions need PowerPoint 2019 or
  newer and fall back to a fade in older versions. The exported file has not been played in
  PowerPoint for every feature; the parts of an exported file are compared one by one with those
  the web version of DeckJSON writes.
- **Known differences in PowerPoint:** the opacity of an object fades its text too in the editor, but
  only its fill and outline in PowerPoint; a shadow with a blur of 0 has a sharp edge in the editor and
  a soft one in PowerPoint.
- **Links:** a link is exported as typed, so one that points at a file only works on a computer
  where that file exists, and one that points at a file on another computer (`\\server\share`) or at
  a custom protocol is handed to the system when it is clicked in PowerPoint. The plugin reminds you
  about these (and about links it removed as scripts): a bar under the canvas counts them when a deck
  is opened and lets you list and remove them, the link field of the panel is marked, and a paste and
  an export say how many there are. A path on your own computer written without a protocol is not
  mentioned; a local file written as `file:` is.

## Install

Once the plugin is in the community directory: Settings → Community plugins → Browse → DeckJSON.

By hand: download `main.js`, `manifest.json` and `styles.css` from the latest release into
`<vault>/.obsidian/plugins/deckjson/` and enable the plugin. Minimum Obsidian version: 1.8.7.

## Build

```bash
npm install
npm run check      # lint, type check, unit tests, build
OBSIDIAN_VAULT=/path/to/a/test/vault npm run build
```

The build writes `main.js`, `manifest.json` and `styles.css` into
`<vault>/.obsidian/plugins/deckjson/` (or into `dist/` when `OBSIDIAN_VAULT` is not set). Use a
disposable vault. Releases are built by GitHub Actions from a tag, and building the same commit again
gives the same files. `npm version x.y.z` carries the version into `manifest.json` and `versions.json`.

## Third-party software

The bundled `main.js` includes these packages. Their copyright notices and licenses, and those of the
code inside them, are in [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt) and at the end of `main.js`.
The outlines of the preset shapes come from Apache POI (Apache-2.0), which has them from the ECMA-376
standard. The colours on the palette's Open Color page come from
[Open Color](https://github.com/yeun/open-color) (MIT).

| Package | Version | License | Used for |
|---|---|---|---|
| [Apache ECharts](https://echarts.apache.org) (with ZRender, BSD-3-Clause) | 5.5.1 | Apache-2.0 | Charts |
| [JSZip](https://stuk.github.io/jszip/) | 3.10.1 | MIT (dual-licensed MIT or GPL-3.0-or-later; used under MIT) | `.deck` and `.pptx` containers |
| [KaTeX](https://katex.org) | 0.18.9 | MIT; its fonts SIL OFL 1.1 | Equations |
| [PptxGenJS](https://gitbrent.github.io/PptxGenJS/) | 3.12.0 | MIT | PowerPoint export |

## Contributing

Bug reports, ideas and comments are welcome as [issues](https://github.com/cks850711/deckjson-plugin/issues).
If you send code, please say in the pull request that you offer it under the MIT license; otherwise
the author may write the change again instead of merging it. That way the author can still choose
the license of the project later.

## License

GPL-3.0-or-later. See [LICENSE](LICENSE).

---

# 繁體中文

在 Obsidian 裡打開、編輯 `.deck` 簡報檔，把投影片嵌進筆記，並匯出成 PowerPoint。全部在你的電腦上
執行，外掛不會連網。

## 功能

### 新增簡報

在檔案總管對資料夾按右鍵選「新增簡報」，或執行指令「新增簡報」（放在 Obsidian 放新筆記的地方）。會得到一頁
空白的簡報並直接打開，沿用你記住的新簡報預設；名稱重複就加號碼。

### 打開與編輯 `.deck`

在檔案總管點 `.deck` 檔，會在分頁裡以投影片編輯器打開。分頁可以拖成獨立視窗。
同一份簡報只會開一個分頁，再打開就跳到原本的分頁。

- **物件：** 文字框（含格式）、圖形（含可編輯路徑與鋼筆）、表格（從 Excel、PowerPoint、Word 或網頁
  貼上仍是可編輯的表格）、圖片（可裁切）、圖表、方程式（LaTeX）、影片佔位。
- **版面：** 吸附對齊的拖曳、縮放、旋轉，對齊與均分、群組、圖層面板、格式刷、色票、檢視縮放與格線。
- **頁面：** 光桌（一次看全部頁面並改順序，也能一起搬好幾頁或整章）、頁面面板（背景、轉場：淡出、推入、擦去、Morph）、章節、可編輯的母版、範本庫、合併其他簡報、
  本頁 JSON 面板。
- **說明：** 編輯器自帶說明面板，中英文各一套，依 Obsidian 的語言顯示。

按鍵（Mod 在 macOS 是 Cmd，其他是 Ctrl）只在簡報分頁在最前面、鍵盤屬於它時有效：Mod+S 存檔、
Mod+Z／Mod+Shift+Z 復原與重做、Delete 或 Backspace 刪除、Mod+D 複製、方向鍵移動 1 px（加 Shift 為
10 px）、Esc 取消選取或結束改字、Enter 結束裁切。其他分頁、或 Obsidian 的對話框、選單、指令面板開著時，
Obsidian 的按鍵照常。
編輯器工具列最左邊的復原、重做、存檔按鈕和這些按鍵做同一件事。

### 放映

按編輯器工具列的「放映」，或執行指令「放映」，從目前這一頁開始全螢幕放映。方向鍵、空白鍵或點一下換頁，Esc 回到
編輯器。設成不放映的頁會跳過；轉場會播放，Morph 用淡出代替；影片只顯示封面。點連結會跳到那一頁，或打開網頁、
電子郵件、電話的位址；連到檔案或其他程式的連結不會打開，畫面上會說明原因。

### 筆記裡的投影片

`![[talk.deck]]` 顯示第 1 頁，`![[talk.deck#page=3]]` 顯示第 3 頁，`![[talk.deck|600]]` 指定寬度
（`|600x400` 同時指定高度）。沒指定寬度時縮到筆記的寬度、不放大。閱讀模式與即時預覽都會畫，簡報檔變了
會重畫。

### 存檔與工作副本

按 Mod+S 或執行指令「儲存簡報」才會寫檔；有未存的改動時分頁標題有記號。存檔會把寫進去的檔案讀回比對，
寫失敗就把舊檔寫回去。

編輯時，最後一次改動後約 2 秒，外掛會把未存的內容存成工作副本，放在外掛自己的資料夾
（`<vault>/.obsidian/plugins/deckjson/recovery/`）。Obsidian 或電腦在你存檔前中斷，下次打開簡報時會問要
不要還原。關閉有未存改動的分頁會先問；編輯中檔案在磁碟上被改了，會問你要保留自己的版本還是載入檔案。

### 匯出成 PowerPoint

簡報分頁右上角的下載鈕，或指令「匯出為 PowerPoint」，會把分頁目前的內容（存了沒存都行）匯出成 `.pptx`
寫進 vault。不會覆蓋舊檔，名稱重複就加號碼。通知會列出沒辦法原樣帶過去的地方（圖表退成圖片、方程式變成
文字、本機影片只留封面）。

**圖表：** 勾選圖表的「匯出為原生圖表」，PowerPoint 裡就是真的圖表，可以改數字。下表第一列的種類才行，其他圖表
都匯出成圖片。

| 在 PowerPoint 裡 | 圖表 | 原因 |
|---|---|---|
| 可編輯的圖表 | 直條、橫條、折線、區域、圓餅、環圈、散布、泡泡、雷達 | 寫檔用的函式庫（[PptxGenJS](https://github.com/gitbrent/PptxGenJS)）只會寫這些 |
| 目前是圖片 | 股票圖、矩形樹狀圖、放射環狀圖、盒鬚圖、漏斗圖、瀑布圖、地圖等 | PowerPoint 有，函式庫還不會寫 |
| 一律是圖片 | 桑基圖、儀表板、熱力圖、關係圖等 | PowerPoint 沒有對應的圖表 |

第一列的種類也有少數情形是圖片，例如一張圖混用兩種圖種，或雷達圖各項目的最大值不同。

只有匯出這個方向：外掛不能開啟或匯入 `.pptx`。

### 設定

設定 → DeckJSON：**匯出位置**（與新附件相同〔預設〕、與簡報同資料夾、或指定的資料夾，不存在時自動建立）。
編輯器的格線與「設為新簡報預設」由編輯器自己的面板管，存在外掛的 `data.json`。介面語言跟隨 Obsidian：
中文語系顯示中文，其他顯示英文。

## 安全

別人給你的 `.deck` 一律當資料，不當程式：

- 簡報裡的內容不會被執行；文字當文字畫，內嵌的 HTML 與圖表選項會先清理。
- **超連結**照 PowerPoint 的做法原樣保留（網址、`mailto`、`tel`、跳頁、檔案路徑、其他協定），只有一種例外：
  以 `javascript:`、`vbscript:`、`data:` 開頭的位址會在打開或貼上時移除、在連結欄打入時被拒絕，所以匯出的
  檔案裡也不會有。外掛只有在放映時你點了連結才會打開它，而且只限網頁、電子郵件、電話。
- 簡報裡的圖片、圖表圖片與地圖定義不會從網路載入。
- 解壓後 `deck.json` 超過 64 MiB、或整份超過 256 MiB 的簡報會被拒絕。

## 揭露

- **網路：** 完全不連網，沒有遙測、帳號、付費或廣告。投影片上的連結外掛不會自己去抓；放映時點網頁連結，會用你的瀏覽器打開。
- **vault 以外的檔案：** 只有你自己選的。插入圖片、匯入地圖等會開系統的選檔視窗，外掛只讀那一個檔，不會
  去看其他地方。
- **會寫的檔：** 你新增或存檔的 `.deck`、匯出的 `.pptx` 與快照（在 vault 內、上面設定的資料夾），以及外掛資料夾
  `<vault>/.obsidian/plugins/deckjson/` 裡自己的 `data.json` 與 `recovery/`。

## 已知限制

- **只在 macOS 與 Obsidian 1.13.7 測試過。** Windows、Linux、手機與較舊的 Obsidian（1.8.7 起可以安裝）都還沒
  試過。外掛沒有用 Node.js 或 Electron 的功能，所以沒有標成僅限桌面。歡迎回報在其他系統上的情況。
- **筆記嵌入用到 Obsidian 沒有公開的部分**（`app.embedRegistry`，Obsidian 自己用它做 PDF 嵌入）。日後
  Obsidian 改了，筆記裡的投影片會不顯示；打開與編輯簡報不受影響。
- **同一種副檔名只能有一個外掛處理。** 如果另一個已啟用的外掛也處理 `.deck`，DeckJSON 載入時會接手並通知
  一次；停用 DeckJSON 時會還回去。
- **不能匯入 PowerPoint：** 只能匯出 `.pptx`，不能開啟或匯入。從 PowerPoint 複製的表格可以貼上，仍是可編輯的
  表格。
- **PowerPoint 匯出：** 不能做成可編輯圖表的（見上面的表）匯出成圖片、PowerPoint 吃不下的方程式變成文字、本機影片只留
  封面。Morph 轉場要 PowerPoint 2019 以後，舊版退成淡出。不是每個功能都在真的 PowerPoint 裡放映過；匯出檔的
  各個部件有和 DeckJSON 網頁版寫出的逐一比對。
- **在 PowerPoint 裡看起來不同的地方：** 物件設了透明度時，編輯畫面連裡面的字一起變淡，PowerPoint 只有填色與
  框線變淡；陰影的模糊設 0 時，編輯畫面是銳利的邊，PowerPoint 是柔邊。
- **超連結：** 連結原樣匯出，所以指向檔案的連結只在有那個檔案的電腦上有用，指向別台電腦的檔案
  （`\\伺服器\共用`）或自訂協定的連結，在 PowerPoint 裡點下去會交給系統處理。外掛會提醒這些（以及被當成
  腳本移除的連結）：打開簡報時畫布下方的提示列會寫出各有幾個，可以查看、逐個移除或全部移除；選到帶這類連結的
  物件時連結欄旁有標記；貼上與匯出完成的通知也會寫出數量。不帶協定的本機路徑不提醒，用 `file:` 寫的本機
  檔案會提醒。

## 安裝

上架社群外掛目錄後：設定 → 社群外掛 → 瀏覽 → DeckJSON。手動安裝：從最新的 release 下載 `main.js`、
`manifest.json`、`styles.css`，放進 `<vault>/.obsidian/plugins/deckjson/` 並啟用。最低 Obsidian 版本 1.8.7。

## 參與

歡迎到 [issues](https://github.com/cks850711/deckjson-plugin/issues) 回報問題、提想法或留下評語。如果要送程式碼，
請在 pull request 註明以 MIT 授權提供；沒有註明的話，作者可能會自己重寫，不直接合併。這樣日後才能
調整整個專案的授權。

## 授權

GPL-3.0-or-later，見 [LICENSE](LICENSE)。內含的第三方套件見上面的 Third-party software，授權全文在
[THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt) 與 `main.js` 的結尾。
