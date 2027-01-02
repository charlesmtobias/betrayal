# Betrayal Online — project guide for Claude Code

Browser multiplayer clone of *Betrayal at House on the Hill* (2nd edition, 2010) for Charles and friends.
Hosted on his home Ubuntu server: Docker → Nginx (Socket.IO proxy) → Cloudflare, at betrayal.tobias.casa.
Priority: get **exploration** fully right before touching the haunt. Work in small slices, avoid rework.
Charles tests manually (declined a headless harness). Rulebook, Secrets of Survival and Traitor's Handbook PDFs (in `guides/`, git-ignored: copyrighted, never commit them) are the source of truth; ask him when rules are unclear.

## Run / deploy
- Local: `npm install && npm start` (port 3000, or PORT env).
- Server: files go to `/mnt/betrayal/`, then `docker compose up --build -d` (host 3001 → container 3000).
- `GET /api/version` returns a BOOT_ID; clients show a "New version — Reload" banner after redeploys. Open pages rejoin their game by themselves after a restart, but keep running the old client until reloaded.
- Tests: `npm test` (needs Node 22+; in `test/`). `helpers.js` runs the real server in-process on a random port with a throwaway `SAVE_DIR`, and acts as three players over socket.io-client; `client-dice.test.js` renders index.html in jsdom with a fake socket. Add tests with each slice.

