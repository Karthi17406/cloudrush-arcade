# Stage 3 · Unified Endless Arcade

The local checkpoint `checkpoint/stage-2` points to `4680d7d` on `feature/stage-2-verified-cloudfall`. Stage 3 changes are on `feature/stage-3-unified-arcade`. No remote changes, dependency additions, engine replacements or asset changes.

## Playing and reviewing

Use the repository's Node 26 environment with Chrome installed. The following zsh example creates a separate persistent review database. Set the organizer key only if testing the two-player heat.

```sh
npm run build
read -rs 'ARENA_KEY?Organizer key: '
ARENA_KEY="$ARENA_KEY" DB_PATH=stage3-review.sqlite PORT=5181 npm start
```

1. Open [Arena](http://localhost:5181/#arena), create a player and privately save the recovery code, or resume a guest from the same database. Choose Arcade. Signing in before a game associates the result with that guest. Anonymous scores remain local and are never imported by nickname.
2. Open [Endless Arcade](http://localhost:5181/#games). Each tile describes controls, available modes and best scores. Use Play now, then select the desired mode in the game's own menu.
3. On Skybound select Endless. Hold Up or use the on-screen climb control. Avoid rocks and stay above the storm altitude. Stand still at the base to test elimination. On Signal Rush select Endless, tap the highlighted square and try a wrong tap or let time expire. Test Start round separately for the original timed game.
4. Try Cloudfall Endless mode, CloudPulse Play Endless Wave and CloudSlice Play survival. Open Run summary on each results screen. Check nickname, avatar, raw score, best, time, metrics, AP and new achievements. Where supplied, rank comes from the existing board or room. Play Again reuses the native restart flow. Skybound room rematches remain host-controlled.
5. Visit [Player Profile](http://localhost:5181/#arena/profile) and expand Arcade records. Compare mode bests, per-title counts, total time, total AP, recent runs and earned awards. Recent heats retains the separate verified competition history. Switch players and check the new profile. Resume with the private code after restarting the server against the same SQLite file.
6. For a verified heat use [the Stage 2 instructions](STAGE_2.md). Two independent Chrome profiles are required. The organizer creates a heat, both players join and confirm readiness, and the server independently calculates each result.

## Game integration and competition readiness

| Title | Native gameplay and Stage 3 integration | Competition status |
|---|---|---|
| Skybound | Solo 60 s, practice, room races and new successive summit survival. Tracks elevation, crystals, falls, summits and 60 Hz simulation time. Solo snapshot metadata uses the existing tape. | Server simulation exists for rooms. Solo and endless records need authoritative inputs, timing and a competition-specific resource policy. |
| Signal Rush | Original 15 s challenge plus endless. Tracks hits, misses, accuracy and elapsed milliseconds. | Targets use browser randomness. Needs a server-defined sequence and timed tap verification. |
| Cloudfall | Existing Stage 1 adapter for the 60 s challenge, plus practice and endless observation. Decks, rings, maximum chain and existing challenge cue metrics. | Only the existing two-player challenge has verified competition results. Seed 9017, 120 Hz, 7,200 ticks and Stage 2 authorization remain in force. |
| CloudPulse | Endless and practice. Tracks gates, fragments, near misses, combo, distance and active ticks including practice retries. | Casual ordered input verification exists. Needs an authorized fixed course, server deadline and official retirement policy. |
| CloudSlice | Survival, first-flip start, pause and resume. Tracks distance, slices, coins and best combo. | Casual input verification exists. Needs a server-owned seed, idle and pause rules, and synchronized timing. |

Skybound Endless banks native summit scores and crystals. Each new climb resets position and pickups, advances the rock seed by a fixed 32-bit increment and accelerates the storm. The storm starts after six seconds per climb, rising at 1.60 m/s plus 0.05 per previous summit, capped at 1.88. A rock impact or contact with the rising line eliminates the climber. There is no overall 60-second cutoff. Signal Rush Endless awards one point per correct target. The first reaction window is 1,800 ms, shortening by 40 ms per hit down to 350 ms. One wrong or late tap ends the run.

## Data and scoring

The shared controller observes native snapshots and emits progress at up to ten updates per simulated second. A terminal event creates one result. The authenticated API binds the player to the active guest cookie, validates title, mode, ranges and Signal Rush accuracy, rejects duplicate attempts and calculates AP itself. Raw data still comes from the client. All casual results are explicitly unverified and have no effect on heat scores, winners or competition badges. Stages 1 and 2 continue to own official Cloudfall replay verification.

Migration 2 adds `arcade_runs` with attempt primary key, player, session, game, mode, raw score, seconds, reason, metrics, AP and time, plus an index on player/game/mode/score. `arcade_awards` has a unique player/title key and award time. Run and award inserts are transactional. Profile totals cover completed casual runs including practice, with the 15 latest runs displayed. Verified history remains in the separate heat tables. Existing wallets, unlocks, nickname-based local boards and legacy scores are not migrated.

The initial personal AP model lives in [arcadeRules.ts](src/platform/arcadeRules.ts). Each row gives reference values for 650 score points, 150 time points and 200 skill points.

| Game | Raw score | Seconds | Skill reference |
|---|---:|---:|---|
| Skybound | 2,000 | 60 | 84 metres |
| Signal Rush | 25 | 15 | 100% accuracy |
| Cloudfall | 1,500 | 60 | 12 rings |
| CloudPulse | 3,000 | 120 | 20 fragments |
| CloudSlice | 2,500 | 90 | 35 slices |

Divide each observed value by its reference. Cap the score ratio at 2 and the other ratios at 1. Multiply by the weights above and sum. For Signal Rush scale the sum by hits/10 up to 1. For CloudSlice scale it by metres/30 up to 1 to reduce idle-time rewards. Round and add 100 for a completed objective. Practice and zero-score runs earn zero. The three original score references are retained. New weights, targets and limits need station data before use in a competition. The old public arcade board retains its original score-only formula for historical compatibility. Personal AP is cumulative and is not suitable for comparing unequal numbers of attempts.

Awards are First Game, Personal Record (first positive best or improvement), Survival Specialist (60 seconds in endless), Precision Master (at least ten Signal Rush hits with no misses), Five-Game Explorer, First Verified Competition and First Competition Victory. Verified awards use accepted heat rows and the existing score/tick tiebreak. An exact tie does not grant a victory. Historical accepted results are considered on profile read.

## Screenshots and files

Local browser captures are in the ignored test-results directory. Reproduce them with `node arcade-check.mjs`.

- [Desktop arcade](test-results/arcade/desktop-records.png) and [mobile arcade](test-results/arcade/mobile-records.png)
- [Skybound storm](test-results/arcade/mobile-climb.png) and [Skybound summary](test-results/arcade/desktop-sky.png)
- [Signal Rush summary](test-results/arcade/mobile-signal.png), [Cloudfall summary](test-results/arcade/mobile-fall.png), [CloudPulse summary](test-results/arcade/mobile-pulse.png) and [CloudSlice summary](test-results/arcade/mobile-slice.png)
- [Player profile](test-results/arcade/mobile-profile.png)

New runtime files include `arcade-stats.mjs` and `src/platform/{adapters.ts,arcadeRules.ts,casual.ts,Avatar.tsx,Results.tsx,results.css}`. New checks are `arcade-platform.test.ts`, `arcade-check.mjs` and `signal-endless-check.mjs`. Updated files include `arena.mjs`, `arena.test.mjs`, `src/{GamePicker.tsx,arcade.tsx,client.ts,main.tsx,picker.css,style.css}`, `src/platform/{Arena.tsx,guest.ts,lifecycle.ts}`, `src/cloudfall/Cloudfall.tsx`, `src/pulse/CloudPulse.tsx` and `src/slice/CloudSlice.tsx`.

## Limitations and recommended next stage

Cloudfall's casual replay endpoint accepts 256 KiB. One signed byte per tick at 120 Hz fills that in roughly 36 minutes 25 seconds. Gameplay has no such deadline. The existing public upload can fail after that point even when the much smaller casual summary saves successfully. The reviewed arcade-upgrade uploader requires a new start route, server-managed incremental state, offsets and a finish protocol alongside different engine changes. Keep the verified heat endpoint intact. A separate compatible uploader task should support both protocols, ordered idempotent batches, bounded backlog, retry and expiry, and long-run parity tests before switching clients.

This is a supervised pilot. Invalid ranges are rejected but fabricated plausible casual summaries remain possible. Offline results have no durable retry queue. Incomplete or abandoned local games are not completed records. Native best displays and casual rewards still use local/session storage. The unified profile, picker and saved summaries carry the account-level records. Physical phone, venue GPU, sustained network impairment, simultaneous crowd load and human difficulty calibration are untested. The build still warns about large chunks and Lucide directives.

Next, rehearse on matched event hardware, measure distributions across control devices, tune the new survival curves and AP references, and implement one more server-authorized timed game before combining scores. No bracket, spectator platform, wheel, gauntlet, ghost competition or fan passport was built.

## Verification log

- `npm run build` passed. `npm test` passed 77/77 tests across 11 files, up from 60/60. The new TypeScript test also passed an independent strict type check. The tests cover lifecycle states and retries for all supported modes, native metrics, normalization, invalid inputs, unique awards, duplicate attempts, profile isolation, recovery after a database reopen and verified/casual separation.
- `node arena-check.mjs` passed on the final production build. Two independent Chrome contexts showed matching verified scores of 130 and 640. The result survived refresh, a fresh server process and identity recovery. Switching and ending the session passed.
- `node arcade-check.mjs` passed at 1440×960 and 390×844 with touch emulation. Each fresh guest saved one run for each of five titles. Both earned Five-Game Explorer. The seeded desktop Skybound run reached lap two, remained active past 60 seconds and finished at 2,200 points. The mobile idle climber was eliminated by the storm. The two guest profiles had separate totals of 1,621 and 672 AP.
- `node signal-endless-check.mjs` passed 205 synthetic hits across more than 60 simulated seconds with Playwright's clock, then verified timeout, restart and a wrong tap. This is a timing check, not a human reaction benchmark.
- `node regression.mjs` passed all 12 scripts twice, including the final build. Existing room admission, capacity, reconnect, individual elimination, movement, performance and visual smoke tests passed. Skybound reached the summit at 43.50 s and 1,820 points, with replay and matching team results. Cloudfall challenge, endless retirement, practice and leaderboard checks passed, as did Signal Rush timed badge/reset, Pulse practice and survival, and Slice survival, ranking, audio-trigger, reload and touch checks.
- Git review found 14 modified files and 11 new Stage 3 files including this report. The pre-existing untracked audit was left alone. Screenshots are local, ignored artifacts. No Stage 3 files were staged, committed or pushed. `git diff --check` passed.
