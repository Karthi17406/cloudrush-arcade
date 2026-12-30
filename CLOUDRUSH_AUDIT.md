# CloudRush Arcade | Competition readiness audit

29 December 2026 · Cloud9 × JetBrains · Category 3 · Local main at 07b84de

**Decision for review** — Keep all five experiences. Pilot a single verified Cloudfall heat before building a tournament. The biggest event risk is awarding a result to the wrong person or under different conditions. The games are considerably further along than the competition infrastructure.

This is a design and inspection report. No product, dependency, schema or test changes were made. Recommendations below are proposals. The audit covers tracked main, local branch differences, build output and local runtime checks. The other branches were inspected selectively, not run. In particular, arcade-upgrade (43ee824) and feature/cloudslice (dcfd868) contain Cloudfall and Pulse work absent from main, including an incremental Cloudfall uploader and offline checks. Review that diff separately before duplicating work. No conclusion about unsaved IDE buffers or a public deployment follows from this audit.

## 1. Architecture today

| Layer | Implementation and ownership |
|---|---|
| Shell | index.html loads src/main.tsx. React 19, TypeScript, Zustand, Vite 8, CSS, Lucide and local fonts. src/arcade.tsx handles the landing video, soundtrack, Signal Rush and hash navigation. src/GamePicker.tsx lists five games. Skybound uses component state and a room query string. Fall, Pulse and Slice load lazily by hash. |
| Rendering | Skybound uses Three.js, React Three Fiber, Drei and Rapier queries. Cloudfall and Slice own Three.js scenes. Pulse draws to Canvas 2D. Signal uses React buttons. Keep these separate. Audio, settings, animation loops and disposal are largely per game. |
| Simulation | src/game.ts and src/rockfall.ts run at 60 Hz. Fall, Pulse and Slice have independent 120 Hz TypeScript rules also executable in Node. Signal uses browser time and React state. Physics should stay independent of display refresh. |
| Service | server.mjs combines Express 5, Node HTTP and Socket.IO 4. Vite middleware in development, dist in production. Default port 5175. Native TypeScript imports require a compatible Node runtime. Tested on Node 26.13.0. |
| State | One synchronous node:sqlite connection via board.mjs, DB_PATH or skybound.sqlite. Separate run tables, in-memory rooms and verification sessions. Browser storage for identity hints, preferences and unlocks. No common player key, account service, event API, migrations framework or authenticated organizer role found. |

The README and ARCHITECTURE.md mostly describe Skybound. The README deployment file list omits imported game boards, engines and rockfall code. Shipping only that list risks a startup failure. Package the tested runtime import tree, dist and production dependencies together. Test a clean installation with writable persistent SQLite storage and a reverse proxy supporting polling and WebSocket upgrades.

## 2. Complete game inventory

Rules below come from the indicated files. Section 14 separates observed behavior from code inspection.

**Skybound — 60 Seconds to Summit.** src/main.tsx, client.ts, game.ts, rockfall.ts, world.tsx, rooms.mjs. Solo, practice and private races for 2–4. Arrows or WASD, up to auto-grip, E grip, Space jump, Shift sprint, F pickup (drinks are automatic), R rescue, pointer steering/camera and on-screen movement. Reach 84 m in 60 seconds. Route choice, energy, moving decks, ice, wind and seeded rocks add difficulty. Falls can recover at checkpoints. Direct rock hits eliminate a climber. Peak percentage ×10 rounded down to whole percentage points, crystals +50, rescues +100, summit +500 and +20 per whole remaining second. Practice removes the solo deadline but retains a finite mountain. Solo snapshot replay and room participant spectating exist. Shared pickups and rescues affect competitive comparability.

**Signal Rush.** Signal in src/arcade.tsx. Click or tap the highlighted square on a 3×3 grid. Start at center, then random non-repeating next targets. Each hit adds one. Empty taps have no cost. Nine hits unlock the fan badge. Fifteen seconds ends play. No escalating difficulty, failure condition, server result or durable personal record. Excellent quick onboarding. For ranked play, move target selection into a repeatable sequence and record misses and timing.

