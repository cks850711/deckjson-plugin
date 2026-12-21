/** New text of manifest.json and versions.json for `target`; throws when `target` is not x.y.z or is older than a listed version. */
export declare function carryVersion(manifestText: string, versionsText: string, target: string): { manifest: string; versions: string };
/** Writes the two files under `dir`; nothing is written when the check fails. */
export declare function bumpFiles(dir: string, target: string): void;
