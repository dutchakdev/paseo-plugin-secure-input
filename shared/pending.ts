/** How often the reminder of an open chat asks whether its agent waits for a value. */
export const POLL_MS = 3_000;
export const POLL_CAP_MS = 60_000;

/** The wait before the next question: the pace of the poll, doubled for every failure in a row, up to the cap. */
export function pollDelay(failures: number): number {
  return Math.min(POLL_CAP_MS, POLL_MS * 2 ** failures);
}

/** What was last answered, and about which agent. */
export interface Waiting {
  agentId: string;
  requestId: string;
  name: string | null;
}

/** What the chat of `agentId` may show: only what was answered about that agent. */
export function shownFor<T extends { agentId: string }>(held: T | null, agentId: string): T | null {
  return held !== null && held.agentId === agentId ? held : null;
}