**Cloudfall — 60 Seconds to Core.** src/cloudfall/Cloudfall.tsx and engine.ts. Rotate with A/D, arrows or drag. Challenge has 48 decks, seed 9017 and 60 seconds. Endless uses a random seed and permits retirement. Practice is untimed, pausable and unranked. Every 15 seconds in challenge or 12 decks otherwise, new decks get harder up to stage 3. Narrow gaps, rotating and unstable surfaces, danger segments, shields and smashing. Unshielded danger is fatal unless smashed. Safe bounce resets the chain. Pass +10, smash +30, ring +25, chain bonuses +50 and +100 at three and five. Core +500 plus 10 per remaining whole challenge second. Timeout can still produce a score. Server replays the whole input stream.

**CloudPulse — Endless Wave.** src/pulse/CloudPulse.tsx and wave.ts. Hold Up, Space, mouse or touch to rise, release to descend. Reversed sections invert input. Deterministic course by section index, 12 sections per dimension, tighter passages, faster travel capped at 362 units/s, moving obstacles. Three fragments can grant a shield. Unprotected impact ends flight. Manual End run also submits. Practice offers slowdown and checkpoint retry. +10 per second, +20 per section, +25 fragment, +100 dimension, precision +50 and near miss +15 with up to ×5 skill combo. Time milestones run from 30 seconds to 20 minutes. No independent challenge seed argument.

**CloudSlice — Slice, Flip & Survive.** src/slice/CloudSlice.tsx and engine.ts. Tap, click or Space. Rest is stationary. Up to three impulses per flight, height cap, coin timing cues. Five difficulty bands at 0/100/250/500/1,000 m, moving pads, gates and spikes. Collision or missed landing ends play. Seven-pad stretches with bonus towers, cumulative scoring, combo multipliers up to ×5 and five-second Rush. Normal/rare/golden/bonus cuts pay 10/50/100/25 before multipliers. Local wallet, knife skins and best. A leaderboard session starts on first flip. Pause and hidden-tab handling make the current clock unsuitable for timed heats without an external start and deadline.

## 3. Working foundations

- Guest play, a common picker, room invitation links and codes, several touch input paths, local bests, game-specific results and restart flows. Skybound has outfit colours. No cross-game avatar system.
- Skybound SQLite runs support solo/team, daily and fastest filters. Cloudfall separates challenge/endless and favours fewer ticks on score ties. Pulse favours longer survival on ties. Slice ranks by score only. These are top-ten run lists, not unique-player tournament tables.
- Skybound stores named bests and awards such as Speed Climber and Rescue Hero. Cloudfall stores mode bests and named badges including Chain five and Core runner. Pulse stores a named best and displays run milestones. Signal's road-nine is sessionStorage. Slice uses sliceName and a device-wide cloudslice.profile.v1, separate from localStorage.name.
- Room input is server simulated. Pulse and Slice verify ordered input chunks. Fall verifies a complete replay. These are useful verification primitives with different trust levels.

## 4. Findings and incomplete behavior

| Priority | Evidence and consequence | Proposed response |
|---|---|---|
| Before prizes | board.mjs /solo accepts bounded client summaries. Signal has no server transcript. Slice and endless Fall accept client seeds. Pulse can finalize alive. Verified physics alone does not establish entrant, authorized attempt or real elapsed time. | Separate casual and event endpoints. Bind one attempt to a guest, signed-in station or organizer, rules, seed and server time. Define retirement explicitly. |
| Before shared kiosks | Name collisions and a device-wide Slice profile can mix people. Local storage can outlive the visitor. | Issue opaque player IDs, explicit handoff/reset and a claim mechanism. Never automatically attribute historical scores by nickname. |
| Before combined rankings | cloudfall-board.mjs /arcade/points groups by display name and mode, omits Slice and Signal, sorts individual best rows and takes ten. It never totals a gauntlet. | Build a separate verified event ledger. Retain casual boards. |
| Long runs | Cloudfall.tsx appends one turn per ranked tick. cloudfall-board.mjs accepts 256 KiB. At 120 Hz this covers about 36 min 25 s. Longer endless runs exceed the upload limit. This is an arithmetic limit, not a timed reproduction. | Assess arcade-upgrade's chunked submission first. Bound backlog and provide retry semantics. |
| Live operation | rooms.mjs and verification Maps disappear on restart. Pulse prunes idle entries after 3 minutes on new starts, Slice after an hour. Browser queues can fall back to local-only. | Persist match status and accepted results. Show pending, verified, invalid or interrupted explicitly. Define replay/restart policy. |
| Timing | Pulse and Slice clamp frame deltas. Fall catches up to elapsed time. Skybound rooms simulate by server time. Signal uses performance.now. Pausing and backgrounding differ. | Enforce one official clock and mode policy. Test throttled tabs and low-end devices. |
| Performance | Main production build emitted a 4.39 MB client chunk (1.69 MB gzip) and 753 KB Three chunk. Landing video about 5.3 MiB and audio 3.3 MiB on disk. Skybound imports Rapier and awaits initialization. | Measure cold load and time to first input before changing bundling. Profile on venue hardware. Avoid blocking leaderboard queries and whole-run replays during live races. |
| QA | Four stale Skybound navigation scripts and a Pulse startup race reproduced. No automated event workflow. | Repair harnesses and isolate ports before adopting a release gate. |

