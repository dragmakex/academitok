import { Button } from "@/design-system/components/Button"
import { Checkbox } from "@/design-system/components/Checkbox"
import { ChoiceGroup } from "@/design-system/components/ChoiceGroup"
import { CopyBlock } from "@/design-system/components/CopyBlock"
import { Dialog } from "@/design-system/components/Dialog"
import { EdgeDrawer } from "@/design-system/components/EdgeDrawer"
import { ErrorState } from "@/design-system/components/ErrorState"
import { FeedDeck } from "@/design-system/components/FeedDeck"
import { FeedStateSlide } from "@/design-system/components/FeedStateSlide"
import { Heading } from "@/design-system/components/Heading"
import { IntroSheet } from "@/design-system/components/IntroSheet"
import { LinkButton } from "@/design-system/components/LinkButton"
import { Notice } from "@/design-system/components/Notice"
import { OnboardingSheet } from "@/design-system/components/OnboardingSheet"
import { Page } from "@/design-system/components/Page"
import { PaperPick } from "@/design-system/components/PaperPick"
import { ShortcutSheet } from "@/design-system/components/ShortcutSheet"
import { StatCard } from "@/design-system/components/StatCard"
import { SwipePager } from "@/design-system/components/SwipePager"
import { Text } from "@/design-system/components/Text"
import { TextField } from "@/design-system/components/TextField"
import { media } from "@/design-system/foundation/motion"
import { Expand } from "@/design-system/primitives/Expand"
import { Grid } from "@/design-system/primitives/Grid"
import { Inline } from "@/design-system/primitives/Inline"
import { Stack } from "@/design-system/primitives/Stack"
import { Surface } from "@/design-system/primitives/Surface"
import "@/styles.css"
import * as Array from "effect/Array"
import { beforeEach, expect, onTestFinished, test, vi } from "vitest"
import { render } from "vitest-browser-react"
import { page, userEvent } from "vitest/browser"

const noop = () => {}
const token = "InterdisciplinaryResearchMetadata".repeat(5)
const screens: ReadonlyArray<readonly [number, number]> = [
  [320, 568],
  [375, 667],
  [568, 320],
  [667, 375],
  [390, 844],
  [844, 390],
  [768, 1024],
  [1280, 800],
  [1920, 1080],
  [3840, 2160],
]
const matchMedia = window.matchMedia.bind(window)
beforeEach(() => {
  vi.spyOn(window, "matchMedia").mockImplementation((query) =>
    matchMedia(query === media.reduce ? "(min-width: 0px)" : query)
  )
  onTestFinished(() => {
    vi.restoreAllMocks()
  })
  onTestFinished(() => page.viewport(1280, 720))
})

// Check the actual receiving surface as well as its viewport bounds.
const expectHit = (element: Element, width: number, height: number) => {
  const box = element.getBoundingClientRect()
  expect(box.left, element.textContent ?? "").toBeGreaterThanOrEqual(-1)
  expect(box.top, element.textContent ?? "").toBeGreaterThanOrEqual(-1)
  expect(box.right, element.textContent ?? "").toBeLessThanOrEqual(width + 1)
  expect(box.bottom, element.textContent ?? "").toBeLessThanOrEqual(height + 1)
  const hit = document.elementFromPoint(
    box.left + box.width / 2,
    box.top + box.height / 2,
  )
  expect(hit !== null && element.contains(hit), element.textContent ?? "").toBe(
    true,
  )
}

const expectNoOverflow = (root: Element, width: number) => {
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1)
  expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth + 1)
  for (
    const element of root.querySelectorAll(
      "p, h1, h2, h3, button, [role=group]",
    )
  ) {
    if (element.clientWidth === 0) {
      continue
    }
    expect(element.scrollWidth, element.textContent ?? "").toBeLessThanOrEqual(
      element.clientWidth + 1,
    )
  }
  const floor = 2.75
      * Number.parseFloat(getComputedStyle(document.documentElement).fontSize)
    - 0.5
  for (
    const control of root.querySelectorAll(
      "button, a, input:not([type=checkbox])",
    )
  ) {
    if (control.getClientRects().length === 0) {
      continue
    }
    const box = control.getBoundingClientRect()
    expect(box.height, control.textContent ?? "").toBeGreaterThanOrEqual(floor)
    expect(box.width, control.textContent ?? "").toBeGreaterThanOrEqual(floor)
  }
}

