export interface CtxIntervalHandle {
	readonly active: boolean;
	stop: () => void;
}

export interface StartCtxIntervalOptions {
	onStop?: (err?: unknown) => void;
}

/**
 * Starts an interval whose callback touches a pi ExtensionContext.
 * If the callback throws synchronously or rejects asynchronously (e.g. stale
 * ctx after a session crash/reload where session_shutdown never fired), the
 * interval clears itself instead of throwing on every subsequent tick.
 */
export function startCtxInterval(
	callback: () => void | Promise<void>,
	intervalMs: number,
	options?: StartCtxIntervalOptions,
): CtxIntervalHandle {
	let active = true;
	let timer: ReturnType<typeof setInterval> | null = null;

	const stop = (err?: unknown) => {
		if (!active) return;
		active = false;
		if (timer !== null) {
			clearInterval(timer);
			timer = null;
		}
		options?.onStop?.(err);
	};

	timer = setInterval(() => {
		if (!active) return;
		try {
			const result = callback();
			if (result && typeof (result as PromiseLike<void>).then === "function") {
				void Promise.resolve(result).catch((err) => {
					stop(err);
				});
			}
		} catch (err) {
			stop(err);
		}
	}, intervalMs);

	return {
		get active() {
			return active;
		},
		stop: () => stop(),
	};
}
