import { describe, expect, it } from "vitest";
import { DrawQueue } from "../../src/shell/draw-queue";

// Draws of all embeds run one at a time, with a turn of the event loop before each.

const turn = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe("E05 draws one at a time", () => {
	it("E05 runs tasks in order, never two at once, yielding before each", async () => {
		const log: string[] = [];
		let yields = 0;
		const q = new DrawQueue(async () => {
			yields++;
			await turn();
		}, () => undefined);
		let running = 0;
		const task = (name: string) => async () => {
			running++;
			expect(running).toBe(1);
			log.push(`start ${name}`);
			await turn();
			log.push(`end ${name}`);
			running--;
		};
		q.add(task("a"));
		q.add(task("b"));
		q.add(task("c"));
		expect(log).toEqual([]);
		await q.idle();
		expect(log).toEqual(["start a", "end a", "start b", "end b", "start c", "end c"]);
		expect(yields).toBe(3);
	});

	it("E05 a failing task is reported and the next one still runs", async () => {
		const errors: unknown[] = [];
		const q = new DrawQueue(turn, (e) => errors.push(e));
		let ran = false;
		q.add(() => Promise.reject(new Error("boom")));
		q.add(async () => {
			ran = true;
		});
		await q.idle();
		expect(ran).toBe(true);
		expect(errors.map((e) => (e as Error).message)).toEqual(["boom"]);
	});

	it("E05 after stop, tasks that have not started are dropped", async () => {
		const q = new DrawQueue(turn, () => undefined);
		const ran: string[] = [];
		q.add(async () => {
			ran.push("a");
		});
		q.stop();
		q.add(async () => {
			ran.push("b");
		});
		await q.idle();
		expect(ran).toEqual([]);
	});
});
