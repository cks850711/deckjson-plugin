import { test } from "vitest";

// S01: foreign decks are untrusted; nothing in them may become executable markup.
// Input: a deck whose text runs, chart tooltip strings, element ids and element type fields contain
// `<img src=x onerror=...>`, `<script>`, `"><svg onload=...>` and `javascript:` URLs.
// Setup: render every page into a DOM host (DOM implementation in the test) with a spy that records
// any attempt to run code (a global flag the payloads would set).
// Assert: the spy is never triggered; the host contains no `script` element and no element with an
// `on*` attribute or a `javascript:` URL; the payloads appear as literal text where text is shown;
// ids and types containing markup are either escaped or rejected, never inserted as HTML.
test.todo("S01 HTML in text, tooltips, ids and type fields from a foreign deck does not run code");

// S02: lookups keyed by deck-provided strings must not walk the prototype chain.
// Input: a deck whose shape kind, line style and writing-mode (vertical text) fields are
// "constructor", "__proto__", "toString" and "hasOwnProperty".
// Assert: normalize() and renderPage() do not throw; each such field falls back to the documented
// default; `Object.prototype` is unchanged afterwards; the page still draws its other elements.
test.todo("S02 shape, line and vertical-text fields named constructor do not break opening");
