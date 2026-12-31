# Working in Audio Practice

Read [the functionality document](docs/FUNCTIONALITY.md) for current behavior and
[the repository conventions](docs/CONVENTIONS.md) for code organization and checks.

Update the affected rules in the functionality document before changing user-visible
behavior, a public API, a shared model, or a database schema. A refactor, bug fix, or
regression test that preserves documented behavior can use the existing rules.

## TypeScript

- Give functions and methods an explicit return type. Use `void` for functions
  that do not return a value.
- Add a short JSDoc comment to module-level function declarations, including
  unexported helpers. Separate each declaration and its comment from preceding code.
- Put a blank line before an `if` or `return` when another statement precedes it
  in the same block. Put a blank line after an `if` when another statement follows.
  Keep the start of a block and an unbraced `if` body together.
- Keep large static tables, arrays, and configuration at module scope. Use names
  for exports that make their meaning clear at the import site. Use lookup maps
  for fixed keys and `if` statements for predicates. Avoid nested ternaries.
- Use primitive types for individual IDs, timestamps, versions, and cursors.
  Keep serialized values stable.

## Vue and styles

- Use Vue single-file components and the Composition API. Keep derived state in
  computed values. Use watchers for side effects.
- Give feature components named folders and descriptive filenames. Use index
  files for public exports. Keep shared models in the feature's `models/` directory
  and component-specific models next to the component.
- Keep pages focused on layout and state. Extract a self-contained part when it
  owns its own display logic or styles. Pass plain data through props.
- Keep component styles in colocated stylesheets referenced from their components.
  Keep resets, typography, tokens, and app-wide rules in shared stylesheets.
- Keep responsive overrides inside the selector they modify. Separate style groups
  and nested blocks with blank lines. Prefer descriptive class selectors. Use
  element selectors for resets or markup outside the app's control. Use existing
  ARIA or data attributes for state when they already express it.
- Preserve keyboard operation and visible focus.

## Verification

Test user-visible behavior and regressions. Use roles, text, states, and action
outcomes in UI assertions. Review visual layout with screenshots. Run the
relevant checks and report what passed and what was skipped.
