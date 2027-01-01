import { test } from 'node:test';

/**
 * `test` for a table of cases, some of which show a mistake that is not corrected yet: those are
 * marked as todo with the reason. `bugs`: the reason, then the names of the tests it breaks.
 */
export function withKnownBugs(bugs: Record<string, string[]>) {
  const reasons = new Map(
    Object.entries(bugs).flatMap(([reason, names]) => names.map((name) => [name, reason])),
  );
  const check = (name: string, run: () => void | Promise<void>) => {
    const todo = reasons.get(name);
    reasons.delete(name);
    return test(name, todo ? { todo } : {}, run);
  };
  /** Call it after the last case: a reason that no test has any more is out of date. */
  check.done = () => {
    if (reasons.size > 0) throw new Error(`No such tests: ${[...reasons.keys()].join('; ')}`);
  };
  return check;
}
