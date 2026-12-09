import { frontPageQuery } from "@/api/paper-schema"
import { getPaperFeedSnapshot } from "@/features/papers/application"
import { HydrationBoundary } from "@/lib/atom-hydration"
import { dehydrate } from "@/lib/atom-utils"
import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { AsyncResult } from "effect/reactivity"
import { App } from "./-index/app"
import { dashboardSnapshotAtom } from "./-index/atoms"
import { withRequestReader } from "./-lib/request-reader"
import { pageHead } from "./__root"
import { serverRuntime } from "./api/$"

const getTrendingFeed = createServerFn({ method: "GET" }).handler(
  async () => {
    const snapshot = await serverRuntime.runPromise(
      withRequestReader(
        getPaperFeedSnapshot({
          query: { ...frontPageQuery, sort: "trending" },
          cursor: null,
        }),
      ),
    )

    return [
      dehydrate(
        dashboardSnapshotAtom.remote,
        AsyncResult.success(snapshot),
        Date.now(),
      ),
    ]
  },
)

/**
 * Head entries for the trending edition.
 * @returns The trending title and preview copy.
 */
export const trendingHead = () =>
  pageHead({
    title: "AcademiTok",
    description:
      "The papers the literature and AcademiTok readers are picking up fastest right now, one per screen, flowing into your own feed.",
  })

export const Route = createFileRoute("/trending")({
  head: trendingHead,
  loader: () => getTrendingFeed(),
  component: TrendingRoute,
})

/**
 * Opens the reading deck on the trending edition: the same deck as the front
 * page, hydrated with the trending order.
 * @returns The deck with hydrated atoms.
 */
function TrendingRoute() {
  return (
    <HydrationBoundary state={Route.useLoaderData()}>
      <App />
    </HydrationBoundary>
  )
}
