// @ts-check
/* Lint rules for this repo. Besides Obsidian's official review rules, this file enforces the
 * layering described in CLAUDE.md:
 *
 *   src/shell  -> src/editor -> src/core      (imports may only point inward)
 *
 * - core and editor never import `obsidian` (or any other host module), and never reach for
 *   page-wide globals (window, document, localStorage, ...). Only the shell talks to the host.
 * - core never imports editor or shell; editor never imports shell.
 * - Files stay under 400 lines, functions under 60.
 *
 * Exceptions live in exactly one place, eslint-exceptions.json, and that list is only allowed to
 * shrink. Inline `eslint-disable` comments are switched off (noInlineConfig) so they cannot be
 * used as a second, unlisted exception list.
 */
import { readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import obsidianmd from "eslint-plugin-obsidianmd";

/** @typedef {{ files: string[], rules: string[], reason: string }} LintException */
/** @type {{ exceptions: LintException[] }} */
const exceptionList = JSON.parse(readFileSync(new URL("./eslint-exceptions.json", import.meta.url), "utf8"));

/* Exact module names go in `paths`: a gitignore-style pattern such as "fs" would also match a
   relative import of some local "fs" module. Scoped host packages need a pattern. */
const HOST_MODULES = ["obsidian", "electron"];
const HOST_SCOPES = ["@codemirror/*", "@lezer/*"];
const NODE_MODULES = [...builtinModules, ...builtinModules.map((m) => `node:${m}`)];

/* Page-wide state outside a single editor instance. Each one is either shared by every open tab
   (storage, the document, the window), owned by the host (app, activeDocument), or not present in
   Node, where core is tested. The shell reaches them through the Obsidian API instead. */
const PAGE_GLOBALS = [
  "window", "self", "globalThis", "global", "top", "parent", "frames", "opener",
  "document", "activeDocument", "activeWindow", "app",
  "localStorage", "sessionStorage", "indexedDB", "caches", "cookieStore",
  "navigator", "location", "history", "screen", "customElements",
  "addEventListener", "removeEventListener", "dispatchEvent",
  "matchMedia", "getComputedStyle", "getSelection",
  "requestAnimationFrame", "requestIdleCallback", "setInterval",
  "fetch", "XMLHttpRequest", "WebSocket", "EventSource", "BroadcastChannel",
].map((name) => ({ name, message: "Only src/shell may touch page-wide globals; pass what you need in from the shell." }));

const NO_GLOBAL_SYNTAX = [
  { selector: "TSModuleDeclaration[kind='global']", message: "Do not declare globals outside src/shell." },
  {
    selector: "CallExpression[callee.property.name=/^(add|remove)EventListener$/][callee.object.property.name=/^(ownerDocument|defaultView|body|documentElement|doc|win)$/]",
    message: "Bind events to the instance's own root element, not to its document or window.",
  },
  { selector: "ImportExpression", message: "No dynamic import outside src/shell." },
  { selector: "CallExpression[callee.name='require']", message: "No require() outside src/shell." },
  { selector: "TSImportEqualsDeclaration", message: "No import = require() outside src/shell." },
];

/** @param {string[]} layers @param {string} from */
function importRules(layers, from) {
  return {
    "no-restricted-imports": ["error", {
      paths: [
        ...HOST_MODULES.map((name) => ({ name, message: `${from} must not import host modules; only src/shell may.` })),
        ...NODE_MODULES.map((name) => ({ name, message: `${from} runs in a browser; do not import Node built-ins.` })),
      ],
      patterns: [
        { group: HOST_SCOPES, message: `${from} must not import host modules; only src/shell may.` },
        ...layers.map((layer) => ({
          regex: `(^|/)${layer}(/|$)`,
          message: `${from} must not import from src/${layer}; imports point inward (shell -> editor -> core).`,
        })),
      ],
    }],
  };
}

const NODE_SCRIPTS = ["eslint.config.mjs", "esbuild.config.mjs", "vitest.config.mjs", "scripts/*.mjs"];

export default defineConfig([
  globalIgnores(["node_modules", "dist", "coverage", "main.js", "tests/internal", "docs/internal"]),
  {
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "error" },
  },
  ...obsidianmd.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        /* The project service refuses more than 8 files that only match allowDefaultProject; the
           9th file in scripts/ (version-bump.mjs) tipped it over. Raising the ceiling does not
           switch any rule off: those files are still linted with the same rules. */
        projectService: {
          allowDefaultProject: NODE_SCRIPTS,
          maximumDefaultProjectFileMatchCount_THIS_WILL_SLOW_DOWN_LINTING: 24,
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: NODE_SCRIPTS,
    languageOptions: { globals: globals.node },
  },
  {
    files: ["src/**/*.ts"],
    rules: {
      "max-lines": ["error", { max: 400 }],
      "max-lines-per-function": ["error", { max: 60 }],
    },
  },
  {
    files: ["tests/**/*.ts"],
    rules: { "max-lines": ["error", { max: 400 }] },
  },
  {
    files: ["src/core/**/*.ts"],
    rules: {
      ...importRules(["editor", "shell"], "src/core"),
      "no-restricted-globals": ["error", ...PAGE_GLOBALS],
      "no-restricted-syntax": ["error", ...NO_GLOBAL_SYNTAX],
    },
  },
  {
    files: ["src/editor/**/*.ts"],
    rules: {
      ...importRules(["shell"], "src/editor"),
      "no-restricted-globals": ["error", ...PAGE_GLOBALS],
      "no-restricted-syntax": ["error", ...NO_GLOBAL_SYNTAX],
    },
  },
  // The single exception list. Keep this block last so an entry overrides everything above it.
  ...exceptionList.exceptions.map((e) => ({
    files: e.files,
    rules: Object.fromEntries(e.rules.map((rule) => [rule, "off"])),
  })),
]);
