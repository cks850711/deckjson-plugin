/* Help panel text, English, part 1 (K41). Same tabs and pictures, in the same order, as the other language. HTML in the
 * shapes the sanitizer allows; no backtick and no dollar-brace inside. */
export const HELP_EN_A = String.raw`      <h4 data-tab="Basics">What this is</h4>
      <p>A <b>slide editor</b> for designing decks together with an AI: a deck is a <code>.deck</code> file in your vault (the folder where Obsidian keeps your notes), and opening it from Obsidian's file list edits it in a tab. Place text, tables, images, shapes, videos and charts made with ECharts (an open-source chart library) on a canvas and export a <b>native PPTX</b>, with positions, sizes and formatting carried over faithfully. Fonts come from what is installed on your machine; no web fonts are downloaded.</p>
      <h4>Making a new deck</h4>
      <ul>
        <li>In Obsidian's file list, right-click a folder and choose <b>New deck</b>; or choose “New deck” in the command palette, which puts it where Obsidian puts new notes. You get one blank slide, already open. A name that is taken gets a number; nothing is overwritten.</li>
        <li>It starts with the size, reserved zones, fonts and language you kept with “Set as default for new decks” in the deck settings; without that, 16:9.</li>
        <li>Rename the file in the file list, like a note. The <b>title</b> inside the deck is set in deck settings under “File info”; snapshots are named after it.</li>
      </ul>
      <h4>What's on screen</h4>
      <div data-fig="ui-layout"></div>
      <ul>
        <li><b>Toolbar at the top</b>: undo, redo and save come first, doing what <kbd>Cmd/Ctrl+Z</kbd>, <kbd>Cmd/Ctrl+Shift+Z</kbd> and <kbd>Cmd/Ctrl+S</kbd> do, and are greyed when there is nothing to do; then insert (text, table, image, shape, chart, video), deck settings, layers, JSON (a text format that spells out what is in the deck), snapshot, slide show and help. Exporting is not on this toolbar, see “Export behavior” below.</li>
        <li><b>Slide list on the left</b>: slide thumbnails you can drag to reorder; near the top or bottom edge the list scrolls by itself. “New slide”, “Master” and “Slide sorter” are at the bottom. After you click a thumbnail, the up and down arrow keys go to the previous and next slide, and the frame of the current one takes the accent color; click the slide or a panel and those keys do what they did before.</li>
        <li><b>Slide sorter</b>: “Slide sorter” at the bottom left spreads all slides out as larger thumbnails. Click one to select it, drag it to change the order: it lands where the line is. The arrow keys go from slide to slide; double-click or <kbd>Enter</kbd> opens the slide, and <kbd>Esc</kbd> or “Back to slide” leaves. To move several slides at once, hold <kbd>Cmd/Ctrl</kbd> and click to add or remove a slide, hold <kbd>Shift</kbd> and click to select a range, or press <kbd>Cmd/Ctrl+A</kbd> for all. Selected slides have a check mark; drag one of them and they all move together, in the same order. To move a whole section, drag its bar: it goes above another section or to the end of the deck, and never splits another section. Click a bar to select the slides of its section. Click an empty place or press <kbd>Esc</kbd> to clear the selection. <b>Right-click</b> a slide to hide it in the slide show or show it again (with several selected, all of them), or to start a new section there: type its name in the bar, <kbd>Enter</kbd> keeps it and <kbd>Esc</kbd> goes back to the name from before. Right-click a section's bar to rename it, to hide the whole section, or to remove the section; its slides then join the section before. In the sorter you can select and move slides, use these menus, undo, redo and save; to paste, delete or insert, go back to the slide first.</li>
        <li><b>Canvas in the middle</b>: the slide itself. Things dragged past the edge stay there, semi-transparent; they don't disappear.</li>
        <li><b>Properties panel on the right</b>: its content follows <b>what you selected</b> — an element shows its settings; with nothing selected it shows the slide's properties.</li>
        <li><b>View bar under the canvas</b>: zoom, fit width / height, grid and snapping. This bar holds <b>view settings</b> and doesn't travel with the deck file. “Fit page” keeps the whole slide in view; “Fit width” fills the canvas from side to side, so you may have to scroll up and down; “Fit height” fills it from top to bottom. When there is something to tell you, a <b>“Notes” button with a number</b> appears at the left of this bar, with each note in a few words beside it: point at one to read all of it, click “possible splits” or “overflows” to go to the next spot, click “links” or “missing fonts” to open the details. Notes there is no room for are left out; click the “Notes” button to read all of them over the bottom of the canvas, click again to close them. The zoom slider has 100% in its middle, smaller to the left and larger to the right; a number can be typed too.</li>
      </ul>
      <h4>Slide show</h4>
      <ul>
        <li>Press <b>“Slide show”</b> on the toolbar, or choose “Start slide show” in the command palette, to show the slides full screen, starting with the current one. For a shortcut of your own, set one under Hotkeys in Obsidian's settings.</li>
        <li><b>Next slide</b>: <kbd>→</kbd>, <kbd>↓</kbd>, Space, <kbd>Page Down</kbd>, <kbd>Enter</kbd> or a click. <b>Previous slide</b>: <kbd>←</kbd>, <kbd>↑</kbd>, <kbd>Page Up</kbd>, <kbd>Backspace</kbd>. <kbd>Home</kbd> and <kbd>End</kbd> go to the first and last slide. <kbd>Esc</kbd> goes back to the editor, on the slide you were at.</li>
        <li>Slides hidden in the slide show are skipped; when you start on one, it is shown first.</li>
        <li>A slide's transition plays when you go forward to it, not when you go back. Morph (a PowerPoint transition that moves an object smoothly between two slides) <b>is replaced by a fade here</b>; to see the real one, export and present in PowerPoint. No transitions play when your computer is set to reduce motion.</li>
        <li>Click a text or object with a link to go to its slide or open its address (web, email or phone). Files and folders on your computer, addresses that need another program and slides the deck doesn't have are not opened in the slide show: a line at the bottom of the screen says why, and goes away after a few seconds.</li>
        <li>When the mouse rests for about 3 seconds the cursor is hidden; move it to bring it back.</li>
        <li>Videos only show their cover, they don't play; charts appear finished, without an opening animation.</li>
      </ul>
      <h4>Saving</h4>
      <ul>
        <li><b>Changes are not saved automatically.</b> They stay in the tab, and a <b>●</b> before the tab title means there are unsaved changes. Press <kbd>Cmd/Ctrl+S</kbd>, or choose “Save deck” in the command palette, to write them back to this <code>.deck</code> file; with no changes, nothing is written. If saving fails, a notice says why and your changes stay in the tab.</li>
        <li><b>Working copy</b>: about 2 seconds after your last change, the plugin keeps a copy of the unsaved changes in its own folder (<code>recovery</code>); your <code>.deck</code> file is not touched. The next time you open that deck, if the copy is still there, you are asked to <b>Restore</b> it or <b>Don't restore</b> (which deletes the copy); a restored deck is still marked unsaved, and only <kbd>Cmd/Ctrl+S</kbd> writes it into the file. A successful save clears the copy, unless a video could not be read and is not in the file: then the copy stays until a later save puts the video in.</li>
        <li><b>Closing a tab</b>: with unsaved changes, closing the tab (or opening another file in it) first asks whether to <b>Save</b>, <b>Don't save</b> or cancel; cancel leaves you where you were.</li>
        <li><b>The file changed elsewhere</b>: if another program changes the file while the tab has unsaved changes, you are asked whether to keep your version or load the disk version; and if the file turns out newer than what you opened when you save, you are asked before it is replaced.</li>
      </ul>
      <h4 data-tab="Editing">Selecting and moving</h4>
      <div data-fig="edit-select"></div>
      <ul>
        <li><b>One item</b>: just click it. Drag to move (it snaps magnetically near the slide's center lines and edges), resize with the eight handles on the corners and edge midpoints, nudge with the arrow keys (hold <kbd>Shift</kbd> for 10px steps), <kbd>Delete</kbd> removes it, <kbd>Cmd/Ctrl+D</kbd> duplicates it.</li>
        <li><b>Several items</b>: <kbd>Shift</kbd>- or <kbd>Cmd/Ctrl</kbd>-click to add and remove, or drag on empty space to <b>marquee-select</b> — everything the box touches gets selected.</li>
        <li>With several selected, dragging a <b>corner</b> scales the whole set proportionally, positions, sizes and text sizes included; dragging the body moves them together. The right panel takes a scale percentage directly and can align them too.</li>
        <li><b>Right-click</b> for a menu: Copy, Paste, Delete, Bring to front, Send to back. On an object that isn't selected it selects that object first; on one of several selected objects all of them stay selected. On blank space there is only Paste. <kbd>Esc</kbd> closes just the menu and keeps the selection. While you edit text, right-click gives you the system's own menu.</li>
        <li>Objects dragged off the slide don't disappear; they <b>stay there, semi-transparent</b>, ready to be dragged back. That area is just a parking lot: export writes them at their coordinates, so in PowerPoint they sit outside the slide too and the slide show doesn't display them. There is no warning about this.</li>
        <li>Every element except tables has a <b>faint dashed outline</b> showing the box's real size — especially useful for text boxes with no fill, where you otherwise can't tell how big they are.</li>
        <li>Undo and redo: <kbd>Cmd/Ctrl+Z</kbd> and <kbd>Cmd/Ctrl+Shift+Z</kbd>, 60 steps.</li>
      </ul>
      <details class="hAdv">
        <summary>Advanced: which axis proportional scaling follows</summary>
        <ul>
          <li>Proportional scaling has only one ratio, so when dragging a corner of a multi-selection, <b>the axis the pointer moved further along</b> wins.</li>
          <li>With a single selection, the scale slider in the right panel scales proportionally, keeping size, text size, column widths, row heights and line widths in step; decimals are fine.</li>
        </ul>
      </details>
      <h4>Aligning, distributing and snapping</h4>
      <div data-fig="edit-snap"></div>
      <ul>
        <li><b>Align and distribute</b>: with several selected, the right panel offers left / center / right and top / middle / bottom alignment, plus horizontal and vertical distribution — distributing needs three or more; the first and last stay put and the rest are spaced evenly.</li>
        <li><b>Grid</b>: toggled with the “Grid” button in the view bar under the canvas. Three levels make distances readable — dashed every cell, a thin solid line every 5 cells, a thick solid line every 10, origin at the slide's top left, 5mm spacing by default.</li>
        <li>Spacing, the thin and thick line intervals and the color (default <code>#ADB5BD</code>) are all set in <b>the small arrow on the right half of the grid button</b>. The switch and its settings live together, not in the right panel.</li>
        <li><b>Snap</b>: with “Snap” in the same bar turned on, <b>moving snaps only the left and top edges</b>; resizing with the white square handles snaps all four edges, and so do table column/row handles and line end points. Moving a group snaps the bounding box's top-left corner; positions inside the group don't change.</li>
        <li><b>Guides beat the grid</b>: snapping to the slide's center lines, edges and reserved zone borders is always on and takes priority over the grid.</li>
      </ul>
      <details class="hAdv">
        <summary>Advanced: why moving snaps only two edges, and when snapping is off</summary>
        <ul>
          <li>If all four edges snapped, elements whose width isn't a whole number of grid cells would get pulled back and forth between two sets of snap points, which feels sticky; so moving snaps only the left and top edges.</li>
          <li>The grid is dense enough to snap almost anywhere; without priority for guides you could never hit a center line again.</li>
          <li>Rotated elements and proportionally locked resizes don't snap — their edges aren't parallel to the grid, so snapping wouldn't line them up anyway.</li>
          <li>The grid lives only on the canvas: it isn't exported, isn't in snapshots and isn't written to the <code>.deck</code> file; its settings are kept in the plugin's own settings.</li>
        </ul>
      </details>
      <h4 data-tab="Groups &amp; layers">Soft groups</h4>
      <div data-fig="edit-group"></div>
      <ul>
        <li>Select several items and press “Group”. From then on, clicking any member <b>selects the whole group</b>, which moves and scales as one; <b>double-click to go inside</b> and edit a single member. To split it up, press “Ungroup” in the single- or multi-selection panel.</li>
        <li><b>A group has no coordinates of its own</b>; its members stay independent. So the X / Y / Width / Height in the right panel describe the <b>bounding box</b>: changing X / Y moves the whole group, changing width / height scales the group from the box's top-left corner, with an optional ratio lock and optional text scaling.</li>
        <li>On export, groups are flattened into separate elements — PowerPoint doesn't see a group, but positions and sizes are exactly the same.</li>
      </ul>
      <h4>Layers</h4>
      <div data-fig="edit-layers"></div>
      <ul>
        <li>The <b>Layers</b> panel on the right side of the toolbar (you can drag it around) lists every element on this slide, <b>top row = frontmost</b>. Drag rows to change the stacking order. To send something all the way to the front or back, right-click it on the canvas; that works for several elements and for groups too.</li>
        <li>The eye button shows / hides, the lock button locks. Locked elements can't be clicked or dragged on the canvas, but can still be selected from the panel — handy when something else covers them.</li>
        <li><b>Hidden elements are neither rendered nor exported.</b></li>
        <li>Clicking a row selects that element; if it belongs to a group, the whole group is selected.</li>
      </ul>
      <h4>Format painter, scaling and opacity</h4>
      <ul>
        <li><b>Format painter</b>: select the source element and arm <b>Copy style</b> (the brush icon) at the bottom of the right panel — the cursor turns into a copy cursor and a hint shows in the right panel — then click targets to give them the source's font, color, alignment, fill, border and opacity. <b>Content and size stay as they are.</b> You can apply it to many in a row; <kbd>Esc</kbd> cancels.</li>
        <li><b>Scale</b>: the right-panel slider goes from 0.1 to 2.0×, with detents at 0.5 / 0.8 / 1.0 / 1.2 / 1.5; “Incl. text” next to it is on by default. It springs back to 1.0 when released. “Lock ratio” and “Scale text” next to width and height are off by default and affect what typing numbers and dragging handles do.</li>
        <li><b>Opacity</b>: a 0–100% slider in the right panel, exported as PowerPoint's own transparency. Works for images, shape fills, borders and table fills. With several objects selected it sets them all; when they differ it says “Mixed” beside the slider, and dragging gives them all the same value.</li>
        <li>Images and shapes also have an <b>angle</b>, a one-click <b>90° clockwise</b>, and <b>horizontal / vertical flip</b>. After rotating, the selection box and handles rotate too, and resizing is converted for the angle, so dragging still behaves correctly.</li>
      </ul>
      <h4>How the right panel is organized</h4>
      <p class="hWhere">The right panel's tabs <b>change with what you selected</b>. If you can't find a setting, first check that you selected the right thing.</p>
      <div class="tblWrap"><table>
        <tr><th>Selection</th><th>Right-panel tabs</th></tr>
        <tr><td>Text box</td><td>Layout / <b>Text</b> / <b>Paragraph</b> / Effects</td></tr>
        <tr><td>Shape</td><td>Layout / <b>Shape</b> / <b>Paragraph</b> / Effects (a line has no Paragraph)</td></tr>
        <tr><td>Image</td><td>Layout / <b>Image</b> / Effects</td></tr>
        <tr><td>Chart, video</td><td>Layout / <b>Chart</b> or <b>Video</b> / Effects</td></tr>
        <tr><td>Table</td><td>Layout / <b>Table</b> / <b>Cells</b> (no Effects tab)</td></tr>
        <tr><td>Several items or a group</td><td>No tabs: position &amp; size (bounding box), layout, align &amp; distribute, group &amp; actions</td></tr>
        <tr><td>Nothing</td><td>Slide style, section, speaker notes, templates &amp; merge; with pictures it has two tabs, Slide and Tools (picture compression)</td></tr>
      </table></div>
      <ul>
        <li>The <b>Layout</b> tab always has three parts: position &amp; size, transform, arrange. Above X you can switch units between px / pt / cm; px is the default.</li>
        <li>The <b>Effects</b> tab holds hyperlinks and shadows (text boxes and videos have shadows only). Tables don't have it — empty tabs are removed rather than left as a shell with nothing inside.</li>
        <li>With one element selected, an <b>actions</b> row sits at the bottom of the right panel: format painter and slide JSON, plus “Ungroup” on a member of a group. It isn't part of any tab. <kbd>Cmd/Ctrl+D</kbd> duplicates and <kbd>Delete</kbd> removes; with several objects selected, “Duplicate” and “Delete” are also at the bottom of the right panel. A duplicated group is a new group of its own.</li>
        <li>Whole-deck settings (slide size, fonts, page number, reserved zones, profile) aren't in the right panel but under <b>“Deck settings”</b> in the toolbar; the grid is a view setting, next to the grid button.</li>
      </ul>
      <h4 data-tab="Text">Editing in place</h4>
      <div data-fig="txt-inline"></div>
      <ul>
        <li><b>Double-click</b> a text box or shape to start typing; bold, colors and highlights are <b>visible and editable</b>. Double-clicking a table cell edits its content; double-clicking a chart opens the “Edit chart” window.</li>
        <li><b>Select a few characters and the formatting buttons in the right panel apply to just those</b>; with no selection they apply to the whole text box.</li>
        <li>Clicking buttons in the right panel while editing <b>doesn't end the editing</b>, and your selection stays — set one thing, then the next.</li>
        <li><b>Keeping “2 GHz” or “F-42%” from being split across lines</b>: while editing text, <kbd>Cmd/Ctrl+Shift+Space</kbd> types a <b>no-break space</b> and <kbd>Cmd/Ctrl+Shift+Hyphen</kbd> a <b>no-break hyphen</b>, as in Word — table cells too. They look like an ordinary space and hyphen but hold the text together at line breaks; they are also the only way PowerPoint honors. <b>Where to use them</b>: when some text could be split, the notes under the canvas show “ℹ N possible splits” (in full: “ℹ Numbers and units that automatic line wrapping may split: N”); click it to jump to the next element, and point at it to read which spots. It is only a hint; you can export without changing anything.</li>
      </ul>
      <h4>Character styles</h4>
      <p class="hWhere">In the right panel's <b>“Text” tab</b> (text style) and <b>“Paragraph” tab</b> (advanced character). They appear with a text box or shape selected.</p>
      <div data-fig="txt-run"></div>
      <ul>
        <li>Besides bold and italic there are <b>U underline</b>, <b>S strikethrough</b>, <b>highlight</b> (a highlighter-style background), superscript and subscript.</li>
        <li>“Advanced character” has <b>spacing</b>, a <b>custom font</b> (overrides this one element only; leave it empty to follow the global font settings), <b>outline</b> and <b>glow</b>.</li>
        <li><b>Every one of these can apply to just the selected characters.</b> Mixing bold, colors and sizes within one sentence is fine.</li>
        <li>After export, that sentence is still <b>one sentence in one text box</b> in PowerPoint; it isn't cut into several text boxes.</li>
      </ul>
      <details class="hAdv">
        <summary>Advanced: export mapping</summary>
        <ul>
          <li>All of the above are written as native PowerPoint character properties, not drawn effects.</li>
          <li>Line spacing is locked to a fixed number of points on export, so it doesn't drift with the destination's fonts; line spacing of a single cell can be fine-tuned in the JSON.</li>
        </ul>
      </details>
      <h4>Paragraphs</h4>
      <div data-fig="txt-para"></div>
      <ul>
        <li><b>Bullets and numbering</b>: the “Paragraph” section switches between <b>none</b>, <b>• bullets</b> and <b>1. numbers</b>; <b>−</b> and <b>＋</b> change the indent level. Each level is 18pt, PowerPoint's default 0.25 inch, as a hanging indent — wrapped lines align with the text of the first line, not under the bullet.</li>
        <li>Exported as PowerPoint's own lists, so they're real lists there, not typed symbols.</li>
        <li><b>Space before and after</b> is separate from line spacing: line spacing sets the height of each line within a paragraph; space before/after sets the gap between paragraphs.</li>
        <li><b>Line spacing</b> is measured in “× size”, for both text boxes and tables.</li>
      </ul>
      <h4>Hyperlinks, vertical text and padding</h4>
      <ul>
        <li><b>Hyperlinks</b>: the panel has no field for a link on a few words; add <code>link</code> to that piece of text under “Slide JSON”, or use the shorthand <code>[text](url)</code> below. <code>#3</code> jumps to slide 3 of this deck. Linked text gets an underline automatically; the color stays the text color you set. For a link on a whole object, see “Object hyperlinks” under inserting images.</li>
        <li><b>Vertical text and text direction</b>: text boxes and shapes can use <b>vertical (CJK)</b>, <b>rotate 90° / 270°</b> or <b>vertical (Mongolian)</b>. The <b>text turns inside the box; the box itself doesn't</b> — use “Rotate” to turn the whole box. In vertical mode CJK characters stand upright and Latin text lies on its side, as in PowerPoint; editing in place still works.</li>
        <li><b>Text box padding</b>: keeps text off the edge of filled, card-style text boxes. <b>No wrap</b> suits one-line labels; the box grows with the text.</li>
      </ul>
      <details class="hAdv">
        <summary>Advanced: export mapping for these</summary>
        <ul>
          <li>Linked text is underlined in PowerPoint too; the canvas shows it, so the preview is the result.</li>
          <li>Vertical text, padding and no wrap export as PowerPoint's own text box settings.</li>
        </ul>
      </details>
      <h4>Shorthand for AI</h4>
      <ul>
        <li>A paragraph in the JSON can use <code>"md"</code> instead of the <code>runs</code> field, which styles the text piece by piece. It supports <code>**bold**</code>, <code>*italic*</code>, <code>~~strikethrough~~</code>, <code>==highlight==</code>, <code>&lt;sub&gt;</code> subscript, <code>&lt;sup&gt;</code> superscript, <code>&lt;u&gt;</code> underline, <code>&lt;mark&gt;</code> highlight and <code>[text](url)</code>, where <code>[text](#3)</code> jumps to slide 3. Marks can be combined, as in <code>==**key point**==</code>.</li>
        <li><b>Equations</b>: a whole paragraph written as <code>$$x=\frac{a}{b}$$</code> (LaTeX) is an equation. The canvas lays it out, and the export writes a PowerPoint equation you can click into and edit; an equation PowerPoint cannot take becomes text, and the notice after the export says how many. Typing a whole paragraph as <code>$$…$$</code> on the canvas works too; while editing you see the source, and it is laid out again when you leave. For LibreOffice to show it, give the equation a text box of its own.</li>
        <li><code>~~</code>, <code>==</code>, <code>$$</code> and the HTML tags can be turned off under <b>Deck settings → Markdown shorthand</b>, where the <code>==</code> highlight color is also set. The settings are saved with the deck and apply only to text written afterwards.</li>
        <li>When applied it is expanded into proper <code>runs</code> and <code>md</code> is removed, so <b>no markdown is left in the saved file</b>.</li>
        <li>The <code>text</code> field is <b>always literal text and never parsed</b>, so content that happens to contain <code>**</code> won't get mangled.</li>
      </ul>
      <h4 data-tab="Tables">Columns, rows and merging</h4>
      <div data-fig="tbl-handles"></div>
      <ul>
        <li><b>Column widths and row heights</b>: with the table selected, blue handles appear along the top and left edges; drag them. To add a column or row, use “＋ Column” / “＋ Row” under Structure in the right panel's <b>“Table” tab</b>; it goes at the end. To add one in between, click a cell first (or drag over several): a square that stands for the selected cells then appears in the same place, with “Row above”, “Row below”, “Column left” and “Column right” around it.</li>
        <li><b>Fit rows to content</b>: the button on the right panel's “Layout” tab sets each row just tall enough for its text, with about 5px above and below. Cells have no top or bottom padding, so a row that hugs its text puts the text right against the borders. Press it again after changing the font size, the text or a column width.</li>
        <li><b>Deleting a whole column or row</b>: the grey segments between the handles turn red on hover; click to delete. Merged cells shrink automatically, and other column widths and row heights are unaffected.</li>
      </ul>
      <h4>Merging cells</h4>
      <p class="hWhere">Merging uses a button that pops up on the canvas, not the right panel. The “Merge” section of the right panel's <b>“Cells” tab</b> only holds instructions, no button.</p>
      <div data-fig="tbl-merge"></div>
      <ul>
        <li><b>How to merge</b>: drag across the cells to select the ones to merge, then press “Merge cells”, which pops up next to the selection. After merging only the text of the top left cell shows; the other text is hidden and comes back when you unmerge. To be asked before text is hidden, turn on “Ask before merging table cells” on the DeckJSON page of Obsidian's settings.</li>
        <li><b>Existing merges are never cut</b>: if the selection only covers half of a merged cell, it grows outward to include the whole block before merging.</li>
        <li><b>Unmerge</b>: select a single merged cell and the button becomes “Unmerge”; pressing it splits it back into the original cells.</li>
        <li><b>Grab the outer rim to move the whole table</b>: the inside of the cells is taken by drag-selection, so move the table by its outermost border (about 16px wide). To change a cell's text, double-click it.</li>
      </ul>
      <h4 data-tab="Table styles">Styling just some cells</h4>
      <p class="hWhere">Everything in this section is under the right panel's <b>“Cells” tab</b>. With a table selected the right panel shows three tabs, <b>Layout / Table / Cells</b>: Layout handles the table's position and size on the slide, Table handles the column/row structure, Cells handles the style, borders and merging of the cells.</p>
      <div data-fig="tbl-range"></div>
      <ul>
        <li>Drag to select a few cells and the size, line spacing, bold/italic, text color, alignment, fill and borders under “Cell style” apply only to them.</li>
        <li>The first line of that section says where changes go — the whole table, or the selected cells (and which ones) — so you never have to guess.</li>
        <li><b>No selection means the whole table.</b> Click elsewhere on the canvas to clear the selection and go back to the whole table.</li>
      </ul>
      <h4>Borders</h4>
      <p class="hWhere">Also in the <b>“Cells” tab</b>, the section below “Cell style”.</p>
      <div data-fig="tbl-border"></div>
      <ul>
        <li><b>Set the pen, then pick the edges</b>: set the width and color with “Border pen” in the right panel, then click All, Outside, Inside, or a single side (top, bottom, left, right). “None” clears borders.</li>
        <li>The range works as with styles: with a selection only those cells, otherwise the whole table.</li>
        <li><b>Dashed</b>: tick “dashed” next to the pen before pressing, and the border is drawn dashed. Solid and dashed can be mixed cell by cell and side by side.</li>
        <li>Each side of every cell is independent; shared edges between neighbouring cells stay in sync automatically, so what you see on the canvas is what gets exported.</li>
      </ul>
      <h4>Changing just a few characters in a cell</h4>
      <p class="hWhere">Still the <b>“Cells” tab</b>. The “Text in cell (selection)” section <b>only appears while characters inside a cell are selected</b>; without a selection the whole section is hidden, so if you can't find it, you probably haven't selected anything yet.</p>
      <div data-fig="tbl-run"></div>
      <ul>
        <li>Double-click into a cell and select a few characters, and size, bold, italic and text color under “Cell style” apply only to them. Clear the selection to go back to the whole cell.</li>
        <li>With a selection, an extra “Text in cell (selection)” row appears: superscript, subscript, underline, strikethrough, highlight, and “Clear formatting”, which returns the selection to the cell's own style.</li>
        <li><b>Superscript and subscript only come this way</b>: there are no cell-level switches for them, so chemical formulas and scientific notation are set from this row.</li>
        <li><b>Keys while editing a cell</b>: <kbd>Enter</kbd> adds a line break inside the cell, as in PowerPoint; <kbd>Esc</kbd> ends editing. <kbd>Tab</kbd> moves to the next cell and <kbd>Shift+Tab</kbd> to the previous one, going on to the next row at the end of a row; <kbd>Tab</kbd> in the last cell adds a row, and <kbd>Cmd/Ctrl+Z</kbd> takes that row back right there, with no <kbd>Esc</kbd> first.</li>
      </ul>
      <h4>Copying and pasting cells</h4>
      <ul>
        <li>Click a cell or drag over several, and <kbd>Cmd/Ctrl+C</kbd> copies <b>just those cells</b>; <kbd>Cmd/Ctrl+X</kbd> empties their text and leaves the table.</li>
        <li><b>With a cell selected, a paste goes into the table from that cell on</b>, in the same table or another one, and so does a table copied from Excel, Word or a web page. With no cell selected (only the table, something else, or nothing), a paste adds a new table.</li>
        <li>What reaches past the right or bottom edge gets new columns and rows. Text, text style, alignment and fill come along; <b>the borders stay those of the table</b>. Merged cells stay merged where they land, and merged cells that were there are split first.</li>
      </ul>
      <h4>Pasting tables from other software</h4>
      <ul>
        <li>Copy a table from <b>Excel, PowerPoint, Word or a web page</b> and press <kbd>Cmd/Ctrl+V</kbd> on the canvas: it becomes an <b>editable native table</b>, not a picture. Merged cells, fills, text colors, bold/italic, alignment, super/subscript and in-cell highlights are kept, and column widths follow the source.</li>
        <li><b>Text size is always reset to 10.5pt</b> rather than inherited. Source text sizes are usually shrunk to squeeze the table into someone else's layout — their compromise, not the content's hierarchy. To resize everything, select the whole table and drag a handle with “Lock ratio” and “Scale text” on — column widths, row heights and text sizes shrink together and the structure holds.</li>
        <li><b>Cells with no fill in the source become white.</b> Pasted text is usually dark, and a transparent table on a dark background would vanish. To change the fill, select the whole table and change it in one go under “Cells → Fill” in the right panel.</li>
        <li><b>Images inside cells become separate image elements</b>, bound to the table as a soft group. They follow when the group is moved or scaled proportionally, but not when you drag a single column's width. That's not a shortcut: PowerPoint cells can't hold images either, and its own “insert picture in a cell” is also a separate object floating over the table.</li>
      </ul>
      <details class="hAdv">
        <summary>Advanced: source differences and export mapping</summary>
        <ul>
          <li>Office also puts an image version on the clipboard when copying; this tool deliberately prefers the table. If you really want the image, paste it somewhere else and take a screenshot.</li>
          <li>Markdown tables need to be turned into web (HTML) tables before pasting — any tool that puts the table on the clipboard in web format works.</li>
          <li>Borders aren't inferred from the source, because Excel writes gridlines as borders too. A thin border is applied to the whole table; adjust it afterwards if needed.</li>
          <li>Only pictures that come along on the clipboard are taken. Pictures a web page only points to by address can't travel with the deck, so they are skipped and you're told how many.</li>
          <li>Each side of every cell has its own color and width, as with PowerPoint cell borders. Shared edges are written on both sides and kept in sync, so what you see on the canvas is what gets exported.</li>
          <li>Dashed borders stay dashed in the export.</li>
        </ul>
      </details>
      <h4 data-tab="Shapes">Inserting and adjusting</h4>
      <ul>
        <li>Press <b>“Insert shape”</b> to open the gallery: <b>176 shapes</b> in nine groups — lines, rectangles, basic shapes, arrows, equations, flowchart, stars and banners, callouts and action buttons — the same as PowerPoint's full built-in list, followed by custom geometry. Hover over a thumbnail for its name.</li>
        <li>The outline you see on the canvas <b>is PowerPoint's native geometry itself</b> — computed live from the shape formulas of the PowerPoint file format, not a look-alike.</li>
        <li><b>Lines</b> (line, arrow, double arrow, elbow) change direction by dragging <b>the round points at both ends</b>, horizontally, vertically or at any angle.</li>
      </ul>
      <h4>Yellow handles</h4>
      <div data-fig="shp-adj"></div>
      <ul>
        <li>Select an adjustable shape and <b>yellow handles</b> appear on the canvas; drag them to change corner radius, slant, head length, shaft width, callout tail, angles or elbow bends — the same feel as PowerPoint, with a percentage shown while dragging.</li>
        <li>The sliders in the right panel refine down to decimals. <b>117 of the 176 shapes have yellow handles</b>; they're the ones with a yellow mark in the gallery thumbnail's corner.</li>
        <li>Handles you haven't touched <b>aren't written to the file</b>; PowerPoint uses its own defaults for them.</li>
      </ul>
      <h4>Where text sits inside a shape</h4>
      <div data-fig="shp-text"></div>
      <ul>
        <li>Text in a shape <b>doesn't fill the whole bounding box</b>; it uses the text area PowerPoint defines for that shape — a star's text sits in its core, an arrow's on its shaft, a trapezoid's between its parallel sides — and it <b>moves with the yellow handles</b>.</li>
        <li>Many shapes have a text area smaller than the whole box. Overlong text overflows the text area as it does in PowerPoint; it isn't clipped.</li>
      </ul>
      <h4>Dash types and gradients</h4>
      <ul>
        <li><b>Dash type</b>: shape outlines, lines and text box borders can be solid, round dot, dash, long dash, dash dot or long dash dot. Table borders have their own solid/dashed switch.</li>
        <li><b>Gradient fill</b>: tick “Gradient fill” on a text box or shape to choose <b>linear</b> (adjustable angle, 0° is left to right) or <b>radial</b>, with 2 to 6 stops, each with its own color and position percentage.</li>
        <li>With a gradient ticked, “Fill” has no effect — a PowerPoint fill can only be one kind at a time; that's a limit of the file format itself.</li>
      </ul>
      <details class="hAdv">
        <summary>Advanced: export mapping</summary>
        <ul>
          <li>Dash types, gradients and yellow handles export as PowerPoint's own settings, which you can keep adjusting there.</li>
        </ul>
      </details>
`;
