# AI-Powered Workflow Showcase

## Project context

Skybound is an existing hackathon game continued in the WebStorm project. The project’s `README.md` records that its earlier development used Codex, shell tools and Chrome, and explicitly says WebStorm was not previously verified. This showcase distinguishes that history from the work actually performed in this Junie session rather than attributing earlier implementation to JetBrains tools.

## How the tools contribute

- **JetBrains WebStorm — project workspace:** Skybound is open as an existing project, so development can continue against its actual source, npm scripts and lockfile rather than scaffolding a replacement. WebStorm is the place to navigate and review changes and, as feature work proceeds, use the project’s Node/npm configurations and debugger. This baseline session did not separately exercise the WebStorm npm UI or debugger, so those are workflow opportunities, not claimed test results.
- **Air / IDE integration — connected workflow:** The IDE Browser was used to inspect the rendered solo game and its controls; the local dev server was started from the attached agent terminal with an in-memory database. A short tap could not hold the climb control; that limitation was recorded instead of being presented as successful gameplay. The existing Chrome automation then verified sustained controls.
- **Junie — repository-aware development agent:** Junie reviewed the existing architecture and scripts, preserved pre-existing working-tree changes, ran the project’s tests/build and selected gameplay/multiplayer checks, and added this evidence-based development log. No gameplay code was changed because the requested first step was a baseline report pending a feature-specific task.

## The workflow story

1. **Start from the real project.** Continue the existing React/TypeScript, 3D rendering, fixed-step simulation and authoritative Socket.IO room architecture; do not rebuild or discard working features.
2. **Establish a safe baseline.** Run the current unit tests and production build. Use `DB_PATH=:memory:` for local server checks so multiplayer tests cannot alter the event database.
3. **Verify behavior, not just compilation.** Use the existing browser test to hold the on-screen and keyboard climb controls, then exercise room start/reconnect, rescue, host migration, seeded rockfall behavior and capacity limits.
4. **Report honestly and make the next change small.** Separate verified behavior from limitations, preserve existing edits, and wait for a feature-specific instruction before making gameplay changes.

## Evidence from this session

- `npm test`: 17 tests passed; `npm run build`: succeeded with non-fatal bundle-size and Lucide directive warnings.
- `arrows.mjs` passed with camera checks enabled and reported 3.5 m for on-screen climbing and 10.5 m for keyboard climbing.
- `roomcheck.mjs`, `integration.mjs`, `rock-room.mjs` and `capacity.mjs` all passed against the isolated local server.
- This session added documentation only; it did not implement or claim a new game feature. The complete command/results and prototype limitations are recorded in `JETBRAINS_DEVELOPMENT.md`.

## Responsible-use note

The current solo leaderboard path accepts client-reported results, and the project documents public-server protections as unfinished. A polished AI workflow should surface that limitation and avoid presenting client scores as authoritative. Multiplayer authority in the current implementation does not remove the need for deployment hardening.