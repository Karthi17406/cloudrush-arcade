# Architecture

- src/game.ts owns the course, player data, 60 Hz fixed-step movement, pickup claims, rescues and scoring. Rapier supplies static wall queries. Axis-aligned bounds handle floors and movement, including moving deck tests. Only faces pointing toward base camp accept grip. The simulation has no React dependency and runs in Node through native TypeScript stripping.
- src/world.tsx generates flat-shaded meshes, merges static terrain geometry, animates explorer limbs, interpolates snapshots and controls a collision-aware perspective camera. src/main.tsx combines the Fiber canvas, live hazards, HUD and menu overlays.
- src/client.ts owns the Zustand UI store, keyboard and pointer input, Socket.IO transport and local simulation. Solo samples its own replay at 10 Hz. Time advances locally without connectivity after loading. Offline scores are not uploaded later.
- server.mjs runs Express, Vite middleware in development and static files in production. rooms.mjs receives controls at roughly 20 Hz, validates ranges, advances the same fixed-step simulation against server elapsed time and broadcasts room snapshots every 50 ms. Clients never submit multiplayer positions, finish times or points. There is smoothing, no network rollback. A reconnect token lasts for a 15-second disconnect window in the current page. Room state is in memory. The first connected member becomes host. Results return to lobby after 45 seconds.
- board.mjs stores runs in SQLite. GET /board accepts mode=solo or team and optional fast=true and daily=true (UTC). POST /solo accepts bounded client reports. Treat solo as untrusted. Multiplayer results are written internally. Scoring constants live in src/game.ts.

The game logic and rendering are specific to Skybound. The HTTP and persistence boundary could support other games with explicit routes and storage namespaces in future.

## Rendering and feedback

The gameplay simulation remains independent of the render meshes. Alpine builds a seeded triangulated shell from the same ledges used by physics. A procedural noise texture supplies color modulation, roughness and bump detail. Vegetation uses instanced batches, distance-based tree detail and grass culling. The sky shader, fog, moving light and mist are in sky.tsx. The camera in world.tsx tests view rays against expanded cliff bounds and sweeps toward the nearest clear tangent when the view gets too close.

explorer.tsx merges the costume geometry into rigid segments and blends procedural poses from the existing synchronized states. feedback.tsx handles bounded particle pools, flags, water and rescue cues. audio.ts routes nonmusical filtered noise to separate ambience and effects controls.

## Rockfalls and stamina

src/rockfall.ts generates a finite 60 Hz set of downhill trajectories from a fresh random seed. All room clients reconstruct the same poses from the server seed and match clock. Only the server resolves online contact and elimination. Solo playback reuses the attempt seed. The rock solver samples the static ledge heights and applies gravity, impact restitution and rolling drag. It does not model rock-to-rock collisions. Player contact uses a vertical capsule and the rock radius.

src/game.ts holds the stamina rates and drink locations. Each player carries a pickup bitmask through checkpoint respawns. The existing shared crystal and boost inventory remains separate. The browser tests in challenge.mjs and arrows.mjs use fixed test-only random samples to make the paths repeatable. Live matches use fresh seeds.
