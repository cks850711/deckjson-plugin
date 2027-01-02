Draft of the next version.

**New**

- Slide show: press “Slide show” on the toolbar, or choose “Start slide show” in the command palette, to show the slides full screen, starting with the current one. Change slides with the arrow keys, Space or a click; Esc goes back to the editor on the slide you were at. Slides hidden in the slide show are skipped, transitions play (Morph as a fade) and links can be clicked. A link the slide show doesn't open, such as a file or another program, says why at the bottom of the screen, and a resting cursor is hidden after about 3 seconds. In this version videos only show their cover.
- “Edit chart” can make radar charts: the first column of the Data tab holds the items, the other columns the series. Set one maximum for all items or one for each, and the line, fill, opacity and points of each series. A radar chart whose items share one maximum can be exported as an editable PowerPoint chart, with every item in the same direction as on the slide; otherwise it is exported as a picture, and the right panel says why.
- “Edit chart” can make bubble charts: each series has an X, a Y and a size column in the Data tab, and the area of a circle is in proportion to its size. Set how large the largest bubble is, and the color, opacity and border of each series. An axis without a minimum or maximum of its own leaves enough room for whole circles. An editable PowerPoint chart has the same circles at the same places, and the sizes can be changed there; PowerPoint cuts off a circle that reaches out of the plot area, and the right panel says when that happens.
- The bar under the canvas names every note in a few words, not only the first one. Point at one to read all of it, or click it to go to the spot or open the details.
- Drag a PNG or JPEG from Obsidian's file list onto a slide. It goes where you let go, as when you drag it from Finder.
- Click a slide in the slide list, then press the up or down arrow to go to the previous or next slide; the list scrolls along. After a click on the slide the arrows move the selected element, as before.
- “Slide sorter”, under the slide list, shows all slides at once as larger thumbnails. Drag a slide to change the order; double-click one or press Enter to open it, press Esc to go back. To move several slides together, select them with Cmd/Ctrl+click or Shift+click and drag one of them. Drag a section's bar to move the whole section, or click it to select its slides. Right-click a slide to hide it in the slide show or show it again (all selected slides at once), or to start a new section there and type its name; right-click a section's bar to rename, hide or remove the section.
- In the shape editor, points can be dragged out of the dashed frame, for example to pull one tip of a star higher. When you press OK the shape grows to fit, and the points you didn't drag stay where they are on the slide.
- With several elements selected, the right panel can set the opacity of all of them at once, and has “Duplicate” and “Delete” buttons. A duplicated group is now a new group of its own, also with Cmd/Ctrl+D; before, the copies joined the original group.
- “Edit chart” can make scatter charts. Type or paste the points in the Data tab: X in the first column and one column of Y for each series, or an X and a Y column for each series when their X values differ. Set the shape, size and color of the points, join them with straight or smoothed lines, and set the range of both axes. An editable PowerPoint chart shows the same shapes, sizes, colors and lines as the slide.

**Improved**

- When a chart would lose something by changing its type, “Edit chart” now asks first and lists what goes: extra columns of the points, data in a `dataset`, a second axis, and the title, range, logarithmic scale, tick interval or direction of an axis. Before, only a pie chart with several series asked. Numbers written as pairs of a category and a value now stay with their category, and a chart with two value axes can still be drawn afterwards.
- The help panel is easier to read: names such as vault, JSON and ECharts are explained where they first appear, and it no longer says the shape editor can be dragged out of the way.
- In the Edit chart window every label stays on one line with its box, colour and unit, however narrow the tab is, and the boxes line up in columns.
- Drag a slide to the top or bottom edge of the slide list and the list scrolls by itself, so the slide can go to a place that was out of sight.
- In a deck with many charts the slide list is ready at once: thumbnails no longer play each chart's opening animation one after the other, also after a slide is moved. They are sharper and take much less memory.
- A later version will keep the videos themselves in the deck. When you open such a deck in this version, change it and save it, the videos stay in it. When a video cannot be read at that moment, the deck is saved all the same and you are told which one is missing; its backup stays, and a later save puts it in.

**Fixed**

