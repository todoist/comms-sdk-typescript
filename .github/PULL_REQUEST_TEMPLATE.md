<!--
Write this for a teammate who has never worked on this part of the Comms SDK.
Explain it the way you would if they sat next to you: plain words, short
sentences, and any project term explained the first time you use it.

The diff already shows how the code changed, so don't repeat it. In TL;DR, Why
and What changes, don't name internal files, functions, types or modules.
Explain why the PR exists and what changes in behavior: what the methods, their
arguments, their return values and their errors do for the code that calls them.
Public methods, arguments and exported types are what callers write, so name
them when they help. A refactor may name the symbol it moves or renames when
that is the point of the PR.

This repository is public. Don't link internal threads, documents or private
repositories, and don't paste real user data or tokens.

If the description doesn't fit on one screen, cut it or link to the issue. Omit
sections that don't apply, with their headings and placeholders. Remove all
instructional HTML comments from the final PR description.

The PR title becomes the squash commit and sets the release: `feat:` is a minor,
`fix:` and `perf:` a patch, and `!` (as in `feat!:`) a major. Other types don't
release.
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
Describe what changes in behavior, not in the code. A before/after example of a
call and its result often says more than paragraphs. For a change to a flow, use
a before/after Mermaid diagram.

If callers must change anything, such as a method, an argument, a return value
or an exported type, say what they change and mark the title with `!`.

Add only if relevant, one sentence each: a trade-off, a known gap.

If the PR is part of a stack, describe only what it adds on top of the PR below it.
-->

## 🔗 Reference

<!-- GitHub issues (Closes #...) and related PRs. -->

## 🧪 Test plan

<!--
Steps a reviewer can run, with checkboxes for what to check. Call the changed
method on a test account from a build of this branch, or install the packed
package in an app. Don't list `npm run verify` or other checks CI runs.

End with a "Not verified:" line for anything you couldn't check, such as the
real Comms API or an app built against the change. If manual testing doesn't
apply, replace the steps with a brief reason, e.g. "Not applicable: this PR only
changes tests; green CI is enough."

Example:
1. Build this branch and call the changed method from a short script.
    - [ ] It returns the new field.
    - [ ] Calls without the new argument behave as before.
-->