test("partial layouts, forms, choices and readouts reflow long labels at normal and 200 percent text", async () => {
  const original = document.documentElement.style.fontSize
  onTestFinished(() => {
    document.documentElement.style.fontSize = original
  })
  await render(
    <Page>
      <Stack>
        <Surface tone="accent">
          <Inline align="start">
            <Expand>
              <Heading>
                {token}
              </Heading>
              <Text>
                {token}
              </Text>
            </Expand>
            <Button shape="compact" onClick={noop}>
              Read
            </Button>
          </Inline>
        </Surface>
        <ChoiceGroup
          label="Long choices"
          layout="segmented"
          value="one"
          onChange={noop}
          items={[{ key: "one", label: token }, {
            key: "two",
            label: "Most cited research papers",
          }]}
        />
        <Grid layout="stats">
          <StatCard label={token} value={token} helper={token} />
        </Grid>
        <Grid layout="dashboard">
          <Text>
            {token}
          </Text>
          <Text>
            {token}
          </Text>
        </Grid>
        <Grid as="form" layout="form">
          <TextField
            label={token}
            hint={token}
            error={token}
            defaultValue={token}
          />
          <Checkbox label={token} hint={token} />
          <Button type="button">
            Request an email sign-in link
          </Button>
        </Grid>
        <CopyBlock
          label={token}
          text={token}
          actionLabel="Copy citation to clipboard"
          announcement="Copied"
        />
        <ErrorState
          title={token}
          description={token}
          actionLabel="Try loading these papers again"
          onAction={noop}
        />
        <LinkButton href="/privacy">
          Privacy and contact information
        </LinkButton>
      </Stack>
    </Page>,
  )
  for (const scale of ["", "200%"]) {
    document.documentElement.style.fontSize = scale
    for (const [width, height] of screens) {
      await page.viewport(width, height)
      const main = page.getByRole("main").element()
      expectNoOverflow(main, width)
      const checkbox = page.getByRole("checkbox").element().closest("label")
      expect(checkbox?.getBoundingClientRect().height).toBeGreaterThanOrEqual(
        44,
      )
    }
  }
})

test("the welcome sheet keeps Continue visible while its long instructions scroll", async () => {
  await render(
    <IntroSheet
      open
      kicker="How it works"
      title="Welcome to AcademiTok"
      actionLabel="Continue"
      onAction={noop}
      items={Array.range(1, 12).map((index) => ({
        title: `Step ${index}`,
        description: token,
      }))}
    />,
  )
  for (const [width, height] of screens) {
    await page.viewport(width, height)
    const dialog = page.getByRole("dialog").element()
    const action = page.getByRole("button", { name: "Continue" })
    expectHit(action.element(), width, height)
    const last = page.getByText("Step 12", { exact: true }).element()
    last.scrollIntoView({ block: "nearest", behavior: "instant" })
    expectHit(last, width, height)
    expectHit(action.element(), width, height)
    expectNoOverflow(dialog, width)
    await action.click()
  }
})

