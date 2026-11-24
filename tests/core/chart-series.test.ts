import { test } from "vitest";

// R04: normalizing a deck must accept the single-object form of chart series.
// Input: a deck with a chart element whose `series` is one object `{ name, values }` instead of
// `[{ name, values }]`; a second chart with the usual array; a third with `series` missing.
// Assert: normalize() returns, for the first chart, an array with exactly that one series (same
// name and values, input object not mutated); the array form is unchanged; the missing form
// becomes an empty array; opening the deck (parse -> normalize -> renderPage) throws nothing.
test.todo("R04 a chart whose series is a single object still opens");
