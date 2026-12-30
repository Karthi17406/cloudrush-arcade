# CloudRush platform audit and foundation

Reviewed against local main at d80eac9. This report covers the current five-game application. The earlier stage documents describe individual checkpoints.

## What was already present

- The Vite and React application starts in `src/bootstrap.ts`. It looks up the current guest before loading the Zustand game client. The home launcher offers five solo starts, the full game picker, profile and event navigation. The launcher and its styles were left unchanged.
- `src/arcade.tsx` owns hash navigation and Signal Rush. Skybound uses the React Three Fiber scene and Zustand client. The other three standalone games load on demand. The game engines remain independent of the menu and record components.
- Express and Node SQLite in `server.mjs` mount legacy game boards and the arena router. Socket.IO drives room snapshots and event notices. Skybound rooms run on the server, while single-player casual runs are client reports. A separate verified score on a legacy board does not upgrade a casual profile entry.
- `src/platform/guest.ts`, Arena, and Cup already supported nicknames, four avatars, six colors, profile editing, switching, a private recovery code and a 30-day HTTP-only session cookie. A recovered session replaces the previous one. Anonymous play needs no account.
- The session controller already enforced ready, running, optional pause, terminal and disposed phases. Restart creates a new attempt. Engine adapters sample gameplay and avoid running a second simulation. Cloudfall has a separate deterministic challenge adapter. Profile records, awards, per-mode bests and a run summary already existed.
- Rival Arena has two-player heats, ordered input submission and server replay. Championship has the draw, three qualifiers, semifinals and final, organizer controls, code recovery, spectator display, and an exhibition with bots. Watch Live is a code-based spectator display. Fan Passport opens the player record view. Organizer Hub routes to the existing event tools. Crowd Chaos remains a Coming Soon dialog. No simulated engagement or new tournament modes were added.

## Game audit

| Game | Engine and transitions | Raw scoring and game-specific records |
| --- | --- | --- |
| Skybound | `src/game.ts`, `client.ts`, 60 Hz. Solo, practice, endless laps, team rooms, replay and results. | Height percentage × 10, crystals × 50, rescues × 100, summit and time bonus. Endless banks previous laps. Tracks metres, falls, crystals and summits. |
| Signal Rush | `src/arcade.tsx`, millisecond clock. 15-second challenge or shortening endless windows. | Casual hits, misses and accuracy. Official seeded slots score two per hit and deduct one per error, floored at zero. |
| Cloudfall | `src/cloudfall/engine.ts`, 120 Hz. Countdown, challenge, practice or endless, ending and results. | Decks, breaks, rings, bursts, combos, core and time bonus. Tracks cleared decks, rings and maximum chain. |
| CloudPulse | `src/pulse/wave.ts`, 120 Hz. Flight, impact, practice checkpoint or result. | Survival, fragments, gates, near misses, clears and dimensions. Tracks distance, combo, gates and fragments. |
| CloudSlice | `src/slice/engine.ts`, 120 Hz. Ready, play, pause, results and shop. | Slice tier × combo multiplier, bonus and rush multipliers, and checkpoint rewards. Tracks slices, distance, combo and coins. The wallet remains separate. |

## Shared contracts

1. `src/platform/gameEvents.ts` publishes a typed `game` event carrying the game, platform mode, session, attempt, player, and original lifecycle event. A running phase starts or resumes simulation. Terminal result events include score, tick, metrics and reason. Disposal alone never counts as a completed attempt. The existing `lifecycle` channel remains available. Official runs keep their immutable challenge config for exact replay, with the platform mode carried separately.
2. `src/platform/runRecord.ts` describes persisted results. Use `readStats()` for the current identity. Both casual and verified entries expose game, mode, playerId, sessionId, attemptId, raw score, normalizedScore, seconds, reason, metrics, created, best at the time of the run, newRecord and verification. Compare scores only within a game, mode and scoring system. Ties and first scores of zero do not trigger a record.
3. Casual AP uses `arcadeRules.ts`. It weights score, duration and one game-specific metric, applies participation rules and includes a completion bonus. Practice and zero scores yield zero AP. The server recalculates AP for profile submissions. Raw scores are still unverified. Official points follow versioned benchmarks in `championship-scoring.mjs` and cap at 1,000 per round. They are never added to casual AP.
4. `arcade-stats.mjs` exposes separate casual and verified lists. Historical bests use per-game and per-mode windows before the 15-entry limit. The verified projection reads replay-backed heat results with scoring details and finalized championship rounds. Exhibition and voided attempts are excluded by construction. The only schema addition is an idempotent replay lookup index. No new score submission endpoint or duplicate game engine was introduced.

## Identity, records and results

