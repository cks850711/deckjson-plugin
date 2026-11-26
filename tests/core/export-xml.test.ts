// Mutation tests for xml.ts, the one place where strings from a deck are written into XML as
// attribute values, plus the text-level fixes around it. Pure functions: no DOM needed.
import { describe, expect, it } from "vitest";
import { dedupeShapeIds, fixTableFrames, gradXml, patchFonts, patchPartFonts, reEsc, transitionXml, xmlAttr } from "../../src/core/export/xml";

describe("X01 mutation xmlAttr", () => {
	it("X01 escapes each of & < > \" on its own, to the exact entity", () => {
		expect(xmlAttr("&")).toBe("&amp;");
		expect(xmlAttr("<")).toBe("&lt;");
		expect(xmlAttr(">")).toBe("&gt;");
		expect(xmlAttr('"')).toBe("&quot;");
	});

	it("X01 escapes the ampersand first, so an entity-looking input is escaped once and never twice", () => {
		expect(xmlAttr("&lt;")).toBe("&amp;lt;");
		expect(xmlAttr('<&>"')).toBe("&lt;&amp;&gt;&quot;");
		// A value that tries to close the attribute and start a new one stays inside it
		const out = xmlAttr('x" onclick="y');
		expect(out).toBe("x&quot; onclick=&quot;y");
		expect(out).not.toContain('"');
	});

	it("X01 escapes every occurrence, not only the first", () => {
		expect(xmlAttr('a&b&c<d<e>f>g"h"i')).toBe("a&amp;b&amp;c&lt;d&lt;e&gt;f&gt;g&quot;h&quot;i");
	});

	it("X01 leaves apostrophes, newlines and non-ASCII text as they are (the attribute is double-quoted)", () => {
		expect(xmlAttr("it's\n日本語 ‹#›")).toBe("it's\n日本語 ‹#›");
	});

	it("X01 turns any value into text first", () => {
		expect(xmlAttr(42)).toBe("42");
		expect(xmlAttr(null)).toBe("null");
		expect(xmlAttr(undefined)).toBe("undefined");
		expect(xmlAttr("")).toBe("");
	});
});

describe("X01 mutation reEsc", () => {
	it("X01 makes every RegExp special character literal, so an element id cannot change the pattern", () => {
		const special = ".*+?^${}()|[]\\";
		const re = new RegExp(`^${reEsc(special)}$`);
		expect(re.test(special)).toBe(true);
		for (const c of special) expect(new RegExp(`^${reEsc(c)}$`).test(c), c).toBe(true);
	});

	it("X01 an id with pattern characters matches only itself", () => {
		const re = new RegExp(`name="${reEsc("a.b*")}"`);
		expect(re.test('name="a.b*"')).toBe(true);
		expect(re.test('name="aXbbb"')).toBe(false);
	});

	it("X01 leaves ordinary characters alone and accepts non-string input", () => {
		expect(reEsc("shape-1_é")).toBe("shape-1_é");
		expect(reEsc(12)).toBe("12");
	});
});

describe("X01 mutation gradXml", () => {
	it("X01 writes a linear gradient: stop positions in 1/1000 %, angle in 1/60000 degree, not scaled", () => {
		const out = gradXml({ type: "linear", angle: 90, stops: [{ pos: 0, color: "FF0000" }, { pos: 33.3333, color: "00FF00" }, { pos: 100, color: "0000FF" }] });
		expect(out).toBe(
			'<a:gradFill rotWithShape="1"><a:gsLst>' +
				'<a:gs pos="0"><a:srgbClr val="FF0000"/></a:gs>' +
				'<a:gs pos="33333"><a:srgbClr val="00FF00"/></a:gs>' +
				'<a:gs pos="100000"><a:srgbClr val="0000FF"/></a:gs>' +
				'</a:gsLst><a:lin ang="5400000" scaled="0"/></a:gradFill>',
		);
	});

	it("X01 rounds the angle and the stop positions to whole numbers", () => {
		const out = gradXml({ type: "linear", angle: 0.00001, stops: [{ pos: 0.0004, color: "000000" }, { pos: 12.3456, color: "FFFFFF" }] });
		expect(out).toContain('<a:gs pos="0">');
		expect(out).toContain('<a:gs pos="12346">');
		expect(out).toContain('ang="1"');
	});

	it("X01 writes a radial gradient as a centered circle path, with no angle", () => {
		const out = gradXml({ type: "radial", angle: 45, stops: [{ pos: 0, color: "FFFFFF" }, { pos: 100, color: "000000" }] });
		expect(out).toBe(
			'<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0"><a:srgbClr val="FFFFFF"/></a:gs><a:gs pos="100000"><a:srgbClr val="000000"/></a:gs></a:gsLst>' +
				'<a:path path="circle"><a:fillToRect l="50000" t="50000" r="50000" b="50000"/></a:path></a:gradFill>',
		);
		expect(out).not.toContain("<a:lin");
	});

	it("X01 writes an empty stop list as an empty list", () => {
		expect(gradXml({ type: "linear", angle: 0, stops: [] })).toBe('<a:gradFill rotWithShape="1"><a:gsLst></a:gsLst><a:lin ang="0" scaled="0"/></a:gradFill>');
	});
});