test("the desk pins Close while long account details and the final action remain reachable", async () => {
  await render(
    <EdgeDrawer open title="Reading desk" onOpenChange={noop}>
      <Stack>
        <Text>
          {token}@example.com
        </Text>
        <TextField label="Email address" defaultValue={token} />
        {Array.range(1, 12).map((index) => (
          <Button key={index} variant="secondary">
            Desk action {index}
          </Button>
        ))}
        <LinkButton href="/privacy">
          Privacy and contact
        </LinkButton>
      </Stack>
    </EdgeDrawer>,
  )
  for (const [width, height] of screens) {
    await page.viewport(width, height)
    const dialog = page.getByRole("dialog").element()
    const close = page
      .getByRole("button", { name: "Close", exact: true })
      .element()
    await expect
      .poll(() => close.getBoundingClientRect().left)
      .toBeGreaterThanOrEqual(0)
    expectHit(close, width, height)
    const last = page
      .getByRole("link", { name: "Privacy and contact" })
      .element()
    last.scrollIntoView({ block: "nearest", behavior: "instant" })
    expectHit(last, width, height)
    expectHit(close, width, height)
    expectNoOverflow(dialog, width)
  }
})

test("onboarding keeps its actions visible and every candidate reachable inside the real deck", async () => {
  const onKeep = vi.fn()
  await render(
    <FeedDeck snap={false}>
      <OnboardingSheet
        header={
          <Stack gap="2xs">
            <Inline align="between" wrap>
              <Text tone="label">
                Set your front page
              </Text>
              <Text tone="label">
                0 of 5 kept
              </Text>
            </Inline>
            <Text tone="muted">
              Keep at least five papers to tune your first edition. Scroll the
              list and stamp Keep or Skip.
            </Text>
          </Stack>
        }
        footer={
          <Inline align="between" wrap>
            <Button variant="secondary">
              Skip this
            </Button>
            <Button>
              Print edition
            </Button>
          </Inline>
        }
      >
        <Stack>
          {Array.range(1, 15).map((index) => (
            <PaperPick
              key={index}
              topic="Political Science"
              title={`Paper ${index}: ${token}`}
              decision={undefined}
              onKeep={onKeep}
              onSkip={noop}
            />
          ))}
        </Stack>
      </OnboardingSheet>
    </FeedDeck>,
  )
  for (const [width, height] of screens) {
    await page.viewport(width, height)
    const root = page
      .getByRole("region", { name: "Set your front page" })
      .element()
    expectNoOverflow(root, width)
    for (const name of ["Skip this", "Print edition"]) {
      expectHit(
        page.getByRole("button", { name, exact: true }).element(),
        width,
        height,
      )
    }
    for (const candidate of root.querySelectorAll("article")) {
      const keep = candidate.querySelector("button")
      if (keep === null) {
        throw new Error("Missing Keep action")
      }
      keep.scrollIntoView({ block: "nearest", behavior: "instant" })
      expectHit(keep, width, height)
    }
    await page
      .getByRole("button", { name: `Keep Paper 15: ${token}`, exact: true })
      .click()
    expect(onKeep).toHaveBeenCalled()
    expectHit(
      page.getByRole("button", { name: "Print edition" }).element(),
      width,
      height,
    )
  }
})

test("a long notice stays above the rail and its Undo target stays hittable", async () => {
  const undo = vi.fn()
  await render(
    <>
      <FeedDeck>
        <FeedStateSlide>
          <ErrorState
            title="No papers available"
            description="Please try again."
            actionLabel="Reload papers"
            onAction={noop}
          />
        </FeedStateSlide>
      </FeedDeck>
      <Notice
        label="Paper removed from saved papers"
        placement="rail"
        action={{ label: "Undo", onAction: undo }}
      />
    </>,
  )
  for (const [width, height] of screens) {
    await page.viewport(width, height)
    const action = page.getByRole("button", { name: "Undo", exact: true })
    expectHit(action.element(), width, height)
    const box = action.element().getBoundingClientRect()
    const rem = Number.parseFloat(
      getComputedStyle(document.documentElement).fontSize,
    )
    expect(box.bottom).toBeLessThanOrEqual(height - 4 * rem)
    expectNoOverflow(action.element().parentElement ?? action.element(), width)
    await action.click()
  }
  expect(undo).toHaveBeenCalledTimes(screens.length)
})

