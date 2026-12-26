/** The first line of main.js. `installed` is given only for a build that goes into a vault. */
export declare function buildBanner(what: { version: string; installed?: { commit: string; time: Date } | undefined }): string;
/** The packages whose code is in main.js, by their npm names. */
export declare const NOTICE_PACKAGES: string[];
/** The contents of THIRD_PARTY_NOTICES.txt, made from the packages installed under `root`. */
export declare function noticesText(root: string): string;
/** THIRD_PARTY_NOTICES.txt as a comment for the end of main.js. */
export declare function noticesComment(root: string): string;
