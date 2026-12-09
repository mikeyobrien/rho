/**
 * Behavioral tests for startCtxInterval and structural guardrail ensuring
 * extension entrypoints (extensions/<name>/index.ts) do not use raw
 * setInterval() calls that leak and throw on stale ctx after session
 * crash/reload (PR #43 / 073a3ee).
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { startCtxInterval } from "../extensions/lib/ctx-timer.ts";

const TEST_DIR =
	import.meta.dirname ?? path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(TEST_DIR, "..");

let PASS = 0;
let FAIL = 0;

function assert(condition: boolean, label: string): void {
	if (condition) {
		console.log(`  PASS: ${label}`);
		PASS++;
	} else {
		console.error(`  FAIL: ${label}`);
		FAIL++;
	}
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

const RAW_SET_INTERVAL_RE = /\bsetInterval\s*\(/g;

export function findRawSetIntervals(source: string): number[] {
	const lines: number[] = [];
	for (const match of source.matchAll(RAW_SET_INTERVAL_RE)) {
		const idx = match.index ?? 0;
		lines.push(source.slice(0, idx).split("\n").length);
	}
	return lines;
}

async function run(): Promise<void> {
	console.log("\n-- startCtxInterval stops on synchronous throw --");
	{
		let ticks = 0;
		let stoppedErr: unknown = null;
		const handle = startCtxInterval(
			() => {
				ticks++;
				if (ticks === 2) {
					throw new Error("This extension ctx is stale after session reload.");
				}
			},
			15,
			{
				onStop: (err) => {
					stoppedErr = err;
				},
			},
		);

		await sleep(80);
		assert(ticks === 2, `stopped after sync throw (ticks=${ticks})`);
		assert(!handle.active, "handle marks itself inactive after sync throw");
		assert(
			stoppedErr instanceof Error && stoppedErr.message.includes("stale"),
			"onStop receives thrown stale-ctx error",
		);
	}

	console.log("\n-- startCtxInterval stops on async rejection --");
	{
		let ticks = 0;
		let stoppedErr: unknown = null;
		const handle = startCtxInterval(
			async () => {
				ticks++;
				if (ticks === 2) {
					throw new Error("This extension ctx is stale after session crash.");
				}
			},
			15,
			{
				onStop: (err) => {
					stoppedErr = err;
				},
			},
		);

		await sleep(80);
		assert(ticks === 2, `stopped after async rejection (ticks=${ticks})`);
		assert(
			!handle.active,
			"handle marks itself inactive after async rejection",
		);
		assert(
			stoppedErr instanceof Error && stoppedErr.message.includes("stale"),
			"onStop receives rejected stale-ctx error",
		);
	}

	console.log("\n-- startCtxInterval explicit stop() --");
	{
		let ticks = 0;
		let onStopCalls = 0;
		const handle = startCtxInterval(
			() => {
				ticks++;
			},
			15,
			{
				onStop: () => {
					onStopCalls++;
				},
			},
		);

		await sleep(40);
		handle.stop();
		handle.stop();
		const ticksAfterStop = ticks;
		await sleep(50);

		assert(ticksAfterStop >= 1, `ran before stop (ticks=${ticksAfterStop})`);
		assert(
			ticks === ticksAfterStop,
			`no ticks fired after stop (ticks=${ticks})`,
		);
		assert(!handle.active, "handle inactive after stop()");
		assert(onStopCalls === 1, "onStop fires exactly once on repeated stop()");
	}

	console.log("\n-- no raw setInterval() in extensions/*/index.ts --");
	{
		const extRoot = path.join(REPO_ROOT, "extensions");
		const entrypoints = fs
			.readdirSync(extRoot, { withFileTypes: true })
			.filter((d) => d.isDirectory() && d.name !== "lib")
			.map((d) => path.join(extRoot, d.name, "index.ts"))
			.filter((p) => fs.existsSync(p))
			.sort();

		const offenders: string[] = [];
		for (const file of entrypoints) {
			const rel = path.relative(REPO_ROOT, file);
			const src = fs.readFileSync(file, "utf-8");
			for (const line of findRawSetIntervals(src)) {
				offenders.push(`${rel}:${line}`);
			}
		}

		assert(
			offenders.length === 0,
			offenders.length === 0
				? `all ${entrypoints.length} extension entrypoints use startCtxInterval instead of raw setInterval`
				: `raw setInterval() found in ${offenders.join(", ")} — use startCtxInterval() from extensions/lib/ctx-timer.ts so timers self-terminate if ctx becomes stale after a session crash/reload`,
		);
	}

	console.log(`\n=== Results: ${PASS} passed, ${FAIL} failed ===\n`);
	if (FAIL > 0) process.exit(1);
}

run();