describe("X01 mutation transitionXml", () => {
	it("X01 writes the three simple transitions with their own element", () => {
		expect(transitionXml({ type: "fade" })).toBe('<p:transition spd="med"><p:fade/></p:transition>');
		expect(transitionXml({ type: "push" })).toBe('<p:transition spd="med"><p:push dir="u"/></p:transition>');
		expect(transitionXml({ type: "wipe" })).toBe('<p:transition spd="med"><p:wipe dir="l"/></p:transition>');
	});

	it("X01 writes nothing without a transition, and nothing for a name that is not a known transition", () => {
		expect(transitionXml(null)).toBe("");
		expect(transitionXml(undefined)).toBe("");
		expect(transitionXml({ type: "none" })).toBe("");
		expect(transitionXml({ type: "toString" })).toBe("");
		expect(transitionXml({ type: "__proto__" })).toBe("");
		expect(transitionXml({ type: "hasOwnProperty" })).toBe("");
	});

	it("X01 writes morph as a choice with a fade fallback, with the exact namespaces", () => {
		expect(transitionXml({ type: "morph", dur: 1200, option: "byWord" })).toBe(
			'<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">' +
				'<mc:Choice xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main" Requires="p159">' +
				'<p:transition xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" spd="slow" p14:dur="1200"><p159:morph option="byWord"/></p:transition>' +
				'</mc:Choice><mc:Fallback><p:transition spd="slow"><p:fade/></p:transition></mc:Fallback></mc:AlternateContent>',
		);
	});

	it("X01 keeps the three morph options and falls back to byObject for anything else", () => {
		for (const o of ["byObject", "byWord", "byChar"]) expect(transitionXml({ type: "morph", option: o })).toContain(`<p159:morph option="${o}"/>`);
		for (const o of ["byLine", "", "toString", "BYWORD"]) expect(transitionXml({ type: "morph", option: o })).toContain('<p159:morph option="byObject"/>');
		expect(transitionXml({ type: "morph" })).toContain('<p159:morph option="byObject"/>');
	});

	it("X01 morph duration: default 600, rounded, between 100 and 10000", () => {
		const dur = (d: number | undefined): string | undefined => /p14:dur="(\d+)"/.exec(transitionXml({ type: "morph", ...(d === undefined ? {} : { dur: d }) }))?.[1];
		expect(dur(undefined)).toBe("600");
		expect(dur(0)).toBe("600");
		expect(dur(450.4)).toBe("450");
		expect(dur(450.6)).toBe("451");
		expect(dur(100)).toBe("100");
		expect(dur(99)).toBe("100");
		expect(dur(1)).toBe("100");
		expect(dur(10000)).toBe("10000");
		expect(dur(10001)).toBe("10000");
	});
});

