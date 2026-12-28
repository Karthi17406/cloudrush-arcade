# Skybound — 60 Seconds to Summit

A desktop WebGL climbing race for one guest or a private group of 2–4. Reach the 84 m flag on Emerald Peaks. Hold ↑ or the on-screen forward button to climb, and steer sideways to dodge rockfalls. One direct hit ends the attempt.

![Skybound on Emerald Peaks](shots/after-menu.jpg)

## Visual tour

| View | Original | Alpine update |
|---|---|---|
| Main menu | [Original](shots/before-menu.jpg) | [Updated](shots/after-menu.jpg) |
| Base camp | [Original](shots/before-base.jpg) | [Updated](shots/after-base.jpg) |
| First wall | [Original](shots/before-climb.jpg) | [Updated](shots/after-climb.jpg) |
| Trail | [Original](shots/before-trail.jpg) | [Updated](shots/after-trail.jpg) |

[Side view](shots/after-scenery.jpg) · [Multiplayer](shots/after-team.jpg) · [Summit](shots/after-summit.jpg) · [Results](shots/after-results.jpg)

Settings includes graphics quality, impact shake, mouse sensitivity and separate volume controls for sound effects and environmental ambience. Web Audio begins after interaction.

## Local play

Use Node 24.12+ or Node 26 (tested with 26.13.0), npm and a WebGL 2 browser. From the project root run

    npm ci
    npm run dev

Open http://localhost:5175. The same process serves Vite, Express and Socket.IO. For friends on a trusted LAN, open the host computer's LAN address instead of localhost before copying an invitation. Clipboard access generally needs HTTPS or localhost. Alternatively type the six digits in Join Room.

## Controls

| Input | Action |
|---|---|
| ↑ or hold the on-screen up arrow | Move forward and automatically climb uphill walls |
| ← ↓ → or on-screen arrows | Move left, backward or right |
| WASD | Move relative to the view |
| Left drag on scenery, wheel | Rotate the camera, zoom |
| Double-click the scenery | Reset the view uphill |
| Shift, Space | Sprint, jump |
| Hold E near an uphill face | Grab. Use W to ascend, S to descend and A/D to traverse. Release to drop |
| F | Take a cyan energy crystal, gold speed boost or violet grip boost |
| R | Pull up a teammate below while standing on a ledge with at least 20 stamina |
| Escape | Settings. Solo pauses, online play continues |
| Tab after summit | Follow remaining racers |

Start with Play Solo and hold W + E on the left trail. Look for green bottles. Each restores up to 40 stamina automatically, once per player. No stamina regenerates while idle. Walking costs 0.5 per second, sprinting 3, climbing or hanging 4 and jumping 5 per jump. Below 30% the gauge turns yellow, below 15% it turns red. At zero, walk slowly to a bottle or collect an energy crystal with F. The right trail requires jumps between steep faces. Full-width rests at 21, 42 and 63 m allow switching. How to Play opens untimed practice. Completing practice launches a timed run. Choose a guest name and outfit in Settings or at room entry. Solo personal bests and badges stay in browser storage. Solo playback is local and lasts until leaving results or starting another run.

## Verification

Run npm test for Vitest. For separate integration checks, use a fresh database so test runs never appear on the event board. The commands below use POSIX shell syntax. In PowerShell set DB_PATH, PORT and URL as environment variables before their respective commands.

    npm run build
    PORT=5181 DB_PATH=./test.sqlite npm start

In another terminal with Google Chrome installed, run

    export URL=http://localhost:5181
    node roomcheck.mjs
    node integration.mjs
    node capacity.mjs
    node rock-room.mjs
    node challenge.mjs
    node arrows.mjs
    node performance.mjs
    node visual.mjs after
    node check.mjs

The last script uses two isolated Playwright browser contexts, writes a screenshot under /tmp and takes about two minutes. TEAM=1 skips solo. For manual testing use separate browser profiles, create a room, join via the link, ready both players and start as host. Move up to the first ledge. Have the guest hang below with E, then press R on the host. Check both results and reset to the room as host. Simulate brief network loss without refreshing to test token recovery.

## Deployment

Run npm ci and npm run build in the build environment. Ship dist, package files, server.mjs, rooms.mjs, board.mjs and src/game.ts together. Install runtime dependencies with npm ci --omit=dev and launch npm start. Supply PORT and DB_PATH via the environment (see .env.example). Mount writable persistent storage for SQLite. Use one Node process behind HTTPS with WebSocket upgrades and Socket.IO polling forwarded. Keep the Vite development server private. Static hosting alone cannot serve rooms or rankings. Verify the /board endpoint, invitation origin and a full race before opening the booth. Back up the database before switching volumes.

Before public internet use add abuse protection, room and submission rate limits, moderation and stronger solo result validation. No accounts are required. Display names and results are persisted. Set a retention policy for the event.

