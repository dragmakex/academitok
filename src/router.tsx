import { createRouter } from "@tanstack/react-router"
import { createIsomorphicFn } from "@tanstack/react-start"
import { mintScriptNonce } from "./content-security-policy"

// Import the generated route tree
import { routeTree } from "./routeTree.gen"

/**
 * SSR options of one router. The server builds a router per request, so each
 * document gets its own script nonce: the renderer prints it on every script
 * it inlines and the root route sends it in `Content-Security-Policy`. The
 * browser mints nothing; hydration reads the nonce back from the document.
 */
const documentSsr = createIsomorphicFn()
  .server(() => ({ nonce: mintScriptNonce() }))
  .client(() => ({}))

// Create a new router instance
export const getRouter = () => {
  const router = createRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
    ssr: documentSsr(),
  })

  return router
}
