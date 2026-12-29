# CloudRush Arcade · Stage 2 review

Local review branch `feature/stage-2-verified-cloudfall` starts at Stage 1 commit `2e77996`. The local branch `checkpoint/stage-1` points to the same baseline. No remote update or schema migration of the existing production database was required for testing.

## Reproduce a heat

Use Node 26 and Chrome as in the verified environment. Run from the repository root. The following zsh example uses a separate persistent review database and a port separate from the original preview. Choose a strong temporary organizer key and keep it off player devices.

```sh
npm run build
read -rs 'ARENA_KEY?Organizer key: '
ARENA_KEY="$ARENA_KEY" PORT=5180 DB_PATH=stage2-review.sqlite npm start
```

1. Open [the arena](http://localhost:5180/#arena) in two independent browser profiles. A normal window and an incognito window work. Two tabs in one profile share a login. Use localhost consistently.
2. Select a nickname, avatar and colour. Press **Enter the Arena**. Privately save the recovery code before dismissing it. Edit the profile if needed.
3. On the organizer's profile expand **Organizer controls**, enter the key and choose **Create heat**. The organizer may choose **Join heat** to play or remain an observer and invite two other players. Do not enter the organizer key on an untrusted kiosk.
4. Enter the eight-character heat code in the other profile and choose **Join competition**. Both players press **Confirm ready**. Watch the countdown and play with A/D, arrow keys or dragging. A player can withdraw.
5. Compare the verified rows on both screens. Refresh or restart the server using the same database. Reopen the heat URL or select **Recent heats** in the participating profile.
6. Choose **Next Player** on the result screen or **Switch Player** in the lobby. Check that the new player has no previous session or private history. To return, select **Resume with a code**. **End session** returns to the arcade. Always perform handoff before another person takes the keyboard.

## What changed

- The existing arcade opens a dedicated arena at `#arena`. Four original SVG avatars, six colours, keyboard focus states and reduced-motion support are included. Guest identity is optional for casual play.
- The server issues a random player ID, recovery code and session cookie. Only the credential digests are stored. The 30-day HttpOnly, SameSite Strict cookie is scoped to /arena. Secure cookies are used outside localhost. Resuming replaces the previous session. Nicknames and public IDs confer no authority. The recovery code is reusable and shown only when the profile is created. There is no lost-code recovery service.
- Session-specific arcade records use tab storage during a guest session. Handoff clears them and the Signal Rush badge, revokes the cookie and reloads other same-origin tabs. Anonymous arcade play retains its original device-local records. Previous anonymous records are never imported as guest achievements. Permanent guest records in this stage are profile and competition data. Casual wallets, badges and bests are not synced across devices.
- The existing Express server and SQLite connection own all decisions. Socket.IO sends change notifications only, followed by authenticated snapshot requests. One-second polling covers missed updates. Any authenticated guest with the heat code can view the competition scoreboard. The code is an invitation, never a profile credential.
- A heat accepts two distinct players. The server snapshots their profile appearances at entry. An unstarted room expires after 15 minutes. Eight seconds without contact marks a player offline and resets pre-start readiness on the next request. Once both players are ready the server schedules a common start five seconds ahead. Clients estimate the clock offset from request round trips.
- Cloudfall uses the existing Stage 1 lifecycle, 120 Hz engine, seed 9017, 7,200-tick limit and signed turn inputs. The live score is provisional. The final request contains turns and configuration, with no client score. The server validates the participant, attempt, rules, input bounds, replay completion and elapsed time. It allows 100 ms of start estimation error and five seconds after the 60-second challenge for delivery. Expiry is enforced on access. The final score and tick come from a fresh simulation. A unique result is stored in the same transaction as the status change. Competitive runs bypass the casual board.
- Highest verified score wins. For equal scores the lower terminal tick wins. Equal score and ticks produce a shared tie. One verified player wins when the other withdraws or expires. No verified players means no winner. An in-progress page reload does not replay a run from zero. A temporary network failure can be retried while the original page still holds the inputs and the window remains open.

## Additive SQLite migration

The first arena startup creates six tables in a transaction. Existing tables are unchanged. Back up any deployment database before first startup.

| Table | Contents |
|---|---|
| arena_migrations | Installed schema version |
| guests | Profile, public ID and recovery digest |
| guest_sessions | Session digest and expiry, one per player |
| heats | Competition ID, invitation code, creation time, common start and rules |
| heat_entries | Attempt ID, player snapshot, readiness, last contact, provisional score and status |
| heat_results | Unique attempt, server score, terminal tick and reason, signed input bytes and verification time |

## Files

New runtime files are `arena.mjs`, `src/bootstrap.ts`, `src/platform/guest.ts`, `src/platform/Arena.tsx` and `src/platform/arena.css`. New checks are `arena.test.mjs` and `arena-check.mjs`. This report is `STAGE_2.md`.

Modified server and test infrastructure includes `server.mjs`, `board.mjs`, `rooms.mjs` and `check-server.mjs`. Shell, storage and gameplay integration touches `index.html`, `src/arcade.tsx`, `src/arcade.css`, `src/client.ts`, `src/main.tsx`, `src/cloudfall/Cloudfall.tsx`, `src/pulse/CloudPulse.tsx`, `src/slice/CloudSlice.tsx` and `src/slice/progress.ts`. No dependency, asset, engine, Stage 1 lifecycle or casual verifier changes.

## Checks and local screenshots

```sh
npm test
npm run build
node arena-check.mjs
node regression.mjs
```

The tests need loopback network access. Browser checks use Chrome and disposable servers. The arena check uses two independent browser contexts and a temporary file database to test process restart. It regenerates the following local screenshots in the ignored test-results directory. They exclude recovery codes and the organizer key.

[Desktop profile](test-results/arena/identity-Nova.png) · [Mobile profile](test-results/arena/identity-Sky.png) · [Ready room](test-results/arena/lobby.png) · [Countdown](test-results/arena/countdown.png) · [Live play](test-results/arena/playing.png) · [Result](test-results/arena/result.png) · [Mobile result](test-results/arena/mobile-result.png)

The build passed with existing bundle-size and directive warnings. Vitest passed 60/60 across ten files, up from 51/51. Nine new tests cover legacy migration, casual-board isolation, request markers, credential expiry, profile ownership, credential replacement and revocation, persisted identity, organizer access, synchronized configuration and timing, admission, stale readiness, malformed and premature replays, altered rules, duplicate results, fabricated scores, disconnection, expiry, withdrawal, restart, ties and winner selection. The final two-context browser check recorded Nova 9 at 130 and Sky at 675. Both scores survived refresh, server process replacement and recovery after handoff. Different input timing can produce different scores on a repeat run.

## Limits and next stage

- This pilot is intended for supervised local trials. Replay proves a valid simulation, not that a human produced the turns live. A known course allows scripted runs. A guest can create multiple profiles. The organizer uses a shared environment key, with no individual operator accounts or audit trail.
- Use HTTPS for remote stations, with a trusted reverse proxy that overwrites forwarded protocol headers and blocks direct public backend access. The server uses HTTP locally. No external deployment, penetration test, physical phone test, venue load test or packet-loss rehearsal was performed.
- Protect the recovery code like a password. Do not leave an active browser unattended. No inactivity lock, brute-force throttling, recovery rotation UI, automated retention policy or lost-device support is included. Anyone with the code can resume the guest. Browser storage alone is not a security boundary.
- The next stage should rehearse one supervised heat on matched stations, add operator authentication, rate limits and an explicit disconnect/void policy, then implement a read-only event display. Defer brackets, voting, QR sharing and multi-game scoring until that workflow is reliable.

## Production regression and Git status

All 12 existing production scripts passed in the Stage 2 run. The four room scripts verified reconnect, countdown, capacity, host migration, rescue and individual rock elimination. Skybound passed movement, quality, visual smoke, solo summit at 43.50 seconds, replay and matching two-client results. Cloudfall passed practice, touch, challenge retry, upload counts and endless retirement. Signal Rush passed empty tap, badge, timer and reset. CloudPulse passed desktop, touch, practice, ranking and restart. CloudSlice survived to tick 7,321, then completed with 2,345 points and passed ranking, reload and touch. The accelerated simulation covered five difficulty tiers. These are headless Chrome checks with SwiftShader, not pixel comparisons or audible playback evaluation.

The working tree contains 13 modified files and eight new Stage 2 files including this report. The original untracked CLOUDRUSH_AUDIT.md remains untouched. Stage 2 is local, unstaged and uncommitted. No push, merge or deployment was performed.
