---
name: mem-review
description: Review stored memory for stale, duplicate or wrong entries. Use when the user asks to clean up memory, or when search results contradict each other or the code.
---

# Reviewing memory

1. Call `search` without a query, with the `project`, to list recent entries. Page with `offset`.
2. Open suspects with `get_observations` and compare them with the current code.
3. Report a table: ID, problem (stale, duplicate, contradicted, too vague), evidence.
4. For a wrong entry, save a corrected one with `save_memory`, naming the ID it replaces.
5. You cannot delete memories. Give the user the IDs to delete in the dashboard (http://127.0.0.1:37800 by default).
