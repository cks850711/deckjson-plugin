/* English text of the shape editor (K32), kept apart so en.ts stays under the line limit. Where the
 * reference has the string, it is the reference's. */
import type { LanguagePack } from "../i18n";

export const EN_GEOM: LanguagePack = {
	"自訂幾何": "Custom geometry",
	"圖形編輯器": "Shape editor",
	"鋼筆": "Pen",
	"編輯點": "Edit points",
	"反轉方向": "Reverse direction",
	"反轉選取子路徑的繞行方向（挖洞用）": "Reverse the winding direction of the selected subpath (for cutting holes)",
	"復原（Cmd/Ctrl+Z）": "Undo (Cmd/Ctrl+Z)",
	"重做（Cmd/Ctrl+Shift+Z）": "Redo (Cmd/Ctrl+Shift+Z)",
	"清空": "Clear",
	"清空所有點": "Clear all points",
	"吸附格線": "Snap to grid",
	"格線間距（路徑座標單位）": "Grid spacing (path coordinate units)",
	"確定": "OK",
	"圖形編輯器裡的改動要先按「確定」": "Changes in the shape editor need OK first",
	"點一下在此插入節點": "Click to insert a node here",
	"拖曳調整曲度（按住 Alt 拖＝兩側拆開）": "Drag to adjust the curve (Alt-drag to split both sides)",
	"點一下閉合這條路徑": "Click to close this path",
	"拖曳移動；雙擊切換直線／曲線；Delete 刪除": "Drag to move; double-click to toggle straight/curved; Delete to remove",
	"{0} 點 · {1} 條子路徑 · 座標空間 {2}": "{0} points · {1} subpaths · coordinate space {2}",
	"這個圖形含圓弧段。編輯器會把圓弧折成貝茲曲線（外觀幾乎相同，但按下「確定」後就換不回圓弧了）。要繼續嗎？": "This shape contains arc segments. The editor turns arcs into Bézier curves (they look almost the same, but after you press “OK” they can't go back to arcs). Continue?",
	"共 {0} 個點，超過上限 {1}，多的會被截掉。仍要套用嗎？": "{0} points exceed the limit of {1}; the extra ones will be cut. Apply anyway?",
	"開啟圖形編輯器": "Open shape editor",
	"編輯端點": "Edit points",
	"轉成可編輯端點": "Convert to editable points",
	"把這個內建形狀拆成端點後進圖形編輯器（同 PowerPoint 的「編輯端點」）。單向不可逆": "Break this built-in shape into points and open the shape editor (like PowerPoint's “Edit Points”). One-way",
	"鋼筆：點一下＝角點，按住拖曳＝平滑點；點回黃色起點閉合；Esc 或 Enter 結束這條路徑，之後再點是新的子路徑（畫在外圈裡就是洞）。編輯點：拖錨點或控制柄（按住 Alt 拖＝兩側拆開），點線段插入節點，雙擊錨點切換直線／曲線，Delete 刪除。點可以放到虛線框外，按「確定」後形狀的外框會跟著變大。": "Pen: click = corner point, press and drag = smooth point; click the yellow start to close; Esc or Enter ends the path, and the next click starts a new subpath (drawn inside an outer path it is a hole). Edit points: drag an anchor or a handle (Alt-drag splits both sides), click a segment to insert a node, double-click an anchor to toggle straight/curved, Delete removes. Points can go outside the dashed frame; the shape's frame grows when you press OK.",
};
