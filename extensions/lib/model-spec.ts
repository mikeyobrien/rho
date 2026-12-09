export interface ParsedModelSpec {
	provider: string;
	id: string;
}

/**
 * Parses a "provider/model-id" spec, preserving multi-part model IDs such as
 * "openrouter/openai/gpt-5.4-mini" (provider="openrouter", id="openai/gpt-5.4-mini").
 */
export function parseModelSpec(raw: string): ParsedModelSpec | null {
	const trimmed = raw.trim();
	if (!trimmed) return null;

	const parts = trimmed.split("/");
	if (
		parts.length < 2 ||
		!parts[0] ||
		!parts.slice(1).every((part) => part.length > 0)
	) {
		return null;
	}

	return {
		provider: parts[0],
		id: parts.slice(1).join("/"),
	};
}
