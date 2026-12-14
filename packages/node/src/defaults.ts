export const DEFAULTS = {
  // Constraint: AXG-592 — a discovery answer is held up to 64 KiB; a larger one is a real file and the origin wins.
  originHoldBytes: 64 * 1024,
};
