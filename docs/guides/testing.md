# Testing Guide

Comprehensive guide to testing in the Effect TanStack Start project using Vitest 4+, @effect/vitest, and browser-based testing.

## Table of Contents

- [Testing Philosophy](#testing-philosophy)
- [Test Types](#test-types)
- [Writing Tests](#writing-tests)
- [Running Tests](#running-tests)
- [Interactive browser and visual checks](#interactive-browser-and-visual-checks)
- [Best Practices](#best-practices)
- [CI/CD Integration](#cicd-integration)

---

## Testing Philosophy

### Test Pyramid

```mermaid
graph TB
    subgraph "Test Pyramid"
        UI[UI/E2E Tests<br/>Few, Critical Paths]
        Integration[Component Tests<br/>Moderate, User Interactions]
        Unit[Unit Tests<br/>Many, Business Logic]
    end

    style UI fill:#ff6b6b
    style Integration fill:#ffd93d
    style Unit fill:#6bcf7f
```

**Our Approach:**

1. **Many Unit Tests** - Fast, Effect-based tests for business logic
2. **Moderate Component Tests** - User interaction testing in real browsers
3. **Few Visual Tests** - Critical UI components across browsers

### Lint Rules As Architectural Tests

Some simplicity guarantees are cheap enough to prove statically.
When a rule is mainly structural, encode it in lint and then verify it with
positive and negative examples.

This repository now uses lint-backed examples to protect a few design
boundaries directly:

- shared helpers receive time as data,
- repositories receive identity generation explicitly,
- route entry modules delegate instead of orchestrating,
- feature `application` and `projections` modules keep clean import boundaries,
- UI modules do not import database code directly,
- module exports remain immutable.

The verification examples live in `src/lint/simple-made-easy-rules.test.ts`.
Treat them as architectural tests: they prove not only that code passes lint,
but that the lint policy matches the design intent.

---

## Test Types

### 1. Effect-Based Unit Tests

Test business logic using Effect and @effect/vitest.

**Location:** `src/*.test.ts`

**Test Flow:**

```mermaid
sequenceDiagram
    participant Test as Test Code
    participant Effect as Effect Runtime
    participant TestCtx as TestContext
    participant Assertion as Assertions

    Test->>Effect: Create Effect
    Effect->>TestCtx: Inject TestContext
    Effect->>Effect: Execute Program
    Effect->>Assertion: Verify Results
    Assertion->>Test: Pass/Fail
```

**Example:**

```typescript
import { expect, it } from "@effect/vitest"
import { Clock, Effect, TestClock } from "effect"

it.effect("simulates time passage", () =>
  Effect.gen(function*() {
    // Start at time 0
    const start = yield* Clock.currentTimeMillis
    expect(start).toBe(0)

    // Advance time by 1 second
    yield* TestClock.adjust("1000 millis")

    // Verify time moved forward
    const end = yield* Clock.currentTimeMillis
    expect(end).toBe(1000)
  }))
```

#### PGlite invariants

For server-side persistence tests, use node-mode cases with an isolated temporary
PGlite directory. Exercise the real repository rather than mocking SQL behavior,
and reopen the repository when persistence across restarts is the invariant.

Keep these tests beside `src/db/reader-state-repository.ts`. Browser tests are
not the right environment for server-side PGlite modules.

### 2. Component Tests

Test React components in real browsers.

**Location:** `src/component/*.test.tsx`

**Test Flow:**

```mermaid
sequenceDiagram
    participant Test as Test Code
    participant Browser as Real Browser
    participant Component as React Component
    participant DOM as Actual DOM

    Test->>Browser: Launch Browser
    Test->>Component: Render Component
    Component->>DOM: Create DOM
    Test->>DOM: Find Elements
    Test->>DOM: Simulate User Actions
    DOM->>Component: Trigger Events
    Component->>DOM: Update UI
    Test->>DOM: Assert Changes
```

**Example:**

```typescript
import { expect, test } from "vitest"
import { render } from "vitest-browser-react"
import { page } from "vitest/browser"

test("form submission", async () => {
  render(<ContactForm />)

  // Interact like a real user
  const nameInput = page.getByLabelText(/name/i)
  await nameInput.fill("John Doe")

  const submitButton = page.getByRole("button", { name: /submit/i })
  await submitButton.click()

  // Verify the result
  await expect.element(page.getByText("Form submitted")).toBeVisible()
})
```

### 3. Visual Regression Tests

Capture and compare screenshots across browsers.

**Location:** `src/visual/*.test.tsx`

**Test Flow:**

```mermaid
graph LR
    Render[Render Component] --> Screenshot[Take Screenshot]
    Screenshot --> Compare{First Run?}
    Compare -->|Yes| Save[Save as Baseline]
    Compare -->|No| Diff[Compare with Baseline]
    Diff --> Result{Match?}
    Result -->|Yes| Pass[Test Passes]
    Result -->|No| Fail[Test Fails]
```

**Example:**

```typescript
import { expect, test } from "vitest"
import { render } from "vitest-browser-react"

test("button visual regression", async () => {
  const screen = render(
    <Button variant="primary">
      Click me
    </Button>,
  )

  // Capture and compare screenshot
  await expect(screen.container).toMatchScreenshot("button-primary")
})
```

---

## Writing Tests

### Effect-Based Tests

#### Basic Test Structure

```typescript
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"

it.effect("test name", () =>
  Effect.gen(function*() {
    // Arrange
    const input = 10

    // Act
    const result = yield* yourFunction(input)

    // Assert
    expect(result).toBe(20)
  }))
```

#### Testing Failures

```typescript
import { expect, it } from "@effect/vitest"
import { Effect, Exit } from "effect"

it.effect("handles errors correctly", () =>
  Effect.gen(function*() {
    const result = yield* Effect.exit(
      Effect.fail("Expected error"),
    )

    expect(result).toStrictEqual(Exit.fail("Expected error"))
  }))
```

#### Using TestClock

```typescript
it.effect("delayed operation", () =>
  Effect.gen(function*() {
    // Start a delayed operation
    const fiber = yield* Effect.fork(
      Effect.delay(Effect.succeed("result"), "5 seconds"),
    )

    // Advance time
    yield* TestClock.adjust("5 seconds")

    // Get result
    const result = yield* Fiber.join(fiber)
    expect(result).toBe("result")
  }))
```

#### Resource Management with Scopes

```typescript
it.scoped("manages resources", () =>
  Effect.gen(function*() {
    const resource = Effect.acquireRelease(
      Effect.succeed("resource"),
      () => Effect.log("cleanup"),
    )

    const value = yield* resource
    expect(value).toBe("resource")
    // Cleanup happens automatically
  }))
```

### Component Tests

#### Accessibility Testing

```typescript
test("accessible form", async () => {
  render(<LoginForm />)

  // Use semantic queries
  const emailInput = page.getByLabelText(/email/i)
  const passwordInput = page.getByLabelText(/password/i)
  const submitButton = page.getByRole("button", { name: /log in/i })

  // Verify ARIA attributes
  await expect.element(emailInput).toHaveAttribute("type", "email")
  await expect.element(passwordInput).toHaveAttribute("type", "password")
})
```

#### User Interaction Patterns

```typescript
test("multi-step form", async () => {
  render(<Wizard />)

  // Step 1
  await page.getByLabelText(/name/i).fill("John")
  await page.getByRole("button", { name: /next/i }).click()

  // Step 2
  await page.getByLabelText(/email/i).fill("john@example.com")
  await page.getByRole("button", { name: /next/i }).click()

  // Step 3 - Review
  await expect.element(page.getByText("John")).toBeVisible()
  await expect.element(page.getByText("john@example.com")).toBeVisible()

  // Submit
  await page.getByRole("button", { name: /submit/i }).click()
  await expect.element(page.getByText("Success")).toBeVisible()
})
```

### Visual Regression Tests

#### Component States

```typescript
test("button states", async () => {
  const { rerender } = render(
    <Button>
      Default
    </Button>,
  )
  await expect(screen.container).toMatchScreenshot("button-default")

  rerender(
    <Button disabled>
      Disabled
    </Button>,
  )
  await expect(screen.container).toMatchScreenshot("button-disabled")

  rerender(
    <Button loading>
      Loading
    </Button>,
  )
  await expect(screen.container).toMatchScreenshot("button-loading")
})
```

#### Responsive Layouts

```typescript
test("responsive navigation", async () => {
  render(<Navigation />)

  // Desktop view
  await page.viewport(1920, 1080)
  await expect(screen.container).toMatchScreenshot("nav-desktop")

  // Tablet view
  await page.viewport(768, 1024)
  await expect(screen.container).toMatchScreenshot("nav-tablet")

  // Mobile view
  await page.viewport(375, 667)
  await expect(screen.container).toMatchScreenshot("nav-mobile")
})
```

---

## Running Tests

### Command Reference

```bash
# Run all tests
bun run test

# Run specific test types
bun run test:unit          # Effect-based unit tests only
bun run test:component     # Component tests only
bun run test:visual        # Visual regression tests only

# Watch mode for development
bun run test:watch

# Update visual regression baselines
bun run test:visual:update

# Baselines in this repo are tracked under src/visual/__screenshots__/.
# Numbered failure captures such as *-1.png are transient and should not be committed.
# Visual tests disable browser file parallelism to reduce local Playwright startup crashes.
# If browser launch failures only reproduce inside a sandboxed agent run, verify once outside the sandbox before treating them as repo regressions.

# Run tests for specific browser
bun run test -- --project=chromium
bun run test -- --project=firefox
bun run test -- --project=webkit

# Run specific test file
bun run test src/component/Button.test.tsx

# Run with coverage
bun run test --coverage
```

### Test Configuration

Configuration in `vite.config.ts`:

```typescript
export default defineConfig({
  test: {
    globals: true,
    browser: {
      enabled: true,
      provider: playwright(),
      headless: true,
      instances: [
        { browser: "chromium", viewport: { width: 1280, height: 720 } },
        { browser: "firefox", viewport: { width: 1280, height: 720 } },
        { browser: "webkit", viewport: { width: 1280, height: 720 } },
      ],
    },
  },
})
```

---

## Interactive browser and visual checks

For a live interaction or visual check, use the Python `eval` extension with its Playwright
`browser` namespace. The extension imports `browser` into the evaluation context; do not spawn a
Node browser process or use a separate vision CLI for these checks.

```python
tab = await browser.open(
    name="feed-check",
    url="http://127.0.0.1:4385/",
    app="chromium",
    viewport={"width": 1440, "height": 900},
    timeout=30,
)
try:
    await tab.waitForSelector(
        "section[aria-label='Academic paper feed']",
        {"timeout": 30000},
    )
    observed = await tab.observe()
    print(observed["url"])
    print(await tab.screenshot())
finally:
    await tab.close()
```

Start an isolated local server with a disposable data directory. Use `observe()` and semantic role
or accessible-name selectors for actual interactions, and `waitFor*`/`page.waitForFunction` inside
`tab.run` for the target state. Never use fixed sleeps or capture an entrance in progress and call
it the final layout. Close tabs in `finally`, and stop owned services and remove temporary
harnesses at the end.

Inspect the returned screenshot directly in the active model, alongside computed styles,
geometry, focus, errors and interaction outcomes. A DOM or OCR description is not a visual
verification. The active model must natively inspect the actual attached image. If the tool
returns no image or the model has no image capability, surface this error instead of delegating
visual interpretation to another model or pretending the check passed:

`ERROR: Native browser image inspection is unavailable. Select a vision-capable model and retry
the visual audit.`

---

## Best Practices

### 1. Test Behavior, Not Implementation

```typescript
// ❌ Bad - Testing implementation
test("sets loading state", async () => {
  const { component } = render(<UserProfile />)
  expect(component.state.loading).toBe(true)
})

// ✅ Good - Testing behavior
test("shows loading indicator", async () => {
  render(<UserProfile />)
  await expect.element(page.getByText("Loading...")).toBeVisible()
})
```

### 2. Use Semantic Queries

```typescript
// ❌ Bad - Fragile selectors
const button = page.getByClass("btn-primary")

// ✅ Good - Semantic queries
const button = page.getByRole("button", { name: /submit/i })
```

### 3. Test User Workflows

```typescript
// ✅ Good - Complete user flow
test("reader can react and advance", async () => {
  render(<App />)

  await page.getByRole("button", { name: /like paper/i }).click()
  await expect
    .element(page.getByRole("button", { name: /unlike paper/i }))
    .toBeVisible()

  await page.getByRole("button", { name: /next paper/i }).click()
  await expect.element(page.getByText(/paper 2 of/i)).toBeVisible()
})
```

### 4. Isolate Test Data

```typescript
// ✅ Good - Each test is independent
test("displays user profile", async () => {
  const testUser = {
    id: "123",
    name: "Test User",
    email: "test@example.com",
  }

  render(<UserProfile user={testUser} />)
  // Test assertions...
})
```

### 5. Handle Async Operations

```typescript
// ❌ Bad - No waiting
test("loads data", async () => {
  render(<DataTable />)
  expect(page.getByText("Data loaded")).toBeVisible()
})

// ✅ Good - Wait for async operations
test("loads data", async () => {
  render(<DataTable />)
  // expect.element auto-retries until element appears
  await expect.element(page.getByText("Data loaded")).toBeVisible()
})
```

---

## CI/CD Integration

### GitHub Actions Example

```yaml
name: Test

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest

    steps:
      - uses: actions/checkout@v4

      - uses: oven-sh/setup-bun@v2
        with:
          bun-version: latest

      - name: Install dependencies
        run: bun install

      - name: Install Playwright browsers
        run: bunx playwright install --with-deps

      - name: Run tests
        run: bun run test
        env:
          CI: true

      - name: Upload test results
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: test-results
          path: |
            .vitest-attachments/
            __screenshots__/
```

### Test Reports

```yaml
      - name: Generate coverage report
        run: bun run test --coverage

      - name: Upload coverage to Codecov
        uses: codecov/codecov-action@v4
        with:
          file: ./coverage/coverage-final.json
```

---

## Debugging Tests

### Using Browser DevTools

```typescript
test("debug with devtools", async () => {
  render(<ComplexComponent />)

  // Tests pause here, browser stays open
  await page.pause()

  // Continue testing...
})
```

### Logging During Tests

```typescript
test("debug with logs", async () => {
  render(<Component />)

  const element = page.getByRole("button")
  console.log("Element count:", element.length)
  console.log("Element text:", await element.textContent())
})
```

### Screenshot on Failure

```typescript
test("captures failure screenshot", async () => {
  render(<Component />)

  try {
    await expect.element(page.getByText("Missing")).toBeVisible()
  } catch (error) {
    await page.screenshot({ path: "failure.png" })
    throw error
  }
})
```

---

## Additional Resources

- [Vitest Documentation](https://vitest.dev)
- [@effect/vitest Documentation](https://effect.website/docs/guides/testing/vitest)
- [Vitest Browser Mode](https://vitest.dev/guide/browser/)
- [Testing Library Best Practices](https://testing-library.com/docs/guiding-principles/)
