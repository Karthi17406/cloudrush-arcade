# CloudRush Phase 3 review

## Scope

The homepage and its solo shortcuts are unchanged. In Endless Arcade, all five cards now start survival play directly. The secondary action retains the original menus, including timed challenges, practice and other supported options. No new games or Phase 4 work. All work and test data stayed local.

The existing game engines still own scoring, collisions, animations and end conditions. The shared session adapters feed the same device and profile records as before. Run summaries show points, best, record status, newly earned milestones and rank when supplied. Expand records for overall and per-game counts, mode bests, goals, awards and the 15 most recent casual runs. Fan Passport reads profile records. Anonymous runs stay in the browser. Casual achievements do not verify scores or enter official competition results. The new goals apply to future Endless results. There is no historical backfill.

## Game review

| Game | Existing mechanics | Changes and fixes | New single-run awards | Verification and limits |
| --- | --- | --- | --- | --- |
| Skybound | Climb, manage stamina, collect crystals, avoid seeded rocks and bank successive summits. | Replaced the solo rank with a personal best. Removed the 60-second movement stop only for Endless. Late summits cannot lose points to a negative speed bonus. After a six-second head start the storm rises at 1.50 m/s, gaining 0.07 per summit up to 1.88. | Summit Club at 1 summit, Triple Ascent at 3. | Timed freeze, post-60 movement, scoring, impacts, near misses, restart and a second lap past 60 seconds passed. Rock paths still cover the original 60 seconds per lap. The storm closes the first lap at 62 seconds and gets faster. No separate global survival rank. |
| Signal Rush | Nine tiles, Road to 9 badge, one point per hit, miss or expiry ends survival. | Added 1–9 keyboard controls, numbered tiles, a reaction meter, best and hit, streak and loss sounds. The window starts at 2 seconds and approaches 350 ms smoothly. At 550 ms or less the next tile stays within two grid units. | Locked On at 20 hits, Lightning Reflexes at 60. | Keyboard and touch, timeout, wrong tile, replay, profile refresh and award display checked. The 205-hit run uses a controlled browser clock. No shared survival rank. |
| Cloudfall | Rotate the tower through gaps, chain drops, collect shields, dodge hazards and optionally bank a run. | Replaced 12-deck jumps with gradual changes after deck 6, capped at deck 42. Rotation speed ramps on moving decks. Cached the best and bounded replay capture. Gameplay and casual records continue past the upload cap. | Freefall for a chain of 5, Deep Orbit for 48 decks. | Swept collisions, burst points, shield consumption, rotating decks, retirement and survival beyond the replay limit passed. A player can wait on a safe ledge. Beyond 262,144 input bytes, about 36m 24s at 120 Hz, no leaderboard replay is sent. |
| CloudPulse | Hold and release flight, gates, combo scoring, shields, changing corridors and inverted sections. | Added a 650 ms warning for entering and leaving inversion. Reused the existing speed curve from 204 to 362 and narrowing corridor radius down to 89. Incorporated the cached profile best. | Gate Runner at 3 gates, In Sync at 5× combo. | Inversion schedule, reachability, unshielded crashes, scores and over 20 simulated minutes passed. The warning is visual. No change to collision geometry. |
| CloudSlice | Three impulses, blade contact, fruit streaks, Cloud Rush, seeded obstacles and recycled sections. | Added current streak and remaining flip feedback, distinguished impact from missed landing and included the profile best. Kept the tested tiers at 100, 250, 500 and 1,000 m and the existing multiplier rules. | Clean Cut at 10 consecutive slices, Sky Surfer at 500 m. | Edge versus handle, missed fruit, exact multipliers, hazards, input spam, replay and seeded routes over an accelerated hour passed. Waiting on a platform is safe. A single flip need not cause game over. |

## Evidence

[Arcade cards](test-results/phase3/desktop-arcade.png) · [Mobile controls](test-results/phase3/mobile-signal.png) · [Record and unlock](test-results/phase3/mobile-milestone.png) · [Fan Passport after refresh](test-results/phase3/mobile-passport.png)

- Vitest passed 114 tests across 13 files. The new tests cover both thresholds for every game, mode isolation, award deduplication, personal bests, ties, bounded history, late Skybound movement, Cloudfall overflow duration, the reaction curve and inversion scheduling.
- The dedicated Chrome check passed direct starts at 390 × 844 and 1440 × 960, saved unverified results, retries and profile refresh. It exercised real Signal Rush input and checked Locked On in Fan Passport. The other award thresholds were tested through the shared rules and storage. This does not claim human completion of every milestone.
- At 5, 30 and 55 Signal Rush restarts after garbage collection, Chrome reported 97/95/95 DOM nodes, 188/188/187 event listeners and about 14.1/14.8/14.7 MB of used JavaScript heap.
- The engine soak ran two warm-ups and five measured batches. It covered 140 seeded Skybound attempts, 35 simulated minutes of CloudPulse, 70 minutes of safe Cloudfall bouncing and 4,900 CloudSlice sections. No sustained heap growth appeared across the samples. Skybound timing was variable at 62–123 ms per measured batch. These samples exclude renderer and GPU memory. The separate Skybound performance check measured approximately 60 canvas clears per second at all three quality settings.
- A mobile Cloudfall challenge regression caught a proposed drag clamp that discarded long swipes. The clamp was removed. A new unit test initially assumed the wrong rotation sign for odd decks, and an early CloudSlice browser check waited for death after one flip. Both test assumptions were corrected.
- Testing used local Chrome, touch emulation, controlled clocks and accelerated engine inputs. Physical devices, large audiences, audio quality by ear and sustained GPU performance across all five games remain unverified.

## Phase 3 files

- Arcade and records — `src/GamePicker.tsx`, `src/picker.css`, `src/arcade.tsx`, `src/arcade.css`, `src/platform/arcadeRules.ts`, `src/platform/casual.ts`, `src/platform/Results.tsx`.
- Games — `src/game.ts`, `src/client.ts`, `src/main.tsx`, `src/cloudfall/engine.ts`, `src/cloudfall/Cloudfall.tsx`, `cloudfall-board.mjs`, `src/pulse/wave.ts`, `src/pulse/CloudPulse.tsx`, `src/slice/CloudSlice.tsx`.
- Checks — `arena.test.mjs`, `endless.test.ts`, `endless-check.mjs`, `endless-soak.mjs`. Earlier foundation edits remain in the working tree.

## Regression results and readiness

The production build and full `node regression.mjs` run passed after the swipe fix, including rooms, input, performance, visuals, Skybound, Cloudfall, CloudPulse and CloudSlice. The mobile swipe scored successfully. Accelerated CloudSlice physics in Chrome covered 5,229 simulated seconds across five tiers with a pool of 17 sections. Its separate real-time check stayed active beyond one minute.

The arcade, arena, championship canvas, championship tournament, entry, recovery, competition, Signal Rush endurance, launcher, foundation and new Endless browser checks passed. These included an eight-player local Championship through the podium, Rival Arena results, 205 Signal Rush hits past a simulated minute and a second Skybound lap. The production build warned about large chunks and dependency-level `use client` directives. No unresolved automated failure was observed.

**Ready for Phase 3 review.** Before a live event, check reaction pacing, touch reach, sound and sustained rendering on target phones with human players. Phase 4 has not started.