- Play directly for a browser-local record, or open Fan Passport to choose a profile. In-game names follow the active profile. Use Edit profile to rename that player. Profile creation in Championship and Arena now updates the loaded game client and notifies other tabs. CloudSlice also shares the browser nickname with the other games.
- Anonymous records share one device identity per browser origin. `cloudrush.device.id` and `cloudrush.device.v1` live in local storage. The aggregate keeps totals, game and mode bests, achievements and 15 recent casual runs. Existing best keys are preserved. Earlier runs cannot be reconstructed from a best value. The browser never uploads prior anonymous records to a newly selected profile.
- Profile records use the existing SQLite player ID and attempt uniqueness. Their authoritative record flag comes from the previous server best in the same transaction. The game picker and Fan Passport distinguish casual and verified history. Select Run summary for score, best, record indicator, AP, duration, game metrics, awards, save status, replay and navigation. The core results page also shows the best and record flag. Team rematches remain host controlled. Official events retain their round controls and cannot be restarted by a player.
- Skybound practice previously started a new scored solo climb on reaching the summit. It now opens practice results, retains practice replay behavior and awards zero AP. Native movement, difficulty, score formulas, and official replay rules were left intact.
- The CloudSlice browser check previously matched both the animated background canvas and the game canvas. It now inspects the labeled course and still verifies that all canvases disappear on exit.

## Files changed

| Area | Paths |
| --- | --- |
| Shared contracts and storage | `src/platform/gameEvents.ts`, `src/platform/runRecord.ts`, `src/platform/casual.ts`, `arcade-stats.mjs` |
| Identity and events | `src/client.ts`, `src/platform/Arena.tsx`, `src/platform/Cup.tsx`, `src/platform/HeatPlay.tsx` |
| Records and results | `src/platform/Results.tsx`, `src/platform/results.css`, `src/GamePicker.tsx`, `src/arcade.tsx`, `src/main.tsx`, `src/cloudfall/Cloudfall.tsx`, `src/pulse/CloudPulse.tsx`, `src/slice/CloudSlice.tsx` |
| Automated checks | `arena.test.mjs`, `record-store.test.ts`, `foundation-check.mjs`, `slice-check.mjs` |
| Audit and handoff | `PLATFORM_FOUNDATION.md` |

## Limits and readiness

- Browser history is private to that browser origin, shared by anonymous users on it, and lost if storage is cleared. Concurrent anonymous tabs do not have transactional writes. Login does not transfer local progress. A failed profile write is reported, with no offline retry queue.
- Refresh restores identity and saved records. It does not resume an arbitrary active solo attempt. Guest codes grant profile access and must remain private. Production needs a secure origin and an organizer key.
- Verified history includes scored heats with details and completed competitive rounds. The device record list is not a leaderboard. Wallet data, legacy public boards, exhibition scores, and historical heats without scoring details remain separate.
- The foundation is suitable for further Phase 3 feature integration and supervised Phase 4 event testing. The existing competition stack should be extended in place. Public rollout still needs real-device, network interruption, concurrency and load testing, especially the per-player history query with a large event database. Crowd Chaos is separate unfinished work.

## Validation results

All final commands below passed locally. Playwright used Chrome with isolated server databases. Mobile evidence comes from browser viewport and touch emulation.

| Check | Evidence |
| --- | --- |
| `npm run build` | TypeScript and Vite completed. Vite warned about large chunks, including the 4.42 MB minified client bundle, and Lucide module directives. |
| `npm test` | 104 tests passed in 12 files. Includes each casual mode, sample conversion, restart isolation, duplicate submissions, ties, history bounds, player isolation, server AP, heat records, and finalized championship records. |
| `node foundation-check.mjs` | Anonymous runs across five games plus a retry, unique sessions, refresh, tie handling, device history, nickname propagation, Championship avatar and profile persistence, profile versus device separation, and Skybound practice summit with zero AP. |
| `node launcher-check.mjs` | Five viewport sizes, navigation, keyboard entry, reduced motion, signed-in profile, and five solo starts. |
| `node arcade-check.mjs` | Saved all five games per profile on desktop and mobile. Both sessions earned Five-Game Explorer. Desktop Skybound continued past 60 seconds. |
| `node regression.mjs` | Room connectivity, reconnect, capacity, rescue, controls, rendering, Skybound and other game flows, game-specific boards, touch and restart. The initial run failed the CloudSlice canvas selector. The complete rerun passed after the selector correction. |
| `node arena-check.mjs`, `node competition-check.mjs` | Two browser contexts, handoff, recovery and restart, and replay-backed matches covering all five games. |
| `node championship-check.mjs`, `node championship-entry-check.mjs`, `node championship-canvas-check.mjs`, `node championship-recovery-check.mjs` | Tournament flow, preview, organizer, demo, void, spectator, recovery, regenerated codes and canvas sizing. |
| `node signal-endless-check.mjs` | 205 hits past 60 simulated seconds, timeout, restart and wrong tap. |
| `git diff --check` | No whitespace errors. |

Screenshots generated locally under [test-results/foundation](test-results/foundation) and [test-results/arcade](test-results/arcade) are ignored by Git. No push or deployment was performed.
