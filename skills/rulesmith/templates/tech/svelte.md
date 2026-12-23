# Overlay · Svelte / SvelteKit

<!--
GENERATOR NOTES — delete this block in the emitted file.

**Status: documentation-sourced, never applied end-to-end.** No audited project
exists for this stack. Each rule traces to svelte.dev or to the documentation of
the tool it names, and carries a `doc:` marker. When this overlay is applied to a
real project for the first time, log what turned out to be wrong and fix the file
here: the file is what the next project copies.

Emit alongside `typescript-javascript.md`, `ui-components.md`, `accessibility.md`
and `data-and-state.md`. The section §SvelteKit applies when `@sveltejs/kit` is a
dependency; drop it otherwise and say so in the report.

Detection: `svelte` or `@sveltejs/kit` in a manifest, or a `svelte.config.*` file.

Verified December 2026: Svelte 5 is the current major (runes: `$state`,
`$derived`, `$effect`, `$props`, `$bindable`; snippets replace slots; event
attributes replace `on:` directives; svelte.dev/docs/svelte/v5-migration-guide).
SvelteKit remote functions were opt-in behind `kit.experimental.remoteFunctions`
through the 2.x line, and SvelteKit 3 was in release candidates in August 2026:
read the project's `@sveltejs/kit` major and its migration guide before writing a
rule about remote functions. Type checking runs with `svelte-check`.
-->

# Svelte / SvelteKit

## Components and Runes

- **A component uses runes**: `let { … } = $props()` for inputs, `$state` for
  local state, `$derived` for a value computed from state. `export let`, `$:`
  and `createEventDispatcher` do not appear in new code. {{doc: Svelte 5
  migration guide.}}
- **Derived state is `$derived`, never an `$effect` that assigns state.** An
  `$effect` is for a side effect outside the component (the DOM, a timer, a
  subscription) and returns its cleanup.
- **Props are typed** (`let { items }: { items: Item[] } = $props()`) and a
  prop is never reassigned; a two-way prop is marked `$bindable()` on purpose.
- **Content passed into a component is a snippet** (`{#snippet}` and
  `{@render}`), and an event handler is a prop (`onclick`, `onsubmit`), not an
  `on:` directive.
- **Shared reactive state lives in a `.svelte.ts` module** that exports a class
  or a function; a module-level `$state` on the server is shared between
  requests and does not hold user data.

## Templates

- **An `{#each}` block over data that can change has a key**
  (`{#each items as item (item.id)}`) (`performance.md` §Lists).
- **`{@html}` never receives a value that a user or an external system can
  influence** without a sanitizer the project names (`security.md`
  §Validation Is Not the Security Boundary).
- **A native element is used where it exists**, and a compiler
  accessibility warning (`a11y_*`) is fixed, not silenced (`accessibility.md`
  §Native Semantics).

## SvelteKit

<!-- Emit this section only where `@sveltejs/kit` is a dependency; delete this section otherwise. -->

- **Data that needs a secret or the database is loaded in `+page.server.ts` or
  `+layout.server.ts`**; a universal `+page.ts` runs in the browser too.
  {{doc: svelte.dev, "Loading data".}}
- **A private value is imported from `$env/static/private` or
  `$env/dynamic/private`**, only in server modules; a value under
  `$env/*/public` is public by name (`security.md` §Secret Scoping).
- **A mutation is a form action or a server endpoint** that validates its input
  with `{{schema library}}` and returns `fail(status, …)` on invalid data; a form
  works without JavaScript and gains `use:enhance` on top (`forms.md`
  §Server Errors).
- **CSRF protection stays on**: `csrf.trustedOrigins` lists origins, it is
  never disabled (`forms.md` §Cross-Site Request Forgery).
- **Authentication runs in `hooks.server.ts`** (`handle`) and puts the user on
  `event.locals`; a `load` that returns private data checks `locals` itself, it
  does not rely on a parent layout having checked (`security.md`
  §Authorization).
- **An error the user sees comes from `error(status, message)`**, and an
  unexpected error is logged in `handleError` without its details reaching the
  page.

## Tests and Gates

- **Components are tested with `{{Vitest}}` and `@testing-library/svelte`**
  through what a user sees; routes and form actions are tested end to end with
  `{{Playwright}}` (`testing.md` §E2E Scope).

| Gate | Command | Blocks |
|---|---|---|
| Types | `{{svelte-check --fail-on-warnings}}` | a type error or a compiler warning |
| Lint | `{{eslint .}}` with `eslint-plugin-svelte` | a rule violation |
| Tests | `{{vitest run}}` | a failing test |
| Build | `{{vite build}}` | a build error |

## Banned Patterns

| Banned | Use instead | Enforced by |
|---|---|---|
| `$effect` that only sets state | `$derived` | review |
| `export let` in a Svelte 5 component | `$props()` | `{{svelte-check}}` |
| `on:click` in new code | the `onclick` attribute | `{{svelte-check}}` |
| `{@html}` with untrusted content | text or a named sanitizer | `{{svelte/no-at-html-tags}}` |
| a private env value in a universal module | a server module | SvelteKit build error |
| `{#each}` over changing data without a key | a keyed each | `{{svelte/require-each-key}}` |
