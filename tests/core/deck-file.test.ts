import { test } from "vitest";

// F01: save and reopen must be lossless, including fields that are not `data:` URLs.
// Input: a deck whose image `src` is a plain relative path or an `http(s)` URL (not `data:`), whose
// cover field is likewise not `data:`, plus one image that is a `data:` URL; also a deck in the
// container form that keeps assets as separate entries.
// Assert: serialize(parse(text)) parsed again is deep-equal to the first parse (round trip); the
// non-`data:` image and cover values are byte-for-byte what was read; the `data:` image survives;
// a second save of the reopened deck produces identical output (idempotent).
test.todo("F01 save then reopen keeps the content, including non-data: image and cover fields");
