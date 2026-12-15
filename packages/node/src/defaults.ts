export const DEFAULTS = {
  // Constraint: AXG-592 — a discovery answer is held up to 64 KiB; a larger one is a real file and the origin wins.
  originHoldBytes: 64 * 1024,
  // Constraint: an origin 404 is replaced by the core's file, so it is held up to the core's 1 MiB discovery cap.
  notFoundHoldBytes: 1024 * 1024,
};
