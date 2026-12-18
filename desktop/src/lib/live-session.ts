// Keep credentials out of query keys. A generation also distinguishes A → B → A.
let sessionId: string | null = null;
let revision = 0;
const listeners = new Set<() => void>();

export const getSessionId = () => sessionId;
export const getSessionRevision = () => revision;
export function subscribeSession(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function setSessionId(id: string | null) {
  if (sessionId === id) return;
  sessionId = id;
  revision++;
  for (const listener of listeners) listener();
}