- Editable PowerPoint charts with a reversed axis now match the slide: the direction of both axes, the side the labels stand on, the axis names, and the order of bars that stand side by side.
- Series and pie slices without a color of their own now have the same color in an editable PowerPoint chart as on the slide, also after a series with its own color, from the ninth one on, for series with the same name, and in charts with a palette of their own.
- The title of an editable PowerPoint chart stands at the left or right when the option says so. A title without a position stands at the left, as on the slide. Before, it was always centered, so a deck exported again can look different there.
- Colors written with a name (`red`), as `rgb()` or `hsl()`, or with eight digits that end in `ff` keep their color in an editable PowerPoint chart. Before, they turned into a default color. See-through colors and the opacity of bars, slices, lines and points are kept too. Gradients are still not kept, and the right panel says so.
- Dashed and dotted lines of a line chart stay dashed and dotted in an editable PowerPoint chart.
- “Edit chart” opens scatter charts whose option gives the axes no type, as charts written by hand or by an AI often do.
- A file dragged from Obsidian's file list onto text being edited no longer puts its `obsidian://` address into the text. A picture is inserted, and what you typed is kept.
- While you edit text, a picture dragged from Finder, or from the file list to a deck in its own window, can be dropped beside the text box. It goes in, and what you typed is kept. Before, nothing happened.
- Right after you drag the opacity, scale or yellow-handle slider in the right panel, Cmd/Ctrl+Z undoes it. Before, you had to click somewhere else first.
- A file that looks like a video but only says where on the web to find one (an HLS playlist named `.mp4`, or a QuickTime reference movie) is no longer opened when you insert it or re-grab its cover, so no other website is contacted. It gets a drawn cover, like any video that can't be decoded.

---

下一版的草稿。

**新功能**

- 放映：按工具列的「放映」，或在指令面板執行「放映」，從目前這一頁開始全螢幕放映。用方向鍵、空白鍵或點一下換頁，按 Esc 回到編輯器，停在剛才那一頁。設成不放映的頁會跳過，轉場會播放（Morph 用淡出代替），連結可以點。檔案、其他程式這類放映時不打開的連結，畫面下方會說明原因；滑鼠停著約 3 秒，游標會藏起來。這一版的影片只顯示封面。
- 「編輯圖表」可以做雷達圖：「資料」分頁的第一欄是項目，其他欄是各系列。最大值可以全部項目共用，也可以各自設定；每個系列可以改線、填色、不透明度和資料點。全部項目共用同一個最大值時，可以匯出成可編輯的 PowerPoint 圖表，每個項目的方向和投影片上一樣；不能的時候匯出成圖片，右欄會說明原因。
- 「編輯圖表」可以做泡泡圖：在「資料」分頁，每個系列各有 X、Y、大小三欄，圓的面積照大小的比例。可以設最大那顆泡泡有多大，以及各系列的顏色、不透明度、邊框。沒有設最小、最大的軸會自動留空間，讓整顆圓放得下。匯出成可編輯的 PowerPoint 圖表後，圓的位置和大小與投影片相同，在 PowerPoint 裡也能改大小；超出繪圖區的圓在 PowerPoint 會被切掉，有這種情形時右欄會提醒。
- 畫布下方那一行用短句列出每一則提醒，不再只露出第一則。滑鼠停上去看全文，按一下就跳到那一處或展開說明。
- 可以從 Obsidian 的檔案列表把 PNG、JPEG 圖片拖進投影片，放在放開的位置，和從 Finder 拖一樣。
- 點了縮圖後按上下鍵，換到上一頁、下一頁，清單跟著捲動。點了投影片後，上下鍵仍是移動選取的元素。
- 縮圖欄下方的「光桌」把全部頁面用大縮圖攤開。拖曳就能改順序，雙擊或按 Enter 打開那一頁，按 Esc 離開。要一次搬好幾頁，按住 Cmd/Ctrl 或 Shift 點選，再拖其中一頁。拖章節列可以把整章搬到別的章節前後，點一下章節列會選取整章的頁。在頁面上按右鍵，可以設成不放映或恢復（選了多頁時一次套用到全部），或從這頁開始新章節並直接打名稱；在章節列上按右鍵，可以重新命名、整章不放映或取消章節。
- 在圖形編輯器裡，點可以拖到虛線框外面，例如把星星的一角拉高。按「確定」後形狀跟著變大，沒拖的點在投影片上的位置不變。
- 選多個元素時，右欄可以一次調整全部的不透明度，也有「複製一份」和「刪除」按鈕。複製群組會得到另一個新群組，按 Cmd/Ctrl+D 也一樣；以前複製品會混進原本的群組。
- 「編輯圖表」可以做散布圖。在「資料」分頁輸入或貼上各點：第一欄是 X，其他欄是各系列的 Y；各系列的 X 不同時，每個系列各有 X、Y 兩欄。可以改點的形狀、大小、顏色，用直線或平滑線連起來，也可以設兩條軸的範圍。匯出成可編輯的 PowerPoint 圖表後，形狀、大小、顏色和連線都和投影片一樣。

