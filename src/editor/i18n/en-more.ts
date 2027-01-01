/* The English packs kept apart from en.ts, gathered in one place so en.ts stays under the line limit. */
import type { LanguagePack } from "../i18n";
import { EN_CHART } from "./en-chart";
import { EN_CHART_DATA } from "./en-chartdata";
import { EN_CHART_JSON } from "./en-chartjson";
import { EN_CHARTLOSS } from "./en-chartloss";
import { EN_CONVERT } from "./en-convert";
import { EN_CROP } from "./en-crop";
import { EN_DECK } from "./en-deck";
import { EN_GEOM } from "./en-geom";
import { EN_HELP } from "./en-help";
import { EN_HINTS } from "./en-hints";
import { EN_LINKS } from "./en-links";
import { EN_MENU } from "./en-menu";
import { EN_OPEN } from "./en-open";
import { EN_PRESENT } from "./en-present";
import { EN_RECODE } from "./en-recode";
import { EN_TABLE } from "./en-table";
import { EN_TRANSITION } from "./en-transition";
import { EN_VIDEO } from "./en-video";
import { EN_VIEW } from "./en-view";

export const EN_MORE: LanguagePack = { ...EN_HINTS, ...EN_HELP, ...EN_GEOM, ...EN_CONVERT, ...EN_CROP, ...EN_RECODE, ...EN_VIDEO, ...EN_DECK, ...EN_CHART, ...EN_CHART_DATA, ...EN_CHART_JSON, ...EN_CHARTLOSS,...EN_OPEN, ...EN_TRANSITION, ...EN_LINKS, ...EN_VIEW, ...EN_TABLE, ...EN_MENU, ...EN_PRESENT };
