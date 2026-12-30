/// <reference types="node" />
const KILL = 'SIGKILL';

export function stopGroup(leader: number | undefined): void {
  if (leader === undefined) {
    return;
  }

  try {
    process.kill(-leader, KILL);
  } catch {
    // Constraint: the group may end by itself in the same instant; the close event then settles the outcome.
  }
}
