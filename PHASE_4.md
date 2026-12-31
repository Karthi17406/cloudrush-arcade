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

Matches use raw scores. Normalized points use the same capped 1,000-point benchmark as Online. A score tie goes to the existing game-specific comparison. When all metrics tie, the earlier randomly drawn bracket seed wins in Booth. Organizer playoff priority remains qualification rank. New private knockouts use the initial server draw as the last tiebreak. The local result view explains the deciding rule.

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

**Local engineering assessment.** The invitation flow is ready for staging on a single server. Keep the 16-player maximum provisional until it has been measured with real browsers on different networks. No application changes were pushed or deployed.

### What changed

The audit found an existing session cookie, guest profiles, SQLite event snapshots, replay verifier, shared competition scoring, Mystery Wheel, spectator feed, timed challenges for all five engines and verified Fan Passport queries. The old private flow automatically created a room and mixed player, event management and code controls. The keyed Organizer Hub also supported configurable qualifiers, an exhibition against bots and saved event recovery. Those tools remain available at `#organizer`. Watch Live remains at `#spectator`.

[Online Mode](http://localhost:5175/#championship/online) and [Rival Arena](http://localhost:5175/#arena) open with just **Create Invitation Link** and **Join via Invitation Link**. Opening either screen or inspecting the formats creates no room. The host explicitly confirms creation. The only profile field requested from a new player is a nickname. The server retains their profile and assigned avatar. Appearance can be edited in Fan Passport. Save the private recovery code there before switching devices.

![Create or join](shots/phase4/invitations.png)

[Phone view](shots/phase4/phone.png) · [Format cards](shots/phase4/online-formats.png) · [Fixed size selection](shots/phase4/fixed-size.png) · [Phone lobby](shots/phase4/private-mobile.png)

![Host lobby and readiness](shots/phase4/private-lobby.png)

Only the host can start. All entrants including the host must be online and ready. Leaving before play transfers the host role to the next participant or closes a solitary room. An offline seat can be removed before the first start. The Mystery Wheel appears after locking the roster. Fixed Tournament advances automatically. In simultaneous rooms the host spins, participants review controls and confirm readiness, and the host launches the shared five-second countdown. Simultaneous rooms retain manual event pacing and incident review.

### Formats and results

| Format | Roster | Advancement |
| --- | --- | --- |
| Flexible Room | 2–16, including odd sizes | Everyone plays three distinct draws. The highest sum of normalized points wins. The top three available players appear on the podium. |
| Fixed Tournament | 2, 4 or 8 | One active player. Two entrants play three games each. Four advance by 4 → 2 → 1 and eight by 8 → 4 → 2 → 1. Eliminated entrants watch through the final. |
| Rival Arena | 2 | Both players share one draw per match. Rematch uses the same link and resets readiness. First to two wins takes the series. Rematching after the series starts a fresh series in the same room. Previous matches remain in history. |
| Organizer Hub | 4 or 8 | Existing keyed events keep their three qualifiers, semifinals and final. Judge Demo remains a separate seven-bot exhibition. Existing ten-character links and eight-character legacy heat routes still work. |

![Seven-player flexible lobby](shots/phase4/flexible.png)

[Flexible podium and scores](shots/phase4/flexible-results.png) · [Knockout progression](shots/phase4/knockout.png) · [Rival Arena series](shots/phase4/rival-series.png) · [Fan Passport verified matches](shots/phase4/verified.png)

The server orders each Rival Arena match by raw score, the game comparison above, then the initial randomized seat priority. Flexible totals use the existing versioned formula `round(1000 × clamp(score / benchmark, 0, 1))` per game. Benchmarks are 2,000 for Skybound, 30 for Signal Rush, 1,500 for Cloudfall, 1,800 for CloudPulse and 2,500 for CloudSlice. Tied totals compare raw score and the game tiebreak in round order, then seat priority. Live totals and rank include provisional scores. In simultaneous rooms Cloudfall progress can be client-reported until replay. Only verified results from completed rounds contribute to Fan Passport. The existing query keeps casual records, Booth results, demos and verified competition scores separate.

In two-player Flexible rooms the server starts the second and third games on its own once both players are connected. Inputs are streamed, so a refresh resumes the current run. Larger rooms keep the host controls.

### Fixed Tournament

Choose **Create Invitation Link → Fixed Tournament**, select the capacity, then create the room. Players can open the URL or paste it into **Join via Invitation Link**. The host can also open a separate read-only Watch Live URL from the lobby.

The server locks the draw before the first turn. Each turn reveals the selected challenge and counts down for three seconds. Entrants play in join order initially. Every entrant receives the same rules and seed for a challenge. CloudPulse and Cloudfall retain their standard fixed courses.

- **Two players** both complete game A, then B, then C. After each game the server holds both on a shared results screen for seven seconds, then starts the next game once. An absent player gets another 30 seconds to return. The podium compares normalized points per game using the benchmarks above. The highest sum wins.
- **Four and eight players** advance by current-round raw score. Only the top half advances. The final starts with fresh scores.
- **Boundary ties** give just the tied entrants a shared Signal Rush challenge of up to ten seconds. The game compares score, errors and reaction time. Exact ties repeat. If every tie-break participant forfeits, the tournament ends without awarding a champion.
- **Spectating** uses Socket.IO change notifications and replay-validated input batches. The read-only game uses the same engine with a 650 ms playback buffer. Clients request new samples by offset and rebuild the current run from the accepted prefix on reload. This buffer adds to network delay. Surrender, a missed submission deadline or a disconnect lasting beyond the grace period forfeits the turn for zero points.
- **Recovery** preserves the server clock. The active player has up to 15 seconds to reconnect, subject to the turn deadline. Missing inputs during a reload cannot be recovered. The server allows five seconds for final submission after play stops. A connected participant can inherit hosting after 15 seconds of host absence. In two-player rooms, either player can press Play Again to return both to the lobby of the same room with scores, rounds and game picks cleared. Whoever pressed it is marked ready. Verified results remain in Fan Passport through rematches.

### Invitations, recovery and fixes

- The server checks a random 128-bit token for collisions. Copy and Share use the same `#join/<token>` URL. Native sharing sends only the URL, avoiding the earlier caption concatenation bug. Clipboard fallback confirms success. Paste validates the website, path and token before contacting the server.
- The server checks registration state before asking for a nickname, then rechecks membership, capacity and status inside the join transaction. Joining a valid invitation releases the previous private waiting seat in the same transaction and transfers hosting to the next remaining player when needed. Each confirmed creation gets a fresh link. Repeated requests with the same creation ID reuse the room. A prior waiting seat is released, while started matches keep their roster. An invite alone cannot grant host or player session credentials.
- Socket.IO announces changes. Authenticated snapshots recover state on refresh or reconnection. A polling fallback remains. A separate connection manager prevents Skybound’s manual connection settings from disabling live tournament updates. Results strip other players’ attempt credentials. Late, duplicate and wrong-player submissions are rejected.
- Waiting private rooms expire after 30 minutes without host or lobby activity. Inactive unfinished competitions close after 24 hours. The sweep interval is 30 seconds. Completed history survives. Simultaneous rooms require review after a missed deadline or restart during play. Fixed tournaments resume from persisted state and continue on the original clock.
- Browser tests found and fixed a global layout rule that made the standings intercept wheel clicks. The homepage animation and game engines were left intact.

### Files

| Area | Files added or modified |
| --- | --- |
| Room routing and views | `src/arcade.tsx`, `src/platform/Invitations.tsx`, `invitations.css`, `Cup.tsx`, `cup.css`, `Arena.tsx`, `HeatPlay.tsx` |
| State, scoring and records | `turns.mjs`, `championship.mjs`, `arena.mjs`, `arcade-stats.mjs`, `src/platform/tournament.ts`, `guest.ts` |
| Transport and configuration | `server.mjs`, `rooms.mjs`, `.env.example`, `src/backend.ts`, `src/client.ts`, `src/main.tsx`, `src/cloudfall/Cloudfall.tsx`, `src/pulse/CloudPulse.tsx`, `src/pulse/submit.ts`, `src/slice/CloudSlice.tsx`, `src/slice/submit.ts` |
| Tests | `turns-check.mjs`, `arena.test.mjs`, `invitation-check.mjs`, `deployment-check.mjs`, `tls-check.mjs`, `championship-check.mjs`, `championship-entry-check.mjs`, `championship-recovery-check.mjs`, `arena-check.mjs`, `arcade-check.mjs`, `booth-check.mjs`, `competition-check.mjs`, `endless-check.mjs`, `foundation-check.mjs`, `launcher-check.mjs` |
| Documentation | `README.md`, `DEPLOYMENT.md`, `PHASE_4.md`, `shots/phase4/` |

## Verification

Run `npm run build` before the browser checks. The test harness starts isolated local servers and Chrome contexts. Screenshots use disposable test identities and links.

| Check | Observed result |
| --- | --- |
| `npm test`, `npm run build` | 142 tests across 14 files passed. TypeScript and Vite passed with existing large chunk and module directive warnings. |
| Server simulations | Flexible sizes 2, 3, 4, 5, 7, 8 and 16, all fixed sizes and Rival Arena passed. Independent cookie jars submitted replay batches against a controlled clock. Tests cover roster locks, distinct attempts, shared conditions, totals, ties, authorization, session recovery, transfer, expiry, capacity, duplicate creation and verified history. |
| `node invitation-check.mjs` | Passed with fresh profiles, nickname collisions, malformed and expired invitations, direct and pasted links, full and started rooms, host transfer, reconnect and desktop and phone viewports. |
| `node turns-check.mjs 2`, `4`, `8` | Independent local Chrome contexts completed all three sizes with five-second test turns. One two-player run completed exactly six turns, another required a tie-break. Four and eight entrants finished in 12 and 28 turns including tie-breaks. All saw the same champion and returned to a rematch lobby. The two-player rerun checked refresh and matching scores after each turn. Physical devices and public networks remain unverified. |
| `node championship-check.mjs rival` | Previous Rival Arena checks completed a same-room rematch and a two-win series. |
| Flexible browser tournaments | `node championship-check.mjs` with `flex2`, `flex3`, `flex4`, `flex5`, `flex7` and `flex8` passed. Each used independent player contexts and a spectator for three rounds. The eight-player run tested offline and reconnect. Passport assertions ran on the four-, seven- and eight-player runs and the repeated Rival Arena series. |
| `node regression.mjs` | Passed, including multiplayer room checks, controls, challenge simulation, leaderboard, performance checks and the five game flows. |
| Other local browser checks | Championship entry and recovery, foundation, Booth 2/4/8, legacy Arena, arcade, endless progression, competition, homepage navigation, Signal Rush endless and Championship canvas sizing at 390 and 1470 pixels passed. Booth checks use accelerated turns and controlled draws. |
| `node deployment-check.mjs`, `node tls-check.mjs` | Separate local frontend and backend, CORS, socket frames, secure cookie, HTTPS and WSS passed. One proxy teardown logged a socket reset after its assertions passed. The repeat passed cleanly. |

## Deployment and limits

Use [the Render deployment instructions](DEPLOYMENT.md) for a single Node service serving the site, API and sockets with a persistent SQLite disk. Set the organizer secret, production mode and persistent database path. The default website and API use the current origin. Optional HTTPS origins are configured with `VITE_FRONTEND_URL`, `VITE_BACKEND_URL` and server-side `PUBLIC_ORIGIN`. Use same-site HTTPS hosts for strict cookies. A localhost invitation works only on the host computer.

Before public launch, test real public certificates and routing, invitations from actual messaging apps on separate networks, device sleep, regional latency, peak traffic, rate limits and backup recovery. Browser sessions ran on one machine. No physical device, public infrastructure, worldwide multiplayer or audience-scale test was performed. Native sharing used a simulated browser handler. The 16-player simulation checks correctness with concurrent requests and a controlled clock. Sustained real-time throughput remains unmeasured. Booth retains its loaded-tab offline capability and local storage limitations.
