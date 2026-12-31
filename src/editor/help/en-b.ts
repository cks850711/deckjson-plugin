/* Help panel text, English, part 2 (K41). Same tabs and pictures, in the same order, as the other language. HTML in the
 * shapes the sanitizer allows; no backtick and no dollar-brace inside. */
export const HELP_EN_B = String.raw`      <h4 data-tab="Custom geometry">Custom geometry</h4>
      <div data-fig="shp-pen"></div>
      <ul>
        <li>The last group in the gallery is <b>custom geometry</b>, for shapes the list doesn't have — irregular blobs, custom polylines, infographic blocks. Inserting one <b>opens the shape editor right away</b>.</li>
        <li>For an existing custom geometry, select it and press <b>Open shape editor</b> under Shape → Geometry in the right panel.</li>
        <li><b>To change just a corner or two of a built-in shape</b>, you don't need to redraw it: press <b>Convert to editable points</b> under Shape → Geometry, and the shape breaks into points in place and opens in the editor, <b>looking exactly the same</b> (a few come out differently, and you are warned before converting).</li>
        <li>Like PowerPoint's “Edit Points”, the conversion is <b>one-way</b>: yellow handles go away and it can't become the built-in shape again. If parts of the shape had different fills or outlines (action buttons, bordered callouts and the like), only one fill remains afterwards; a dialog tells you first.</li>
      </ul>
      <h4>Shape editor</h4>
      <ul>
        <li><b>Pen</b>: click for a corner point, click and drag for a smooth point with a curve, click the yellow start point to close. After <kbd>Esc</kbd> or a double-click, the next click starts a new subpath.</li>
        <li><b>Edit points</b>: drag anchors to move them, drag control handles to adjust curves (hold <kbd>Alt</kbd> to split both sides into a corner), click a segment to insert a node at its middle, double-click an anchor to toggle straight/curved, <kbd>Delete</kbd> removes a point.</li>
        <li><b>Points can be dragged out of the dashed frame</b>, for example to pull one tip of a star higher: when you press OK the shape's frame grows, and the points you didn't drag stay in place. Just outside the frame a point stays on its edge; drag a little farther and it goes out.</li>
        <li>There's also grid snapping (with selectable spacing) and an editor-only <kbd>Cmd/Ctrl+Z</kbd> — undoing in the editor doesn't touch anything else on the canvas.</li>
        <li><b>Holes</b>: draw another subpath inside the outer one and it becomes hollow. <b>Clockwise or anticlockwise makes no difference</b>: where the two overlap it is cut out, as in PowerPoint.</li>
        <li><b>Custom geometry scales with the shape</b>: coordinates live in the shape's own path coordinate space, so resizing scales the drawing proportionally, just like built-in shapes.</li>
      </ul>
      <details class="hAdv">
        <summary>Advanced: drawing with JSON or an AI</summary>
        <ul>
          <li>Edit <code>points</code> in the JSON panel; commands are <code>moveTo</code> (go to the start), straight lines, two kinds of curve, arcs and <code>close</code>.</li>
          <li>The coordinates range over the two fields <code>pathW</code> and <code>pathH</code>, not over pixels.</li>
        </ul>
      </details>
      <h4 data-tab="Images &amp; video">Inserting images</h4>
      <ul>
        <li>Press “Insert picture” to pick a file, <b>drag an image file onto the canvas</b> (from a folder on your computer or from Obsidian's file list), or <b>paste an image from the clipboard</b>. Scaling is always proportional, so images never stretch.</li>
        <li><b>Object hyperlinks</b>: shapes, images, charts and lines can get a link that makes the whole object clickable — an external URL or <code>#3</code> to jump to a slide — plus an optional tooltip shown on hover. The panel has no field yet for a link on a few words of a text box: add <code>link</code> to that piece of text under “Slide JSON”.</li>
        <li><b>Alt text</b>: once filled in, it exports as PowerPoint's alt text, which screen readers read out.</li>
      </ul>
      <h4>Cropping</h4>
      <div data-fig="img-crop"></div>
      <ul>
        <li>The default is <b>“Fit”</b> — the whole image fits in the frame, always proportional.</li>
        <li><b>Double-click the image</b> (or press “Crop…”) to enter crop mode: <b>drag</b> to reframe, <b>scroll</b> to zoom, <b><kbd>Enter</kbd></b> to finish.</li>
        <li>The cropped-away part <b>is dimmed rather than hidden</b>, so you can see what you're throwing out.</li>
        <li>In crop mode, <b>pulling the frame only moves the crop window; the image stays pinned</b>, as in PowerPoint. The handle <b>in the middle of a side</b> crops that side only; a corner crops two sides at once.</li>
        <li>You <b>can drag the image past the frame to leave blank space</b>, for margins on one side or all around. At least a tenth always overlaps, so you never end up with an empty frame and no image in sight.</li>
        <li><b>The cropped part is only hidden; the full original stays in the file</b>, and “Fit” brings it back anytime. There's also a <b>circle crop</b>.</li>
        <li>The framing is stored as ratios for the four sides and exports as PowerPoint's own crop, which you can keep adjusting there.</li>
      </ul>
      <h4>Shadows</h4>
      <ul>
        <li>Tick the “Shadow” section of a text box, shape, image or chart to adjust <b>color, blur, distance, angle and opacity</b>.</li>
        <li>The export is a PowerPoint <b>native shadow</b>, not a shadow painted into an image, so it stays adjustable in PowerPoint. Snapshot pictures show it too.</li>
      </ul>
      <h4>Compression</h4>
      <ul>
        <li>The properties panel lists three levels: 1.5, 2 and 3× the display size (about 144, 192 and 288 PPI). Each button <b>shows the resulting pixel size and KB</b>, and levels the original isn't big enough for are disabled.</li>
        <li>Images without transparency become JPEG; images with transparency stay PNG. <b>WebP and AVIF are deliberately not used</b> — older PowerPoint versions can't read them.</li>
        <li>The operation is <b>irreversible</b> (though Undo works), and only happens when you press the button; saving never does it behind your back.</li>
      </ul>
      <h4>Video</h4>
      <ul>
        <li><b>YouTube link</b>: exported as a native PowerPoint online video. The pptx holds only the cover image and the video is an external link, so <b>playback needs an internet connection</b>.</li>
        <li><b>Local video</b>: <b>no video bytes are embedded</b>; one frame is grabbed as a cover and the file name and duration are recorded. The notice after the export says how many local videos went out as their cover only; insert the real videos over those frames in PowerPoint.</li>
        <li>The same note is written into the element's <b>alt text</b> and the slide's <b>speaker notes</b>, so the information stays in the file after the notice is gone.</li>
        <li>You can swap the cover for your own image anytime.</li>
      </ul>
      <h4 data-tab="Charts">Charts</h4>
      <ul>
        <li>A chart is stored as its <b>ECharts settings (<code>option</code> in the JSON), not a frozen picture</b> — change the data and it recalculates anytime.</li>
        <li>The split: <b>the look is tuned on the “Visual edit” tab, the numbers on the “Data” tab</b>; only what does not fit a table is changed on the option JSON tab (write it yourself or have an AI produce it).</li>
        <li><b>The “Data” tab is a table</b>: series names in the first row, categories in the first column; click a cell and type. Enter goes down, Tab goes right, and the buttons above add and delete rows and columns. An emptied number means no data, not 0.</li>
        <li><b>Copy a range in Excel, click a cell and paste</b>: it goes in from that cell, and missing rows and columns are added (at most 2,000 more rows and 40 more columns at a time). Click the top left corner to paste a whole table.</li>
        <li>The panel <b>doesn't block the canvas and can be dragged by its title bar</b>; changes show immediately on the chart itself on the canvas — there's no separate mini preview; what you see is the result.</li>
        <li>Two buttons at the bottom: <b>Apply</b> writes and keeps the panel open (only matters in the option JSON tab); <b>Confirm</b> writes and closes.</li>
        <li>The panel only writes its own fields, so <b>advanced settings you wrote by hand are never overwritten</b>.</li>
      </ul>
      <details class="hAdv">
        <summary>Which charts have a data table</summary>
        <ul>
          <li>Column, bar, line and area: one column for each series. Pie, doughnut, funnel and gauge: a name and a value. Radar: one row for each item and one column for each series; a cell with a number beyond the maximum is outlined. Set the maximum under “Visual edit”, one shared by all items or one for each. Scatter: X in the first column and one column of Y for each series; when the series have different X values, or after “Separate X”, each series has its own X and Y columns. Bubble: an X, a Y and a size column for each series; the area of a circle is in proportion to its size. A point whose size is empty, 0 or below 0 is not drawn, and its cell is outlined. An axis without a minimum or maximum of its own leaves enough room for whole circles.</li>
          <li>Maps, heat maps, candlesticks, trees and other charts with more than one number for each item have no table; the tab says why and leads you to the option JSON tab.</li>
          <li>Numbers can be written as 1,234 or full-width; 12% is stored as 12. What is not a number is not written, and a notice says so.</li>
        </ul>
      </details>
      <details class="hAdv">
        <summary>What the visual editor can adjust</summary>
        <ul>
          <li>Chart type; chart and axis titles (size, color); axis lines and ticks (color, weight); axis labels (size, color, tilt).</li>
          <li>Value axis range and tick interval, reversal; major gridlines (color, width, dashed); legend; data labels (position, size, color).</li>
          <li>Series colors and borders, bar width, line width, markers; pie inner radius and start angle; plot area margin; chart background.</li>
        </ul>
      </details>
      <h4>Native chart or PNG</h4>
      <ul>
        <li>A chart can export as a <b>native PowerPoint chart</b> (data editable in PowerPoint, follows the destination master) or stay a <b>PNG</b> (looks exactly like the canvas).</li>
        <li>Rounded bar corners have no native PowerPoint equivalent and are marked “<b>PNG only</b>”. With “Export as native chart” ticked they are <b>disabled outright</b>, so you can't set a value that would vanish on export.</li>
        <li>In a native chart with minor gridlines on, the gridline interval is fixed to the one on the canvas. If you later make the numbers much larger in PowerPoint, adjust the axis interval yourself, or the lines will be too close together.</li>
      </ul>
      <h4 data-tab="Slides">Per-slide settings</h4>
      <p class="hWhere">In the right panel — when <b>nothing on the canvas is selected</b>, the right panel shows the slide's properties (slide style, section, speaker notes, templates &amp; merge).</p>
      <ul>
        <li><b>Slide background image</b>: pick an image under “Slide → Background”; it's stretched to fill and sits under all elements. For partial crops or showing just a corner, use a regular image element covering the slide.</li>
        <li><b>Hide this slide in slideshow</b>: ticked under “Slide style”, the slide stays in the file but is skipped in slideshow. Its thumbnail is dimmed and marked so you don't forget you hid it.</li>
        <li><b>Speaker notes</b>: written under “Slide → Speaker notes” and exported into the pptx, visible in PowerPoint's notes pane.</li>
        <li><b>Snapshot</b>: “Snapshot” on the right of the toolbar exports this slide or all slides as PNG / JPG (all slides are packed into a zip), at 1 to 3× resolution.</li>
      </ul>
      <details class="hAdv">
        <summary>Advanced: export mapping</summary>
        <ul>
          <li>The background image and hiding export as PowerPoint's own settings.</li>
        </ul>
      </details>
      <h4 data-tab="Sections &amp; templates">Sections</h4>
      <div data-fig="pg-section"></div>
      <ul>
        <li>Tick <b>“Start a new section here”</b> under “Slide → Section”, and the slides from here up to the next section start belong to one section; a divider appears in the slide list on the left.</li>
        <li>Exported as native PowerPoint sections: in the thumbnail pane you can <b>collapse, move, hide or start a slideshow from a whole section</b>.</li>
        <li><b>It only affects navigation while editing; slide content and slideshow are unchanged.</b></li>
        <li>Section names <b>must be unique</b>; duplicates get “(2)” appended automatically — PowerPoint identifies sections by name.</li>
        <li>If sections only start at slide 5, the first four slides are put into a section named after the deck title, so no slide is left without a section.</li>
      </ul>
      <h4>Templates and merging</h4>
      <ul>
        <li><b>Templates</b>: “Slide → Templates &amp; merge” inserts layouts such as a title slide, two columns or a chart slide, after the current slide. Their text carries <code>role</code> markers (saying whether a box is a title or body) so an AI can tell.</li>
        <li><b>Merge deck</b>: “Merge deck” puts the slides of another <code>.deck</code> after the current slide.</li>
        <li><b>Swatches</b>: every color picker opens the same three-tab panel — designer picks (5 colors per set), Open Color (14×10) and a full-gamut picker.</li>
      </ul>
      <h4 data-tab="Deck settings">Whole-deck settings</h4>
      <p class="hWhere">In the “Deck settings” button in the toolbar, not in the right panel. The rule: <b>what travels with the deck JSON goes here</b>; the interface language follows Obsidian's language setting; view settings (grid, zoom) go in <b>the view bar under the canvas</b>.</p>
      <ul>
        <li><b>Slide size</b>: 16:9, 4:3, 16:10 or custom px. Changing the size <b>does not move existing elements</b>; rearrange them yourself.</li>
        <li><b>Fonts</b>: three slots — CJK, Latin and table Latin; enter the names of fonts <b>installed on your computer</b>. The canvas updates immediately and export writes the same names. When a font isn't installed, a notice at the top says “previewing with a substitute font; the export still uses the original font name” — so an inaccurate preview doesn't mean a wrong export.</li>
        <li><b>Language</b>: written on all exported text; decides which language PowerPoint spell-checks in. Defaults to Obsidian's language. (This is the language of the deck's text, not of this interface.)</li>
        <li><b>File info</b>: title, author, company and subject go into the pptx file properties, visible in Finder or PowerPoint's Info. Empty fields aren't written.</li>
        <li><b>Page number and date</b>: once ticked, each can be placed bottom left, center or right, with its own size, color and “hide on first slide”. The date can also be <b>updated automatically</b> (recalculated on opening) or <b>fixed text</b>.</li>
        <li>They export as PowerPoint's own footer fields, and <b>the page number is an updating field</b> that follows inserted or deleted slides. On the canvas both are previews and can't be clicked or selected.</li>
        <li><b>Reserved zones</b>: areas of the master that shouldn't be covered (logo spot, footer), which you add and remove yourself. They're <b>only canvas guides and snap targets</b>: elements that overlap turn red as a warning but aren't blocked, and they're <b>not written to the pptx</b>. There are none by default.</li>
        <li><b>Profile</b>: exports all the settings in this panel as a <code>.profile.json</code>, or loads and applies one; “Set as default for new decks” remembers it in the plugin's own settings. The same settings are also stored in the deck JSON, so they survive a round trip through an AI.</li>
      </ul>
      <details class="hAdv">
        <summary>Advanced: export mapping of page number and date</summary>
        <ul>
          <li>An automatically updated date and the page number are PowerPoint's own fields, which keep themselves up to date there.</li>
          <li>The language is marked on every piece of text in the exported file.</li>
        </ul>
      </details>
      <h4 data-tab="Master">Master (letterhead)</h4>
      <div data-fig="set-master"></div>
      <ul>
        <li>Enter it with <b>“Master” at the bottom of the slide list</b> (if the master isn't enabled yet, that button enables it too). The canvas switches into master editing: an orange frame all around and a hint bar at the bottom, so you always know what you're editing.</li>
        <li>Elements placed here appear on <b>every slide</b>; change them once and every slide follows. All the usual tools work — text, shapes, images, charts, gradients, shadows, hyperlinks, custom geometry.</li>
        <li>A single slide can tick <b>“Don't use master on this slide”</b>, which covers often need.</li>
        <li><b>Two export modes</b>; switching only flips a flag and doesn't touch the master content, so you can compare back and forth anytime:
          <ul>
            <li><b>On the master</b>: written to PowerPoint's slide layout, for the smallest file. The cost: <b>when a single slide is copied into another presentation, the master content doesn't come along</b>.</li>
            <li><b>Drawn on every slide</b>: on export the master content is actually drawn onto each slide, so <b>slides travel intact</b>. The cost: image bytes are stored once per slide and the file gets bigger.</li>
          </ul>
        </li>
        <li>Master element ids (the name each element has in the JSON) must not clash with slide element ids; on a clash the slide's id is changed automatically.</li>
      </ul>
      <h4>Style mode</h4>
      <div data-fig="set-stylemode"></div>
      <p>One switch governs two things: <b>fonts</b> and <b>footer fields (page number / date)</b>. Both involve the same trade-off — either “looks the same wherever it's pasted” or “when in Rome, do as the Romans do”.</p>
      <ul>
        <li><b>Locked</b> (default): fonts are written as the three font names you set, and page number and date get fixed positions and sizes. <b>The preview is the output</b>, and line breaks are the most reliable.</li>
        <li><b>Inherit from master</b>: fonts reference theme slots, and page number and date are written as <b>fields with no position of their own</b>, so the destination places them. Pasted onto any master, that master takes over the fonts and the footer positions and sizes; the cost is that line breaks shift with the destination's fonts.</li>
        <li>In inherit mode, the file <b>still has the right positions and sizes when opened on its own</b>, but its fonts change to PowerPoint’s default ones — the full coordinates are in its own master, and whatever the slide and layout don't specify is looked up one level higher.</li>
        <li><b>⚠ Inherit mode doesn't work with “On the master”</b>: in that mode the slide layout carries your logo and footer bar and must stay custom so it isn't replaced by the destination's layout on pasting — which means the page number and date can't inherit either. To get both, use “Drawn on every slide”.</li>
      </ul>
      <details class="hAdv">
        <summary>Advanced: inherited fonts and language</summary>
        <ul>
          <li>Inherited fonts are written as “use the theme fonts of the destination master”.</li>
          <li>In both modes the whole file is marked with one language, so there are no odd line breaks where CJK and Latin text meet.</li>
        </ul>
      </details>
      <h4 data-tab="Working with AI">Two JSON entry points</h4>
      <div data-fig="ai-json"></div>
      <ul>
        <li><b>“JSON” at the top right</b> is <b>the whole deck plus global settings</b> (title, style mode, fonts, language, slide size, reserved zones). Copy it to an AI to discuss, paste the edited version back and press “Apply”. The environment settings travel with the JSON, so nothing is lost on the way.</li>
        <li><b>“Slide JSON” at the bottom of the right panel</b> is a floating panel you can drag around, showing only the current slide. While it's open, <b>clicking any element on the canvas scrolls to and selects that element's JSON block</b> — good for fine-tuning one thing.</li>
      </ul>
      <h4>How images are handled</h4>
      <ul>
        <li>Images in the JSON show as short <code>@asset:…</code> stand-ins, so that the long string a picture turns into (base64) doesn't flood the window. They're turned back into bytes automatically when you press “Apply”. A stand-in is named after the <b>image content</b>: the same picture has the same one on every slide and element, so copying one image's stand-in into another image element reuses that picture.</li>
        <li>Add new images with the tool's insert button rather than pasting base64 into the JSON yourself. Files saved as <code>.deck</code> still contain the full images.</li>
      </ul>
      <h4>When pasting into external tools</h4>
      <ul>
        <li><b>“Copy (with base64)”</b> in the slide JSON panel copies without masking images, for <b>external tools</b> that read deck JSON.</li>
        <li><code>@asset</code> stand-ins <b>can only be turned back into bytes by this deck itself</b>; pasted elsewhere they become broken images, so external tools need this button.</li>
        <li>Note that it's still a <b>single-slide fragment</b>: without the slide size, fonts or master, the external tool applies its own defaults.</li>
      </ul>
      <h4>What details an AI can write</h4>
      <ul>
        <li>Mixed bold, colors, super/subscript, underline, highlight and per-paragraph bullets inside a text box or <b>table cell</b>, per-cell fills, merged cells — an AI can write all of these straight into the JSON.</li>
        <li>The same things can also be changed in place on the canvas by selecting a few characters. <b>Both routes edit the same data</b>, so there's no separate “written by AI” and “edited by hand” format.</li>
      </ul>
      <h4 data-tab="Export">Export behavior</h4>
      <ul>
        <li>Each slide becomes one PowerPoint slide. Text boxes never shrink their text to fit, and line spacing is fixed at 1.2× the text size; tables are <b>native PPTX tables</b>; images embed their original bytes; charts are embedded as 3× resolution PNGs (or as native charts, see “Charts”).</li>
        <li><b>How to export</b>: the download button at the top right of the deck tab, or “Export to PowerPoint” in the command palette. It exports what the tab holds <b>right now</b> (saved or not), and it <b>does not save and does not change the <code>.deck</code> file</b>.</li>
        <li><b>Where the file goes</b>: the place chosen under Obsidian settings → DeckJSON → “Export location” (by default the same as new attachments; or the deck's own folder, or a folder you specify); snapshots go there too. The file name is the deck's name plus <code>.pptx</code>; if that name is taken, nothing is overwritten and a number is added. The notice when it finishes says where the file went, and counts any charts that became pictures or equations that became text.</li>
        <li><b>How to use it</b>: the simplest way is to send the exported .pptx file to a colleague, who opens it in PowerPoint to view and edit it.</li>
        <li><b>Putting slides into a presentation you have</b>: you only need to copy slides when they have to go into another presentation: open the exported .pptx and copy whole slides into it. That presentation <b>must have the same slide size as set here</b>, or the slides get scaled.</li>
        <li>After export, each element is listed in PowerPoint's Selection Pane under its number in the JSON (<code>id</code>). Morph (a PowerPoint transition that moves and reshapes an object smoothly between two slides) pairs the objects of two slides by that name.</li>
      </ul>
      <h4 data-tab="Known limits">What isn't done yet</h4>
      <p class="dim">This tab lists what <b>can't be done yet or hasn't been verified</b>; it isn't a how-to. If you come across something odd, check here first.</p>
      <h4>Master and style mode</h4>
      <ul class="dim">
        <li>In inherit mode, line breaks are decided by the destination's fonts, so <b>leave some slack in text box widths</b>.</li>
        <li>Inherited page number and date <b>don't work in “On the master” mode</b>; see “Style mode” for why.</li>
        <li>If the destination hasn't ticked the date under Insert → Header &amp; Footer, a pasted date is hidden by the destination — that's not a bug.</li>
        <li>The master only covers the “shared elements” layer (logo, footer, decoration) and <b>has no “Click to add title” boxes</b>. Such a box takes its position and size from the slide layout and jumps around when slides are pasted into another presentation, which clashes with this tool's what-you-see-is-what-you-get premise. <b>Page number and date are the exception</b>: they are supposed to follow the destination's footer, so they are PowerPoint's own fields, and “Style mode” lets you choose whether they inherit. A footer text field isn't done yet.</li>
        <li>When exporting “On the master”, master content <b>doesn't come along when a single slide is copied into another presentation</b> — master objects don't belong to any slide. To take it along, choose “Drawn on every slide” instead.</li>
        <li>Not every feature has been looked at in real PowerPoint; page through an export before you hand it on.</li>
      </ul>
      <h4>Shapes and gradients</h4>
      <ul class="dim">
        <li>Gradients are <b>linear and radial</b> only, with up to 6 stops. PowerPoint's path gradients and gradient outlines aren't supported.</li>
        <li><b>On 3D-looking shapes (cube, can), a gradient replaces the shading of the faces</b> — a PowerPoint fill can only be one kind.</li>
        <li>The shading of 3D-looking shapes on the canvas is <b>only approximate</b>. Export uses native geometry, and PowerPoint computes the actual shading itself.</li>
        <li><b>Custom geometry has no yellow handles in PowerPoint and can't go back to a built-in shape</b> — that's how the PowerPoint file format works; “Edit Points” on a built-in shape in PowerPoint does the same. <b>If the list has the shape you need, don't use custom geometry.</b></li>
        <li>A custom geometry is a single path, so different regions of one shape can't have different colors; the limit is 400 points; an arc sweeps at most one full turn; coordinates may extend past the path frame, but by no more than the frame's own size (callout tails and brackets rely on this).</li>
        <li>Opening a shape in the shape editor <b>turns arcs into ordinary curves</b> (error under 0.01px, but after OK they can't go back to arcs). To keep the arcs, don't open it in the editor; edit the JSON instead.</li>
      </ul>
      <h4>Charts, video and shadows</h4>
      <ul class="dim">
        <li>Chart settings can hold data only, <b>no program code (functions)</b>.</li>
        <li>Column, bar, line, area, pie, doughnut, scatter, bubble and radar charts can be native, because the library that writes the file can write only those. PowerPoint has no chart like Sankey, gauge or heatmap, and the library cannot write funnel, treemap or stock charts yet, so these use PNG, and so does a radar chart whose items have different maximum values. In native mode the legend, the axis names and the plot area each have a fixed place and never cover one another; PowerPoint decides the rest of the layout, so it won't match the canvas exactly, and shadows and hyperlinks aren't supported. The settings of a chart that won't be kept are listed below the tick on the Chart tab of the right panel.</li>
        <li><b>Local videos aren't embedded</b>; the export only has a cover image standing in for them, which you must swap for the real video in PowerPoint by hand. That's deliberate — video bytes would break the “paste the whole JSON to an AI” workflow.</li>
        <li><b>Online video playback needs an internet connection</b>, and support in Keynote, Google Slides and LibreOffice <b>hasn't been tested</b>; they may only show the cover image.</li>
      </ul>
      <h4>Text and tables</h4>
      <ul class="dim">
        <li>A custom font <b>overrides the whole element</b>; to change fonts piece by piece within one text box, use the JSON.</li>
        <li>Mixed formatting inside a table cell (bold/italic, color, size, super/subscript, underline, strikethrough, highlight) can go through <code>runs</code> in the JSON (the <code>md</code> shorthand works too), or double-click into the cell, select a few characters and use the right panel. <b>Super/subscript has no cell-level equivalent</b>; it can only be set from the “Text in cell” row after selecting.</li>
        <li>Applying to a whole cell (no selection) clears what single pieces of text set for that property, which matches PowerPoint's behavior.</li>
      </ul>
      <h4>Saving and recovery</h4>
      <ul class="dim">
        <li>The working copy lives in the plugin's folder on this computer (<code>recovery</code>); only the latest copy of each deck is kept, with no version history. It guards against accidents and is not a backup. Press <kbd>Cmd/Ctrl+S</kbd> to put anything important into the <code>.deck</code> file — that is the form you can back up, move and paste to an AI.</li>
        <li>If the working copy can't be written, a notice says why instead of failing silently; closing the tab or a crash before you save loses the unsaved changes.</li>
        <li>Export does not save: after an export the tab's ● mark stays as it was, and saving still takes <kbd>Cmd/Ctrl+S</kbd>.</li>
      </ul>
      <h4>Transitions</h4>
      <ul class="dim">
        <li>Morph, fade, push and wipe are supported, set in the slide properties and played when entering that slide.</li>
        <li>Morph matches elements across slides by id; that's why “Duplicate this slide” keeps element ids.</li>
        <li><b>Element entrance/exit animations aren't supported.</b></li>
      </ul>
`;
