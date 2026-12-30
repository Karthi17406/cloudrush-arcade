# CloudRush Online Championship

**Ready for a single-instance staging deployment.** All verification below ran locally. No public service was created. Complete the external acceptance checks before advertising an event.

## What runs where

| Area | Implementation and constraints |
| --- | --- |
| Browser | Vite builds the site into `dist`. All score, leaderboard, guest, tournament and multiplayer requests use `src/backend.ts`. With no override they use the current origin. New invitations use `#join/<token>` on the current website or its configured public origin. Existing organizer invitations retain `#championship/<code>`. A localhost link only works on the originating device. |
| Server | `npm start` serves static files, Express routes and Socket.IO on one port. Node imports source files including TypeScript, so deploy the repository with its source. The root socket for Skybound has its own connection manager. This prevents its manual connection setting from disabling the Arena socket. |
| Live state | The server validates membership, host privileges, revisions, capacity and connected readiness. Socket.IO broadcasts changes on `/arena`. Guests fetch their own authenticated snapshots on updates, reconnect and an 850 ms fallback interval. The spectator route omits invitation codes and player attempts. The Mystery Wheel, clocks, replay validation, advancement and results run through the existing competition engine. |
| Persistence | SQLite stores profiles, session digests, brackets, codes, logs, streams, replays and results. The guest cookie is HttpOnly, SameSite Strict, scoped to `/arena` and Secure on public hosts. Save the personal recovery secret privately. A guest created through the link flow can save their private recovery code in Fan Passport in that tab. The invitation code grants no host rights. Booth history remains local to the browser. Skybound real-time room state is in memory. |
| Lifecycle | Each confirmed creation opens a fresh private room. A previous waiting seat is released and a started tournament keeps its roster. Joining a valid invitation releases the previous private waiting seat in the same transaction and transfers hosting to the next remaining player when needed. Invalid or full targets leave it intact. New links carry 128 random bits, encoded as 32 hexadecimal characters and checked for collisions. The host confirms creation. The landing page issues no room creation request. An authenticated member can return to an existing seat. Private links are valid only while the room exists and accepts registrations. Organizer-managed events retain their separate rotation policy. |
| Cleanup | Every 30 seconds the server checks for private waiting rooms idle for 30 minutes. A host heartbeat or lobby action counts as activity. After 24 hours without activity an unfinished private competition closes and its outstanding streams are cleared. Completed events, logs and replays remain for history. Keyed organizer events and exhibitions keep their original lifecycle. |
| Failure handling | Reloading restores the seat. An offline participant must reconnect and reconfirm readiness. Fixed tournaments continue automatically from saved inputs and deadlines. A missed submission forfeits the turn. Simultaneous rooms require review after a missed deadline or restart during play. Use Incident controls to void and replay the round or cancel. Schedule maintenance outside competitions. |

## Deploy on Render after approval

