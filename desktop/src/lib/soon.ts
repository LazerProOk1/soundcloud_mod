/** Nobody waits longer than this for a server while there is something to show. */
const SOON_MS = 4_000;

/** The answer, or `otherwise` when it does not come in time. */
export const soon = <T, E>(answer: Promise<T>, otherwise: E, ms = SOON_MS): Promise<T | E> =>
  Promise.race([answer, new Promise<E>((resolve) => setTimeout(resolve, ms, otherwise))]);
