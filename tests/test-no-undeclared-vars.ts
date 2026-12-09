/**
 * Runs Biome's correctness/noUndeclaredVariables rule across cli/, extensions/,
 * web/, and tests/ using the repo's biome.json. Catches missing imports and
 * out-of-scope variable assignments before they throw ReferenceError at runtime.
 */

import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const TEST_DIR =
	import.meta.dirname ?? path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(TEST_DIR, "..");
const LOCAL_BIOME = path.join(REPO_ROOT, "node_modules", ".bin", "biome");

const [cmd, baseArgs] = fs.existsSync(LOCAL_BIOME)
	? [LOCAL_BIOME, []]
	: ["npx", ["--no-install", "@biomejs/biome"]];

const args = [
	...baseArgs,
	"lint",
	"--only=lint/correctness/noUndeclaredVariables",
	"cli",
	"extensions",
	"web",
	"tests",
];

const result = spawnSync(cmd, args, {
	cwd: REPO_ROOT,
	encoding: "utf-8",
});

if (result.error) {
	console.error(`FAIL: could not run Biome: ${result.error.message}`);
	process.exit(1);
}

if (result.status !== 0) {
	if (result.stdout) process.stderr.write(result.stdout);
	if (result.stderr) process.stderr.write(result.stderr);
	console.error(
		"\nFAIL: undeclared variables detected. Import the missing symbol, remove the out-of-scope reference, or declare intentional browser globals in biome.json overrides.",
	);
	process.exit(1);
}

console.log("PASS no-undeclared-variables");