## 5. Reuse boundaries

Keep GamePicker, existing menus and result views. Reuse Skybound room admission, readiness, host migration and smoothing ideas. Avoid making rooms.mjs the tournament database. Keep each game's collision math, scoring, renderers and controls. Reuse Fall's quantized replay, Pulse/Slice ordered uploads, Slice pooling, Skybound snapshot playback, existing SQLite fixtures, Vitest and Playwright. Extract common behavior only after a second integration demonstrates it. Avoid a renderer migration or adding a second realtime service.

## 6. Missing shared foundations

No event enrollment or QR flow, durable guest ownership, shared statistics, global avatar/colour selection, passport, transferable achievements, player card export, validated skill profile, championship wheel, gauntlet, bracket, independent spectator feed, voting, benchmark library or organizer console was found. Add functionality in that order only where required by the roadmap. Storytelling should remain optional presentation. An event must be playable without it.

## 7. Competition compatibility

“Adapt” means the current game has usable rules but needs integration. A replay verifier is distinct from a visible ghost. No shared ghost racing mode is currently available.

| Game | Endless today | Timed event | Head-to-head | Ghost potential | Best first role |
|---|---|---|---|---|---|
| Cloudfall | Yes, retirement optional | Native 60 s | Adapt with independent identical towers | High, signed turn samples | Qualifier and first benchmark |
| Pulse | Yes, manual end optional | Adapt with tick cutoff | High, same route and tick origin | High, one held bit per tick | Precision semifinal |
| Slice | Yes | Adapt, force start time and limit idle | High after seed and clock control | High, tap bit plus seed | Crowd-friendly score chase |
| Skybound | No, finite course | Native 60 s | Existing 2–4 room. Isolate competitive pickups and disable rescues for pure duels | Medium, snapshot replay exists. Needs full seed, camera-independent poses and version | Live final after fairness testing |
| Signal | No, 15 s only | Native 15 s | Adapt with synchronized target order | Event timeline or pace comparison | Queue activity and tiebreak after verification |

Do not label all games endless at launch. Keep Skybound and Signal as timed options until specific survival variants are designed and tested. A looping ascent would need a new course progression and failure policy. Signal would need a decreasing response window or lives. Keep the original modes intact.

## 8. Recommended architecture

### Lifecycle without rewriting engines

Keep React responsible for mounting, input capture, audio, rendering and navigation. Place a thin per-game adapter between each simulation and a shared session controller. The controller owns authorized start, official clock, attempt ID, event delivery and finalization. The engine remains the sole source of in-game points. Reuse existing local paths when no event context is present.

