# Design System

## Intent

This design system is a **contract** for application UI work in this repository.
It is not optional guidance.

The enforcement model is simple: **components are the boundary**.
Application code composes design-system primitives and components with typed props.
It never uses `className`, `style`, or raw HTML elements with styling.

Tailwind CSS is an internal implementation detail of the design-system layer.
Application code does not touch it.

## When implementing or changing UI

1. Read the design-system docs in this directory.
2. Inspect the source of truth under `src/design-system/**`.
3. Compose from primitives and components — do not create thin wrappers.
4. Run `bun run lint:design-system` to verify the contract.

## Document map

- `docs/design-system/rules.md` — hard DO / NEVER policy
- `docs/design-system/tokens.md` — semantic visual language and token roles
- `docs/design-system/patterns.md` — composition patterns (read this first for UI work)
- `docs/design-system/enforcement.md` — local, staged, and CI enforcement contract

## Inventory

### Primitives (layout building blocks)

| Component | Purpose                                                           |
| --------- | ----------------------------------------------------------------- |
| `Stack`   | Vertical flex with semantic gap                                   |
| `Inline`  | Horizontal flex with semantic gap, alignment, wrap                |
| `Grid`    | Named responsive grid layouts (`stats`, `dashboard`, `form`)      |
| `Expand`  | Flex-grow child container                                         |
| `Surface` | Semantic background with border and shadow, as `div` or `section` |

### Controls (one recipe: `foundation/control.ts`)

Every pressable thing is drawn by `controlClass`: 44pt minimum on both edges, caps label at
`text-control`, a short press stamp, a rem-based focus ring, and the toggle state read from
`aria-pressed`. Variants, loudest first: `primary` (one per screen), `secondary` (ink stamp),
`soft` (hairline stamp for dense sets), `quiet` (a declining choice, struck through when pressed),
`ghost` (underlined word: back, close, row actions), `plain` (bare glyph: steppers).

| Component     | Purpose                                                                 |
| ------------- | ----------------------------------------------------------------------- |
| `Button`      | Action button; `block` fills the row, `shape="compact"` for dense sets  |
| `LinkButton`  | A link drawn exactly like a `Button`; opens in place unless told not to |
| `IconButton`  | 44pt square glyph, button or link; `label` is required (name + tooltip) |
| `ChoiceGroup` | One choice from a set: `segmented` orders, `wrap` filters, with counts  |
| `TextField`   | Labeled 44pt input with hint/error                                      |
| `Checkbox`    | Labeled checkbox with a 44pt hit area                                   |

### Components (semantic UI)

| Component    | Purpose                                                                 |
| ------------ | ----------------------------------------------------------------------- |
| `Page`       | Scrolling page: `header` slot for the nameplate, `centered` for notices |
| `Masthead`   | Nameplate: back control, wordmark, trailing action, folio line          |
| `Card`       | Padded surface for content sections                                     |
| `Heading`    | Typography: page, display, section, card                                |
| `Text`       | Typography: body, muted, label, caption, danger + alignment             |
| `PageHeader` | Page title with description and actions                                 |
| `Dialog`     | Every pop-up: scrim, focus trap, title, scrolling body, pinned footer   |
| `EdgeDrawer` | The reading desk: a sheet from the leading edge                         |
| `Notice`     | Transient line with at most one action (Undo, View)                     |
| `EmptyState` | Empty data surface, centred, with an optional way forward               |
| `ErrorState` | Error recovery surface, same layout, one recovery action                |

### Composition, not wrappers

Common layouts like sidebar stacks, group headers, action rows, and paper lists
are expressed by composing primitives (`Stack`, `Inline`, `Expand`).
See `docs/design-system/patterns.md` for examples.

**Do not create single-use wrapper components for layout patterns.**

### Component registry

Every file under `src/design-system/` must be registered in `src/design-system/registry.ts`
with a justification. The linter enforces this — unregistered files fail the build.

Before adding a new component, apply the decision framework in `docs/design-system/rules.md`.

## Source of truth

- `src/design-system/foundation/**` — utility functions and token maps
- `src/design-system/primitives/**` — layout primitives
- `src/design-system/components/**` — semantic UI components
- `src/styles.css` — Tailwind `@theme` tokens and base resets

## Architecture

```
┌─────────────────────────────────────────────┐
│  Application code (routes, features)        │
│  Composes DS primitives + components        │
│  No className, no style, no raw elements    │
├─────────────────────────────────────────────┤
│  Design-system components + primitives      │
│  Typed props → Tailwind utilities internally│
│  Nothing exposes className                  │
├─────────────────────────────────────────────┤
│  Tailwind CSS + @theme tokens               │
│  Semantic values: bg-bg-surface, gap-m, etc │
│  Only used inside src/design-system/**      │
├─────────────────────────────────────────────┤
│  styles.css                                 │
│  @theme tokens, resets, `short` variant     │
└─────────────────────────────────────────────┘
```

## Scope

The design-system contract applies to product UI in:

- `src/routes/**`
- `src/component/**`

Design-system internals under `src/design-system/**` use Tailwind utilities freely.
Application code outside that layer must not.
