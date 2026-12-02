import { getTrendingPapers } from "@/features/papers/application"
import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { withRequestReader } from "./-lib/request-reader"
import { TrendingPage } from "./-trending/trending"
import { pageHead } from "./__root"
import { serverRuntime } from "./api/$"

const getTrending = createServerFn({ method: "GET" }).handler(
  () => serverRuntime.runPromise(withRequestReader(getTrendingPapers)),
)

/**
 * Head entries for the trending page.
 * @returns The trending title and preview copy.
 */
export const trendingHead = () =>
  pageHead({
    title: "AcademiTok",
    description:
      "The papers of the last twelve months that the literature cites fastest, lifted by what AcademiTok readers liked, saved and opened this week.",
  })

export const Route = createFileRoute("/trending")({
  head: trendingHead,
  loader: () => getTrending(),
  component: TrendingRoute,
})

/**
 * Renders the trending page from the loader's ranked papers.
 * @returns Trending route.
 */
function TrendingRoute() {
  return <TrendingPage papers={Route.useLoaderData()} />
}