| Operation | Contract and invariants |
|---|---|
| Initialize/configure | Accept game ID, mode, rules and engine versions, seed or course ID, duration in ticks, tick rate, start time, attempt ID, pause and retirement policies. Freeze before countdown. Reject unsupported combinations. |
| Ready/start | Preload assets and acknowledge ready. Server schedules a future start after readiness. Discard early inputs. For Slice, idle still consumes official event time. |
| Advance | Record canonical inputs with tick indices. Step at native frequency. Emit compact score and metric snapshots on meaningful changes or at a bounded rate. Never tie scoring to React rerenders. |
| Pause/resume | Preserve casual behavior. Ranked time continues across blur or disconnect. Only an organizer may void or restart the entire affected heat under a published rule. |
| Elimination/completion | Distinguish death, finish, deadline, retirement, disconnect, disqualification and organizer void. Keep a player terminal even when the rest of the heat continues. Resolve simultaneous deadline and final-step events in one documented order. |
| Result | Immutable attempt ID, player ID, game, config version, raw score, ticks, metrics, reason, replay reference and verification state. Submit exactly once logically, supporting idempotent retry. Only server-accepted outcomes enter standings. |
| Restart/dispose | Fresh run and attempt IDs on authorized retry. Unsubscribe listeners, stop loops/audio, release GPU resources and close uploads. A late response must never attach to a new player. |
| Replay | Header with game/rules/build, seed, tick rate and duration. Ordered input chunks, periodic checkpoints and final result. Validate on the server before publishing. Ghosts are visual only and cannot consume items. |

### Adapter map

| Game | Existing calls and lifecycle owner | Metrics and playback |
|---|---|---|
| Fall | createRun(mode, seed), step, replay, s.end. Cloudfall.tsx begin/pause/finish. Keep challenge v1 seed 9017 until generator and verifier agree on a new rules version. | Decks, rings, max chain, bounces, shield saves, finish ticks. Reuse Int8 turns. Count cues once where no cumulative field exists. |
| Pulse | newWave, advance, s.dead, CloudPulse.tsx start/finish. No ranked pause. Use a fixed course ID until section(n) accepts seed. | Gates, fragments, near misses, survival, highest combo, clears and crashes. Store bit batches currently discarded. |
| Slice | createRun(seed), step, dead and cue, CloudSlice.tsx start/flip/pause. Wrap the existing local death path with a distinct event cutoff. | Distance, cuts, peak combo, checkpoints, accepted flips and misses. Record input bits including rests. No audio in replay data. |
| Skybound | player, physics, rockfall, step, score, client.ts solo/frame/replay and rooms.mjs race. Use independent taken lists and identical start positions for isolated duels. | Peak, crystals, falls, rescues, finish and rock contacts. Capture 60 Hz inputs or authoritative poses. Use snapshots as fallback across engine versions. |
| Signal | Extract the existing target selection and timing from Signal when scheduled. Pass seed, target index and tick-relative hit times. No simulation loop required. | Hits, misses, median response, accuracy and streak. Recompute target sequence and accepted hits. Show pace instead of overlaying the answer. |

### Championship design

1. Organizer locks game pool, rules, station class, attempts, cutoff, tiebreak and fallbacks before entry. Wheel reveals one server-recorded selection for the whole cohort. Use a draw without replacement for a gauntlet. No client rerolls. Equal warm-up time and identical seed per challenge. Where play is staggered, do not reveal competitive routes before later entrants play.
2. For a field of eight, run the same short gauntlet for all eight. Rank by verified combined points. Top four advance to 1 vs 4 and 2 vs 3. Winners play a two-person final. Confirm one winner transactionally. For larger crowds use a separate open leaderboard to select the eight. Freeze each stage before advancing. Publish policy for no-shows, ties at cutoffs and equipment failure.
3. Prefer raw score in a single game. For mixed rounds, calibrate fixed per-game anchors from practice data under the exact duration, input class and rules. Example for higher-is-better metrics, points = round(1000 × clamp((raw − low)/(high − low), 0, 1)). With low 200 and high 1,200 a score of 950 earns 750. Invert time-only metrics, reject equal anchors, test for ceiling ties. Equal-weight average across scheduled legs. DNS or DQ earns zero under a published policy. Voids replay for everyone affected. Preserve raw precision, rule version and anchors. Avoid recomputing from current field extremes.
4. Compare unrounded totals, then published game-specific criteria, then a fresh identical sudden-death challenge. Never use submission arrival order. Slice and Pulse survive to a time cutoff without a fake death. For Pulse, time and distance correlate strongly, so prioritize precision or gates for ties. Validate results before announcing the winner.

### Rival Arena and fan features