test("shortcut rows wrap long descriptions and keyboard focus stays in their sheet", async () => {
  await render(
    <ShortcutSheet
      open
      title="Keyboard shortcuts"
      onOpenChange={noop}
      items={[
        { keys: "ArrowUp / k", description: token },
        { keys: "ArrowDown / j", description: "Next paper" },
      ]}
    />,
  )
  for (const [width, height] of screens) {
    await page.viewport(width, height)
    const dialog = page.getByRole("dialog").element()
    expectNoOverflow(dialog, width)
    expectHit(
      page.getByRole("button", { name: "Close", exact: true }).element(),
      width,
      height,
    )
  }
  await userEvent.tab()
  await expect
    .element(page.getByRole("button", { name: "Close", exact: true }))
    .toHaveFocus()
})

test("the horizontal pager keeps long page content in its own native scroll surface", async () => {
  await render(
    <FeedDeck snap={false}>
      <SwipePager>
        {[
          <Text key="first">
            {token}
          </Text>,
          <Text key="second">
            Second page
          </Text>,
        ]}
      </SwipePager>
    </FeedDeck>,
  )
  for (const [width, height] of screens) {
    await page.viewport(width, height)
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1)
    const first = page.getByText(token, { exact: true }).element()
    expect(first.scrollWidth).toBeLessThanOrEqual(first.clientWidth + 1)
    const second = page.getByText("Second page", { exact: true }).element()
    second.scrollIntoView({
      block: "nearest",
      inline: "start",
      behavior: "instant",
    })
    expectHit(second, width, height)
  }
})

for (const kind of ["sheet", "desk"]) {
  test(`the ${kind} follows keyboard-sized visual viewport bounds and panning without reflowing pinch zoom`, async () => {
    await page.viewport(320, 568)
    const viewport = window.visualViewport
    if (viewport === null) {
      throw new Error("This browser does not expose the visual viewport")
    }
    const height = vi.spyOn(viewport, "height", "get")
    const offset = vi.spyOn(viewport, "offsetTop", "get")
    const scale = vi.spyOn(viewport, "scale", "get").mockReturnValue(1)
    const contents = (
      <Stack>
        <TextField label="Email address" defaultValue="reader@example.com" />
        <Text>
          {token}
        </Text>
        <Text>
          {token}
        </Text>
      </Stack>
    )
    await render(
      kind === "sheet"
        ? (
          <Dialog
            open
            title="Sign in"
            closeLabel="Close"
            onClose={noop}
            footer={
              <Button block>
                Send sign-in link
              </Button>
            }
          >
            {contents}
          </Dialog>
        )
        : (
          <EdgeDrawer open title="Reading desk" onOpenChange={noop}>
            {contents}
            <Button block>
              Send sign-in link
            </Button>
          </EdgeDrawer>
        ),
    )
    const close = page
      .getByRole("button", { name: "Close", exact: true })
      .element()
    const send = page
      .getByRole("button", { name: "Send sign-in link", exact: true })
      .element()
    for (const [visibleHeight, offsetTop] of [[280, 0], [240, 40], [420, 0]]) {
      height.mockReturnValue(visibleHeight)
      offset.mockReturnValue(offsetTop)
      viewport.dispatchEvent(new Event("resize"))
      viewport.dispatchEvent(new Event("scroll"))
      send.scrollIntoView({ block: "nearest", behavior: "instant" })
      await expect
        .poll(() => send.getBoundingClientRect().bottom)
        .toBeLessThanOrEqual(offsetTop + visibleHeight + 1)
      expect(close.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        offsetTop,
      )
      expectHit(close, 320, offsetTop + visibleHeight)
      expectHit(send, 320, offsetTop + visibleHeight)
    }
    height.mockReturnValue(240)
    scale.mockReturnValue(2)
    viewport.dispatchEvent(new Event("resize"))
    send.scrollIntoView({ block: "nearest", behavior: "instant" })
    expect(send.getBoundingClientRect().bottom).toBeGreaterThan(240)
    expectHit(send, 320, 568)
  })
}
