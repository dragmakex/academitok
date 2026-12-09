# Design System Patterns

## Composition over components

The design system provides a small set of primitives and semantic components.
Application code composes them to build any layout.

**Do not create wrapper components for common layouts.**
Instead, compose `Stack`, `Inline`, `Grid`, and `Expand` directly.

## Page layout

```tsx
<Page>
  <Stack gap="xl">
    <PageHeader title="…" description="…" />
    {/* page sections */}
  </Stack>
</Page>
```

## Cards and surfaces

```tsx
<Card>
  <Stack gap="m">
    <Heading as="h2" tone="section">
      Title
    </Heading>
    <Text tone="muted">
      Description
    </Text>
  </Stack>
</Card>
```

Surface tones: `default`, `subtle`, `accent`, `danger`.

## Two-column dashboard layout

```tsx
<Grid layout="dashboard">
  <Card>
    {/* primary content */}
  </Card>
  <Stack gap="l">
    {/* sidebar sections */}
  </Stack>
</Grid>
```

## Stats row

```tsx
<Grid layout="stats">
  <StatCard label="Total" value={42} />
  <StatCard label="Active" value={10} tone="accent" />
</Grid>
```

## Forms

```tsx
<Grid layout="form" as="form" onSubmit={handleSubmit}>
  <TextField label="Title" value={title} onChange={…} />
  <TextField label="Due date" type="date" value={date} onChange={…} />
  <Button type="submit">Add</Button>
</Grid>
```

Or for simpler inline forms:

```tsx
<Inline gap="s" align="start" wrap>
  <TextField label="Title" value={title} onChange={…} />
  <Button type="submit">Add</Button>
</Inline>
```

## Content with actions (panel title rows, group headers)

Use `Inline align="between"` — no wrapper component needed:

```tsx
<Inline align="between">
  <Stack gap="2xs">
    <Heading as="h2" tone="section">
      Title
    </Heading>
    <Text tone="muted">
      Description
    </Text>
  </Stack>
  <Button variant="secondary">
    Action
  </Button>
</Inline>
```

## Lists

Use `Stack` with the appropriate gap:

```tsx
<Stack gap="s">
  {items.map(item => <PaperItem key={item.id} paper={item} />)}
</Stack>
```

## Controls

One `primary` per screen: the action the screen exists for (Read the paper, Print edition,
Continue). Everything else is `secondary`, `soft`, `quiet` or `ghost`. Toggles pass
`aria-pressed` and the recipe draws the state; never style a pressed state by hand.

```tsx
<Button block>Send me a link</Button>
<LinkButton variant="secondary" href="/saved">Saved clippings</LinkButton>
<LinkButton href={paper.url} target="_blank">Read the paper</LinkButton>
<IconButton icon={Heart} label="Like paper" aria-pressed={liked} onClick={like} />
```

A glyph alone never names a control: `IconButton` requires `label`, which is also its tooltip.
Icons come from `lucide-react` at `1.25rem` (they scale with the root like everything else).

## One choice from a set

`ChoiceGroup` replaces tabs used as filters. Few mutually exclusive orders read as a segmented row;
a long filter list wraps. Choosing the chosen key does nothing.

```tsx
<ChoiceGroup label="Order" layout="segmented" value={sort} items={orders} onChange={setSort} />
<ChoiceGroup label="Filter by topic" value={topic} items={topics} onChange={setTopic} />
```

## Printed pages

Every page off the deck carries the same chrome: the nameplate with a back control at the leading
edge, named for the screen it returns to, and at most one action at the trailing edge.

```tsx
<Page
  header={
    <Masthead
      back={backToFrontPage}
      left="The morgue file"
      trailing={exportLink}
    />
  }
>
  …
</Page>
```

A single message (sign-in result, not found) is `centered`.

## Pop-ups

Every pop-up is a `Dialog`: title row, scrolling body, pinned footer, focus trapped, Escape closes.
Pass `closeLabel` for a sheet the reader dismisses; omit it for one that closes by its own action.

```tsx
<Dialog
  open={open}
  title="Keyboard shortcuts"
  closeLabel="Close"
  onClose={close}
>
  …
</Dialog>
```

## Empty, loading, and error states

Every major data surface must define all three states:

```tsx
<EmptyState title="No items" description="Add one to get started." action={…} />
<ErrorState title="Failed" description="…" actionLabel="Retry" onAction={retry} />
<Text tone="label">Loading…</Text>
```

## Sidebar stacks

Just a `Stack` with wider spacing:

```tsx
<Stack gap="l">
  <RecentActivity />
  <Card>
    …
  </Card>
</Stack>
```

## Destructive actions

- Act at once and offer Undo in a `Notice` (hide a clipping, remove a saved one); do not ask first.
- Keep the action in the same place on every row (`ghost`, after the row's other actions).
- A notice floats above the controls it answers (`placement="rail"` on the deck), never over them.