## Layout
- `server/index.js` (~125 KB): all game logic; every handler is a `socket.on` inside `io.on('connection')`.
- `client/public/index.html` (~108 KB): single-file vanilla JS client, inline CSS/JS, no build step.
- `server/data/tiles.json` (5 starting + 42 drawPile tiles, from Charles's CSV; `basement_stairs` hand-set to `doors:['north']`), `cards.json` (45 events with `effects`, 22 items, 13 omens), `haunts.json` (50 scenarios + 13×13 lookup).
- Saves: `server/data/saved/<code>.json`; idle games cleaned after 4 h. Join code: 4 chars from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`. Session tokens in browser localStorage.

## Game screen (client)
- One set of parts placed by CSS grid areas: computer, stacked phone (`max-width: 980px` or `max-height: 520px`), and sideways phone. That phone condition is written twice, in the CSS and as `COMPACT` in the script; keep them the same (a test checks). `data-panel` on `#screen-game` (`you`/`players`/`log`) picks the panel; `side-hidden` hides the side panel.
- Board: rooms sit at fixed spots (`boardSizes()`), and only `#board-canvas` moves (`pan`, `centerOn`, `keepInView`, `zoomBy`). The view follows you when you move or change floor, never when others act. Green means "you can go there or do this now".
- Buttons for what you can do now go in `.actions` and only show when usable. Every pop-up is a backdrop with a `.sheet` inside. Escape player names with `escHtml`.
- Approved mockup: https://claude.ai/artifact/PUXTvi9KH4mpG4jvKuvdEW

## Architecture rules
- Server-authoritative. Server rolls all dice (faces 0,0,1,1,2,2). `publicState(game)` broadcast on `game:state`; secrets via `game:secret` to single sockets. Broadcast BEFORE invoking callbacks (otherwise client hides modals early).
- Stat tracks: 9 values, index 0 = death. Damage/gains move the INDEX. Before haunt, floor is index 1 (nobody dies). Haunt roll = always 6 dice; haunt triggers if total < omen count.
- Pending-state flow: `pendingCard`, `pendingDamage` + `damageQueue`, `pendingEventRoll` (single/group), `pendingChoice`, `pendingItemDiscard`, `pendingSequence` (step modals), `rollResult` (pop-up).
- Event engine: `executeEventEffect(game, player, effects, card)` dispatches on `effects.type` (auto, stat_roll, dice_roll, affect_all, player_choice, conditional, place_token, persistent_debuff, draw_room, npc_attack, multi_stat_roll, conditional_roll, mystic_slide); `applyStatEffect`, `applyThresholdEffects`.
- Rules confirmed by Charles: one shared tile stack (skip tiles not allowed on current floor); moves = Speed (no dice); room card drawn only on first discovery and ends movement (also for rooms discovered by effects); turns pass LEFT. `playerToRight` = PREVIOUS player in turn order; "next to your left" = next player. "Once per game" = per explorer.
- Tile-rule tables: `BARRIER_ROLLS`, `EXIT_ROLLS`, `END_TURN_DAMAGE`, `ONCE_PER_GAME`, `TOKEN_ACTIONS`.

## DONE (built; rounds 3–5 awaiting Charles's play-testing)
Lobby (code, name, two-panel character pick with pip tracks, host start, rejoin, ⚡ disconnect flag); 12 characters; board + tile placement with orientation choice; stairs (Grand Staircase↔Upper Landing, Foyer↔Basement stairs), Coal Chute, Collapsed Room, Vault (once/turn), Gallery jump, Mystic Elevator, "What the…?"; barrier rooms, exit rolls, end-of-turn damage, once-per-game bonuses; item/omen/event draws; all 45 event effects incl. Possession, Beckoning (+Patio), Mystic Slide + token, Lights Out; combat (Groundskeeper, Creepy Puppet, Bite); five token cards (Secret Passage, Secret Stairs, Locked Safe, Closet Door, Skeletons); haunt roll, scenario lookup, traitor pick; roll-result pop-ups; inventory; collapsible stat cards; persistence + idle cleanup.

## ROUND 6 — complete, play-tested once with nothing reported
1. DONE (tested): Drip/Smoke/Blessing dice modifiers. Every trait roll goes through `traitDice` / `rollTrait` (`ROOM_DICE_MODS`); modifiers are summed, then limited (min 1 with a room penalty, max 8). The client shows the server's `players[].traitDice` and `pendingEventRoll.note`, and never computes dice itself.
2. DONE (tested): Webs/Debris. `STUCK`, `stuckKinds`, `stuckError` (can't act), `moveError` (stuck, or `game.moveLocked` after a failed attempt to free someone); `game:freeAttempt {targetId}` on the roller's own turn, Might 4+, same room, once per turn per target. Fails are counted in `player.stuckFails[kind]`; at 3 the explorer comes free at their next turn start. Freeing yourself gives the turn's normal moves. New movement actions must check `moveError`, other actions `stuckError`.
3. DONE (tested): Grave Dirt. `game:roll` queues the damage and sets `game.startingTurn`; `game:applyDamage` then calls `beginTurn`, so a lost Speed point counts against that turn's moves. `clearGraveDirtIfMet` runs in `advanceTurn` (`GRAVE_DIRT_ROOMS`). An item card that raises a trait also ends it (`raiseTrait`).
4. DONE (tested): Shrieking Wind item drop and Footsteps. `game.promptQueue` + `startNextPrompt` ask several explorers one at a time before the turn advances (`drop_item`, `lose_trait`). `nearestPlayer` walks real paths (`roomsNextTo`); ties and unreachable explorers go by turn order. Dropped items sit in `tile.droppedItems` (🎒 on the board). The `damage` effect uses `queueDamage`, so group rolls no longer lose all but the last explorer's damage.

## END OF TURN (confirmed by Charles) — built, not play-tested
- Haunt rolls happen at the end of the turn. Resolving an omen sets `game.hauntDue = { room }` (the haunt chart uses that room, even if the explorer moves later); `finishTurn` then asks for the roll (`pendingSequence` type `haunt_roll`) before `advanceTurn`.
- Drawing a card ends movement, not the turn: `endMovement` sets `game.moveEnded`, which `moveError` checks. The player always ends the turn with End turn; card handlers must never call `advanceTurn`. Only the Music Box, a death and the haunt roll end a turn by themselves.

## HAUNT, STEP 1 (turn order and traitor) — built, not play-tested
- `determineTraitor` follows the chart in `guides/traitor.pdf`: a named explorer first if playing, ties to the haunt revealer, then closest to the revealer's left. An unknown rule throws. Haunts 34 and 43 have a hidden traitor (`game.hiddenTraitor`): never show `isTraitor` or hint at it in the log while they live. Haunts 9, 12, 31, 50 have none.
- First turn: left of the traitor, or of the haunt revealer with no or a hidden traitor. `seatsFrom` is the turn order from any player; use it instead of indexing the living.
- Exploring goes on in the haunt: check `inPlay(game)`, not the phase.
- Deaths are settled only in `settleDeaths`, on every broadcast; it also clears anything waiting for the dead. A new kind of pending state must be added there.

## HAUNT, STEP 2 (combat between explorers) — built, not play-tested
- `attackOptions` lists every attack the active explorer can make (published as `players[].attacks`, drawn by the client); `game:attack {targetId, weapon}` checks it again. One a turn (`game.attacked`), Dynamite included. Weapons are in `WEAPONS`; who may fight whom in `areOpponents` (haunts 31 and 50 and hidden-traitor haunts: anyone).
- `pendingSequence` type `attack`: dagger_roll → dagger_cost → attacker_roll → defender_roll → steal (`compareAttack`, `finishAttack`).
- Attacking and defending are NOT trait rolls (rulebook p.13): use `combatDice`. Drip, Smoke, Blessing, Candle and the Adrenaline Shot don't count; the Idol and weapons do. This also holds for the Groundskeeper, Puppet and Bite.
- Stealing needs 2+ physical damage left after Armor, from the same room, and only the attacker can. Line of sight (`roomsInSight`): straight through doors, blocked by Smoke, not by barriers.

## HAUNT, STEP 3 (opponents slow you down; monsters) — built, not play-tested, and no haunt uses monsters yet
- Leaving a room costs 1 + the opponents in it (`leaveCost`; stunned monsters don't count), but the first room of a turn can always be left. Every new way to walk out must check `leaveError` and call `payToLeave` BEFORE changing the position. The client uses `players[].leaveCost` / `canLeave`.
- A haunt adds monsters with `addMonster(game, {kind, name, stats, position, attack})`: only the traits it has. `game.monsters` is public. `fighter(game, id)` finds an explorer or a monster.
- The monsters' turn (`game.monsterTurn`, `activePlayerId` null) comes after the seat of `monsterController`: the traitor, even dead, or the haunt revealer if there is no open traitor. One Speed roll per `kind`, at least 1 move. Each monster finishes before the next starts. Events: `game:monsterMove`, `game:monsterAttack`, `game:endMonsterTurn`; the client draws `monsterTurnView`.
- The server makes the monsters' rolls (`monsterRoll`); items never change them. A beaten monster is stunned until the end of its next turn. Stealing involving monsters isn't built (some haunts allow it).
- `monsterSteps`: never explores, ignores barriers and exit rolls, climbs the Coal Chute, Collapsed Room (`game.belowCollapsed`) and Gallery. It picks a barrier side when the monsters' turn ends.

## HAUNT 1, THE MUMMY WALKS — built start to finish, not play-tested
- Each built haunt is a file in `server/haunts/`, listed in `SCENARIOS` (end of `index.js`), which passes it the helpers it needs. `scenario(game)` is undefined for haunts without a file (and for games saved before it had one). Everything a haunt remembers goes in `game`.
- A haunt file has: `setup`, `guide` (both sides' instructions, in our own words: never copy the handbooks' text), `check` (every broadcast: wins, questions), `actions`/`act`/`rolled` (buttons on your turn, `game:hauntAct`, `haunt_step` rolls), `chosen` (answers to `askChoice` with kind `haunt`), `omenSearch`, `attackWays`/`isSpell`/`spellWon`.
- Monster options (`addMonster`): items, custody, immune, damageOrder, mustAttack, passageOn.
- `endGame(game, side, text)` sets phase `over` and `game.ending`; `inPlay` is then false, so nothing can be done.
- Companions without an owner are in `game.companions` (`placeCompanion`, `checkCompanions`): whoever ENTERS the room gets them, in every haunt. Things on the board belong to a room (`tileId`), not a spot: `game.hauntTokens`.

## ITEMS, SLICE 1 — built, not play-tested
Healing Salve, Smelling Salts, Medical Kit, Puzzle Box, Adrenaline Shot. `itemUse(game, player, itemId)` says whether an item works now, on whom, or why not; it is published as `players[].itemUse`, the client only draws it, and `game:useItem {itemId, targetId}` checks it again. `game.itemsUsed` holds once-per-turn uses. `player.rollBonus` is the Adrenaline Shot's +4. Healing compares track positions, not numbers, because tracks repeat values.

## ITEMS, SLICE 2 — built, not play-tested
Armor, Amulet, Bell (traits only), Candle, Bell+Book+Candle, Idol, Angel Feather, Lucky Stone, Rabbit's Foot, Music Box.
- Every roll an explorer makes goes through `makeRoll` (damage dice don't). `owedRoll(game, player)` describes the roll a prompt is waiting for: a new kind of roll prompt must be added there. Prompts show `players[].owedRoll`.
- Rerolls: `makeRoll` returns null when an item could still reroll the dice, which wait in `player.heldRoll`. The handler must then stop with `pauseForReroll`, having changed nothing. `game:reroll` / `game:keepRoll` run the same request again. Until then that player can do nothing else (`socket.use` check).
- Cards change hands only through `gainItem` / `loseItem` (`TRAITS_WITH_ITEM`, Bell+Book+Candle); used up: `useUp`. Damage only through `dealDamage` (Armor).
- `checkMusicBox` runs on every broadcast and compares the active explorer's room with `game.musicRoom`.
- Hanged Men and Disquieting Sounds are now rolled by the player (`nextHangedRoll` chains the four rolls).

## ITEMS, SLICE 3 — built, not play-tested
Drop, trade, Pickpocket's Gloves, Dark Dice, Mask, Spirit Board, Dog, Skull; plus the exploration gaps below.
- One action per item per turn (use, trade, drop, pick up, steal): `actItem` / `actError` (`game.itemActs`), `handError`. Dropping and picking up are any number, but all in one room each (`game.dropRoom`, `game.pickRoom`); one trade a turn (`game.traded`). The client draws `players[].itemHandling` and `pickUps`.
- `askChoice` + `CHOICE_ACTIONS`: a question that doesn't end the turn (`pendingChoice.action`). Trades use it to ask the other explorer.
- `sameRoom` is false across a barrier; `sameTile` ignores barriers. `checkBarrierSides` runs on every broadcast and asks anyone in a barrier room without a `barrierSide` to pick one, so a teleport only has to set it to null.
- `needsExitRoll` covers every way of walking out of a room, links included. New ways to walk out must call it.
- `changeTraits` remembers gains past the top of a track (`player.over`), so losing the card takes only what was gained.
- It Is Meant to Be: `player.savedRoll` (limited to what the dice can show); the peek is sent only in the answer to `game:peek`. Never put a stack's contents or the Spirit Board's tile in the public state or log.
- "Adjacent" means sharing a side, doors or not (`adjacentRooms`).

## OPEN
- Collapsed Room: a safe Speed roll keeps the remaining moves (confirmed by Charles); falling still ends movement, even if the basement room has no card. Later intentional falls aren't built.
- Dog simplifications: one trip a turn either fetches or carries one item, not both; it doesn't use Secret Passages. A Secret Passage token in a barrier room should stay on one side; now it works from both.
- Haunt, next steps: the other 49 scenarios, in batches; until then those haunts have no setup, monsters or ending. Also unbuilt: the traitor's powers (ignoring harmful room text and event cards, choosing the elevator's floor, being freed from Webs/Debris), monsters riding the Mystic Elevator (for now it's an ordinary room to them), placing the basement stairs when monsters are stuck below, a hidden traitor revealing themselves. `game:secret` text is placeholder for haunts without a file.
- Rules question for Charles: in a haunt with a hidden traitor, do monsters slow and attack everyone? Currently yes, so nobody is given away; and with no open traitor the haunt revealer moves them.
- Rules questions for Charles on the Mummy: when stunned it drops its items but keeps the Girl; the spell needs the Book in the hands of a living hero in the room; the Mummy takes the Girl by entering her room; its steal needs a win by 2 before Armor.
- Rules question for Charles: does Armor count when checking for the 2 damage needed to steal? Currently yes.
- Items for the haunt: Crystal Ball, Bottle and the Bell's roll.
- Rules confirmed by Charles: Smelling Salts need the same room; used cards never return to the deck; whoever picks up a card that gives traits gains them; Shrieking Wind can take an omen, but not a companion; leaving by passage or stairs still needs the exit roll.
- Rules questions for Charles on items: healing items only on your own turn; a used Adrenaline Shot waits for your next trait roll, even on a later turn (same for the Idol and Angel Feather); carrying the open Music Box into a room doesn't make the holder roll, only starting a turn with it does; reroll items and the Angel Feather don't work on damage dice.
- Lobbies are not saved (only started games are), so a redeploy ends any game still in the lobby. Players get a message and go back to the start screen.
- Rules question for Charles: can another player's event (Mystic Slide, Beckoning) move a stuck explorer? Currently yes, and they stay stuck.
- Coal Chute excluded from Slide's "rooms below". If basement stack empties, faller lands in Basement Landing instead of choosing.
- Beckoning "second player not prompted" never reproduced (probably stale tab).
- Charles's CSV still lists Stairs from Basement doors N,S (data fix on his side; regeneration would reintroduce it).
- Ideas: character profile pictures; artwork and a new look for the start, character and lobby screens (still the old dark green).
- Charles play-tested round 6 and noticed nothing wrong (Dec 31, 2026). The new computer and phone layouts have not been play-tested, and pinch zoom has not been tried on a real phone.

## Working style
Small slices, verify with real-server tests where possible, say plainly what is verified vs. not. The game screen (computer, phone, sideways phone), character select on a phone and most pop-ups (the haunt one with sample text) were checked in a real browser.
