<!--
Write this for a teammate who has never worked on this part of the Comms SDK.
Explain it the way you would if they sat next to you: plain words, short
sentences, and any project term explained the first time you use it.

The diff already shows how the code changed, so don't repeat it. In TL;DR, Why
and What changes, don't name internal files, helpers, modules or schemas.
Explain why the PR exists and what changes in behavior: what the SDK does for
the apps and packages that call it. Public API names (`CommsApi` methods,
options, exported types) are what callers write, so name them when they help.
A refactor may name the symbol it moves or renames when that is the point.

If the description doesn't fit on one screen, cut it or link to the issue.
Omit sections that don't apply, with their headings and placeholders.
Remove all instructional HTML comments from the final PR description.
-->

<!--
The PR title becomes the commit message and sets the release version:
`feat:` a minor, `fix:` or `perf:` a patch, `!` (e.g. `feat!:`) a major.
`docs:`, `chore:`, `test:`, `refactor:` and `ci:` don't release.
-->

## ⚡ TL;DR

<!-- One or two sentences a reviewer can read in a few seconds. Don't repeat them in Why. -->

## 🤔 Why

<!--
What problem does this solve, or which feature is it part of? What happens today
without it? Ground it in the issue, the request or a measurement; don't invent a
problem. If a number helps, show it, and say how you measured it.
-->

## 🛠 What changes

<!--
Describe what changes for callers, not in the code. For a change to a flow, a
before/after example or a Mermaid diagram often says more than paragraphs.

If callers must change their code (a breaking change), say what they change.

Add only if relevant, one sentence each: a trade-off, a known gap, and any detail
reviewers should keep in mind.

If the PR is part of a stack, describe only what it adds on top of the PR below it.
-->

## 🔗 Reference

<!-- GitHub issues (Closes #...) and related PRs. This repository is public: no internal links. -->

## 🧪 Test plan

<!--
Steps a reviewer can run to see the change work, with checkboxes for what to check.
For example: call the method against the Comms API with a test token, or install
the packed package in an app, and check the result. Don't list `npm run verify`
or restate test names; CI shows them.

Add a "Not verified" line for anything you couldn't check: the real Comms API,
the docs site build, a consumer app built against the change.

If manual testing does not apply, replace the steps with a brief reason, e.g.
"Not applicable: this PR only changes tests; green CI is sufficient."
-->
