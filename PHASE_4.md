# CloudRush Phase 4 · Championship

Championship opens a [format selector](http://localhost:5175/#championship). The Home arrow returns to the Arcade & Competition section. Existing player invite, organizer and spectator URLs still open their destinations directly.

![Two Championship formats](shots/phase4/8-formats.png)

[Mobile selection](shots/phase4/4-formats.png) · [Player setup](shots/phase4/8-roster.png) · [Wheel and bracket](shots/phase4/8-stage0.png) · [Pass the device](shots/phase4/4-pass0.png) · [Quarterfinal results](shots/phase4/8-stage1.png)

## Booth Mode

1. Open [Booth Mode](http://localhost:5175/#championship/booth). Choose 2, 4 or 8 players. Enter distinct names and choose an avatar for each seat. No profile, organizer key or join code is required.
2. Create the bracket. The initial order is randomized. Adjacent players form pairs. Two players go straight to a final. Four start in semifinals and eight in quarterfinals.
3. Spin the Mystery Challenge Wheel once per stage. The draw picks an unused game and saves the complete stage configuration before the animation. Each player gets the same seed, target sequence where applicable, duration, difficulty and scoring rules.
4. Pass the device to the named player. The handoff shows the avatar, match, turn, game, instructions and time limit. Start turn mounts a fresh game instance and countdown. Completed scores are saved automatically. The next turn requires a separate confirmation.
5. Winners advance after everyone in the stage has played. The podium ranks the two finalists first, followed by players eliminated in each preceding stage in reverse stage order. Within an eliminated group the same score and tie rules apply. No bronze playoff is required.
6. Expand a stage to inspect results. New tournament returns to registration. Tournament history holds the last 20 completed brackets on this browser.

![Local standings and celebration](shots/phase4/8-podium.png)

### Scoring and isolation

Matches use raw scores. Normalized points use the same capped 1,000-point benchmark as Online. A score tie goes to the existing game-specific comparison. When all metrics tie, the earlier randomly drawn bracket seed wins in Booth. Online playoff priority remains qualification rank. The local result view explains the deciding rule.

| Game | Maximum play time | Equal-score comparison |
| --- | --- | --- |
| Skybound | 60 seconds | Summit ahead of non-finisher, faster summit, then longer survival |
| Signal Rush | 15 seconds | Fewer errors, then lower mean hit reaction time |
| Cloudfall | 60 seconds | Fewer simulation ticks |
| CloudPulse | 60 seconds | Longer survival |
| CloudSlice | 60 seconds | Longer survival |

A turn binds a local participant ID, tournament ID and fresh attempt ID. The next eligible player and live attempt are checked before accepting the result. Local runs never use the online submit path or award casual achievements. They do not update the host’s Fan Passport, personal bests or official boards. Booth labels results as local and unverified.

### Persistence and recovery

The browser stores one active tournament and its history under `cloudrush.booth.v1`. A draw, result and any consequent advancement are persisted before the next step is shown. A revision check rejects stale saves. A storage event blocks a second open tab until reload. Use one host tab for each device.

A refresh after bracket creation restores the saved round, next player, or completed podium. A refresh mid-game restarts just that unfinished turn under the original rules. The host should supervise refreshes. Unsubmitted roster edits and partial input streams are not saved. Clearing browser storage removes local history. Malformed or inaccessible storage can prevent play.

## Online Mode

[Online Mode](http://localhost:5175/#championship/online) retains the existing player, Organize and Watch tabs. The host creates a four- or eight-player event with the configured organizer key and shares the generated join code or QR link. Watch Live uses a separate spectator display. The online server still owns room membership, draws, synchronized countdowns, deadlines, replay verification, qualification standings, semifinal pairings and the champion. Three qualifiers determine the top four. Semifinals and the final follow. Exhibition bots retain their existing separate status.

The code field accepts pasted whitespace and normalizes case. Returning online requests a fresh state snapshot alongside the existing socket subscription and polling. A participant can reconnect to the event. A disconnected live attempt remains subject to server replay and deadline rules. No client may replace missing verified inputs with a local score.

![Watch Live after an eight-player online tournament](shots/phase4/online-podium.png)

## Shared implementation

- `src/platform/Cup.tsx` routes Championship entry and passes the existing wheel to `Booth.tsx`. `booth.css` styles the selector, handoff, bracket and podium. The homepage design is unchanged.
- `src/platform/tournament.ts` contains shared game configurations, target generation, scoring, comparison, knockout advancement and series helpers. `competition.mjs`, `championship.mjs` and the compatibility export `championship-scoring.mjs` use the same rules. Server randomness, replay validation, persistence and authorization stay server-side.
- `src/platform/boothState.ts` manages the local bracket and storage. `HeatPlay.tsx` supports either online input delivery or a local completion callback. Cloudfall uses the existing challenge adapter and local replay. All five engines remain shared.
- Phase 5 preparation includes two-player single-game and best-of-three series, winner validation and rematches with reversed order. Booth supplies sequential turns. Rival Arena retains simultaneous online heats. The Phase 5 selector, rematch UI and network series persistence remain future work.

## Verification

| Check | Result |
| --- | --- |
| Production build and Vitest | Passed. 127 tests across 14 files. Vite reports large chunks and dependency directive warnings. |
| Booth browser tournaments | Passed 2, 4 and 8 players, covering 22 completed turns across all five games. Browser checks controlled the draw and accelerated time. They checked game configuration equality, each player’s turn, recorded scores, elimination counts, refresh and history. |
| Real-time Booth | A separate two-player Signal Rush final passed with normal countdowns, one scored hit, an interrupted turn, a recovered podium and a history check. Run with `BOOTH_REALTIME=1 node booth-check.mjs`. |
| Offline and identity isolation | Passed 4- and 8-player brackets after loading, with networking disabled. No competition POSTs or casual device runs. The signed-in host’s server stats were identical before and after the eight-player tournament. |
| Rules and storage | Passed deterministic engine resets, score normalization, duplicate names, wrong-player results, duplicate turns, stale saves, invalid storage, perfect ties, secondary tie rules, rankings, history limit, series and rematches. |
| Online browser tournaments | Four and eight player events completed all five stages in isolated local Chrome contexts. The eight-player run included offline and reconnect, Watch Live, synchronized results, champion agreement and podium recovery. |
| Additional browser checks | Championship entry at 390 and 1440 pixels, spectator and code recovery, canvas sizing, foundation checks and Rival Arena handoff and server restart passed. The Rival test initially targeted a hidden action, then passed after opening the existing navigation menu. |

Reproduce with `npm run build`, `npm test`, `node booth-check.mjs`, `node championship-check.mjs 4` and `node championship-check.mjs 8`. Additional checks are `championship-entry-check.mjs`, `championship-recovery-check.mjs`, `championship-canvas-check.mjs`, `arena-check.mjs` and `foundation-check.mjs`. Run each with Node. Browser scripts use local test servers and Chrome. The screenshots use test players and temporary event codes.

## Limits before a live event

- Booth can continue offline in a loaded tab. Offline cold launch and hard refresh require an available app shell and assets. No service worker was added.
- Booth results are editable local browser data. Device loss, storage removal and unsupervised refreshes are risks. There is no cross-device backup or server verification of Booth results.
- Online tests used separate browser contexts on one machine. No physical tablet, independent hardware, venue network or large audience testing was performed.
