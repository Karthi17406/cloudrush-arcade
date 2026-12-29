# Stage 4A · Verified multi-game competition

All five titles passed local two-player verification and are available in Organizer controls for supervised testing. Prize-bearing use needs player calibration and testing on event devices. The championship bracket, wheel, Gauntlet, advancement, spectator screen and organizer dashboard remain future work.

## Game readiness and rules

Each row is a single two-player heat. The highest verified native score wins. If scores match, use the tiebreak in the last column. Equal tiebreak values produce a shared tie with no victory award. One verified player beats an expired or withdrawn opponent. With no verified players there is no winner.

| Game | Local verification | Server evidence and conditions | v1 reference | Tiebreak |
| --- | --- | --- | ---: | --- |
| Cloudfall | Passed | Existing 60 s challenge, seed 9017. Replay signed turns at 120 Hz through the original engine. Save decks, rings, best chain and terminal tick. | 1,500 | Fewer ticks |
| CloudPulse | Passed | Up to 60 s on the existing fixed course, seed 0 identifies that course. Replay hold/release at 120 Hz with native collisions, reversals and shields. Save metres, fragments, gates and survival. | 1,800 | Longer survival |
| CloudSlice | Passed | Up to 60 s including time at rest. Replay flip inputs at 120 Hz against the same generated sections and difficulty. Save distance, slices, best combo and time to hit, fall or deadline. | 2,500 | Longer survival |
| Signal Rush | Passed | Server generates 15 one-second targets from a seed. Adjacent cells always differ. Validate each tap against its slot and server receipt time. Save hits, wrong taps, misses, accuracy and mean correct reaction. | 30 | Fewer wrong taps, then lower rounded mean reaction. No correct hit ranks last at equal errors. |
| Skybound | Passed | Up to 60 s. Replay direction, climb, jump, sprint and interaction at 60 Hz through native mountain physics with identical rockfalls and stamina. Save peak height, crystals, falls, survival and summit status. | 2,000 | A summit wins equal scores, then earlier summit or longer survival for non-finishers. |

Skybound competitors climb independently with separate pickup lists. An opponent cannot take a pickup or rescue another climber. A rock strike ends that player's attempt. The server accepts movement inputs only and recomputes poses, stamina, contacts and score. The game renders a local prediction. This is separate from the existing social multiplayer room.

Signal Rush awards two per hit and deducts one per wrong tap, floored at zero. A miss means no accepted tap in that slot. Accuracy is hits divided by 15, rounded to a whole percentage. The existing casual round, badge and endless mode keep their own rules.

## Championship scoring

The server stores the v1 scoring version, benchmark and maximum with each heat at creation. Clients must echo the stored configuration exactly. Change calibration by adding a version for new heats and retaining the old calculation for existing heats. Historical scores are read from saved rows. Existing Cloudfall heats without a scoring snapshot use the original tick tiebreak and the Cloudfall v1 reference for any new finish. Old verified rows retain their original results without invented metrics.

For each verified finish compute `round(1000 × clamp(native score / reference, 0, 1))`. A verified elimination keeps the score earned before elimination. A deadline uses the score at the limit. An absent, expired, abandoned or rejected attempt receives no verified row and cannot win. A legal idle run can finish with zero. Official heats allow no pause or restart. Start another heat for a rematch.

Normalized points are independent of cumulative casual Arcade Points. Native scores decide this same-game contest even above the cap. The common scale is available for later cross-game scoring. These initial benchmarks are estimates. Score distributions, idle strategies, saturation and control-device effects need measurement before combining games for prizes.

## Service and storage

1. A signed-in guest with the organizer key selects an allowed game. The server creates the heat ID and code, stores the rules and issues a separate attempt ID for each of two authenticated entrants. Only the owner receives their attempt ID. Both players must be recently online and ready. A single five-second countdown sets their start and duration.
2. The browser estimates the start using the request midpoint and a monotonic local clock. New games send ordered, attempt-bound inputs. Cloudfall retains its full replay submission. Live scores are provisional. The Cloudfall live number is client-reported and can be inaccurate. Only server replay or validated tap processing can write a verified result.
3. SQLite migration 3 adds `heat_streams` for accepted prefixes and `heat_details` for metrics, points and tiebreaks. The server can rebuild a simulation from its saved prefix after a process restart. Final replay, score, details, stream removal and attempt status are committed together. The attempt primary key and state check prevent duplicate finishes. Original result and guest records stay in place. Verified achievements use the same game tiebreaks and dynamic deadlines.
4. Existing history now identifies each game. The lobby shows rules, player identities, readiness, code and status. The result shows verified native scores, duration, normalized points, metrics and winner. Casual summaries remain separate.