## JetBrains WebStorm

Open this directory as an existing project, select the Node interpreter under JavaScript Runtime, install from the lockfile and run dev from the npm tool window. Attach a JavaScript Debug configuration to the local URL. Run test and build using npm configurations. This workflow is suggested. Development here used Codex, shell tools and Chrome. WebStorm was not used or verified.

See [architecture](ARCHITECTURE.md), [credits](ASSETS.md) and [license](LICENSE).

## Current limits

This is a playable event prototype. The two trails retain their stepped collision bounds. Cosmetic stone relief, trees and camp props have no separate collision. Extreme angles can still show intersections. The rig is procedural and does not solve exact hand or foot contacts. Solo replay uses local snapshots. Networking uses snapshot smoothing without rollback. There is no music track. Further physical-device testing, public-server hardening and route balancing are recommended.

The performance script samples WebGL clears of the main canvas during five seconds of climbing in headless Chrome at 1280 × 720 per preset. It approximates submitted frames and cannot measure display refresh or GPU completion. Use the Chrome Performance panel on the event laptop to confirm actual presentation.

## Cloudfall — Endless Descent

Open `/#cloudfall`. Drag sideways or use A/D or the arrows. Every ring is broken into separate safe islands, striped red zones and several openings. Touching red ends the run immediately, including the edge of a red piece beside an opening. Gold tiles award 3 coins and 45 points on the first bounce. Collect a ring for one coin and 25 points.

Each consecutive drop earns 10 points times the chain multiplier, capped at 8×. Three drops give 50 bonus points and five give another 100.

| Decks | Safe islands | Red zones | Openings | Drops without steering |
| --- | --- | --- | --- | --- |
| 1–10 | 2–3 | 2 | 2 | 5 |
| 11–25 | 2–3 | 3 | 2–3 | 3 |
| 26–50 | 3–4 | 4 | 3 | up to 2 |
| 51–75 | 4–5 | 5 | 3–4 | up to 2 |
| 76+ | 4 | 6 | 4 | 1 |

`course(length, seed)` in `src/cloudfall/engine.ts` reproduces any layout. Each deck is fitted to the one above and must pass `flaw()` before play. Tune the arcs in `balance`. Rendering, collision and server replay share the same segments.

Endless, Daily Descent and Practice are untimed. Daily uses a common seed per UTC day. Escape pauses any run. Use the flag to bank a run. Practice is unranked. Coins, best scores, chain records, achievements and cosmetic choices are saved on this device per nickname. Automatic themes change every ten decks. Unlock fixed themes at depths 10, 25, 50 and 100. New orb colors unlock every 20 coins up to 60.

The server replays ranked turn samples at 120 Hz in small batches. Sessions idle for over an hour may lose leaderboard verification. Keep a single server instance for events. A server restart or network interruption can leave local results only. Leaderboards use guest names and cannot verify human input. An arcade score of 1,000 AP corresponds to 1,500 Cloudfall points.

Run `npm test`, then `npm run build` and `node cloudfall-check.mjs` to exercise Chrome with an isolated in-memory database.

### Running a booth without internet

Build beforehand and run `npm start` on the booth machine, then open `http://localhost:5175`. No game needs the internet. If the server stops, an open page can still play every solo game and saves personal bests on the device, but those runs are not ranked. Restart the server before reloading the page. Run `node offline-check.mjs` after a build to rehearse both failures.

## CloudPulse — Endless Wave

Open `/#cloudpulse`. Hold the mouse, touch the play area, or hold Up Arrow or Space to climb. Release to dive. Dodge red spikes and floating mines. From section 4, every other section is a steep zigzag lined with rows of spikes. Hazards build up while the tunnel narrows and speeds up. Pink portals flip the controls until the next normal portal. Collect three gold shards to absorb one collision. End a flight with the flag, or keep flying until impact. Practice retries from the last section boundary and offers a slower flight speed.

Survival earns 10 points per full second. Each section gives 20, each fragment 25 and each new dimension 100. Precision gates (50) and near misses (15) build a multiplier up to 5× when chained within four seconds. Milestones at 30 seconds and 1, 2, 5, 10 and 20 minutes never end a flight. The shared board converts 3,000 CloudPulse points to 1,000 arcade points.

The server verifies fixed-step inputs every five seconds and stores completed competitive flights in SQLite. Active verification state is local to one server process. Interrupted uploads or a server restart can leave only a local personal best. Practice never opens a ranking session. For live events use one server or sticky sessions with shared storage. Guest names are public and unauthenticated.

Run `npm test` for simulation and leaderboard tests, including long flights. After `npm run build`, run `node pulse-check.mjs` for a Chrome smoke test on port 5297 with an in-memory database.
