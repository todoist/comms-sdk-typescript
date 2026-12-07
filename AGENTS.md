# Comms SDK TypeScript

`@todoist/comms-sdk`, the TypeScript SDK for the Comms REST API. ESM-only, Node 24 or newer. Its users are other packages and apps, so everything exported from `src/index.ts` is public API.

## Definition of done

- **Done means proven:** a test that failed before the change and passes after, at the public interface: a `CommsApi` client method against MSW handlers, or an exported helper. For a refactor: tests that pin the behaviour, passing before and after. Reading code or a passing compile is not proof.
- **Run `npm run verify` before calling a change done.** It runs every check CI runs on a pull request, in about fifteen seconds, and records the pass. It prints what it cannot see, and when only docs changed it checks just their formatting.
- **Never weaken a check to pass it.** Don't skip, delete or loosen tests, edit lint, type or test config to get green, or use `--no-verify`. If a check looks wrong, say so and stop.
- **Report honestly:** what ran, what it showed, and what you did not verify.

## Skills

Use the matching skill without being asked. They live in `.agents/skills/` (Claude Code reads them through `.claude/skills/`).

- `verify`: before saying a change is done, fixed or ready.
- `fix-bug`: something is broken or wrong.
- `build-feature`: a new client method, endpoint, option or behaviour.
- `refactor`: changing structure without changing behaviour. Other tasks send restructuring here, as a separate change.
- `write-tests`: writing or changing tests; `.agents/skills/write-tests/references/test-rules.md` is the quality bar.
- `learn`: after a correction, to turn it into a check.
- `review-changes`: when the owner says a change is ready for a PR, or asks for a review.

## Review checks

Reviewers, Doistbot included, apply these to every change:

- [Tests](.agents/checks/tests.md): not weakened, new behaviour tested.
- [Architecture](.agents/checks/architecture.md): rules lint can't express.
- [Security](.agents/checks/security.md): API tokens, OAuth secrets, the transport.
- [Privacy and secrets](.agents/checks/privacy.md): this repository is public.
- [Public API](.agents/checks/public-api.md): what consumers see, and the version it releases.
- [Evidence](.agents/checks/evidence.md): claims backed by what ran.

## Pull request descriptions

Fill in [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md) and follow the guidance in its comments. Reviewers are busy and may not know this part of the SDK:

- **Plain language.** Explain the PR as you would out loud to a teammate. Explain any project term the first time you use it.
- **Why and what, not how.** In TL;DR, Why and What changes, don't narrate the diff or name internal files, functions, types or modules. Describe what changes for the code calling the SDK; public methods, arguments and exported types are what callers write, so those are fine.
- **Short.** Open with a one or two sentence TL;DR. If the description no longer fits on one screen, cut it or link to the issue.
- **Diagrams over paragraphs** when a change alters a flow: a before/after Mermaid diagram.
- **Nothing invented.** Don't add sections the template doesn't have, and don't restate test names.
- **Re-read before opening the PR.** Read it as a reviewer who has never seen this code. Cut any sentence that repeats the diff, names an internal symbol, or uses a term you haven't explained.

## Commands

```bash
npm run build       # clean, compile to dist/esm and dist/types, fix the ESM and .d.ts imports
npm run type-check  # tsc --noEmit for src/ and the agent tooling (.agents/scripts)
npm run check       # oxlint + oxfmt --check
npm run check:fix   # oxlint --fix + oxfmt
npm test            # vitest run
npm run verify      # every check CI runs on a pull request (lint, format, types, tests, build)
npm run attw        # how consumers resolve the packed package; the release runs it
```

## Where things live

- `src/comms-api.ts`: `CommsApi`, which holds one client per area of the API (`src/clients/*-client.ts`, all built on `base-client.ts`).
- `src/types/`: entities and requests, with most of their Zod schemas. `src/consts/endpoints.ts`: the API's URLs.
- `src/transport/`: the HTTP client and retries, on sdk-core's transport (`@todoist/sdk-core`).
- `src/index.ts`: the public API. Anything not exported from it is internal.
- Tests sit next to the code (`*.test.ts`). A test file that imports `src/testUtils/msw-setup.ts` has MSW answer its requests, through sdk-core's API mock; fixtures and test IDs are in `src/testUtils/test-defaults.ts`.
- `website/`: the docs site (Docusaurus, with TypeDoc reading `src/index.ts`). `scripts/`: the build's import fixers.

## String Union Types

When defining a string union type, always derive it from a `const` array with `as const`. This gives you both a runtime array and a type from a single source of truth.

### Pattern

```ts
export const EXAMPLE_VALUES = ['a', 'b', 'c'] as const
export type ExampleValue = (typeof EXAMPLE_VALUES)[number]

// If used in a Zod schema:
z.enum(EXAMPLE_VALUES)
```

### Rules

- **Naming**: `SCREAMING_SNAKE_CASE` for const arrays, `PascalCase` for types
- **Export**: Always export const arrays and types
- **Chaining**: Never put `.nullable()` or `.optional()` on the const array — chain those on the schema after `z.enum()`
- **Placement**: Place the const array and type immediately above the first usage
- **Reuse**: If the same values appear in multiple files, define the const array once and import it elsewhere

## Zod Schemas

- **Export**: All Zod schemas should be exported

## Git hooks and agent tooling

- Commits and pushes to `main` are refused by the git hooks. Work on a branch.
- When a turn changes code that `npm run verify` has not passed, the end-of-turn hook (Claude Code, Codex, Cursor) sends you back once. Run verify, or stop on purpose and say what is unverified.
- Agent tooling lives in `.agents/scripts/`. It never ships: `package.json#files` lists only `dist/`, and a test checks the packed package.
- How it all fits together: [`docs/agents.md`](docs/agents.md).
