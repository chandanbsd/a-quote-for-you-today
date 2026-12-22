# Stacked PRs: the mechanics

AGENTS.md §2 holds the rules (one idea per PR, base chaining, naming, no merging). This guide holds the commands that work on this repository, and the reasons behind the habits.

**Words used here.** *Tip*: the last commit of a branch. *Gate*: a command whose output decides pass or fail. *Append-only*: fixing by adding commits, never by rewriting a pushed one.

## Steps

1. **Work in a worktree off `origin/main`**, in the session scratchpad, so the owner's checkout keeps the branch and files they are using.

   ```bash
   git fetch origin
   git worktree add --detach "$SCRATCH/wt-<topic>" origin/main
   ```

   Done when `git status` in the owner's checkout reads the same as when you started. Push early: the system cleans the scratchpad after a few days, so nothing unique may live only there.

2. **Check the base before building on it.** `main` moves while you work (Dependabot merges, the owner merges). Fetch, then run the install and the area's gates on the base. Done when you know whether the base is green; if it is not, repairing it is PR 1.

3. **Slice and order.** One idea per PR. Order: the repair of a broken base first (it is independent and unblocks builds), then foundations, then behaviour, then the docs that describe them, then cross-cutting follow-ups on top. Done when each PR has a one-sentence purpose and passes its gates without the PRs above it.

4. **Commit** in the prefix style (`feat(api):`, `fix(app):`, `build(app):`, `fix(deploy):`, `docs(tutorial):`, `test:`, `refactor:`). The body says why: the failure and who sees it, then what changed and what was checked. The message ends after the body (AGENTS.md §2 rules out attribution lines). Write it to a file and commit with `git commit -F <file>` to keep its layout.

5. **Gate every tip.** Switch to each branch and run its gates; a stack that is green only at the top hides a PR that cannot merge alone. Done when each tip has a recorded result in its description. A small script that switches to each branch and prints the type check, the test totals, the tutorial checker's last line and the last line of `tutorial_numbers.py` (tutorial-upkeep.md) is worth the ten minutes: a dry run of the numbers is what showed that one PR's counts had been taken before its new files were staged.

6. **Register the stack.**

   ```bash
   gh stack link <number-or-branch> <branch> <branch>    # bottom to top
   gh pr ready <n>                                       # for each PR it created
   ```

   `gh stack link` pushes the branches, opens a PR for any branch that has none (with the right base chain), and creates or extends a native stack. It needs no local tracking. A numeric first argument that is an existing stack number appends the rest to the top of that stack. It opens the PRs as **drafts** with titles taken from the branch name, so mark them ready and set the titles (pr-descriptions.md). A fresh stack from local branches also works as `gh stack init <b1> <b2>` followed by `gh stack submit --auto --open`. Run `gh pr edit` inside a git repository; elsewhere it fails with "not a git repository". Done when this prints positions 1..N and the right bases:

   ```bash
   gh api graphql -f query='query { repository(owner:"OWNER", name:"REPO") { pullRequest(number:N) { baseRefName stackEntry { position } } } }'
   ```

7. **Describe** every PR (pr-descriptions.md), and re-apply all descriptions whenever the stack grows, because each carries the stack table.

8. **Repair after publishing.** Review feedback is fixed in the PR it belongs to, and the PRs above it are rebased, as AGENTS.md §2 says: `git rebase --onto <fixed lower> <old lower> <upper>`, then `git push --force-with-lease` for every rebased branch, bottom to top. That rewrites pushed history, so run it when the owner has asked for the review fix. A permission mode may deny it (it denied `git commit --amend` on a pushed branch); treat a denial as a question for the owner. A fix that is cross-cutting, or found after the owner has read the PRs (a file-map row for the whole stack, a note for all), goes in as a new PR on top and needs no rewrite.

9. **Hand over the merge.** Merging and auto-merge are the owner's. When a lower PR merges, retarget the next (`gh pr edit <n> --base main`) and rebase it as AGENTS.md §2 says. Put merge-order and deploy-order hazards at the top of the affected descriptions.

   **When the owner merges a different stack first,** your open stack needs rebasing onto the new `main`, and the owner may already have done part of it with GitHub's own rebase. The lower PRs then carry new SHAs, committed by `GitHub`, and the first PR that conflicts is left behind (on 2026-10-24 it rebased five of seven and left the sixth `CONFLICTING`). So fetch and compare each remote tip with your local one before you touch anything:

   ```bash
   git fetch origin
   git rev-parse <lower> origin/<lower>        # write the OLD local tip down; the same SHA twice means nobody rewrote it
   git branch -f <lower> origin/<lower>        # adopt the remote for each branch GitHub rebased
   git rebase --onto origin/<rebased lower> <old tip of that lower> <branch>    # replay the ones left behind, bottom to top
   git push --force-with-lease=<branch>:<old remote sha> origin <branch>
   ```

   Write each old local tip down before you move a branch: the replay needs the old tip of the lower branch, because that is the commit your branch was built on (for a PR with one commit it is also `<branch>~1`). Resolve a conflict in the PR where it arises, and gate every tip again. Done when `gh pr view <n>` shows each PR `MERGEABLE` with its own commits only, the gates pass at every tip, and each description has a "Rebased on <date>" paragraph and the new checker numbers.

## Why the habits exist

- A native stack gives the owner the map and the merge order in GitHub; plain base-chained PRs work but show no map.
- A base that does not install turns every PR above it red for a reason none of them caused. Checking first moves that cost into one PR.
- A fix appended on top leaves every reviewed PR as the owner read it.
- Comparing remote and local tips before a rebase matters because a rebase from stale local branches fights GitHub's rewrite: it replays commits GitHub already replaced, and the leased push is what refuses if anything moved in between.
