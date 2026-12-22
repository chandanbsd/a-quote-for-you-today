# Keeping the tutorial and the guides honest

`docs/tutorial` describes the tip of the code for a reader who knows Angular and C#. It is part of the feature: a PR that changes what a chapter says updates the chapter in the same PR. The owner values guides that are built with the feature, not after it.

## The gate

```bash
git add -A
python3 docs/tutorial/tools/check_tutorial.py
```

It prints `0 problem(s)` when every excerpt is verbatim, every relative link and anchor resolves, every chapter is in the README, and every source file is on the file map. Run `git add` first: the file-map check reads `git ls-files`, so a new file is invisible until it is tracked.

When the checker is red on the base for a reason that is not yours, fix it in the PR that touches the cause, or in a PR on top, and say so in the description. (A Dependabot config file once sat unmapped for weeks.)

## What the checker enforces

- A bold path directly above a code fence (`` **`path/in/repo`** ``) makes that fence a **verbatim excerpt**. Every non-blank line must occur in the file, in order; lines adjacent in the block must be adjacent in the file; a comment-only line with an ellipsis (`// ...`) marks a gap. Whitespace is ignored, so dedenting is fine. A fence with no caption is an illustration and goes unchecked.
- `AGENTS.md` and `app/AGENTS.md` are quoted in chapters 21 and 23. Add to those files without moving the quoted lines, or update the chapter in the same PR.
- A new tracked file under `api/`, `app/`, `desktop/` or `.github/`, or at the root, needs a row in `docs/tutorial/25-file-map.md`. Tests, lock files, generated icons, assets and `docs/` are exempt.

## Numbers: run the tool

The checker cannot see a number. `tutorial_numbers.py` can: it measures every number the chapters quote about the app and about the tutorial itself, finds the sentence that quotes it, and compares the two.

```bash
python3 docs/tutorial/tools/tutorial_numbers.py            # report: chapter, line and verdict of every quoted number
python3 docs/tutorial/tools/tutorial_numbers.py --write    # also replace the numbers that are stale
git add -A                                                 # stage the chapters it changed
```

Done when the last line reads `0 differ`, `0 not found` and `0 problem(s)`. It runs the app's tests itself on a cold cache, so run `npm ci` in `app/` first; a quiet machine needs half a minute. `--jest-json <file>` reuses the results of an earlier run. The method for each number is in the tool's header and its tests, not in this guide, so the two cannot drift apart.

| Verdict | Meaning | You |
|---|---|---|
| `match` | The chapter says what the files hold | nothing |
| `differs` | The number is stale | `--write`, then read `git diff` |
| `known difference` | A number the method has never reproduced, left alone on purpose | name it in the PR; `--write` does not touch it |
| `not compared` | A run time. It depends on what else the machine is doing (the same suite took 68 s on a busy machine and 26 s on a quieter one, against the chapters' 22), so it is shown and never compared or rewritten | change "about N seconds" by hand when a quiet machine says it moved by more than a few seconds |
| `not found`, `ambiguous` | The sentence a quote points at was reworded or moved, or matches twice | change that quote's pattern in `QUOTES` in the tool, in the same PR; the tool's tests fail until you do |
| `PROBLEM` | The measurement cannot be trusted: a test did not pass, a test file lies outside chapter 20's four areas, jest and git disagree about which files are tests, a source file is in none of the six layers | fix that first; `--write` writes nothing while there is one |

The exit status is 0 when nothing needs doing, 1 for a stale number, a missing sentence or a problem, and 2 when the tool could not measure at all (no `node_modules`, jest results it cannot read).

Three traps the tool closes, because each one cost a PR:

- **A new file that is not staged** is counted anyway: the file list is what `git add -A` would stage. What still needs `git add -A` is the chapters `--write` changed; once those edits stayed unstaged and travelled into the next PR.
- **A stack counted at the wrong tip.** The numbers belong to the tip. In a stack, run the tool at every tip above a PR you amend, with that tip checked out (it runs the app's tests in the checkout it is in); the conflicts such a rebase raised in the pull-to-refresh stack were all number lines, and recomputing the numbers at the new tip settled them.
- **A number rewritten silently.** A figure the method cannot reproduce is left alone and named in the PR. The README says about 67,000 words and the method counts more (68,713 on `main` 608bb7f, 73,838 on `main` cf7739b): that quote carries a `KnownDifference`, which covers only the number 67,000, so any other wrong figure in the same sentence is stale again. To accept the method's figure, delete that argument from the quote and run `--write`.

To make the tool follow a new number, add a `Quote` to `QUOTES` (and a measurement, if the number is new). A quote is a regular expression whose first group is the number; it must match exactly once in its chapter.

## What the tool cannot see

- **Excerpts and links**: the checker's last line. The README's "300+ verified code excerpts" is a floor that nothing checks.
- **Claims.** State only what was done and run. "Built and run on macOS only" is a claim you may make once it is true; "shipped" and "published" wait for the store.
- **Versions** (Go, Expo packages, Rust) appear in prose, tables and excerpts: run `grep -rn "<old value>" docs/tutorial` before you finish.
- **Numbers the tool does not measure**: the Go, SQL and Rust rows of the size table in chapter 00 and the Rust line counts in chapter 27, the Go test counts in chapter 06 and the README, the number of workflows in chapter 22 and the README, reading times. Grep for the old value, or add a quote.

## Writing for the reader

A model solution in `docs/tutorial/24-exercises.md` is run against the tip that ships it, and run again when a later PR changes the code it edits. The refresh-on-a-new-day exercise was run at the first PR of its stack and again at the third, where the hook it edits had changed. When a chapter quotes a hook line by line, a new line in the hook breaks the excerpt: skip it with a bare `// ...` line (the checker accepts nothing else on that line) and say in the prose what the gap hides. The checker names the first stale line of each excerpt, so an excerpt with two stale places needs two runs: run it until it says `0 problem(s)`.

New technology gets a "Coming from Angular" or "Coming from C#" aside that says where the comparison stops. A new term goes in the glossary in alphabetical order, with the chapter that explains it. A new chapter is linked from the README table and reading paths, and updates the README counts and reading time. An exercise's solution is run, and its output is pasted from the run.
