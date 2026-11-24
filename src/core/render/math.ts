/*! KaTeX 0.18.9 | MIT License | Copyright (c) 2013-2020 Khan Academy and other contributors */
/* Equations. The renderer is injected (RenderOptions.math) so that a missing or broken library only
 * costs the equations: they show their TeX source as plain text and every other element draws. */
import { render as katexRender } from "katex";
import { errorText, type MathLoader, type MathRender, type RenderContext } from "./context";

/* KaTeX with HTML output only: the MathML for export is produced at export time, so the canvas does
   not carry a hidden <math> copy. A TeX error does not throw (throwOnError: false); KaTeX shows the
   source in red instead. `trust` stays false, so \href, \url and \html* do not produce links or
   attributes from the deck. */
const katexMath: MathRender = (tex, target) => {
	katexRender(tex, target, { displayMode: true, throwOnError: false, output: "html" });
};

export const defaultMathLoader: MathLoader = () => katexMath;

/** Renders every queued equation. Never throws: failures leave the TeX source in place and are
 *  reported as problems. */
export async function runMath(ctx: RenderContext): Promise<void> {
	if (!ctx.mathJobs.length) return;
	let draw: MathRender;
	try {
		draw = await ctx.math();
		if (typeof draw !== "function") throw new Error("the equation renderer is not a function");
	} catch (e) {
		for (const job of ctx.mathJobs) ctx.problems.push({ kind: "math", elementId: job.elementId, message: errorText(e) });
		return;
	}
	for (const job of ctx.mathJobs) {
		try {
			draw(job.tex, job.target);
		} catch (e) {
			job.target.textContent = job.tex;
			ctx.problems.push({ kind: "math", elementId: job.elementId, message: errorText(e) });
		}
	}
}