**改進**

- 換圖種會弄丟東西時，「編輯圖表」會先問，並列出哪些會不見：點上多出來的欄位、放在 `dataset` 的資料、第二條座標軸，以及座標軸的名稱、最小值和最大值、對數刻度、刻度間隔、反轉。以前只有多個系列換成圓餅圖會問。寫成「類別、數值」一對一對的資料，數字會留在原本的類別；有兩條數值軸的圖換圖種後也畫得出來。
- 說明面板更好懂：vault、JSON、ECharts 等名稱在第一次出現時有一句解釋；拿掉「圖形編輯器可以拖走」這句與實際不符的話。
- 「編輯圖表」視窗裡，標籤和它的輸入框、顏色格、單位一定在同一行，分頁再窄也不會拆開；各欄上下對齊。
- 在縮圖欄把頁面拖到上下邊緣，清單會自動捲動，可以放到原本看不到的位置。
- 圖表很多的簡報，縮圖欄馬上就畫好，搬動頁面之後也是：縮圖不再一張一張等圖表動畫播完。縮圖上的圖表也更清楚，佔的記憶體少很多。
- 之後的版本會把影片本身存進簡報。用這一版打開那樣的簡報，改過再存檔，影片會留著。影片一時讀不出來時，簡報照樣存檔，並告訴你少了哪幾支；影片的備份會留著，之後再存一次就補進去。

**修正**

- 可編輯的 PowerPoint 圖表設了反向的座標軸時，匯出後和投影片一致：兩條軸的方向、文字在哪一側、軸的名稱，以及並排長條的順序。
- 沒有自己設顏色的系列與扇形，在可編輯的 PowerPoint 圖表裡和投影片同色：前面有自訂顏色的系列、第 9 個以後、同名的系列，以及圖表有自己的配色時都是。
- 圖表標題設成靠左、靠右時，可編輯的 PowerPoint 圖表也在同一側；沒有設位置的標題靠左，和投影片一樣。以前一律置中，所以舊簡報重新匯出後，標題的位置可能不同。
- 用名稱（`red`）、`rgb()`、`hsl()`，或最後兩位是 `ff` 的 8 位數寫的顏色，匯出成可編輯的 PowerPoint 圖表後顏色不變；以前會變成預設色。半透明的顏色，以及長條、扇形、線和點的不透明度也會保留。漸層仍帶不過去，右欄會提醒。
- 折線圖的虛線與點線，在可編輯的 PowerPoint 圖表裡仍是虛線與點線。
- 座標軸沒有寫種類的散布圖，也能用「編輯圖表」修改。手寫或 AI 寫的圖表常是這樣。
- 從 Obsidian 的檔案列表把檔案拖到正在編輯的文字上，文字裡不會再多出 `obsidian://` 網址。圖片會照常插入，打到一半的字會留著。
- 改字時從 Finder 拖圖片過來，或從檔案列表拖到獨立視窗，放在文字框外面也會插入，打到一半的字會留著。以前放了沒有反應。
- 在右欄拖完不透明、縮放或黃點的滑桿，馬上按 Cmd/Ctrl+Z 就能復原，不必先點別的地方。
- 看起來是影片、裡面其實只寫著影片在哪個網址的檔（例如副檔名寫成 `.mp4` 的 HLS 清單、QuickTime 的參照影片），插入或重抓封面時不再被打開，所以不會連到別的網站。它和解不開的影片一樣，用畫出來的封面。
