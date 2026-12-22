# Large features: spike, plan, stack

A feature that needs a decision, a new technology, or more than a few PRs follows this path. It is how the desktop app was built, and the owner approved it.

1. **Spike** when feasibility is unknown. State the question and the probe in two or three sentences and get a nod. Build the probe as throwaway code in the scratchpad (never committed), find out, and report an answer with evidence. Done when the question has a yes or no and every finding that changes the design is listed.
2. **Results and plan are the first two PRs** of the stack, as documents: `docs/superpowers/specs/<date>-<topic>-spike-results.md` and `docs/superpowers/plans/<date>-<feature>.md`. A plan names its spec, its Global Constraints, a Review Focus (the inputs no unit test exercises, most likely first), the decisions the owner must confirm (each with a recommendation), and tasks with exact code and commands. Done when someone who has not seen the conversation could execute it.
3. **Ask the decisions as a numbered list** and wait. Execute the tasks the answers allow; hold the open ones.
4. **Execute task by task**, one PR each: tests first and watched failing for the right reason, then the code, then the tutorial and guide updates in the same PR, then the gates. Verify the real thing (verification.md) before describing the PR.
5. **Replay verified code, do not retype it.** When a dry run exists on a local branch, replay its commits in the plan's order and redo the red-then-green step in each.
6. **Append execution notes** to the plan when the work differs from it: what differs, why, what was not run. A plan that is silently wrong misleads the next session.
7. **Finish with a self-review** of the whole stack (verification.md, "The final pass"). Fix what it finds as new commits on top, and list what you chose to leave.

Related guides: stack mechanics in stacked-prs.md, descriptions in pr-descriptions.md, chapter updates in tutorial-upkeep.md.