Private room invites resolve to a server match, not a client-selected seed. Use two independent simulations on the same course. Display opponent progress and a noninteractive ghost. Record complete server-verified results only. Beat the Champion should show the benchmark owner's consented display name, game build, conditions and verified score. Retire incompatible replays. A professional benchmark is future content requiring a real recording and permission.

Build the passport from accepted events. Award each badge once per eligible scope. Use normalized metrics by game and rules version, with minimum sample counts. Show explainable descriptions such as “precision” from gate hit rate or “consistency” from repeated comparable runs. Record opportunities as denominators. Avoid interpreting device speed or a single lucky result as a personality trait. Keep entertainment labels optional and separate from competition seeding. Export consented nickname, avatar, badges and scores through browser image export with a download fallback. Never put a recovery secret on a card. A storyline can connect milestones without affecting points.

## 9. Database and networking plan

Start with the existing Node process, SQLite and one Socket.IO server. Introduce migrations and a small repository layer incrementally. Existing casual tables stay readable. Keep transactions short and use uniqueness constraints for retries. Measure before moving to a service database or distributing simulations.

| Proposed tables | Key data and constraints |
|---|---|
| players, guest_sessions, event_entries | Stable random player ID, display name, avatar, colour, expiring session credential digest, event membership unique by event and player. Distinct display aliases where names collide. |
| events, rulesets, stages, matches, match_entries | Organizer, lifecycle state, revision, immutable game configuration, scheduled times, bracket links, seed and participants. Unique slot and advancement records. |
| attempts, input_chunks, results | Authorized attempt number, tick offset, acknowledged sequence, terminal reason and verifier version. Unique chunk per attempt/offset and one result per attempt. Store raw and normalized values, metrics, timestamps and verification decision. |
| standings, awards, player_stats | Rebuildable projections from accepted results. Index by event/stage, game/rules and player. Retain ranking revision and deterministic tiebreak fields. |
| replays, benchmarks, audit_log, exhibition_votes | Retention, access, version, content reference, consent, organizer actions and one vote per authorized guest/poll. Exhibition records must be excluded from ranked writes. |

QR codes should encode a short HTTPS join URL with an event code. Provide manual entry for unreliable cameras or Wi-Fi. A QR is an invitation, not identity. Issue a private guest session on joining. Separate operator login, station and spectator privileges. Plan kiosk logout, recovery, moderation, consent and deletion before collecting persistent profiles.

Use HTTP for joining, configuration, results, replay downloads and full snapshots. Extend the existing Socket.IO instance with event and match channels. Keep administrative commands acknowledged and revision checked. Use a server timestamp, periodic clock offset estimates, sequence numbers and reconnect from the latest snapshot. Clients predict locally. For live ranked play send compact inputs roughly every 50–100 ms with acknowledgments and bounded resends. The current 600-tick Pulse/Slice batches span five seconds and are too slow for live standings. Keep those endpoints for casual play.

Start with 10–20 Hz gameplay snapshots and 2–4 Hz leaderboard updates, then measure venue load. Interpolate read-only spectator views with a small buffer. Support a separate 16:9 display showing matchup, clock, lead, elimination and verified result, with a clear stale-feed indicator. Rejoin from a full snapshot after a revision gap. No spectator input permissions. Separate audience polls by exhibition mode, close before applying a bounded modifier at a synchronized tick. Never allow a vote to mutate a championship ruleset.

Persist scheduled starts, results, match transitions and organizer decisions. On process restart restore confirmed results, mark interrupted live attempts for review and require a documented replay or void. Do not silently advance brackets. For eight competitors a single service is a reasonable starting hypothesis. Load-test actual station and spectator counts with headroom. Consider worker threads for replay verification if it blocks room ticks, then PostgreSQL and shared messaging only if measured requirements justify multiple writers or hosts.

## 10. Risks and dependencies

