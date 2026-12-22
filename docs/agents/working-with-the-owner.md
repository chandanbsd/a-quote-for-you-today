# Working with the owner

Read this first in every session. It covers who you write for, who decides what, and how to report.

## The reader

The owner is an Angular and C# developer, early in their career, who is new to React Native, Expo, Go, Rust, Tauri and Electron. They read every PR, so write for learning as well as for review.

- Explain an idea the first time it appears: in the PR's "Concepts in this PR" section, and in the code as a comment on the *why*. Give the nearest Angular or C# comparison and say where it stops holding.
- `docs/tutorial` is the long form of the same explanations. Link to a chapter instead of repeating it.
- Choose the plain solution. When the clever one is better, say why in one sentence.

## Who decides

| The owner decides | You decide, and record |
|---|---|
| Scope, and anything that changes how the work is done: branching, release, CI, tooling | The order of the work, names, small conflicts between a plan and the code |
| Anything that persists or ships: the app identifier (it names the notes folder), deploys, store submissions, schema changes | How to fix a finding the owner asked you to fix |
| What to do with a finding that cannot be fixed: dismiss an alert, accept a risk | Whether a dependency can move without breaking its consumer (test it and show the result) |
| Merging | Opening PRs, marking them ready, rewriting descriptions |

A **ruling** is a decision you took on the owner's behalf. Put each one in the PR description under "Rulings I made", with what it costs if it was wrong.

**Put a decision to the owner as a numbered list.** Each item names the options and gives your recommendation first, with one reason. The owner answers by number ("1. yes  2. Elaborate"). *Elaborate* means: explain the trade-off again in plain words, then recommend again.

## Work while the owner is busy

When the owner is busy with something else ("while I work on the above"), do everything that does not need them, as stacked PRs, and hand over the rest. Their steps are merging, deploying, `eas build` and `eas submit`, anything that asks for an Apple, Google or GitHub login, accepting agreements and dismissing alerts. For each, give the exact command or click path.

When the work changes what the owner is about to do (a `main` that no longer installs, a changed deploy order), say so in the first lines of the message, before the summary.

## Reporting

Open with what the owner has to do, then the evidence.

1. Decisions needed, in the numbered form above.
2. What is open for merge, in merge order, with hazards (deploy order, a build that fails until a PR lands).
3. What was verified, as command and result.
4. What was **not** verified, with the reason and the check the owner can run.
5. Rulings made, and findings left on purpose with their reasons.

State a changed promise plainly ("the worktree I kept was wiped by the system's temp cleanup; nothing is lost, it is all on `main`"). Keep status lines short during long runs. Link PRs in full, one command per code block.

## What the owner has praised

Stacked PRs. Descriptions that teach (diagrams, concepts, how to review). Guides and tutorial chapters written in the same stack as the feature. Honest "not verified" lists. Keep all four on every task.

## Where lessons live

Claude's personal memory stays on one machine, so a lesson that should bind every session goes into these guides, in the PR that taught it, with its reason. Remove a rule when its reason is gone.
