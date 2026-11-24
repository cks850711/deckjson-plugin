import { test } from "vitest";

// E06: the link syntax of existing notes must keep working.
// Input (parseEmbedTarget on the part after `![[`): "x.deck#page=3", "x.deck#p3", "x.deck#3",
// "x.deck", "x.deck#page=0", "x.deck#page=abc", "x.deck#page=3|600" (size alias), "x.deck#P3".
// Assert: the first three give file "x.deck" and page 3; the plain name gives page 1; out-of-range
// and non-numeric pages fall back to page 1 without throwing; a trailing size alias is split off
// and does not affect the page; the old forms are matched case-insensitively. Then, with a 5-page
// deck, the embed shows page 3 for the first three forms.
test.todo("E06 legacy ![[x.deck#page=N]] links, including #pN and #N, show the requested page");