describe("X01 mutation fixTableFrames", () => {
	const tbl = (frame: string, cols: number[], rows: number[]): string =>
		`<p:graphicFrame>${frame}<a:tbl><a:tblGrid>${cols.map((w) => `<a:gridCol w="${w}"/>`).join("")}</a:tblGrid>${rows.map((h) => `<a:tr h="${h}"></a:tr>`).join("")}</a:tbl></p:graphicFrame>`;

	it("X01 leaves a table alone when it has no columns or no rows (the frame guess stays)", () => {
		const noRows = tbl('<a:ext cx="5" cy="6"/>', [10, 20], []);
		const noCols = tbl('<a:ext cx="5" cy="6"/>', [], [7, 8]);
		expect(fixTableFrames(noRows)).toBe(noRows);
		expect(fixTableFrames(noCols)).toBe(noCols);
	});

	it("X01 leaves a frame that holds something else than a table alone", () => {
		const chart = '<p:graphicFrame><a:ext cx="1" cy="2"/><c:chart/></p:graphicFrame>';
		expect(fixTableFrames(chart)).toBe(chart);
	});

	it("X01 fixes each table frame by its own columns and rows, and only the frame's size", () => {
		const a = tbl('<a:off x="1" y="2"/><a:ext cx="1" cy="1"/>', [10, 20], [7]);
		const b = tbl('<a:ext cx="9" cy="9"/>', [100], [1, 2, 3]);
		const out = fixTableFrames(`<x/>${a}<p:graphicFrame><c:chart/></p:graphicFrame>${b}<y/>`);
		expect(out).toContain('<a:off x="1" y="2"/><a:ext cx="30" cy="7"/>');
		expect(out).toContain('<a:ext cx="100" cy="6"/>');
		expect(out.startsWith("<x/>")).toBe(true);
		expect(out.endsWith("<y/>")).toBe(true);
		expect(out).toContain("<p:graphicFrame><c:chart/></p:graphicFrame>");
	});
});

describe("X01 mutation dedupeShapeIds", () => {
	it("X01 gives every repeat a new number above the highest id, counting up", () => {
		const s = '<p:cNvPr id="3" name="a"/><p:cNvPr id="3" name="b"/><p:cNvPr id="3" name="c"/><p:cNvPr id="7" name="d"/>';
		expect(dedupeShapeIds(s)).toBe('<p:cNvPr id="3" name="a"/><p:cNvPr id="8" name="b"/><p:cNvPr id="9" name="c"/><p:cNvPr id="7" name="d"/>');
	});

	it("X01 leaves a part with distinct ids, or none, as it is", () => {
		const s = '<p:cNvPr id="1" name="a"/><p:cNvPr id="2" name="b"/>';
		expect(dedupeShapeIds(s)).toBe(s);
		expect(dedupeShapeIds("<p:sp/>")).toBe("<p:sp/>");
	});

	it("X01 handles ids of several digits", () => {
		expect(dedupeShapeIds('<p:cNvPr id="12"/><p:cNvPr id="105"/><p:cNvPr id="12"/>')).toBe('<p:cNvPr id="12"/><p:cNvPr id="105"/><p:cNvPr id="106"/>');
	});

	it("X01 starts the new numbers above the highest id even when it comes after the repeat", () => {
		expect(dedupeShapeIds('<p:cNvPr id="1"/><p:cNvPr id="1"/><p:cNvPr id="4"/>')).toBe('<p:cNvPr id="1"/><p:cNvPr id="5"/><p:cNvPr id="4"/>');
	});
});

