---
name: mem-recall
description: Check what earlier sessions learned before starting work. Use at the start of a task that touches existing code, before debugging something that may have been seen before, or before reversing an earlier design choice.
---

# Recall before working

1. Pick two or three distinctive words from the task: a module, error message or feature name.
2. Call `search` with them and the project name (the repository folder name). Try `type: decision` and `type: bugfix` when the task changes a design or fixes a failure.
3. Fetch with `get_observations` only the few hits that bear on the task.
4. Say in one or two lines what applies, with observation IDs, then do the work. If nothing applies, say so and move on.

Memory shows what was true when it was recorded. Check that named files, functions and flags still exist. If the history is large, hand the digging to the `memory-researcher` agent where the editor supports agents.