New files are `championship-scoring.mjs`, `competition.mjs`, `competition-check.mjs`, `src/platform/competition.ts`, `src/platform/HeatPlay.tsx` and this report. Updated files are `arena.mjs`, `arcade-stats.mjs`, `arena.test.mjs`, `src/platform/Arena.tsx`, `src/platform/arena.css`, `src/client.ts` and `src/main.tsx`. The Skybound view and controls are shared. No game engine, asset, dependency or casual leaderboard file was replaced.

## Screenshots

Local captures are in ignored test-results directories. Running the two competition scripts regenerates them.

| Game | Setup | In play | Verified result |
| --- | --- | --- | --- |
| Cloudfall | [Ready room](test-results/arena/lobby.png) | [Game](test-results/arena/playing.png) | [Mobile](test-results/arena/mobile-result.png) |
| CloudPulse | [Lobby](test-results/competition/cloudpulse-lobby.png) | [Course](test-results/competition/cloudpulse-play.png) | [Desktop](test-results/competition/cloudpulse-result.png) |
| CloudSlice | [Countdown](test-results/competition/cloudslice-countdown.png) | [Mobile](test-results/competition/cloudslice-mobile.png) | [Mobile](test-results/competition/cloudslice-mobile-result.png) |
| Signal Rush | [Lobby](test-results/competition/signal-rush-lobby.png) | [Targets](test-results/competition/signal-rush-play.png) | [Desktop](test-results/competition/signal-rush-result.png) |
| Skybound | [Countdown](test-results/competition/skybound-countdown.png) | [Mobile](test-results/competition/skybound-mobile.png) | [Desktop](test-results/competition/skybound-result.png) |

## Verification

- Stage 3 recorded 77 passing tests. Stage 4A passed 93 of 93 in 11 files with `npm test` and passed `npm run build` on Node 26.13.0. Vite still warns about large chunks and Lucide module directives.
- New HTTP tests exercise game selection, identical rules and start, ownership, forged scores, changed seeds and benchmarks, premature and out-of-order inputs, duplicate finishes, offline status, expiry, ties, winner selection and SQLite reopen during and after attempts. A guided CloudPulse run reached 7,200 ticks, 1,514 metres, nine fragments and 1,965 points. Signal tests also cover schedule repeatability, invalid cells, early, late, duplicate and fractional timestamps.
- `node regression.mjs` passed all 12 production scripts during implementation. They cover room admission, reconnect, capacity, rescues, rock collisions, controls, performance, visuals, Skybound summit and replay, team results, casual Signal Rush and badge, Cloudfall challenge, endless and practice, CloudPulse endless and practice, and CloudSlice survival, audio triggers, ranking, persistence and touch.
- `node arcade-check.mjs` passed with desktop and mobile emulation. Each guest recorded all five games and Five-Game Explorer. Desktop Skybound passed 60 seconds in Endless Summit and finished at 2,200. Mobile idle Skybound ended at zero. `node signal-endless-check.mjs` passed 205 simulated hits, timeout, restart and wrong tap.
- After the final HUD, target timing and scoring configuration edits, I reran the build, unit and HTTP suite and both competition browser scripts. The full casual regression was run before those final competition edits. `node arena-check.mjs` used two Chrome contexts at widths 1280 and 390. Cloudfall verified 85 and 670 on the last run. Sky won and results survived refresh, process restart and guest recovery. Kiosk handoff also passed.
- `node competition-check.mjs` used independent 1280×844 and touch-enabled 390×844 contexts. On the final build both screens agreed on CloudPulse 10–0, CloudSlice 80–40, Signal Rush 2–0 and Skybound 360–0. CloudSlice verified one early elimination and one full minute. The first Skybound heat scored 290–0 with a different rockfall seed. These are scripted test scores. The mobile review exposed a wrapping two-digit score. I reserved a single line for each score and added a layout assertion to the browser check. All four games passed the new assertion. The corrected CloudSlice screenshot shows 40 on one line.

