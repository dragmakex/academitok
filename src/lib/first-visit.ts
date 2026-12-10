/** Storage key of the deck's first-visit swipe hint. */
export const swipeHintKey = "academitok_swipe_hint_seen"

/**
 * Claims something a browser is shown once: true the first time a key is
 * asked for, false ever after. A browser that keeps no storage (private
 * mode, storage blocked) cannot remember, so it is shown the thing again
 * rather than never.
 * @param storage - Reads the store; reading `localStorage` itself can throw.
 * @param key - What is being claimed.
 * @returns Whether this is the first claim.
 */
export function claimOnce(
  storage: () => Pick<Storage, "getItem" | "setItem">,
  key: string,
): boolean {
  try {
    const store = storage()
    if (store.getItem(key) !== null) {
      return false
    }
    store.setItem(key, "1")
    return true
  } catch {
    return true
  }
}
