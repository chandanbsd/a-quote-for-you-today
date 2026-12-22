# PR descriptions: the craft

AGENTS.md §3 lists the nine sections. This guide holds what the list leaves out.

## Generate, then apply

Keep one script per stack: a table of PRs (number, title, purpose), one text block per PR for each section, and a `render()` that adds the stack section. Apply it with:

```bash
gh pr edit <n> --title "<commit subject>" --body-file <file>
```

Re-run it for every PR whenever the stack grows or a number changes, so each stack table matches. The script lives in the scratchpad; the PR text is the record.

## Each section, in practice

- **Stack**: the table, a flowchart for three or more PRs, and one sentence on merge order that names the PR to merge first and any hazard ("merge this first: it repairs `main`").
- **Why**: open with the symptom a person would see ("`npm ci` stops with ERESOLVE"), then the cause. Quote short failing output.
- **What changes**: group by concept. Use a table for lists of versions or files.
- **How it works**: a diagram when it carries information, prose when it does not.
- **Concepts in this PR**: AGENTS.md asks for Go; the same holds for Rust, npm and Expo, containers and CI. One bullet per idea, with the C# or Angular comparison.
- **How to review**: the order to read, and what is mechanical (lock files, generated files).
- **How it was verified**: command, then result. Show before and after counts (`13 flagged, then 8`), the failing output of a red step, trial counts from the real window ("3 of 3"). Then **Not verified**: what, why, and the check the owner can run.
- **Risks and rollout**: deploy order, rollback, and what fails if two PRs merge in the wrong order.
- **Out of scope**: what a reader may expect and does not get. Findings left on purpose go in a table with the reason ("what remains and why").
- **Rulings I made**: add this section when you took decisions: the ruling, why, and the cost if it was wrong.

## Diagrams

GitHub renders ` ```mermaid `. Parse every diagram you write with the repository's checker before pushing:

```bash
MERMAID_DIR=<dir with mermaid@11 and jsdom installed> node docs/tutorial/tools/check-mermaid.mjs <files.md>
```

A semicolon inside a sequence-diagram message ends the line early, so use a comma. Break a node label with `<br/>`.

## Style

- The title is the commit subject.
- Short paragraphs, backticks for names, tables for comparisons, no emojis.
- Every number comes from a command run in this session.
- The description ends after its last section.
- Mark the PR ready: `gh stack link` opens drafts.
