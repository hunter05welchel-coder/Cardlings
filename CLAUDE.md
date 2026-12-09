# Cardlings: rules for working on this project

Hunter's NFC creature game. Web game (Vite + three.js, single file), live at https://hunter05welchel-coder.github.io/Cardlings/ (served from `docs/` on main; `gh-pages` mirrors it).

## Start of every work session
1. Read DESIGN.md, DECISIONS.md, PROGRESS.md, ROADMAP.md. DECISIONS.md is Hunter's word: never contradict it.
2. `npm install`, then `npm run check` BEFORE changing anything, to confirm a green start.
3. Work the next ROADMAP step. Ask Hunter multiple-choice questions about that step before building it. Never ask which step is next.

## Rules that prevent the known ways this goes wrong
- **Ship only with `./ship.sh "message"`.** It refuses if any check fails. Never copy to docs/ or push by hand.
- **Bump `version` in package.json every ship.** It shows on screen, so Hunter can tell if his phone has the new build (phones cache old ones).
- **Saves are sacred.** Any change to what is saved needs: a migration in `migrate()`, `repair()` kept able to fix it, and a NEW fixture file in tools/fixtures/ saved from the old version. Never delete a fixture. Never rename the localStorage key.
- **A creature is never deleted by code** except an explicit release Hunter asked for. Bad data moves a creature to the pen.
- **Every new rule gets a test that walks the whole chain** (cause -> middle states -> result), and new actions are added to the chaos test and to `problems()`.
- **Look at the screenshots** in shots/ with Read before saying anything works. A passing check on something not visibly drawn is a failure.
- **Say what is NOT tested.** Real card taps, real phone speed, sound and feel can only be confirmed by Hunter: list those for him each time.
- **All tunable numbers live in src/config.js.** Game rules live in src/sim/ with no DOM so they run in Node.
- **One step at a time.** No rebuilding working parts; reuse what exists.
- **Paid generation (Higgsfield):** check the balance and quote the cost first, make ONE test asset and inspect it in-game before making the rest.
- **Real cards read repeatedly while held** and may carry a link: keep the repeat guard (CFG.cardRepeatMs).
- **Size:** game file must stay under the limit in check.mjs; models and sounds must be compressed before they go in.
- Plain language with Hunter, no jargon. End replies with a question.

## Layout
src/config.js, src/sim/sim.js (rules), src/render/, src/audio/, src/main.js (input, UI, cards), tools/check.mjs, tools/fixtures/, ship.sh