- **Fairness.** A common seed is necessary but insufficient. Match input devices, viewport, preload, pause, frame budget and start positions. A deterministic verifier can validate legal inputs without proving they came from a human. Prefer supervised stations for prizes. Enforce attempt ownership, timing windows, input ranges, rate limits and explicit late-input rules.
- **Reliability.** Existing volatile room controls suit casual movement. Discrete competition actions need sequence and receipt tracking. Instrument disconnects, clock skew, queue lag, verification time, dropped frames, database write time and reconnect recovery. Establish a wired station fallback, spare device and backup/restore rehearsal.
- **Data.** Browser localStorage is a convenience. Do not use it to grant ownership, prizes or organizer access. Separate aggregate analytics from display names. Restrict replay sharing by default and set retention limits.
- **Mobile.** CSS breakpoints and pointer controls exist throughout. Skybound has on-screen directional controls but several keyboard actions need touch parity review. Verify iOS Safari, Android Chrome, rotation, focus loss, audio unlock, small screens and low-power graphics. Use QR phones for identity and spectating if competitions require matched hardware.
- **Packaging.** Pin a compatible Node build and lockfile, record rules and asset versions, check asset credits and event usage rights, test clean startup with persistent storage and a network interruption. No new framework, auth provider or hosted database is needed for the first adapter pilot.

## 11–12. Delivery roadmap and complexity

Indicative focused engineering days for one experienced full-stack developer, including phase-level tests. Estimates depend on hardware, organizer policies and approved scope. They exclude artwork production, external reviews, venue logistics and obtaining real pro recordings. Each row is independently reviewable.

| Phase | Deliverable and acceptance gate | Complexity | Days |
|---|---|---|---|
| 1. Baseline | Repair navigation selectors and startup waits, isolate DBs, document branch boundaries, test packaged server. All five games can launch, finish and return predictably. | Small | 1–3 |
| 2. Lifecycle pilot | Thin Cloudfall challenge adapter. Shared lifecycle events and server-equivalent replay with identical existing scores and no UI change. | Medium | 3–5 |
| 3. Guest and verified heat | Stable guest, colour/avatar, join code/QR, organizer role, versioned attempt and accepted result. Recovery, retries and kiosk handoff tested. | High | 5–9 |
| 4. Event display | Two-station simultaneous Cloudfall, lobby, countdown, live rankings, display, controls and reconnect. Rehearse one heat on actual network. | High | 5–8 |
| 5. Championship | Add Pulse and Slice timed adapters, wheel, gauntlet, calibrated points, 8→4→2→1 progression, organizer rules, review, results and analytics. Simulate ties, no-shows, restart and corrections. | Very high | 9–16 |
| 6. Rival Arena | Invite duels, versioned ghosts, champion library, isolated Skybound race rules and read-only viewers. Verify equal conditions and incompatible replay handling. | High | 7–13 |
| 7. Arcade and fan passport | Signal verification, unified records, achievements, skill summaries, cards and sharing. Only add new survival variants after gameplay validation. | High | 6–12 plus new game design |
| 8. Exhibition and rehearsal | Separate voting, optional story, accessibility, mobile/venue load, backup recovery and operator runbook. Verify no ranked impact. | Medium–high | 4–8 |

For a short hackathon schedule, stop at Phase 4 plus a simple single-game bracket and a rehearsal. A public display with an accurate winner is more valuable than five unfinished competitive modes. Do not promote a demo to a prize event until recovery and dispute handling have been exercised.

## 13. Exact proposed Phase 2 change set

Scope is **Cloudfall's existing 60-second challenge only**, using the existing challenge seed, engine, scoring, verification endpoint and controls. This phase validates the adapter boundary. No accounts, new network protocol, database migrations or new challenge rules. These paths are a proposed change list, not files created by this audit.

| Action | Path | Reason |
|---|---|---|
| Create | src/platform/lifecycle.ts | TypeScript session config, supported capabilities, event union, terminal reasons, metrics and result types. No React, DOM or server imports. |
| Create | src/platform/session.ts | Enforce ready → running → terminal → disposed, single result emission, bounded snapshot cadence, pause permissions and cancellation. Separate initial attempt from retries. |
| Create | src/cloudfall/adapter.ts | Bind createRun, step, cue observation and result extraction to the contract. Delegate physics. Keep existing signed turn encoding. |
| Modify | src/cloudfall/Cloudfall.tsx | Connect challenge begin, frame loop and finish to the adapter. Preserve countdown, rendering, audio, upload, restart, practice and endless paths. Avoid double stepping or duplicate requests. |
| Create | platform-session.test.ts | Invalid transitions, duplicate finish, restart isolation, cleanup and stale callbacks. |
| Create | cloudfall-adapter.test.ts | Compare raw engine, adapter and replay for the same seed/input at fatal, win and exact timeout. Assert scores, ticks, reason and cue counts. |
| Modify | cloudfall-check.mjs | Add readiness polling if needed, assert one ranked submission per attempt, restart, unchanged practice/endless and cleanup. |

