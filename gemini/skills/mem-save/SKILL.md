---
name: mem-save
description: Save what this session learned so a future session can rely on it. Use after a decision, a fixed bug or a non-obvious discovery, when pace-mem reminds you that nothing was saved, or when the user says to remember something.
---

# Saving a memory

Save only what a future session could not quickly work out from the code or git history:

- **decision**: what was chosen, what was rejected, and why
- **bugfix**: the symptom, the real cause, and the fix
- **discovery**: behavior that surprised you, a setup quirk, a constraint
- **feature** / **refactor** / **change**: only when the reason matters later

Before saving, `search` for the same topic so you add what is new and do not repeat an entry.

Call `save_memory` once per idea with: a `title` that states the finding ("JWT expiry is checked in the gateway, not the API", not "Auth notes"), `text`, `type`, the `project` folder name, `facts` for exact names and values, and `files_modified`.

Never save secrets, tokens, personal data or anything marked `<private>`. If nothing is worth keeping, save nothing and say so.
