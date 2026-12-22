
<!-- baseline:begin owner -->

## Owner's rules

- Reply to the user in Spanish (castellano); code, specs, docs and comments in English.
- The main session only orchestrates: it never writes SDD artifacts, tests or code; every phase goes to a
  sub-agent running its `openspec-*` skill. An agent without sub-agents does the phases one by one itself.
- NO `Co-Authored-By`, no AI attribution in commits. Agents never `git commit`/`push`.
- Standing working rules of the human (one line each, with the reason): `docs/process/working-agreements.md`.

<!-- baseline:end owner -->