No changes planned to src/cloudfall/engine.ts, cloudfall-board.mjs, board.mjs, rooms.mjs, picker, CSS, existing assets or package files in Phase 2. Use existing cloudfall-board.test.mjs as a compatibility gate. If parity fails, resolve the adapter discrepancy before extending the engine.

## 14. Verification log

Executed locally against main, production assets and isolated SQLite data. Browser runs used Playwright with headless Chrome and SwiftShader enabled. Temporary selector and readiness adjustments were piped to Node in memory only. The original scripts still require repair.

| Check | Outcome |
|---|---|
| npm test | 43/43 across seven files. Skybound gameplay and board, Fall gameplay and board, Pulse gameplay and board, Slice gameplay. Signal lacks a dedicated Vitest suite. |
| npm run build | TypeScript and Vite passed. Large chunk and Lucide module directive warnings. Build success does not validate deployment packaging. |
| roomcheck.mjs, integration.mjs, capacity.mjs, rock-room.mjs | All passed unchanged. Room start and token reconnect, synchronized countdown, late join denial, rescue, host migration, invalid code, duplicate-name handling, four players and fifth denied, same rock seed and individual elimination. This is not an eight-player or crowd load test. |
| cloudfall-check.mjs | Passed unchanged. Practice drag, keyboard, pause and restart, mobile emulation, challenge result, leaderboards and return navigation. |
| pulse-check.mjs | First run failed connecting to port 5297. After waiting for /pulse/board before navigation, desktop, touch, practice, best, ranking, restart and cleanup passed. |
| slice-check.mjs | Passed unchanged. Active at tick 7,321, score 1,985 and 19 slices at rest. Rapid input ended the run with 2,220 points and 24 slices. Audio start count matched the measured run's cuts after baseline subtraction. Rank, restart, reload, touch and return passed. |
| Slice accelerated simulation inside Chrome | 4,000 landings, 31,755 m, 5,229.7 simulated seconds, all five tiers, 17 section identities, 13,344 cuts. This uses known valid tap timings. It does not establish human difficulty, audible sound quality or an 87-minute GPU soak. |
| Signal Rush additional browser probe | 390×844 touch emulation, empty tap then nine hits, session badge, 15-second result and reset to zero passed. |
| check.mjs | Original failed waiting for obsolete EXPLORE GAMES. Selecting Play now — Skybound instead passed solo summit at 43.50 s, 1,820 points, replay, retry, room invite and matching two-client results. Both clients showed two 270-point results, illustrating why explicit tie policy matters. |
| challenge.mjs, arrows.mjs, performance.mjs | Originals timed out waiting for Play Solo on landing. After opening the Skybound tile, rock loss, restart, drink, summit and on-screen/keyboard ascent passed. Low/medium/high sampled 60.2/60.0/60.0 WebGL canvas clears per second in five-second windows at 1280×720. This counts submitted clears, not presented frames or GPU time. |

No physical phone or venue hardware, external deployment, sustained multiplayer load, network impairment, production data migration, assistive technology review or full security review was tested. No visual asset regeneration or screenshot baseline overwrite was performed. Existing branch-specific tests outside main were not counted. No tournament outcome, new identity system or ghost race is claimed as working.

## 15. First implementation task after approval

**Make the current five-game smoke suite reproducible from a clean production build.** Use the real picker labels in check.mjs, challenge.mjs, arrows.mjs and performance.mjs. Wait for server readiness in pulse-check.mjs. Add a small repeatable Signal Rush test covering wrong tap, ninth hit, timer and replay. Use disposable ports and databases. Run twice from a cold start without manual edits. Record timings, fail on a missing result and ensure all test servers close.

Then prove the Phase 2 Cloudfall adapter against recorded fixtures. It has the strongest combination of fixed duration, repeatable seed, compact input, existing browser controls and independent server replay. If a new layer changes even one point, terminal tick or audio cue, it is not ready to expand.
