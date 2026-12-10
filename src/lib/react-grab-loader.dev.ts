/**
 * Development-only react-grab loader for precise pointers. React Grab's
 * overlay takes touch taps on mobile, so the inspector is not started there.
 * Production aliases this module to a no-op.
 *
 * @returns A promise that resolves once the helper is loaded or skipped.
 */
export function loadReactGrab(): Promise<unknown> {
  return window.matchMedia("(pointer: fine)").matches
    ? import("react-grab")
    : Promise.resolve()
}
