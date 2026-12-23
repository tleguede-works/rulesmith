# Overlay · Vue

<!--
GENERATOR NOTES — delete this block in the emitted file.

**Status: documentation-sourced, never applied end-to-end.** No audited project
exists for this stack. Each rule traces to vuejs.org, to nuxt.com or to the
documentation of the tool it names, and carries a `doc:` marker. When this overlay
is applied to a real project for the first time, log what turned out to be wrong
and fix the file here: the file is what the next project copies.

Emit alongside `typescript-javascript.md`, `ui-components.md`, `accessibility.md`
and `data-and-state.md`. This file supplies the Vue mechanisms. The section
§Nuxt applies when `nuxt` is a dependency; drop it otherwise and say so in the
report.

Detection: `vue` or `nuxt` in a manifest, or a `nuxt.config.*` file.

Verified December 2026: Vue 3.5 is the stable line; 3.6, which brings Vapor Mode
(an opt-in compilation without the virtual DOM), was in release candidates in
autumn 2026 (github.com/vuejs/core/releases). Check the `latest` tag of `vue` on
npm before writing a version. 3.5 added `useTemplateRef`, `useId`,
`onWatcherCleanup` and destructured props that stay reactive (vuejs.org, API
reference). Type checking runs with `vue-tsc`; linting with `eslint-plugin-vue`.
Vapor Mode is a decision (`architecture.md` §Decisions), not a default.
-->

# Vue

## Components

- **A component is a single-file component with `<script setup lang="ts">`**;
  the Options API is not used in new code. {{doc: vuejs.org, "Composition API
  FAQ".}}
- **Props are typed with `defineProps<{…}>()`** and never mutated; a child
  changes a parent's value through an emitted event or `defineModel()`.
- **Emits are declared with `defineEmits<{…}>()`**, so every event a component
  sends has a type.
- **A component renders; it does not fetch.** Data access lives in a composable
  or a store, and a screen component composes them (`data-and-state.md`
  §The Single Client).
- **Reusable stateful logic is a composable**, a `useX` function in
  `{{src/composables/}}` that returns refs and cleans up what it starts.

## Reactivity

- **Derived state is `computed`**, never a `watch` that writes another ref.
  A `watch` or `watchEffect` is for a side effect, and it cleans up with
  `onWatcherCleanup` or the returned stop function.
- **`ref` is the default**; `reactive` is for an object that is never
  reassigned or destructured, because destructuring a `reactive` loses
  reactivity.
- **A template ref is read with `useTemplateRef`**, and the DOM is touched only
  after `onMounted`.

## Templates

- **`v-for` has a `:key` that is a stable id**, never the index of a list that
  can reorder (`performance.md` §Lists).
- **`v-if` and `v-for` are never on the same element**: filter in a `computed`
  or wrap in a `<template>`. {{doc: vuejs.org, style guide, priority A.}}
- **`v-html` never receives a value that a user or an external system can
  influence** without a sanitizer the project names (`security.md`
  §Validation Is Not the Security Boundary).
- **A native element is used where it exists** (`<button>`, `<a href>`,
  `<label for>`) before a `div` with a handler (`accessibility.md` §Native
  Semantics).

## State

- **Shared client state lives in `{{Pinia}}`** stores, one per concern, written
  as setup stores; a store does not hold server data that a query cache owns
  (`data-and-state.md` §Server State vs UI State).
- **`provide`/`inject` uses typed `InjectionKey`s**, and a component never
  reaches into a parent with `$parent`.

## Nuxt

<!-- Emit this section only where `nuxt` is a dependency; delete this section otherwise. -->

- **Data that a page renders on the server is loaded with `useFetch` or
  `useAsyncData`** with an explicit key, so the payload is reused on hydration
  and not fetched twice. {{doc: nuxt.com, "Data fetching".}}
- **A secret lives in `runtimeConfig`, never in `runtimeConfig.public`**,
  which ships to the browser (`security.md` §Secret Scoping).
- **A server route in `server/api/` validates its input** before use and
  returns errors with `createError` and a status code (`error-codes.md`
  §Wire Format).

## Tests and Gates

- **Components are tested with `{{Vitest}}` and `@vue/test-utils`** (or Testing
  Library), through what a user sees and does, not through the component's
  internal refs (`testing.md` §Behaviour, Not Implementation).

| Gate | Command | Blocks |
|---|---|---|
| Types | `{{vue-tsc --noEmit}}` | a type error in a script or a template |
| Lint | `{{eslint .}}` with `eslint-plugin-vue` recommended rules | a template or script rule violation |
| Tests | `{{vitest run}}` | a failing test |
| Build | `{{vite build}}` or `{{nuxt build}}` | a build error |

## Banned Patterns

| Banned | Use instead | Enforced by |
|---|---|---|
| mutating a prop | an emitted event or `defineModel()` | `{{vue/no-mutating-props}}` |
| `v-if` with `v-for` on one element | a `computed` filter | `{{vue/no-use-v-if-with-v-for}}` |
| `v-for` without `:key` | a stable id as key | `{{vue/require-v-for-key}}` |
| `v-html` with untrusted content | text interpolation or a named sanitizer | `{{vue/no-v-html}}` |
| a `watch` that only sets another ref | `computed` | review |
| destructuring a `reactive` object | `toRefs` or `ref` | review |
