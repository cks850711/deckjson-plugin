# Tests

| Layer | What it checks | Where it runs | When |
|---|---|---|---|
| Unit | Logic in `src/core` and `src/editor` | Node, through Vitest; no browser, no Obsidian | Every commit (`npm test`) |
| Comparison | Every page of a reference deck renders and exports the same as the reference implementation | A headless browser | End of each development stage, before a release |
| Smoke | Opening, saving, embedding and exporting a few decks | A disposable Obsidian test vault | Once before each release |

Unit tests mirror the source tree: `tests/core/` for `src/core/`, `tests/editor/` for `src/editor/`.
Each test name starts with the ID of the acceptance item it covers, for example `R02 ...`.

Fixtures built from real-world decks are kept outside this repository in `tests/internal`, which is
not published. Small synthetic fixtures with no real content will be added here as the tests that
need them are written.
