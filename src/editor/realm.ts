/* What a node is, asked of the node itself instead of "is it an instance of this window's class".
 *
 * A deck tab dragged into a pop-out window carries its DOM to that window's document, and the page now
 * has nodes of two windows: the ones made before the move are of the first window's classes, the ones
 * the renderer makes after it are of the second's. `node instanceof win.Element` is then wrong for one
 * of the two whichever window is asked (T01: the Escape of a text block drawn after the move was
 * ignored for that reason). These tell by the node's own properties, which are the same in every window. */
const XHTML = "http://www.w3.org/1999/xhtml";

export const isNode = (x: unknown): x is Node => typeof x === "object" && x !== null && typeof (x as Node).nodeType === "number";

export const isElement = (x: unknown): x is Element => isNode(x) && x.nodeType === 1;

export const isHtml = (x: unknown): x is HTMLElement => isElement(x) && x.namespaceURI === XHTML;

const isHtmlTag = (x: unknown, tag: string): boolean => isHtml(x) && x.localName === tag;

export const isInput = (x: unknown): x is HTMLInputElement => isHtmlTag(x, "input");

export const isSelect = (x: unknown): x is HTMLSelectElement => isHtmlTag(x, "select");

export const isTextArea = (x: unknown): x is HTMLTextAreaElement => isHtmlTag(x, "textarea");
