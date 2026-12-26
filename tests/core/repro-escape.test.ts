// @vitest-environment happy-dom
// Reproductions from the stage 2 review: strings from a deck written into the XML of the pptx without
// escaping. Every case failed before the fix. Needs the system xmllint.
import JSZip from "jszip";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { exportPptx } from "../../src/core/export/pptx";
import { installFakeCanvas } from "./render-dom";
installFakeCanvas();
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
execFileSync("xmllint", ["--version"], { stdio: "pipe" }); // missing: say so, instead of calling every part malformed
const dir = mkdtempSync(join(tmpdir(), "djp-repro-"));
async function parts(deck: unknown): Promise<Record<string, string>> {
  const z = await JSZip.loadAsync((await exportPptx(deck, { doc: document, lang: "en" })).bytes);
  const out: Record<string, string> = {};
  for (const n of Object.keys(z.files)) if (/\.(xml|rels)$/.test(n)) out[n] = await z.files[n]!.async("string");
  return out;
}
function malformed(p: Record<string, string>): string[] {
  return Object.entries(p).filter(([, s]) => { const f = join(dir, "x.xml"); writeFileSync(f, s); try { execFileSync("xmllint", ["--noout", f], { stdio: "pipe" }); return false; } catch { return true; } }).map(([n]) => n);
}
const page = (elements: unknown[]) => ({ id: "p1", elements });
const img = (link: unknown) => ({ id: "im", type: "image", x: 0, y: 0, w: 10, h: 10, dataUrl: PNG, link });
const ax = { xAxis: { type: "category", data: ["a"] }, yAxis: { type: "value" }, series: [{ type: "bar", data: [1] }] };
describe("XML escaping of deck strings", () => {
  it("image link with an ordinary & in the URL keeps every part well-formed", async () => {
    expect(malformed(await parts({ format: "deckjson", version: 1, pages: [page([img({ url: "https://www.example.com/search?q=a&hl=en" })])] }))).toEqual([]);
  });
  it("chart (image) link with & keeps every part well-formed", async () => {
    expect(malformed(await parts({ format: "deckjson", version: 1, pages: [page([{ id: "c", type: "chart", x: 0, y: 0, w: 200, h: 100, option: ax, link: { url: "https://x.example/?a=1&b=2" } }])] }))).toEqual([]);
  });
  it("local video cover link with & keeps every part well-formed", async () => {
    expect(malformed(await parts({ format: "deckjson", version: 1, pages: [page([{ id: "v", type: "video", mode: "local", x: 0, y: 0, w: 100, h: 60, src: { name: "a.mp4" }, link: { url: "https://x.example/?a=1&b=2" } }])] }))).toEqual([]);
  });
  it("an image link URL cannot add relationships of its own", async () => {
    const url = 'https://ok.example/" TargetMode="External"/><Relationship Id="rId900" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/oleObject" Target="file://attacker.example/share/x.bin" TargetMode="External"/><Relationship Id="rId901" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://ok.example/';
    const p = await parts({ format: "deckjson", version: 1, pages: [page([img({ url })])] });
    expect(p["ppt/slides/_rels/slide1.xml.rels"]).not.toMatch(/<Relationship Id="rId900"/);
  });
  it("a run font name cannot add XML to the slide", async () => {
    const f = 'Arial"/></a:rPr><a:t>INJECTED</a:t></a:r><a:r><a:rPr lang="en-US"><a:latin typeface="Arial';
    const p = await parts({ format: "deckjson", version: 1, pages: [page([{ id: "t", type: "text", x: 0, y: 0, w: 200, h: 40, paras: [{ runs: [{ text: "hello", fontFace: f }] }] }])] });
    expect(p["ppt/slides/slide1.xml"]).not.toContain("<a:t>INJECTED</a:t>");
  });
  it("a font name with a quote in a table cell keeps the slide well-formed", async () => {
    expect(malformed(await parts({ format: "deckjson", version: 1, pages: [page([{ id: "tb", type: "table", x: 0, y: 0, colW: [100], rowH: [30], cells: [[{ text: "", runs: [{ text: "x", fontFace: 'A"B' }] }]] }])] }))).toEqual([]);
  });
  it("deck fonts with a quote keep the slide well-formed", async () => {
    expect(malformed(await parts({ format: "deckjson", version: 1, fonts: { latin: 'L"x', ea: "E&y", tableLatin: "T<z" }, pages: [page([{ id: "t", type: "text", x: 0, y: 0, w: 100, h: 30, text: "x" }])] }))).toEqual([]);
  });
  it("company AT&T keeps docProps/app.xml well-formed", async () => {
    expect(malformed(await parts({ format: "deckjson", version: 1, company: "AT&T", pages: [page([{ id: "t", type: "text", x: 0, y: 0, w: 100, h: 30, text: "x" }])] }))).toEqual([]);
  });
});