1. Make the reviewed revision available to Render. In the dashboard choose **New → Web Service**, connect the repository and select the reviewed branch. Use the repository root and Node runtime. Turn off automatic deploys for controlled releases. Choose one paid instance in a region near the players. [Render web services](https://render.com/docs/web-services)
2. Attach a persistent disk mounted at `/var/data` before the first launch. Start with 1 GB, monitor usage and increase capacity before it fills. Use one instance and one Node process. Plan for downtime during releases. [Persistent disks](https://render.com/docs/disks)
3. Enter the following settings. Render supplies the port and [external URL](https://render.com/docs/environment-variables). [Node version settings](https://render.com/docs/node-version)

| Setting | Value |
| --- | --- |
| Build command | `npm ci --include=dev && npm run build` |
| Start command | `npm start` |
| Health check path | `/healthz` |
| NODE_VERSION | `26.13.0` as tested locally, or a supported, tested Node 24.12+ release |
| NODE_ENV | `production` |
| DB_PATH | `/var/data/skybound.sqlite` |
| ARENA_KEY | Set a private high-entropy organizer secret, for example the output of `openssl rand -hex 32`. Keep it out of source control and client variables. Without it, keyed organizer creation is disabled. |
| PORT, RENDER_EXTERNAL_URL | Leave platform defaults intact. |
| PUBLIC_ORIGIN | Leave unset for the assigned Render URL. Set the exact HTTPS frontend origin for a custom domain, e.g. `https://play.example.com`. No path, query or wildcard. |
| VITE_FRONTEND_URL | Optional build-time HTTPS origin for invitation links. Leave unset to use the origin that served the page. Use the same canonical website for everyone. |
| TURN_SECONDS | Optional fixed tournament cap in whole seconds, 5–60. Defaults to 60. Signal Rush retains its shorter 15-second limit. Endless Arcade is unaffected. |
| VITE_BACKEND_URL | Leave unset for combined hosting. |

4. After release approval, create the service. Check the logs and request `https://<service>.onrender.com/healthz` for HTTP 200 and `ok`. Open `https://<service>.onrender.com/#championship/online`. Share a link generated on that public page. Render handles [TLS](https://render.com/docs/tls) and [WebSocket upgrades](https://render.com/docs/websocket). Any additional proxy must preserve the host, set the trusted forwarded scheme, forward polling and WebSocket upgrades on `/socket.io/`, and avoid caching authenticated responses.
5. Back up SQLite with a consistent SQLite backup before migrations. Test restoring to a separate volume. An empty disk starts a fresh database. Rolling back application code does not restore records.

### Optional separate frontend

Use a static Vite build on Vercel with `npm run build`, output `dist`, and `VITE_BACKEND_URL=https://api.example.com` set **before building**. Keep the Node service and disk on Render. Configure its custom API hostname and set `PUBLIC_ORIGIN=https://play.example.com` for the frontend. Use HTTPS subdomains of the same registrable domain for strict session cookies. Unrelated default Vercel and Render domains will not reliably carry that cookie. The server accepts only configured browser origins in production, including the Render service URL, and supports credentialed preflight and socket handshakes. [Socket.IO CORS guidance](https://socket.io/docs/v4/handling-cors/)

## Verification

Run from the repository root with Node, npm, Chrome and OpenSSL. The browser scripts launch isolated servers with test storage. The TLS test generates a temporary self-signed certificate and maps a test hostname to loopback in Chrome.

| Command | Local result |
| --- | --- |
| `npm test` | 142 passed in 14 files. Includes simulation with 16 simultaneous guest sessions, authorization, joining, expiry, scoring and persistent recovery. |
| `npm run build` | Passed with large bundle and dependency directive warnings. |
| `node invitation-check.mjs` | Local Chrome tested direct and pasted links, invalid URLs, duplicate names, host handoff, expired, full and started rooms. |
| `node deployment-check.mjs`, `node tls-check.mjs` | Independent local origins, accepted and blocked CORS, invitation joining, reload, Socket.IO frames, loopback TLS, secure cookie and readiness passed. One local proxy run logged a connection reset on browser shutdown after checks passed. The repeat passed cleanly. |
| `node regression.mjs` | Passed. See [the Phase 4 verification table](PHASE_4.md#verification) for browser tournament checks and screenshots. |

An early split-origin check caught a disabled socket connection inherited from Skybound. A separate connection manager resolved it. The TLS check trusts a temporary local certificate for test contexts only. Native share is exercised with a simulated share handler and a real browser clipboard. Public DNS, public certificates, Render disk recovery, native app handoff and cross-network performance require a staging deployment.

## External acceptance before an event

- Open the public link on Wi-Fi and a phone on cellular. Verify the same code, separate seats and synchronized readiness. Test organizer QR, native sharing, an invalid link, refresh and an offline interval.
- Check a secure WebSocket upgrade in browser developer tools. Complete a bracket with Watch Live and compare podiums. Restart staging between matches and verify saved events and guest recovery.
- Exercise peak expected player and spectator traffic. Monitor CPU, event loop latency, SQLite writes, disk growth and reconnect rates. Add ingress rate limits for guest creation and code attempts before broad promotion. Set a retention policy for old profiles and replay data.
- This architecture has one region and a single point of failure. Horizontal scaling would require shared durable state, coordinated timers, a Socket.IO adapter and appropriate routing for polling.