## Fairness and operational limits

- Use matched devices, foreground tabs and reliable low-latency connections. The countdown compensates using the midpoint of the start request. Signal uses local monotonic elapsed time at pointer press or keyboard activation. This avoids adding the entire network trip to reaction time. At most one tap per slot is accepted. Taps must be at least 100 ms into the slot and 100 ms apart. The server permits a timestamp up to 75 ms ahead of receipt or 350 ms behind. This tolerance accommodates modest jitter. Asymmetric latency, rendering delay and client timestamp manipulation remain possible. Targets are visible to software before play. Legal-looking input can be automated in all five games. Validation cannot prove a human was playing.
- Pulse, Slice and Skybound normally upload half-second batches. The server accepts up to one second per batch and checks cumulative timing from 100 ms early to 2.5 s late. Cloudfall retains the full terminal replay and a 100 ms lead tolerance. The outer delivery cutoff is five seconds after each game deadline. It never extends simulated play. Signal requires a finish at or after 15 seconds.
- Disconnection does not pause the clock. Interrupted uploads can end an attempt without a result. The browser stops on a rejected prefix. A reload during play cannot reconstruct controls. Server persistence preserves accepted prefixes and verified results, with no guarantee of seamless browser recovery. Expiry is enforced on access. Unvisited abandoned prefixes can remain on disk. Review retention, admission controls and request limits before a public event.
- The current service uses a single Node process, synchronous SQLite and bounded but repeatedly serialized replay prefixes. Simultaneous venue load, physical phones, audio quality, clock skew on real devices and impaired networks have not been certified. The official Skybound browser check exercised a climb and collision. A verified official summit remains untested. The existing casual summit regression passed. The full-length Pulse run used simulated controls. Human difficulty remains uncalibrated.

## Manual review

With Node 26, installed project dependencies and Chrome, use a fresh review database in zsh. Choose a private organizer key. Run on a trusted machine since the standard server listens on all interfaces.

```sh
npm run build
read -rs 'ARENA_KEY?Organizer key: '
ARENA_KEY="$ARENA_KEY" DB_PATH=stage4a-review.sqlite PORT=5182 npm start
```

1. Open [Arena](http://localhost:5182/#arena) in a normal and a private browser window. Create distinct guests and privately save their recovery codes.
2. In the first window expand Organizer controls, select the game, enter the key, create a heat and join it. In the second enter the heat code. Compare the game, rules and identities. Confirm ready in both windows.
3. Check the shared countdown. Drag or use A/D for Cloudfall, hold and release for Pulse, tap to flip for Slice, tap the lit tile for Signal and hold Up to climb in Skybound. Try waiting or withdrawing in one window. Compare live labels with the verified times, metrics, raw scores, normalized points and winner after both attempts resolve.
4. Refresh, view Recent heats and restart the server with the same database. Confirm results persist. Create a fresh heat for each remaining title. Check [Arcade](http://localhost:5182/#games) separately for casual modes, badges, records and AP.
5. Reproduce automated checks with `npm test`, `node regression.mjs`, `node arcade-check.mjs`, `node signal-endless-check.mjs`, `node arena-check.mjs` and `node competition-check.mjs` after the build. They use isolated test databases. Stop the manual server with Ctrl+C.

## Next stage and Git

Before prize play, rehearse all five games on matched stations, measure score distributions and reaction skew, and test loss, restart, load and dispute recovery. Freeze a calibrated rules version before introducing persistent eight-player qualification, the Mystery Challenge Wheel, three-game Gauntlet and elimination rounds.

Stage 3 is preserved locally at `217013c` on `checkpoint/stage-3` and `feature/stage-3-unified-arcade`. Stage 4A is on `feature/stage-4a-competition` with seven modified and six new implementation/report files, unstaged. The pre-existing untracked `CLOUDRUSH_AUDIT.md` is untouched. Screenshot artifacts are local and ignored. No Stage 4A commit, push or deployment.
