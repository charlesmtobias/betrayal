# Betrayal Online — project guide for Claude Code

Browser multiplayer clone of *Betrayal at House on the Hill* (2nd edition, 2010) for Charles and friends.
Hosted on his home Ubuntu server: Docker → Nginx (Socket.IO proxy) → Cloudflare, at betrayal.tobias.casa.
Priority: get **exploration** fully right before touching the haunt. Work in small slices, avoid rework.
Charles tests manually (declined a headless harness). Rulebook, Secrets of Survival and Traitor's Handbook PDFs are the source of truth; ask him when rules are unclear.

## Run / deploy
- Local: `npm install && npm start` (port 3000, or PORT env).
- Server: files go to `/mnt/betrayal/`, then `docker compose up --build -d` (host 3001 → container 3000).
- `GET /api/version` returns a BOOT_ID; clients show a "New version — Reload" banner after redeploys. Tell testers to refresh tabs after deploy.
- Tests: no suites are in this package (lost in a sandbox reset). Approach used before: `server/index.js` exports `{games, io, server, publicState}` when `require.main !== module`; drive it with socket.io-client, force dice via `Math.random` overrides, and render client/public/index.html in jsdom with a fake socket. Dev deps are in package.json.

## Layout
- `server/index.js` (~125 KB): all game logic; every handler is a `socket.on` inside `io.on('connection')`.
- `client/public/index.html` (~108 KB): single-file vanilla JS client, inline CSS/JS, no build step.
- `server/data/tiles.json` (5 starting + 42 drawPile tiles, from Charles's CSV; `basement_stairs` hand-set to `doors:['north']`), `cards.json` (45 events with `effects`, 22 items, 13 omens), `haunts.json` (50 scenarios + 13×13 lookup).
- Saves: `server/data/saved/<code>.json`; idle games cleaned after 4 h. Join code: 4 chars from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`. Session tokens in browser localStorage.

## Architecture rules
- Server-authoritative. Server rolls all dice (faces 0,0,1,1,2,2). `publicState(game)` broadcast on `game:state`; secrets via `game:secret` to single sockets. Broadcast BEFORE invoking callbacks (otherwise client hides modals early).
- Stat tracks: 9 values, index 0 = death. Damage/gains move the INDEX. Before haunt, floor is index 1 (nobody dies). Haunt roll = always 6 dice; haunt triggers if total < omen count.
- Pending-state flow: `pendingCard`, `pendingDamage` + `damageQueue`, `pendingEventRoll` (single/group), `pendingChoice`, `pendingItemDiscard`, `pendingSequence` (step modals), `rollResult` (pop-up).
- Event engine: `executeEventEffect(game, player, effects, card)` dispatches on `effects.type` (auto, stat_roll, dice_roll, affect_all, player_choice, conditional, place_token, persistent_debuff, draw_room, npc_attack, multi_stat_roll, conditional_roll, mystic_slide); `applyStatEffect`, `applyThresholdEffects`.
- Rules confirmed by Charles: one shared tile stack (skip tiles not allowed on current floor); moves = Speed (no dice); room card drawn only on first discovery and ends movement (also for rooms discovered by effects); turns pass LEFT. `playerToRight` = PREVIOUS player in turn order; "next to your left" = next player. "Once per game" = per explorer.
- Tile-rule tables: `BARRIER_ROLLS`, `EXIT_ROLLS`, `END_TURN_DAMAGE`, `ONCE_PER_GAME`, `TOKEN_ACTIONS`.

## DONE (built; rounds 3–5 awaiting Charles's play-testing)
Lobby (code, name, two-panel character pick with pip tracks, host start, rejoin, ⚡ disconnect flag); 12 characters; board + tile placement with orientation choice; stairs (Grand Staircase↔Upper Landing, Foyer↔Basement stairs), Coal Chute, Collapsed Room, Vault (once/turn), Gallery jump, Mystic Elevator, "What the…?"; barrier rooms, exit rolls, end-of-turn damage, once-per-game bonuses; item/omen/event draws; all 45 event effects incl. Possession, Beckoning (+Patio), Mystic Slide + token, Lights Out; combat (Groundskeeper, Creepy Puppet, Bite); five token cards (Secret Passage, Secret Stairs, Locked Safe, Closet Door, Skeletons); haunt roll, scenario lookup, traitor pick; roll-result pop-ups; inventory; collapsible stat cards; persistence + idle cleanup.

## IN PROGRESS — "round 6" (NOT in this package; the work was lost in a sandbox reset)
Redo from scratch:
1. Room-wide trait-roll dice modifiers: Drip −1 (min 1), Smoke −2 (min 1), Moment of Hope/Blessing +1 heroes only (max 8); every trait-roll site uses a `traitDice` helper; show modifier in roll labels/UI.
2. Webs/Debris: "stuck" — block move/stairs/link/token/slide/vault/gallery, 0 moves at turn start, `game:freeAttempt` (Might 4+, once/turn per target, same room), auto-free after 3 failures; client "Try to free" button + who-is-stuck display.
3. Grave Dirt: 1 physical damage at start of turn; ends when a turn finishes in balcony, gardens, graveyard, gymnasium, larder, patio or tower (also should end when an item raises a trait — not done).
4. Shrieking Wind 0-result: drop one item into Entrance Hall (client wording for drop mode). Footsteps 0-result: every explorer loses 1 from a trait of their choice (choice queue); Footsteps `target:'nearest'` lands on nearest explorer.

## OPEN
- Haunt phase: turn order (heroes, traitor, monsters), player combat, win/loss detection, real scenario text (win conditions only partly parsed; scenarios 9, 12, 31, 34, 43, 50 have no/hidden traitor). `determineTraitor` "left of revealer" goes the wrong direction (same left/right bug fixed elsewhere) — fix during haunt work. `game:secret` text is placeholder.
- Item effects (weapons, Medical Kit, Smelling Salts…) unusable; many omen once-per-turn abilities unbuilt.
- Rules question for Charles: does leaving via passage/stairs count as "exiting" for Attic/Junk Room?
- Teleport/card landing in a barrier room (incl. Mystic Slide) skips the "choose side" roll. Coal Chute excluded from Slide's "rooms below". If basement stack empties, faller lands in Basement Landing instead of choosing.
- Hanged Men and It Is Meant to Be choice flows need another pass.
- Beckoning "second player not prompted" never reproduced (probably stale tab).
- Charles's CSV still lists Stairs from Basement doors N,S (data fix on his side; regeneration would reintroduce it).
- Ideas: character profile pictures; UI redesign (currently placeholder dark green).
- Round 3–5 play-test results still outstanding.

## Working style
Small slices, verify with real-server tests where possible, say plainly what is verified vs. not. Nothing has been checked in a real browser.