describe("X01 mutation patchFonts and patchPartFonts", () => {
	const fonts = { ea: "EA", latin: "LT", tableLatin: "TL" };

	it("X01 an empty deck language becomes en-US, and a language already on the tag is replaced", () => {
		expect(patchFonts('<a:rPr lang="fr-FR"/>', "LT", "locked", fonts, "")).toContain('<a:rPr lang="en-US">');
		expect(patchFonts('<a:rPr lang="fr-FR" b="1"/>', "LT", "locked", fonts, "ja-JP")).toContain('<a:rPr lang="ja-JP" b="1">');
		expect(patchFonts('<a:rPr lang="fr-FR" b="1"/>', "LT", "locked", fonts, "ja-JP").match(/lang=/g)).toHaveLength(1);
	});

	it("X01 paired tags and self-closing tags each get the fonts exactly once", () => {
		const out = patchFonts('<a:rPr b="1"><a:solidFill/></a:rPr><a:defRPr/>', "LT", "locked", fonts, "en");
		expect(out.match(/<a:latin /g)).toHaveLength(2);
		expect(out.match(/<a:ea /g)).toHaveLength(2);
		expect(out.match(/<a:cs /g)).toHaveLength(2);
	});

	it("X01 attributes of any number, length and spacing on the run properties are kept, and an old language is replaced", () => {
		const out = patchFonts('<a:rPr  lang="fr-FR"   sz="1800" dirty="0" kumimoji="0" b="1"><a:solidFill/></a:rPr><a:endParaRPr  lang="de"  sz="1200"/><a:defRPr   lang="it"/>', "LT", "locked", fonts, "en");
		expect(out).toBe(
			'<a:rPr lang="en"   sz="1800" dirty="0" kumimoji="0" b="1"><a:solidFill/><a:latin typeface="LT"/><a:ea typeface="EA"/><a:cs typeface="LT"/></a:rPr>' +
				'<a:endParaRPr lang="en"  sz="1200"><a:latin typeface="LT"/><a:ea typeface="EA"/><a:cs typeface="LT"/></a:endParaRPr>' +
				'<a:defRPr lang="en"><a:latin typeface="LT"/><a:ea typeface="EA"/><a:cs typeface="LT"/></a:defRPr>',
		);
	});

	it("X01 a font face the run already has is found even when its tag has more attributes", () => {
		const out = patchFonts('<a:rPr><a:latin typeface="Own" pitchFamily="34" charset="0"/></a:rPr>', "LT", "locked", fonts, "en");
		expect(out).toBe('<a:rPr lang="en"><a:latin typeface="Own"/><a:ea typeface="Own"/><a:cs typeface="Own"/></a:rPr>');
	});

	it("X01 locked mode writes the Latin font into latin and cs, the East Asian one into ea", () => {
		expect(patchFonts("<a:rPr/>", "Fira", "locked", fonts, "en")).toBe('<a:rPr lang="en"><a:latin typeface="Fira"/><a:ea typeface="EA"/><a:cs typeface="Fira"/></a:rPr>');
	});

	it("X01 inherit mode writes theme slot references whatever the fonts are", () => {
		expect(patchFonts("<a:rPr/>", "Fira", "inherit", fonts, "en")).toBe('<a:rPr lang="en"><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:rPr>');
		// A run with its own face keeps it in all three slots, also in inherit mode
		expect(patchFonts('<a:rPr><a:latin typeface="Own"/><a:ea typeface="x"/></a:rPr>', "Fira", "inherit", fonts, "en")).toBe(
			'<a:rPr lang="en"><a:latin typeface="Own"/><a:ea typeface="Own"/><a:cs typeface="Own"/></a:rPr>',
		);
	});

	it("X01 table frames take the table font, the rest of the part the normal one", () => {
		const frame = '<p:graphicFrame><a:tbl><a:rPr/></a:tbl></p:graphicFrame>';
		const chartFrame = '<p:graphicFrame><c:chart/><a:rPr/></p:graphicFrame>';
		const out = patchPartFonts(`<a:rPr/>${frame}${chartFrame}<a:rPr/>`, "locked", fonts, "en");
		const latin = [...out.matchAll(/<a:latin typeface="([^"]+)"/g)].map((m) => m[1]);
		expect(latin).toEqual(["LT", "TL", "LT", "LT"]);
		// Nothing but the font tags and the language is added between the pieces
		expect(out.replace(/<a:(latin|ea|cs) [^>]*\/>/g, "").replace(/ lang="en"/g, "")).toBe(`<a:rPr></a:rPr>${frame.replace("<a:rPr/>", "<a:rPr></a:rPr>")}${chartFrame.replace("<a:rPr/>", "<a:rPr></a:rPr>")}<a:rPr></a:rPr>`);
	});

	it("X01 frames are found across line breaks and spaces inside them", () => {
		const frame = "<p:graphicFrame>\n <a:tbl>\n  <a:rPr/>\n </a:tbl>\n</p:graphicFrame>";
		const out = patchPartFonts(`<a:rPr/>${frame}<a:rPr/>`, "locked", fonts, "en");
		expect([...out.matchAll(/<a:latin typeface="([^"]+)"/g)].map((m) => m[1])).toEqual(["LT", "TL", "LT"]);
	});

	it("X01 the table font is for table frames only: a table tag outside a frame does not change the font", () => {
		const out = patchPartFonts("<a:rPr/><a:tbl>", "locked", fonts, "en");
		expect(out).toContain('<a:latin typeface="LT"/>');
		expect(out).not.toContain("TL");
	});
});
