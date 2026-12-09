/**
 * Tests for shared provider/model-id parsing and regression guard against
 * ad-hoc split("/") + length === 2 checks that break multi-part model IDs
 * (e.g. openrouter/openai/gpt-5.4-mini; issue #39 / PR #41).
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { parseModelSpec } from "../extensions/lib/model-spec.ts";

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

function assertEq(actual: unknown, expected: unknown, label: string): void {
	const ok = JSON.stringify(actual) === JSON.stringify(expected);
	if (ok) {
		console.log(`  PASS: ${label}`);
		PASS++;
	} else {
		console.error(
			`  FAIL: ${label} — got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`,
		);
		FAIL++;
	}
}

function collectTsFiles(dir: string, out: string[] = []): string[] {
	if (!fs.existsSync(dir)) return out;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (entry.name === "node_modules" || entry.name === ".git") continue;
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) collectTsFiles(full, out);
		else if (entry.isFile() && entry.name.endsWith(".ts")) out.push(full);
	}
	return out;
}

const RIGID_SLASH_SPLIT_RE =
	/\.split\(\s*["']\/["']\s*\)[\s\S]{0,120}?\.length\s*(?:===|!==|==|!=)\s*2\b/g;

export function findRigidSlashSplits(source: string): number[] {
	const lineNumbers: number[] = [];
	for (const match of source.matchAll(RIGID_SLASH_SPLIT_RE)) {
		const idx = match.index ?? 0;
		const line = source.slice(0, idx).split("\n").length;
		lineNumbers.push(line);
	}
	return lineNumbers;
}

console.log("\n-- parseModelSpec --");
assertEq(
	parseModelSpec("anthropic/claude-haiku-4-5"),
	{ provider: "anthropic", id: "claude-haiku-4-5" },
	"parses standard provider/model-id",
);
assertEq(
	parseModelSpec("openrouter/openai/gpt-5.4-mini"),
	{ provider: "openrouter", id: "openai/gpt-5.4-mini" },
	"parses 3-segment OpenRouter model ID",
);
assertEq(
	parseModelSpec("openrouter/anthropic/claude-haiku-4.5"),
	{ provider: "openrouter", id: "anthropic/claude-haiku-4.5" },
	"parses dotted 3-segment model ID",
);
assertEq(
	parseModelSpec("  proxy/org/family/model-v1  "),
	{ provider: "proxy", id: "org/family/model-v1" },
	"trims whitespace and preserves deeper model paths",
);
assertEq(parseModelSpec(""), null, "rejects empty string");
assertEq(parseModelSpec("gpt-5"), null, "rejects bare model without provider");
assertEq(parseModelSpec("/gpt-5"), null, "rejects missing provider");
assertEq(parseModelSpec("openai/"), null, "rejects trailing slash");
assertEq(
	parseModelSpec("openrouter//gpt-5"),
	null,
	"rejects empty middle segment",
);

console.log(
	'\n-- no rigid two-part split("/") model parsing in cli/extensions --',
);
{
	const files = ["cli", "extensions"].flatMap((dir) =>
		collectTsFiles(path.join(REPO_ROOT, dir)),
	);
	const offenders: string[] = [];
	for (const file of files) {
		const rel = path.relative(REPO_ROOT, file);
		const src = fs.readFileSync(file, "utf-8");
		for (const line of findRigidSlashSplits(src)) {
			offenders.push(`${rel}:${line}`);
		}
	}
	assert(
		offenders.length === 0,
		offenders.length === 0
			? `no rigid two-part split("/") parsing across ${files.length} files`
			: `found rigid two-part split("/") at ${offenders.join(", ")} — use parseModelSpec() from extensions/lib/model-spec.ts so multi-part model IDs (e.g. openrouter/openai/gpt-5.4-mini) work`,
	);
}

console.log(`\n=== Results: ${PASS} passed, ${FAIL} failed ===\n`);
if (FAIL > 0) process.exit(1);
