/** Numbers between 0 and 1, the same ones every time, so that a failure can be repeated. */
export function dice(seed: number) {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}
