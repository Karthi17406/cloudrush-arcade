# Cloud9 Championship • The Ultimate Fan Gauntlet

Stage 4B is a local, supervised tournament implementation. Use **Play** to enter a code, **Organize** to run an event or **Watch** for a read-only display. **Judge demo** runs a separate exhibition with one playable seat and seven labeled bots.

## Recover an event and check the new controls

1. Open [Play](http://127.0.0.1:5183/#championship) or [Organize](http://127.0.0.1:5183/#organizer) with the player who created or joined the event. Expand **My events**. Find the event by name and creation date. Select **Copy code**, **Show QR code** or **Resume event**. Reopen the list for updated counts.
2. If you lost the browser session, open [Arena](http://127.0.0.1:5183/#arena), choose **Resume with a code** and enter the private player recovery code. Return to **Organize → My events → Resume event**. Enter the private organizer key and select **Restore host controls**. Keep both secrets private. Recovery requires the same server database.
3. To test replacement, create a four-seat event using the steps below. Join from another browser profile, confirm ready and leave that tab open. Close and reopen the organizer window using its original profile. In **My events**, show the QR and copy the code. Select **Regenerate code**, cancel once, then confirm. Check that the code, QR and invitation change and the original player stays in the lobby.
4. From a third profile, enter the old code in **Play → Open event**. It should be rejected. Enter the new code and select **Join event**. Try the new code in **Watch → Watch event** to see a read-only view. The separate display link stays valid. Only the authorized official host can replace invitations in the lobby or between rounds.
5. Try **Preview spin** on Play. The original landing wheel was decorative. The preview now runs locally and leaves tournament draws untouched. Use the walkthrough below for an official spin.

### Current screenshots

[My events and QR](test-results/cup-recovery/my-events.png) · [Replacement code](test-results/cup-recovery/regenerated.png) · [Mobile recovery](test-results/cup-recovery/mobile.png) · [Preview](test-results/cup-recovery/preview.png) · [Waiting lobby](test-results/cup-recovery/lobby.png) · [Ready lobby](test-results/cup-entry/1440-start.png) · [Official spin button](test-results/cup-8/wheel.png) · [Mobile round](test-results/cup-entry/390-launch.png) · [Watch](test-results/cup-recovery/watch.png) · [Demo winner](test-results/cup-demo/results-4.png)

### Usability verification

The production build, 101 tests across 11 files, arcade regression, arcade profile, endless Signal Rush, Arena and competition checks passed. Chrome completed four- and eight-seat championships and the seven-bot demo. The entry check passed at 390 and 1440 pixels. The recovery check verified a refresh, reopening a browser context with saved credentials, clipboard contents, a changed QR and invite link, participant redirect and read-only spectator access. Server tests covered identity recovery after restart, denied actions, retired invitations, new joins and preserved results between rounds. Screenshots use disposable events. No physical phone scan or human tournament was tested. The local preview database contained zero championships before the update.

## Local review

The review preview was started on loopback port 5183. All three championship routes opened in Chrome. The key and review database are in a private temporary directory, separate from the project. Use the links below directly while it runs.

For a fresh server after the preview stops, use the project's Node 26 environment. The checkout already has the QR renderer installed. On a new checkout install locked dependencies first. The following zsh commands use a separate persistent review database. Choose a private organizer key. The regular server binds all interfaces, so use a trusted machine and network.

```sh
npm run build
read -rs 'ARENA_KEY?Organizer key: '
ARENA_KEY="$ARENA_KEY" DB_PATH=stage4b-review.sqlite PORT=5183 npm start
```

| Screen | Local URL |
| --- | --- |
| Player and judge demo | [http://127.0.0.1:5183/#championship](http://127.0.0.1:5183/#championship) |
| Organizer | [http://127.0.0.1:5183/#organizer](http://127.0.0.1:5183/#organizer) |
| Spectator | [http://127.0.0.1:5183/#spectator](http://127.0.0.1:5183/#spectator) |
| Arcade | [http://127.0.0.1:5183/#games](http://127.0.0.1:5183/#games) |

1. Create a guest, choose appearance and save the private recovery code. Existing guests can resume through Arena. Use separate browser profiles for separate guests. Tabs in one profile share identity.
2. For a solo walkthrough select **Judge demo**. Choose **Confirm ready → Start Championship → Spin the Wheel**. Read the controls, expand **Scoring**, confirm ready again and choose **Start Round**. Select Judge demo again to resume an unfinished exhibition. Keep hosting after elimination. Only the competitors play. The remaining rounds run with simulated opponents if you are out.
3. For a ranked event use **Organize**, choose four or eight seats and three to five games. Enter the key and create the event. Use My events to return. The host may join or operate separately. A dedicated host is preferable.
4. Share the player invitation or QR. Use the separate spectator link on the event screen. A localhost QR only works on the serving machine. Physical phones require the site to be opened through a reachable HTTPS origin with a trusted reverse proxy before displaying the QR.
5. Every seated player selects **Confirm ready**. Once the lobby is full and ready, the host selects **Start Championship → Spin the Wheel**. Check the same game appears on each device. Active players confirm readiness for the game. The host selects **Start Round**. Keep the tab in the foreground. Sound is opt-in with the speaker button. The system reduced-motion setting disables the spin and celebration animations.
6. Inspect confirmed scores, pause as long as needed between rounds and choose **Spin the Wheel**. The server seeds both semifinals and advances the winners. After the trophy presentation select **End tournament**. Reload the original link to review the results.
7. For an incident, use **Incident controls**, record a reason, void the whole affected round and restart the same challenge. A participating host can void during play. Use **Cancel tournament** with a reason if continuation is impossible. Stop the manual server with Ctrl+C.

## What changed

- New championship navigation, a guest entry form, QR invitations rendered locally, seats and connection indicators, a five-step progress strip, animated SVG wheel, short instructions and expandable scoring details.
- Three qualifying games, two concurrent semifinal pairings, a finalist introduction, grand final, champion trophy, celebration, runner-up and complete results. Standings, bracket, confirmed scores and provisional progress update for players and spectators. Eliminated players keep watching.
- The organizer selects the pool and controls the pace. The interface keeps scoring, rules, incidents and event history behind disclosures. The host sees the latest eight recorded actions. The database retains the complete log.
- The demo has separate event IDs and simulated participants without guest accounts. Bots use server simulations or scripted target inputs. Their records are labeled simulated. Neither tournament results nor exhibitions write to casual boards, guest AP, achievements or 1v1 rankings.
- Original rendering, game engines, casual routes, existing leaderboards and the five 1v1 games remain in place. The wheel and celebration use original local SVG/CSS and existing synthesized arcade cues. No additional game, audience voting, ghost, advanced analytics or passport features were added.

## How the tournament works

Express owns one event record. The server shuffles the allowed games when registration closes and freezes all five challenge configurations. A game appears once per shuffle cycle, with no adjacent repeat across cycles. Qualification always draws three distinct games. The visual wheel shows all five titles and stops at the stored selection. Only the eligible pool can be drawn. The API withholds future draws and exposes the current configuration equally to competitors. The invitation and display codes are independent.

Each player gets one fresh server-generated attempt per round. The original Cloudfall verifier replays signed turns. Pulse, Slice and Skybound use ordered input batches and native physics. Signal Rush checks target positions, timestamps and slot order. All players in a round share one seed or fixed course, scoring version, five-second countdown and deadline. A client's live number cannot grant a win. Socket.IO sends change notifications. Browsers fetch current snapshots with fallback polling every 850 ms. Only the signed-in entrant receives their own attempt ID.

### SQLite migrations 4 and 5

| Table | Record |
| --- | --- |
| cup_invites | Current and retired invitations mapped to a stable event key. Existing invitations are backfilled. |
| cups | Immutable original code and separate display code, JSON event state with UUID, host session digest, participants, frozen game rules, draws, attempts, timestamps, results, standings, bracket decisions, voids and champion |
| cup_streams | Ordered input prefixes keyed by attempt, isolated from the heat verifier store |
| cup_replays | One accepted replay per attempt with event, round and player identifiers |
| cup_log | Organizer and incident actions, actor, time and reason keyed by event and transition revision |

The new schema is additive. A single Node process performs synchronous state transitions inside SQLite write transactions. The final accepted replay and resulting advancement commit together. The attempt primary key, participant checks, round ID and host transition revision reject duplicate or stale actions. Existing heat tables remain separate. Database backups are recommended before applying migrations outside a disposable review database.

### State machine

| State | Next action |
| --- | --- |
| lobby | Join once with a distinct guest and nickname. All seats confirm readiness before the organizer starts. |
| wheel | The server has stored the draw. The host initiates the first spin. |
| reveal | Server clock holds the spin for 3.9 seconds. The draw is already locked. |
| ready | Eligible competitors confirm. The organizer can start only when all are ready and recently connected. |
| live | Five-second countdown, timed play, verification and delivery window. Completion automatically records standings or advances the bracket. |
| break | Next draw and field are determined. The host holds the intermission until reveal. |
| review | Missing finishes at expiry or process restart during live play block advancement. |
| void | An incident reason and invalidated attempts are retained. Restart repeats the draw for everyone with new attempt IDs. |
| podium | One champion is persisted in the transaction completing the final. |
| ended | Final results remain viewable. Early cancellation requires a reason and awards no champion. |

## Scoring and ties

Each qualifying round uses frozen v1 points equal to the rounded value of 1,000 times the native score divided by its benchmark, clamped to 0–1,000. Only three verified values contribute to the 3,000 maximum. Verified crashes keep earned points. An incomplete or rejected replay cannot advance anyone. Invalid messages can be corrected within the original time window. A missing finish holds the entire round for review.

| Game | Limit | Benchmark | Native score tiebreak |
| --- | ---: | ---: | --- |
| Skybound | 60 s | 2,000 | Summit before non-summit, faster summit, otherwise longer survival |
| Signal Rush | 15 s | 30 | Fewer errors then lower mean correct reaction |
| Cloudfall | 60 s | 1,500 | Fewer ticks |
| CloudPulse | 60 s | 1,800 | Longer survival |
| CloudSlice | 60 s | 2,500 | Longer survival |

Equal qualification totals compare raw score and the game-specific tiebreak for Q1, then Q2, then Q3. For a perfect tie, the smaller unique seed wins. The server randomly assigns and publishes this seed at registration close before any play. Submission order never decides a tie. Four-player qualification determines seeding for all four. With eight, ranks five through eight are eliminated. Rank 1 plays 4 and rank 2 plays 3 under identical rules. Knockouts compare raw score, then the game tiebreak, then the higher qualification rank. These policies are implementation choices for review. For prizes consider a supervised playoff instead of the final qualification seed fallback.

## Screenshots

Captures are local, ignored artifacts regenerated by the browser scripts. They contain test names and disposable event codes.

| Stage | Images |
| --- | --- |
| Entry | [Desktop](test-results/cup-entry/1440-home.png) · [Mobile](test-results/cup-entry/390-entry.png) |
| Setup | [Organizer](test-results/cup-8/organizer.png) · [Ready room and QR](test-results/cup-8/lobby.png) |
| Mystery game | [Spin](test-results/cup-8/reveal-0.png) · [Controls](test-results/cup-8/ready-0.png) · [Countdown](test-results/cup-8/count-0.png) |
| Gauntlet | [Q1](test-results/cup-8/results-0.png) · [Q2](test-results/cup-8/results-1.png) · [Q3 and cut](test-results/cup-8/results-2.png) |
| Semifinals | [Live bracket](test-results/cup-8/live-3.png) · [Finalist introduction](test-results/cup-8/results-3.png) |
| Grand final | [Reveal](test-results/cup-8/reveal-4.png) · [Live](test-results/cup-8/live-4.png) |
| Podium | [Spectator](test-results/cup-8/results-4.png) · [Mobile](test-results/cup-8/mobile-4.png) |
| Other formats | [Four seats](test-results/cup-4/results-4.png) · [Exhibition](test-results/cup-demo/results-4.png) |
| Recovery | [Voided round](test-results/cup-entry/1440-void.png) |

## Earlier Stage 4B verification record

All browser players were automated. No human playtesting was performed. The four- and eight-player checks use the official player APIs and separate Chrome storage contexts, plus a ninth or fifth read-only browser respectively. The display and player pages must agree on each game and champion. Checks include a reload after the podium and explicit tournament closure. The demonstration check drives the judge seat with Playwright.

| Check | Observed outcome |
| --- | --- |
| Eight players | Multiple full tournaments completed. One run drew Signal Rush, CloudPulse and CloudSlice for qualification, Signal Rush for semifinals and CloudPulse for the final. Sol won. The spectator socket received 154 change notifications. The final build passed again with CloudPulse, CloudSlice, Signal Rush, CloudPulse and Signal Rush. Sol won and the socket received 152 notifications. |
| Four players | Signal Rush, Cloudfall and Skybound seeded both semifinals. Signal Rush and Cloudfall completed the bracket. Sol won. The display socket received 344 notifications. |
| Judge exhibition | Signal Rush, Skybound, Cloudfall, CloudPulse and CloudSlice played in sequence. Sim 7 won and was labeled BOT. The socket received 100 notifications. |
| Interruption | A player browser was put offline in the eight-player lobby. The player saw a connection warning, the spectator saw an offline seat, the player reconnected and the event completed. HTTP tests also checked stale readiness, missing finishes, voids, restart and unchanged rules. |
| Mobile | Checked 390 px touch emulation with reduced motion in tournament runs. Screenshot review caught horizontal overflow during development. Automated checks now assert page width. The corrected standings fit the viewport. The entry check passed signup, sound control, void and restart at both widths, including scrolling the restart action into view. Entry and recovery checks use 390 and 1,440 px. Spectator captures use 1,600 × 940. |
| Official Skybound | The HTTP fixture fixed the server seed at 44 and supplied 2,610 movement ticks in 30-tick batches. The verifier returned summit, 84 m, 43.50 seconds, 1,820 native score and 910 championship points. This is a deterministic test fixture. |
| Automated suite | Stage 4A had 93 passing tests. Stage 4B passed 99 across 11 files. New coverage includes four/eight registration and full brackets, duplicate players and finishes, private attempts, organizer checks, shared configurations, server draws, exact ties, point caps, process reopen, repeated actions, exhibition isolation and connection loss. |
| Production | TypeScript and Vite passed. Existing large-chunk and Lucide directive warnings remain. |
| Casual regression | All 12 scripts in regression.mjs passed, covering rooms, reconnect, capacity, rescues, controls, rocks, performance, visuals, Skybound summit/replay/team play, Signal Rush, Cloudfall, Pulse and Slice. arcade-check.mjs saved five games per guest on desktop and mobile, including desktop Skybound past 60 seconds. signal-endless-check.mjs passed 205 simulated hits, timeout, restart and incorrect tap. |
| Verified 1v1 | arena-check.mjs confirmed Cloudfall 130–675 across server restart and identity recovery. competition-check.mjs confirmed Pulse 10–0, Slice 80–40, Signal 2–0 and Skybound 480–0 across two independent contexts. |

For reproducibility, run with Chrome installed and a compatible Node runtime. Scripts use isolated temporary databases or memory. The full casual suite ran during implementation, followed by championship-specific refinements. Tournament draws and scores vary with each run.

```sh
npm run build
npm test
node regression.mjs
node arcade-check.mjs
node signal-endless-check.mjs
node arena-check.mjs
node competition-check.mjs
node championship-entry-check.mjs
node championship-recovery-check.mjs
node championship-check.mjs 8
node championship-check.mjs 4
node championship-check.mjs demo
git diff --check
```

## Security, fairness and limits

- Ranked creation requires the organizer environment key in the request body. Further operator actions require the original authenticated guest and session digest. The key is absent from QR codes, browser source, links and saved tournament data. After guest recovery, the original owner must reenter the organizer key to bind controls to the new session. There is no operator failover. Never leave the host browser unattended.
- An event code is an invitation to take an open seat before play. Spectators can use the current invitation or the dedicated display code on a read-only route. No display endpoint accepts state changes. Anyone holding a display code can see names and standings. Guest accounts cannot prove one real person per seat. There is no full access review, remote security assessment, abuse throttling or venue identity check.
- A verified replay confirms legal simulated gameplay. Client automation is still possible. The current Signal target list is visible to software. The existing clock estimate, 100 ms reaction floor, 75 ms lead and 350 ms lag tolerance do not eliminate device or network bias. Streamed games retain the Stage 4A timing windows. No tab pause or individual retry extends a deadline.
- The single-process SQLite design targets supervised small events. Eight concurrent browser players were exercised on three titles. Four-player and exhibition runs exercised the other two. Eight simultaneous Skybound or Cloudfall WebGL clients, physical phones, camera scanning, sustained venue load, real network jitter, audible quality and assistive technologies remain unverified. Rehearse on venue hardware before public use.
- Refresh restores the event and bracket. A lost in-progress control stream cannot be recreated by a reload. A stalled station or absent player can block the field. The operator can void and restart everyone or cancel, without silently awarding a loss. No substitute-player or individual forfeit policy is implemented. Database retention and archival are manual.
- Calibration remains provisional. For example, the existing scripted full Pulse course scores 1,965 against 1,800 and clips to 1,000, while the verified summit scores 910. Early scripted collisions often score near zero. These inputs are unsuitable for estimating human skill distributions. Retain v1 for the pilot and use matched-station data to assess ceiling rates, score spread, idle strategies, device skew and tie frequency before publishing v2.

## Files, Git and recommendation

New files include championship.mjs, championship-check.mjs, championship-entry-check.mjs, src/platform/Cup.tsx, src/platform/cup.css and this report. Changes touch arena.mjs, arena.test.mjs, competition.mjs, server.mjs, src/arcade.tsx, src/arcade.css, src/client.ts, src/platform/HeatPlay.tsx, package.json and package-lock.json. The one new dependency is qrcode.react 4.2.0.

The approved Stage 4A checkpoint is `311613d` on `checkpoint/stage-4a` and `feature/stage-4a-competition`. Stage 4B is local on `feature/stage-4b-championship`. Ten tracked files are modified and six new Stage 4B files are unstaged. The prior untracked CLOUDRUSH_AUDIT.md remains untouched. No Stage 4B commit, push or deployment.

Next, run a supervised eight-station rehearsal with people. Prioritize recovery drills, matched device calibration, full-field 3D performance and host failover before prize play or further spectator features.
