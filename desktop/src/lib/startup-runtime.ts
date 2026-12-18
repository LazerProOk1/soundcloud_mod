/** Only gates local prerequisites. Never treat a slow store as an empty session. */
const LOCAL_STARTUP_TIMEOUT_MS = 8_000;

export async function startupStep<T>(
  label: string,
  work: PromiseLike<T>,
  timeoutMs = LOCAL_STARTUP_TIMEOUT_MS,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Startup timeout: ${label}`)), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

interface HydrationSource {
  hasHydrated(): boolean;
  onFinishHydration(fn: () => void): () => void;
}

export async function waitForHydration(
  store: HydrationSource,
  label: string,
  timeoutMs = LOCAL_STARTUP_TIMEOUT_MS,
) {
  if (store.hasHydrated()) return;
  let unsubscribe: (() => void) | undefined;
  try {
    await startupStep(
      label,
      new Promise<void>((resolve) => {
        unsubscribe = store.onFinishHydration(() => resolve());
        if (store.hasHydrated()) resolve();
      }),
      timeoutMs,
    );
  } finally {
    unsubscribe?.();
  }
}
