---
name: mem-handoff
description: Write an end-of-work summary that lets a new session continue. Use when the user is wrapping up, switching tasks or editors, or asks for a handoff, and after a substantial request.
---

# Handing off

1. Save any unsaved decisions or fixes first (see the `mem-save` skill).
2. Call `save_summary` with the `project` folder name and:
   - `request`: what was asked, in one sentence
   - `investigated`: what was checked, including dead ends
   - `learned`: what was not obvious
   - `completed`: what is done, and how it was verified
   - `next_steps`: what is open, with the first concrete action; leave empty when nothing is
3. Report failures and unverified work as such. A new session will trust this text.
