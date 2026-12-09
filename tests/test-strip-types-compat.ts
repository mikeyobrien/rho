/**
 * Verifies every TypeScript source file in cli/, extensions/, web/, and tests/
 * is compatible with Node's native --experimental-strip-types mode:
 *  1. stripTypeScriptTypes(src, { mode: "strip" }) succeeds (no parameter
 *     properties, enums, namespaces, or other non-erasable TS syntax).
 *  2. Relative import/export specifiers resolve to exact files on disk
 *     (catches .js-for-.ts imports that tsx tolerates but Node rejects).
 */

import * as fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const TEST_DIR =
	import.meta.dirname ?? path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(TEST_DIR, "..");
const SCAN_DIRS = ["cli", "extensions", "web", "tests"];

function collectTsFiles(dir: string, out: string[] = []): string[] {
	if (!fs.existsSync(dir)) return out;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (
			entry.name === "node_modules" ||
			entry.name === ".git" ||
			entry.name === ".worktrees"
		) {
			continue;
		}
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			collectTsFiles(full, out);
		} else if (entry.isFile() && entry.name.endsWith(".ts")) {
			out.push(full);
		}
	}
	return out;
}

const RELATIVE_IMPORT_RE =
	/^\s*(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["'](\.[^"']+)["']/gm;

export function checkSourceStripTypes(
	source: string,
	relPath: string,
): string | null {
	try {
		stripTypeScriptTypes(source, { mode: "strip", sourceUrl: relPath });
		return null;
	} catch (err) {
		const msg = err instanceof Error ? err.message : String(err);
		return `${relPath}: ${msg} — replace parameter properties with explicit class fields and avoid non-erasable TS syntax (enum, namespace) so Node --experimental-strip-types can execute this file.`;
	}
}

export function checkRelativeImports(
	source: string,
	absFilePath: string,
	relPath: string,
): string[] {
	const errors: string[] = [];
	const dir = path.dirname(absFilePath);
	for (const match of source.matchAll(RELATIVE_IMPORT_RE)) {
		const spec = match[1];
		const target = path.resolve(dir, spec);
		if (fs.existsSync(target)) continue;

		const tsCandidate = spec.endsWith(".js")
			? `${spec.slice(0, -3)}.ts`
			: `${spec}.ts`;
		const fixHint = fs.existsSync(path.resolve(dir, tsCandidate))
			? `use "${tsCandidate}" instead of "${spec}"`
			: `ensure "${spec}" exists on disk`;
		errors.push(
			`${relPath}: unresolved relative import "${spec}" — ${fixHint} (Node --experimental-strip-types requires the exact on-disk extension).`,
		);
	}
	return errors;
}

const files = SCAN_DIRS.flatMap((dir) =>
	collectTsFiles(path.join(REPO_ROOT, dir)),
).sort();

const failures: string[] = [];
for (const file of files) {
	const rel = path.relative(REPO_ROOT, file);
	const src = fs.readFileSync(file, "utf-8");

	const stripError = checkSourceStripTypes(src, rel);
	if (stripError) failures.push(stripError);

	failures.push(...checkRelativeImports(src, file, rel));
}

console.log(
	`Checked ${files.length} .ts files for Node --experimental-strip-types compatibility`,
);

if (failures.length > 0) {
	console.error("\nStrip-types compatibility failures:");
	for (const failure of failures) {
		console.error(`  FAIL: ${failure}`);
	}
	process.exit(1);
}

console.log("PASS strip-types compatibility");
