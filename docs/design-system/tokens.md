# Design System Tokens

## Intent

Tokens express the visual language semantically.
They are declared in the `@theme` block of `src/styles.css` and consumed via Tailwind utilities inside design-system components.

Application code never references tokens directly.
It uses component props like `tone`, `gap`, and `variant` which map to the right tokens internally.

## Color roles

Semantic color tokens available as Tailwind classes (e.g. `bg-bg-surface`, `text-text-primary`):

- `--color-bg-canvas` — page background
- `--color-bg-surface` — card and panel background
- `--color-bg-subtle` — secondary surface background
- `--color-bg-accent` — accent-tinted background
- `--color-bg-danger` — danger-tinted background
- `--color-bg-success` — success-tinted background
- `--color-text-primary` — primary text
- `--color-text-secondary` — secondary text
- `--color-text-muted` — muted text
- `--color-text-on-accent` — text on accent surfaces
- `--color-border-default` — standard border
- `--color-border-strong` — emphasized border
- `--color-border-danger` — danger border
- `--color-accent-solid` — primary accent
- `--color-danger-solid` — danger accent
- `--color-success-solid` — success accent
- `--color-accent-wash` — light accent wash
- `--color-success-wash` — light success wash
- `--color-danger-wash` — light danger wash
- `--color-focus-ring` — focus indicator

## Spacing scale

Semantic spacing tokens available as Tailwind classes (e.g. `gap-m`, `p-l`, `px-xs`):

- `--spacing-2xs` — 0.25rem
- `--spacing-xs` — 0.5rem
- `--spacing-s` — 0.75rem
- `--spacing-m` — 1rem
- `--spacing-l` — 1.5rem
- `--spacing-xl` — 2rem
- `--spacing-2xl` — 3rem
- `--spacing-touch` — 2.75rem, Apple's 44pt hit target (`min-h-touch`, `size-touch`)

These map to layout rhythm, not arbitrary pixel values.

## Radius and elevation

The sheet is printed: `--radius-*` are `0rem` and `--shadow-*` are `none`. Depth comes from rule
weight only — a 1px hairline inside a module, a `0.125rem` heavy rule at module boundaries.

## Scale

Every size is rem-based, heavy rules and focus rings included (`border-[0.125rem]`,
`outline-[0.125rem]`), because above a 1920×1080 canvas the root font size grows with the screen:
a 4K panel must lay out like 1080p at twice the size. Only hairlines stay at 1px.

The `short:` variant (`max-height: 32rem`, a phone on its side) is where a full-height surface
drops furniture — tags, prompts — before it drops content.

There is no dark mode: the paper is printed once.

## Type roles for caps print

- `text-meta` — 0.6875rem (11px, the smallest size Apple sets legible text at), 0.14em tracking:
  kickers, folio lines, tags, stamps
- `text-control` — 0.75rem, 0.14em tracking: every control label

Nothing on the sheet is set below `text-meta`.

## Typography roles

Typography is expressed through component props:

- `Heading tone="page"` — page title
- `Heading tone="display"` — prominent metric or summary value
- `Heading tone="section"` — section title
- `Heading tone="card"` — card title
- `Text tone="body"` — body text
- `Text tone="muted"` — de-emphasized text
- `Text tone="label"` — field labels
- `Text tone="caption"` — small helper text
- `Text tone="danger"` — error text
- `Text align="start" | "center"` — semantic text alignment when content needs centering
