// Stage 2 (pptx export) unit items. Each todo becomes a real test with the same name when the
// item is built; the comparison items X01-X05 live in the private harness (npm run compare:export).
import { test } from "vitest";

test.todo("X06 a broken chart does not stop the export: the other slides export and the chart becomes a placeholder with a notice");
test.todo("X07 the exported pptx is compressed, so the file is not twice the size");
test.todo("X08 when the equation renderer fails to load, the export writes the equation as text with a notice instead of failing");
