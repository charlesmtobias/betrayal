const express  = require('express');
const http     = require('http');
const { Server } = require('socket.io');
const path     = require('path');
const { v4: uuidv4 } = require('uuid');
const fs       = require('fs');

const app    = express();
const server = http.createServer(app);
const io     = new Server(server);
const PORT   = process.env.PORT || 3000;

const IDLE_TIMEOUT_MS = 4 * 60 * 60 * 1000;
const IDLE_CHECK_MS   = 15 * 60 * 1000;
const SAVE_DIR        = process.env.SAVE_DIR || path.join(__dirname, 'data', 'saved');
const DICE_FACES      = [0, 0, 1, 1, 2, 2];

// ─── Static files ──────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, '../client/public')));
const BOOT_ID = Date.now().toString(36);
app.get('/api/version', (req, res) => res.set('Cache-Control', 'no-store').json({ v: BOOT_ID }));

// ─── Data ─────────────────────────────────────────────────────────────────
const TILE_DATA  = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/tiles.json'),  'utf8'));
const CARD_DATA  = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/cards.json'),  'utf8'));
const HAUNT_DATA = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/haunts.json'), 'utf8'));

// ─── Character data ────────────────────────────────────────────────────────
const CHARACTERS = {
  darrin_williams:      { name:'Darrin "Flash" Williams', age:20,height:"5'11\"",weight:'188 lbs',hobbies:'Track, Music, Shakespearean Literature',birthday:'June 6th',      color:'#e74c3c', statTracks:{speed:[0,4,4,4,5,6,7,7,8],might:[0,2,3,3,4,5,6,6,7],sanity:[0,1,2,3,4,5,5,5,7],knowledge:[0,2,3,3,4,5,5,5,7]}, startIdx:{speed:5,might:3,sanity:3,knowledge:3} },
  ox_bellows:           { name:'Ox Bellows',               age:23,height:"6'4\"", weight:'288 lbs',hobbies:'Football, Shiny Objects',                birthday:'October 18th', color:'#27ae60', statTracks:{speed:[0,2,2,2,3,4,5,5,6],might:[0,4,5,5,6,6,7,8,8],sanity:[0,2,2,3,4,5,5,6,7],knowledge:[0,2,2,3,3,5,5,6,6]}, startIdx:{speed:5,might:3,sanity:3,knowledge:3} },
  madame_zostra:        { name:'Madame Zostra',            age:37,height:"5'0\"", weight:'150 lbs',hobbies:'Astrology, Cooking, Baseball',            birthday:'December 10th',color:'#e91e8c', statTracks:{speed:[0,2,3,3,5,5,6,6,7],might:[0,2,3,3,4,5,5,5,6],sanity:[0,4,4,4,5,6,7,8,8],knowledge:[0,1,3,4,4,4,5,6,6]}, startIdx:{speed:3,might:4,sanity:3,knowledge:4} },
  vivian_lopez:         { name:'Vivian Lopez',             age:42,height:"5'5\"", weight:'142 lbs',hobbies:'Old Movies, Horses',                      birthday:'January 11th', color:'#f39c12', statTracks:{speed:[0,3,4,4,4,4,6,7,8],might:[0,2,2,2,4,4,5,6,6],sanity:[0,4,4,4,5,6,7,8,8],knowledge:[0,4,5,5,5,5,6,6,7]}, startIdx:{speed:4,might:3,sanity:3,knowledge:4} },
  brandon_jaspers:      { name:'Brandon Jaspers',          age:12,height:"5'1\"", weight:'109 lbs',hobbies:'Computers, Camping, Hockey',              birthday:'May 21st',     color:'#1abc9c', statTracks:{speed:[0,3,4,4,4,5,6,7,8],might:[0,2,3,3,4,5,6,6,7],sanity:[0,3,3,3,4,5,6,7,8],knowledge:[0,1,3,3,5,5,6,6,7]}, startIdx:{speed:3,might:4,sanity:4,knowledge:3} },
  peter_akimoto:        { name:'Peter Akimoto',            age:13,height:"4'11\"",weight:'98 lbs', hobbies:'Bugs, Basketball',                        birthday:'September 3rd',color:'#9b59b6', statTracks:{speed:[0,3,3,3,4,6,6,7,7],might:[0,2,3,3,4,5,5,6,8],sanity:[0,3,4,4,4,5,6,6,7],knowledge:[0,3,4,4,5,6,7,7,8]}, startIdx:{speed:4,might:3,sanity:4,knowledge:3} },
  jenny_leclerk:        { name:'Jenny LeClerc',            age:21,height:"5'7\"", weight:'142 lbs',hobbies:'Reading, Soccer',                         birthday:'March 4th',    color:'#3498db', statTracks:{speed:[0,2,3,4,4,4,5,6,8],might:[0,3,4,4,4,4,5,6,8],sanity:[0,1,1,2,4,4,4,5,6],knowledge:[0,2,3,3,4,4,5,6,8]}, startIdx:{speed:4,might:3,sanity:5,knowledge:3} },
  heather_granville:    { name:'Heather Granville',        age:18,height:"5'2\"", weight:'120 lbs',hobbies:'Television, Shopping',                    birthday:'August 2nd',   color:'#fd79a8', statTracks:{speed:[0,3,3,4,5,6,6,7,8],might:[0,3,3,3,4,5,6,7,8],sanity:[0,3,3,3,4,5,6,6,6],knowledge:[0,2,3,3,4,5,6,7,8]}, startIdx:{speed:3,might:3,sanity:3,knowledge:5} },
  father_rhinehardt:    { name:'Father Rhinehardt',        age:62,height:"5'9\"", weight:'185 lbs',hobbies:'Fencing, Gardening',                      birthday:'April 29th',   color:'#dfe6e9', statTracks:{speed:[0,2,3,3,4,5,6,7,7],might:[0,1,2,2,4,4,5,5,7],sanity:[0,3,4,5,5,6,7,7,8],knowledge:[0,1,3,3,4,5,6,6,8]}, startIdx:{speed:3,might:3,sanity:5,knowledge:4} },
  professor_longfellow: { name:'Professor Longdick',       age:57,height:"5'11\"",weight:'153 lbs',hobbies:'Gaelic Music, Drama, Fine Wines',          birthday:'July 27th',    color:'#6c5ce7', statTracks:{speed:[0,2,2,4,4,5,5,6,6],might:[0,1,2,3,4,5,5,6,6],sanity:[0,1,3,3,4,5,5,6,7],knowledge:[0,4,5,5,5,5,6,7,8]}, startIdx:{speed:4,might:3,sanity:3,knowledge:5} },
  zoe_ingstrom:         { name:'Zoe Ingstrom',             age:8, height:"3'9\"", weight:'49 lbs', hobbies:'Dolls, Music',                            birthday:'November 5th', color:'#74b9ff', statTracks:{speed:[0,4,4,4,4,5,6,8,8],might:[0,2,2,3,3,4,4,6,7],sanity:[0,3,4,5,5,6,6,7,8],knowledge:[0,1,2,3,4,4,5,5,5]}, startIdx:{speed:4,might:4,sanity:3,knowledge:3} },
  missy_dubourde:       { name:'Missy Dubourde',           age:9, height:"4'2\"", weight:'62 lbs', hobbies:'Swimming, Medicine',                      birthday:'February 14th',color:'#fdcb6e', statTracks:{speed:[0,3,4,5,6,6,6,7,7],might:[0,2,3,3,3,4,5,6,7],sanity:[0,1,2,3,4,5,5,6,7],knowledge:[0,2,3,4,4,5,6,6,6]}, startIdx:{speed:3,might:4,sanity:3,knowledge:4} },
};

// ─── Game store ────────────────────────────────────────────────────────────
const games = {};

// ══════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════
function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do { code = Array.from({length:4}, () => chars[Math.floor(Math.random()*chars.length)]).join(''); }
  while (games[code]);
  return code;
}

function rollDice(count) {
  const rolls = Array.from({length:count}, () => DICE_FACES[Math.floor(Math.random()*6)]);
  return { rolls, total: rolls.reduce((a,b) => a+b, 0) };
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length-1; i > 0; i--) {
    const j = Math.floor(Math.random()*(i+1));
    [a[i],a[j]] = [a[j],a[i]];
  }
  return a;
}

// ── Stat helpers ───────────────────────────────────────────────────────────
function adjustStat(player, stat, delta, haunted) {
  const s = player.stats[stat];
  // Pre-haunt: floor at index 1 (lowest value before skull). Post-haunt: floor at 0 (death).
  const floor = haunted ? 0 : 1;
  const newIdx = Math.max(floor, Math.min(s.track.length-1, s.index+delta));
  s.index = newIdx;
  s.value = s.track[newIdx];
  // Only die if haunt has started and we hit 0
  return { newIndex: newIdx, newValue: s.value, died: haunted && newIdx === 0 };
}

// After the haunt starts, an explorer with a trait at the skull dies. Checked on every broadcast, so
// whatever lowered the trait has finished first and no way of losing a trait can be missed.
function settleDeaths(game) {
  if (!game.hauntTriggered) return;
  for (const player of game.players) {
    if (player.status !== 'alive' || !Object.values(player.stats).some(s => s.index === 0)) continue;
    player.status = 'dead';
    const tile = tileAt(game, player.position);
    if (tile) {
      tile.droppedItems = [...(tile.droppedItems || []), ...player.items.filter(id => id !== 'omen_bite' && !COMPANIONS[id])];
      player.items.filter(id => COMPANIONS[id]).forEach(id => placeCompanion(game, id, tile));
    }
    player.items = [];
    addLog(game, `💀 ${player.name} has died!`);
    if (game.hiddenTraitor) addLog(game, `${player.name} was ${player.isTraitor ? 'the traitor' : 'not the traitor'}.`);

    // Nothing may keep waiting for an answer from the dead
    const theirs = (x) => x?.playerId === player.id;
    const owed = [game.pendingDamage, ...(game.damageQueue || [])].filter(d => d && !theirs(d));
    game.pendingDamage = owed.shift() || null;
    game.damageQueue   = owed;
    player.heldRoll    = null;
    for (const key of ['pendingChoice', 'pendingItemDiscard', 'pendingSequence']) if (theirs(game[key])) game[key] = null;
    if ([game.pendingSequence?.defenderId, game.pendingSequence?.attackerId].includes(player.id)) game.pendingSequence = null;
    if (game.pendingChoice?.action?.from === player.id) game.pendingChoice = null;   // their trade offer
    const per = game.pendingEventRoll;
    if (per?.type === 'group') {
      per.pending = per.pending.filter(id => id !== player.id);
      if (!per.pending.length) game.pendingEventRoll = null;
    } else if (theirs(per)) game.pendingEventRoll = null;
    if (!busy(game)) startNextPrompt(game);
    if (game.activePlayerId === player.id) advanceTurn(game);
    saveGame(game);
  }
}

// ── Tile helpers ───────────────────────────────────────────────────────────
function rotateDoors(doors, rotation) {
  const order = ['north','east','south','west'];
  const steps = (rotation/90) % 4;
  return doors.map(d => order[(order.indexOf(d)+steps)%4]);
}
function opposite(dir) { return {north:'south',south:'north',east:'west',west:'east'}[dir]; }
function neighbourCoord(x,y,dir) { return {north:{x,y:y-1},south:{x,y:y+1},east:{x:x+1,y},west:{x:x-1,y}}[dir]; }

function findTileDef(tileId) {
  return [...TILE_DATA.starting, ...TILE_DATA.drawPile].find(t => t.id === tileId);
}

function isValidPlacement(tileId, rotation, x, y, floorBoard) {
  const tileDef = findTileDef(tileId);
  if (!tileDef) return false;
  const placedDoors = rotateDoors(tileDef.doors, rotation);
  let connects = false;
  for (const dir of ['north','east','south','west']) {
    const nb = neighbourCoord(x,y,dir);
    const nbTile = floorBoard[`${nb.x},${nb.y}`];
    if (!nbTile) continue;
    const myHas = placedDoors.includes(dir);
    const nbHas = nbTile.placedDoors.includes(opposite(dir));
    if (myHas && !nbHas) return false;
    if (!myHas && nbHas) return false;
    if (myHas && nbHas) connects = true;
  }
  return connects;
}

function drawAndPlaceTile(game, x, y, floor) {
  const stack = game.decks.tiles;
  for (let i = 0; i < stack.length; i++) {
    const tileId = stack[i];
    const tileDef = findTileDef(tileId);
    if (!tileDef || !tileDef.floors.includes(floor)) continue;
    for (const rotation of [0,90,180,270]) {
      if (isValidPlacement(tileId, rotation, x, y, game.board[floor])) {
        stack.splice(i,1);
        const placed = {
          tileId, tileDef, rotation,
          placedDoors: rotateDoors(tileDef.doors, rotation),
          x, y, floor,
          cardDrawn: false,
          droppedItems: [],
        };
        game.board[floor][`${x},${y}`] = placed;
        return placed;
      }
    }
  }
  return null;
}

// ══════════════════════════════════════════════════════════════════════════
// TILE TEXT RULES — barriers, exit rolls, end-of-turn effects, relocation
// ══════════════════════════════════════════════════════════════════════════
const BARRIER_ROLLS = {
  tower:    { stat:'might',  target:3 },
  catacombs:{ stat:'sanity', target:6 },
  chasm:    { stat:'speed',  target:3 },
};
const EXIT_ROLLS = {
  attic:        { stat:'speed',     target:3, lose:'might'     },
  pent_chamber: { stat:'knowledge', target:4, lose:'sanity',    medallion:true },
  junk_room:    { stat:'might',     target:3, lose:'speed'      },
  graveyard:    { stat:'sanity',    target:4, lose:'knowledge', medallion:true },
};
const END_TURN_DAMAGE = { furnace_room:'physical', crypt:'mental' };
const ONCE_PER_GAME   = { library:'knowledge', gymnasium:'speed', larder:'might', chapel:'sanity' };
const FLOOR_ANCHORS   = ['entrance_hall', 'upper_landing', 'basement_landing'];

function tileAt(game, pos) { return game.board[pos.floor]?.[`${pos.x},${pos.y}`] || null; }

// ── Trait-roll dice ──────────────────────────────────────────────────────────
// Tokens that change every trait roll an explorer makes while in the room.
const ROOM_DICE_MODS = {
  drip:     { label: 'Drip',     amount: -1 },
  smoke:    { label: 'Smoke',    amount: -2 },
  blessing: { label: 'Blessing', amount:  1, heroesOnly: true },
};
const MAX_DICE = 8;

// How many dice this explorer rolls for a trait right now, and why it differs from the trait.
// Every trait roll must go through here. Modifiers are summed before the limits apply, so the
// order the tokens arrived in doesn't matter. cardMod: { label, amount } from the card itself.
function traitDice(game, player, stat, cardMods = []) {
  const tokens = tileAt(game, player.position)?.tokens || [];
  const mods = Object.entries(ROOM_DICE_MODS)
    .filter(([token, m]) => tokens.includes(token) && !(m.heroesOnly && player.isTraitor))
    .map(([, m]) => m);
  const roomPenalty = mods.some(m => m.amount < 0);
  mods.push(...cardMods, ...idolMod(player));
  const sum  = player.stats[stat].value + mods.reduce((n, m) => n + m.amount, 0);
  return { dice: Math.max(roomPenalty ? 1 : 0, Math.min(MAX_DICE, sum)), note: modText(mods) };
}
const modText  = (mods) => mods.map(m => `${m.label} ${m.amount > 0 ? '+' : '−'}${Math.abs(m.amount)}`).join(', ');
const diceText = (dice, note) => `${dice} ${dice === 1 ? 'die' : 'dice'}${note ? `: ${note}` : ''}`;
const idolMod   = (player) => player.extraDice ? [{ label: 'Idol', amount: player.extraDice }] : [];
const candleMod = (player, drawnBy) => drawnBy === player.id && player.items.includes('candle') ? [{ label: 'Candle', amount: 1 }] : [];
// A combat or event roll that isn't a trait: a set number of dice
function plainDice(player, dice, note = '') {
  const idol = idolMod(player);
  return { dice: idol.length ? Math.min(MAX_DICE, dice + player.extraDice) : dice, note: [note, modText(idol)].filter(Boolean).join(', ') };
}
// Attacking or defending isn't a trait roll (rulebook p.13), so the Adrenaline Shot, the Candle and
// room tokens like Drip don't count. Weapons (`mods`) and the Idol do.
function combatDice(player, stat, mods = []) {
  mods = [...mods, ...idolMod(player)];
  return { dice: Math.min(MAX_DICE, player.stats[stat].value + mods.reduce((n, m) => n + m.amount, 0)), note: modText(mods) };
}
// Dice for an event's roll. `drawnBy` is whoever drew the card: only their Candle counts.
function eventDice(game, per, player) {
  return per.stat ? traitDice(game, player, per.stat, [...(per.cardMod ? [per.cardMod] : []), ...candleMod(player, per.drawnBy)])
    : plainDice(player, per.dice, per.note);
}

// The roll the game is waiting for this explorer to make, or null.
// { stat (null if it isn't a trait roll), dice, note, title, need, idol: can the Idol be used on it }
function owedRoll(game, player) {
  if (player.status !== 'alive' || player.heldRoll) return null;
  const per = game.pendingEventRoll, seq = game.pendingSequence;
  if (per && (per.type === 'group' ? per.pending.includes(player.id) : per.playerId === player.id)) {
    const rules = [...CARD_DATA.events, ...CARD_DATA.items].find(c => c.name === per.cardName)?.rules || '';
    return { stat: per.stat || null, ...eventDice(game, per, player), title: per.cardName, need: rules, idol: true };
  }
  if (seq) {
    if (seq.playerId !== player.id) return null;
    const trait = (stat, title, need, mods = []) => ({ stat, ...traitDice(game, player, stat, mods), title, need, idol: true });
    if (seq.type === 'vault_attempt') return trait('knowledge', 'Opening the Vault', 'Needs 6 or more.');
    if (seq.type === 'npc_attack' && seq.step === 'defender_roll')
      return { stat: null, named: seq.defendStat, ...combatDice(player, seq.defendStat), title: `Defending against ${seq.name}`, need: `The attack rolled ${seq.attackRoll.total}. If you roll less, you take the difference as damage.`, idol: true };
    if (seq.type === 'attack') {
      const foe = (id) => fighter(game, id).name;
      if (seq.step === 'dagger_roll')   return trait('knowledge', 'Sacrificial Dagger', '6+: no effect. 3-5: lose 1 from a mental trait. 0-2: take 2 dice of physical damage and lose your attack.');
      if (seq.step === 'attacker_roll') return { stat: null, named: seq.stat, ...combatDice(player, seq.stat, seq.mods), title: `Attacking ${foe(seq.defenderId)}`, need: 'The higher total wins.', idol: true };
      if (seq.step === 'defender_roll') return { stat: null, named: seq.stat, ...combatDice(player, seq.stat), title: `Defending against ${foe(seq.attackerId)}`, need: `The attack rolled ${seq.attackRoll.total}. The higher total wins.`, idol: true };
      return null;
    }
    if (seq.type === 'npc_attack' && seq.step === 'attacker_roll')
      return { stat: null, ...plainDice(player, seq.dice), title: `Rolling for ${seq.name}`, need: 'The higher total wins the attack.', idol: true };
    if (seq.step !== 'roll') return null;
    if (seq.type === 'haunt_roll')
      return { stat: null, dice: 6, note: '', title: 'Haunt Roll', need: `The haunt begins if the total is less than ${game.omenCount}.`, idol: false };
    if (seq.type === 'haunt_step') return trait(seq.stat, seq.title, `Needs ${seq.target} or more.`);
    if (seq.type === 'collapsed_room') return trait('speed', 'Collapsed Room', 'Needs 5 or more.');
    if (seq.type === 'music_box')      return trait('sanity', 'Music Box', 'Needs 4 or more, or your turn ends.');
    if (seq.type === 'barrier_cross' || seq.type === 'exit_roll') return trait(seq.stat, seq.tileName, `Needs ${seq.target} or more.`);
    if (seq.type === 'elevator')
      return { stat: null, dice: 2, note: '', title: 'Mystic Elevator', need: '4: any floor. 3: upper. 2: ground. 1: basement. 0: basement, and everyone inside takes 1 die of physical damage.', idol: false };
    return null;
  }
  return null;
}

// Leaving some rooms needs a roll, whichever way you leave: by a door, a Secret Passage or Secret Stairs.
// Returns true if the explorer has to roll first. `after` says how to carry on: { retryMove } for the
// client to repeat a move, or { resume: { event, args, seq } } for the server to repeat a request.
function needsExitRoll(game, player, after) {
  const tile = tileAt(game, player.position), cfg = EXIT_ROLLS[tile?.tileId], tileKey = `${player.position.x},${player.position.y}`;
  const done = game.exitRollDone?.playerId === player.id && game.exitRollDone.tileKey === tileKey;
  if (!cfg || done || (cfg.medallion && player.items.includes('omen_medallion'))) return false;
  game.pendingSequence = { type: 'exit_roll', step: 'roll', playerId: player.id, tileKey,
    tileName: tile.tileDef.name, stat: cfg.stat, target: cfg.target, lose: cfg.lose, ...after };
  return true;
}

// ── Making a roll ────────────────────────────────────────────────────────────
// Every roll an explorer makes goes through here (damage dice are the exception). Items used
// beforehand change it: Adrenaline Shot, Idol, Angel Feather. If an item could still reroll it,
// the dice are held in `player.heldRoll` and this returns null: the handler must stop with
// `pauseForReroll`, having changed nothing yet. When the player keeps the dice, the same request
// runs again and gets them back from here.
const bonusText = (bonus) => `Adrenaline Shot +${bonus}`;
function makeRoll(game, player, spec) {
  let r = player.heldRoll;
  if (r?.kept) player.heldRoll = null;
  else {
    // A saved roll can't be more than these dice could show
    const called = player.calledTotal == null ? null : player.calledName ? Math.min(player.calledTotal, spec.dice * 2) : player.calledTotal;
    const calledName = called === null ? null : player.calledName || 'Angel Feather';
    player.calledTotal = null; player.calledName = null;
    r = { stat: spec.stat || null, named: spec.named || spec.stat || null, dice: spec.dice, note: spec.note || '', title: spec.title, need: spec.need || '', called, calledName,
      rolls: called === null ? rollDice(spec.dice).rolls : [], bonus: spec.stat ? player.rollBonus || 0 : 0 };
    if (spec.stat) player.rollBonus = 0;
    if (spec.idol) player.extraDice = 0;
    if (r.rolls.length && rerollItems(game, player).length) {
      player.heldRoll = r;
      addLog(game, `${player.name} rolls ${heldTotal(r)} (${r.rolls.join(', ')}) for ${r.title}, and may reroll.`);
      return null;
    }
  }
  const { named, dice, note, calledName, rolls, bonus } = r;
  const extra = [calledName, bonus && bonusText(bonus)].filter(Boolean).join(', ');
  const tag   = [note, extra].filter(Boolean).join(', ');
  return { rolls, total: heldTotal(r), bonus, called: calledName, dice, note,
    diceList: calledName || rolls.join(', '),
    label: (named ? `${capWord(named)} (${diceText(dice, note)})` : diceText(dice, note)) + (extra ? `, ${extra}` : ''),
    tag: tag ? ` [${tag}]` : '' };
}
const heldTotal = (r) => (r.called ?? r.rolls.reduce((a, b) => a + b, 0)) + r.bonus;
// A trait roll outside the prompts above (freeing someone, Medical Kit, Puzzle Box)
const rollTrait = (game, player, stat, title, need) => makeRoll(game, player, { stat, ...traitDice(game, player, stat), title, need, idol: true });
// Items that can reroll dice this explorer has just rolled
function rerollItems(game, player) {
  return ['rabbits_foot', 'lucky_stone'].filter(id => player.items.includes(id) && !game.itemActs?.[id] &&
    (id !== 'rabbits_foot' || (player.id === game.activePlayerId && !game.itemsUsed?.includes(id))));
}
function pauseForReroll(game, player, event, args, callback) {
  player.heldRoll.resume = { event, args };
  touchGame(game); saveGame(game);
  callback({ ok: true, paused: true });
  broadcastState(game);
}

// Damage can be queued so several explorers can each owe damage at once
function queueDamage(game, d) {
  if (!game.damageQueue) game.damageQueue = [];
  if (!game.pendingDamage) game.pendingDamage = d; else game.damageQueue.push(d);
}
function releaseDamage(game) {
  game.pendingDamage = (game.damageQueue && game.damageQueue.shift()) || null;
}
// Armor takes 1 off every lot of physical damage. Returns what's left to take.
function afterArmor(game, player, type, amount) {
  if (type !== 'physical' || amount <= 0 || !player.items.includes('armor')) return amount;
  addLog(game, `${player.name}'s Armor absorbs 1 physical damage.`);
  return amount - 1;
}
// All damage starts here. Returns how much the explorer has to take.
// Damage with an `order` lowers the first trait to its lowest number, then the second (the Mummy's attacks)
function damageOnly(game) {
  const pd = game.pendingDamage;
  return pd?.order ? pd.order[game.players.find(p => p.id === pd.playerId).stats[pd.order[0]].index > 1 ? 0 : 1] : null;
}
function dealDamage(game, player, type, rolled, more = {}) {
  const amount = afterArmor(game, player, type, rolled);
  if (amount > 0) {
    queueDamage(game, { playerId: player.id, type, amount, remaining: amount, ...more });
    addLog(game, `${player.name} must take ${amount} ${type} damage.`);
  } else if (rolled <= 0) {
    addLog(game, `${player.name} rolls 0 — no ${type} damage.`);
  }
  return amount;
}
const damageDie = (game, player, type, dice) => dealDamage(game, player, type, rollDice(dice).total);

// "If you end your turn here…" tiles. Returns a damage object if one is owed.
function applyEndOfTurnTileEffects(game, player) {
  if (!player || player.status !== 'alive') return null;
  const tile = tileAt(game, player.position);
  const id = tile?.tileId;
  if (!id) return null;

  if (END_TURN_DAMAGE[id]) {
    if (id === 'crypt' && player.items.includes('omen_medallion')) {
      addLog(game, `${player.name}'s Medallion protects them in the ${tile.tileDef.name}.`);
      return null;
    }
    const type = END_TURN_DAMAGE[id];
    addLog(game, `${player.name} ended their turn in the ${tile.tileDef.name} and must take 1 point of ${type} damage.`);
    return afterArmor(game, player, type, 1) ? { playerId: player.id, type, amount: 1, remaining: 1 } : null;
  }

  if (ONCE_PER_GAME[id]) {
    player.usedRooms = player.usedRooms || [];
    if (!player.usedRooms.includes(id)) {
      player.usedRooms.push(id);
      const stat = ONCE_PER_GAME[id];
      adjustStat(player, stat, 1, game.hauntTriggered);
      addLog(game, `${player.name} ended their turn in the ${tile.tileDef.name} and gains 1 ${stat}.`);
    }
  }
  return null;
}

// Would picking this tile up leave other rooms on the floor cut off?
function removalKeepsFloorConnected(game, floor, key) {
  const board = game.board[floor];
  const others = Object.entries(board).filter(([k]) => k !== key);
  if (!others.length) return true;
  const anchor = others.find(([, t]) => FLOOR_ANCHORS.includes(t.tileId));
  if (!anchor) return true;
  const seen = new Set([anchor[0]]);
  const stack = [anchor[1]];
  while (stack.length) {
    const t = stack.pop();
    for (const dir of t.placedDoors) {
      const nb = neighbourCoord(t.x, t.y, dir);
      const nk = `${nb.x},${nb.y}`;
      if (nk === key || seen.has(nk)) continue;
      const nt = board[nk];
      if (nt && nt.placedDoors.includes(opposite(dir))) { seen.add(nk); stack.push(nt); }
    }
  }
  return seen.size === others.length;
}

// Every unexplored doorway on targetFloor where this tile could be attached
function placementOptions(game, tile, targetFloor, excludeKey) {
  const board = { ...game.board[targetFloor] };
  if (excludeKey) delete board[excludeKey];
  const seen = new Set();
  const opts = [];
  for (const t of Object.values(board)) {
    for (const dir of t.placedDoors) {
      const nb  = neighbourCoord(t.x, t.y, dir);
      const key = `${nb.x},${nb.y}`;
      if (board[key] || seen.has(key) || key === excludeKey) continue;
      for (const rot of [0, 90, 180, 270]) {
        if (isValidPlacement(tile.tileId, rot, nb.x, nb.y, board)) {
          seen.add(key);
          opts.push({ x: nb.x, y: nb.y, rotation: rot, label: `Next to the ${t.tileDef.name} (its ${dir} door)` });
          break;
        }
      }
    }
  }
  return opts;
}

// Pick a tile up and put it somewhere else — anyone standing in it comes along
function relocateTile(game, tile, dest) {
  const oldFloor = tile.floor;
  const oldKey   = `${tile.x},${tile.y}`;
  const riders   = [...game.players, ...(game.monsters || [])].filter(p =>
    p.position.floor === oldFloor && p.position.x === tile.x && p.position.y === tile.y);
  delete game.board[oldFloor][oldKey];
  tile.floor       = dest.floor;
  tile.x           = dest.x;
  tile.y           = dest.y;
  tile.rotation    = dest.rotation;
  tile.placedDoors = rotateDoors(tile.tileDef.doors, dest.rotation);
  game.board[dest.floor][`${dest.x},${dest.y}`] = tile;
  riders.forEach(p => { p.position = { floor: dest.floor, x: dest.x, y: dest.y }; p.barrierSide = null; });
  return riders.filter(p => !p.isMonster);
}

function elevatorOptions(game, seq) {
  const tile = game.board[seq.fromFloor]?.[seq.tileKey];
  if (!tile) return [];
  const exclude = seq.destFloor === seq.fromFloor ? seq.tileKey : null;
  return placementOptions(game, tile, seq.destFloor, exclude)
    .map(o => ({ ...o, floor: seq.destFloor }));
}

// "What the…?" — choose a different unexplored doorway for the room you're in
function startRelocateRoom(game, player) {
  const pos  = player.position;
  const key  = `${pos.x},${pos.y}`;
  const tile = game.board[pos.floor]?.[key];
  if (!tile) return { needsInteraction: false };

  if (['starting', 'stairs'].includes(tile.tileDef.special)) {
    addLog(game, `The ${tile.tileDef.name} is too solid to move — nothing happens.`);
    return { needsInteraction: false };
  }
  if (!removalKeepsFloorConnected(game, pos.floor, key)) {
    addLog(game, `Other rooms depend on the ${tile.tileDef.name} — it can't be picked up, so nothing happens.`);
    return { needsInteraction: false };
  }

  let options = placementOptions(game, tile, pos.floor, key).map(o => ({ ...o, floor: pos.floor }));
  if (!options.length) {
    for (const f of tile.tileDef.floors) {
      if (f === pos.floor) continue;
      placementOptions(game, tile, f, null).forEach(o =>
        options.push({ ...o, floor: f, label: `(${f} floor) ${o.label}` }));
    }
  }
  if (!options.length) {
    addLog(game, `There is nowhere to move the ${tile.tileDef.name} — it stays put.`);
    return { needsInteraction: false };
  }
  game.pendingSequence = {
    type: 'relocate_room', step: 'place', playerId: player.id,
    tileKey: key, fromFloor: pos.floor, tileName: tile.tileDef.name,
    options,
  };
  return { needsInteraction: true, interaction: { kind: 'sequence' } };
}

// ── Card helpers ───────────────────────────────────────────────────────────
function drawCard(game, type) {
  // type: 'event' | 'item' | 'omen'
  const deck = game.decks[type];
  if (!deck.length) return null;
  const id = deck.shift();
  const card = CARD_DATA[type+'s'].find(c => c.id === id);
  return card || null;
}

function applyOmenOnDraw(game, player, omen) {
  // Immediate effects on drawing an omen card
  const name = omen.name;
  if (name === 'Skull')       { addLog(game,`${player.name} draws the Skull.`); } // passive — no immediate stat change
  if (name === 'Medallion')   { addLog(game,`${player.name} gains immunity to Pentagram Chamber, Crypt, and Graveyard effects.`); }
  // Bite: player to right rolls Might 4 attack — flagged as pendingBiteAttack for client to handle
  if (name === 'Bite') {
    startNpcAttack(game, player, { name: 'Something in the dark', dice: 4 });
  }
}

// ── Haunt roll (always 6 dice; triggers if total < omen count) ─────────────
// A room with an event / item / omen symbol was just discovered: its card is drawn.
// Used by normal movement AND by effects that discover rooms (falling through the Collapsed Room).
function triggerRoomCard(game, player, tile, picked = null) {
  if (!tile.tileDef.cardType || tile.cardDrawn) return false;
  // Some haunts have you take a certain omen from the stack instead of drawing
  const search = tile.tileDef.cardType === 'omen' && inPlay(game) ? scenario(game)?.omenSearch?.(game, player) || [] : [];
  if (search.length > 1 && !picked) {
    game.movesRemaining = 0;
    askChoice(game, player, 'You search the omen stack. Which card do you take?', search.map(id => ({ id, label: cardName(id) })), { kind: 'omen_search', tileId: tile.tileId });
    return true;
  }
  const found = picked || search[0];
  if (found) {
    const rest = shuffle(game.decks.omen.filter(id => id !== found));
    game.decks.omen = [found, ...rest];
    addLog(game, `${player.name} searches the omen stack.`);
  }
  tile.cardDrawn      = true;
  game.movesRemaining = 0;
  const cardType = tile.tileDef.cardType;
  const card     = drawCard(game, cardType);
  if (!card) return false;
  const base = { cardType, card, tileName: tile.tileDef.name, x: tile.x, y: tile.y };
  if (cardType === 'omen') {
    gainItem(game, player, card.id);                  // keep the omen
    game.omenCount += 1;
    game.lastOmenCard = card.name;
    applyOmenOnDraw(game, player, card);
    addLog(game, `${player.name} draws the Omen: ${card.name}. Omen count: ${game.omenCount}.`);
    game.pendingCard = base;
  } else if (cardType === 'item') {
    addLog(game, `${player.name} draws the Item: ${card.name}.`);
    gainItem(game, player, card.id);
    game.pendingCard = base;
  } else {
    addLog(game, `${player.name} draws the Event: ${card.name}.`);
    game.pendingCard = base;
  }
  return true;
}

// Ask a player to pick a trait (Possession: "gain 1 in a trait of your choice", etc.)
function queueStatChoice(game, player, prompt, stats, effectType, amount) {
  if (game.pendingChoice) return;
  game.pendingChoice = {
    playerId: player.id, prompt,
    choices: stats.map(st => ({ id: st, label: `${capWord(st)} (now ${player.stats[st].value})` })),
    branches: Object.fromEntries(stats.map(st => [st, { type: 'auto', effects: [{ type: effectType, stat: st, amount }] }])),
    cardName: '',
  };
  addLog(game, `${player.name} must choose a trait: ${prompt}`);
}

// Explorers sent to the Patio before it is in the house: someone picks where it attaches
function startPatioPlacement(game) {
  const ids = (game.patioQueue || []).filter(id => game.players.find(p => p.id === id)?.status === 'alive');
  game.patioQueue = [];
  if (!ids.length) return false;
  const options = placementOptions(game, { tileId: 'patio' }, 'ground', null).map(o => ({ ...o, floor: 'ground' }));
  if (!options.length) {
    addLog(game, 'There is no open doorway to attach the Patio to — nobody moves.');
    return false;
  }
  game.pendingSequence = { type: 'place_new_tile', step: 'place', playerId: ids[0], tileId: 'patio',
    tileName: 'Patio', riders: ids, options };
  return true;
}

// An unseen attacker (Groundskeeper, Creepy Puppet, the Bite): the player on your right rolls its dice,
// you defend with Might, higher roll wins and the difference is physical damage.
function startNpcAttack(game, defender, cfg) {
  const attacker = playerToRight(game, defender);
  game.pendingSequence = {
    type: 'npc_attack', step: 'attacker_roll',
    playerId: attacker.id, attackerId: attacker.id, defenderId: defender.id,
    name: cfg.name, dice: cfg.dice || 4, defendStat: 'might', damageType: 'physical',
    onDamage: cfg.onDamage || [], drawnBy: cfg.drawnBy || null,
  };
  addLog(game, `${cfg.name} attacks ${defender.name}! ${attacker.name} rolls ${cfg.dice || 4} dice for it.`);
}

const hasDebuff = (p, d) => (p.activeDebuffs || []).includes(d);
function addDebuff(player, debuff) {
  player.activeDebuffs = player.activeDebuffs || [];
  if (player.activeDebuffs.includes(debuff)) return false;
  player.activeDebuffs.push(debuff);
  if (STUCK[debuff]) (player.stuckFails = player.stuckFails || {})[debuff] = 0;
  return true;
}

// ── Stuck (Webs, Debris) ─────────────────────────────────────────────────────
// A stuck explorer can only try to free themselves. After 3 failed attempts, by anyone,
// they come free at the start of their next turn.
const STUCK = {
  webs:   { label: 'Webs',   text: 'stuck in the webs' },
  debris: { label: 'Debris', text: 'buried in debris' },
};
const FREE_TARGET = 4, FREE_MAX_FAILS = 3;
const stuckKinds = (p) => Object.keys(STUCK).filter(k => hasDebuff(p, k));
function clearStuck(player, kind) {
  player.activeDebuffs = player.activeDebuffs.filter(d => d !== kind);
  if (player.stuckFails) delete player.stuckFails[kind];
}
// Why this explorer can't act or can't move, or null if they can
function stuckError(player) {
  const [kind] = stuckKinds(player);
  return kind ? `You are ${STUCK[kind].text}. You can't do anything until you're freed.` : null;
}
function moveError(game, player) {
  return stuckError(player) || (game.moveLocked ? "You failed to free someone, so you can't move again this turn."
    : game.moveEnded ? "You drew a card, so you can't move again this turn." : null);
}
// ── Grave Dirt ───────────────────────────────────────────────────────────────
// 1 physical damage at the start of each turn, until a turn ends in one of these rooms.
// It also ends when an item card raises a trait (raiseTrait).
const GRAVE_DIRT_ROOMS = ['balcony', 'gardens', 'graveyard', 'gymnasium', 'larder', 'patio', 'tower'];
function clearGraveDirtIfMet(game, player) {
  if (!player || !hasDebuff(player, 'grave_dirt')) return;
  const tile = tileAt(game, player.position);
  if (!GRAVE_DIRT_ROOMS.includes(tile?.tileId)) return;
  player.activeDebuffs = player.activeDebuffs.filter(d => d !== 'grave_dirt');
  addLog(game, `${player.name} ends their turn in the ${tile.tileDef.name} and is rid of the Grave Dirt.`);
}

// Moves at the start of a turn
function startingMoves(game, player) {
  if (!hasDebuff(player, 'lights_out')) return player.stats.speed.value;
  addLog(game, `${player.name} is in the dark (Lights Out): only 1 move this turn.`);
  return Math.min(1, player.stats.speed.value);
}

// Lights Out ends when you finish a turn with another explorer, in the Furnace Room, or holding the Candle
function clearLightsOutIfMet(game, player) {
  if (!player || !hasDebuff(player, 'lights_out')) return;
  const tile = tileAt(game, player.position);
  const sameRoom = game.players.some(q => q.id !== player.id && q.status === 'alive' &&
    q.position.floor === player.position.floor && q.position.x === player.position.x && q.position.y === player.position.y);
  const why = player.items.includes('candle') ? 'holding the Candle'
            : tile?.tileId === 'furnace_room'  ? 'in the Furnace Room'
            : sameRoom                         ? 'in the same room as another explorer' : null;
  if (why) {
    player.activeDebuffs = player.activeDebuffs.filter(d => d !== 'lights_out');
    addLog(game, `The lights come back on for ${player.name} (${why}). They can move normally again.`);
  }
}

// ── Choosing a discovered tile's orientation ──────────────────────────────────
// A newly discovered room must have a door facing the room you came from; every
// orientation that does is a legal choice (other doors may become false doors).
function discoveryOptions(def, originSide) {
  const seen = new Set(), opts = [];
  for (const rot of [0, 90, 180, 270]) {
    const doors = rotateDoors(def.doors, rot);
    if (!doors.includes(originSide)) continue;
    const key = [...doors].sort().join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    opts.push({ rotation: rot, doors });
  }
  return opts;
}
function peekDiscoveryTile(game, floor, originSide) {
  for (const id of game.decks.tiles) {
    const def = findTileDef(id);
    if (!def || !def.floors.includes(floor)) continue;
    const options = discoveryOptions(def, originSide);
    if (options.length) return { tileId: id, def, options };
  }
  return null;
}
function placeTileAt(game, tileId, rotation, x, y, floor) {
  const i = game.decks.tiles.indexOf(tileId);
  if (i >= 0) game.decks.tiles.splice(i, 1);
  const def = findTileDef(tileId);
  const placed = { tileId, tileDef: def, rotation, placedDoors: rotateDoors(def.doors, rotation),
    x, y, floor, cardDrawn: false, droppedItems: [] };
  game.board[floor][`${x},${y}`] = placed;
  return placed;
}

// ── Mystic Slide ─────────────────────────────────────────────────────────────
function startSlideRoll(game, target, asCard) {
  const drawnBy = asCard ? game.activePlayerId : null;   // not when it's used as a token
  const { dice, note } = eventDice(game, { stat: 'might', drawnBy }, target);
  game.pendingEventRoll = {
    type: 'single', playerId: target.id, stat: 'might', dice, note, drawnBy,
    thresholds: [
      { min: 5, max: 99, effects: [{ type: 'slide_control' }] },
      { min: 0, max: 4,  effects: [{ type: 'slide_fall' }] },
    ],
    cardName: 'Mystic Slide',
  };
}
// Fall to the basement: draw tiles until a basement room turns up and attach it to the basement
function dropIntoBasement(game, player) {
  let dest = { floor: 'basement', x: 7, y: 4 }, placed = null;
  outer: for (const bt of Object.values(game.board.basement)) {
    for (const dir of bt.placedDoors) {
      const nb = neighbourCoord(bt.x, bt.y, dir);
      if (game.board.basement[`${nb.x},${nb.y}`]) continue;
      placed = drawAndPlaceTile(game, nb.x, nb.y, 'basement');
      if (placed) { dest = { floor: 'basement', x: nb.x, y: nb.y }; break outer; }
    }
  }
  player.position = dest; player.barrierSide = null;
  addLog(game, placed ? `${player.name} slides down into the ${placed.tileDef.name}!`
                      : `${player.name} slides down to the Basement Landing (no basement rooms are left to discover).`);
  return placed;
}
function startChooseRoom(game, player) {
  const below = { upper: ['ground', 'basement'], ground: ['basement'], basement: [] }[player.position.floor] || [];
  const options = [];
  for (const f of below) {
    Object.values(game.board[f]).filter(t => t.tileId !== 'coal_chute')
      .sort((a, b) => a.tileDef.name.localeCompare(b.tileDef.name))
      .forEach(t => options.push({ floor: f, x: t.x, y: t.y, label: `${capWord(f)} floor — ${t.tileDef.name}` }));
  }
  if (!options.length) return false;
  game.pendingSequence = { type: 'choose_room', step: 'place', playerId: player.id, tileName: 'Mystic Slide',
    options };
  addLog(game, `${player.name} controls the Mystic Slide and may drop into any explored room below.`);
  return true;
}

// ── Token cards ──────────────────────────────────────────────────────────────
const ALL_FLOORS = ['ground', 'upper', 'basement'];
const LINK_NAMES = { secret_passage: 'Secret Passage', secret_stairs: 'Secret Stairs' };

// Tokens you can use once per turn from the room they sit in
const TOKEN_ACTIONS = {
  safe: { title: 'Locked Safe', stat: 'knowledge', thresholds: [
    { min: 5, max: 99, effects: [{ type: 'draw_item', count: 2 }, { type: 'remove_token', token: 'safe' }] },
    { min: 2, max: 4,  effects: [{ type: 'damage', damageType: 'physical', damage_dice: 1 }] },
    { min: 0, max: 1,  effects: [{ type: 'damage', damageType: 'physical', damage_dice: 2 }] } ] },
  closet: { title: 'Closet Door', dice: 2, thresholds: [
    { min: 4, max: 99, effects: [{ type: 'draw_item' }] },
    { min: 2, max: 3,  effects: [{ type: 'draw_event' }] },
    { min: 0, max: 1,  effects: [{ type: 'draw_event' }, { type: 'remove_token', token: 'closet' }] } ] },
  skeletons: { title: 'Skeletons', stat: 'sanity', thresholds: [
    { min: 5, max: 99, effects: [{ type: 'draw_item' }, { type: 'remove_token', token: 'skeletons' }] },
    { min: 0, max: 4,  effects: [{ type: 'damage', damageType: 'mental', damage_dice: 1 }] } ] },
};

// Find the real tile object by id (tokens and links follow the tile, even if it is moved)
function findTileObj(game, tileId) {
  for (const f of ALL_FLOORS) for (const t of Object.values(game.board[f])) if (t.tileId === tileId) return t;
  return null;
}

// Pick the room that gets the second Secret Passage / Secret Stairs token
function startLinkPlacement(game, player, kind, floors, fromTileId) {
  const options = [];
  for (const f of floors) {
    Object.values(game.board[f]).filter(t => t.tileId !== fromTileId && t.tileId !== 'coal_chute')
      .sort((a, b) => a.tileDef.name.localeCompare(b.tileDef.name))
      .forEach(t => options.push({ tileId: t.tileId, floor: f, label: `${capWord(f)} floor — ${t.tileDef.name}` }));
  }
  if (!options.length) {
    addLog(game, `There is no room to put the second ${LINK_NAMES[kind]} token, so it leads nowhere.`);
    return false;
  }
  game.pendingSequence = { type: 'link_place', step: 'place', playerId: player.id, kind, fromTileId,
    options, destTileId: null, destName: null };
  return true;
}

// Secret Passage: roll 3 dice; the result limits which floor the second token can go on
function startPassageRoll(game, player, fromTileId) {
  game.linkFromTileId = fromTileId;
  const band = (min, max, floors) => ({ min, max, effects: [{ type: 'link_place', kind: 'secret_passage', floors }] });
  game.pendingEventRoll = { type: 'single', playerId: player.id, stat: null, dice: 3, cardName: 'Secret Passage',
    thresholds: [band(6, 99, ALL_FLOORS), band(4, 5, ['upper']), band(2, 3, ['ground']), band(0, 1, ['basement'])] };
}

function performHauntRoll(game, triggeringPlayer, { rolls, total, label, diceList }) {
  const haunted = total < game.omenCount;
  addLog(game, `☠ Haunt roll: ${total} (${diceList}) vs ${game.omenCount} omens — ${haunted ? 'HAUNT BEGINS' : 'no haunt yet'}.`);
  recordRoll(game, 'Haunt Roll', [{ playerId: triggeringPlayer.id, name: triggeringPlayer.name, label, rolls, total,
    outcome: haunted ? `${total} is less than the ${game.omenCount} omens drawn — THE HAUNT BEGINS!` : `${total} is not less than the ${game.omenCount} omens drawn — no haunt yet.` }], true);
  if (!haunted) return { haunted: false };

  game.hauntTriggered = true;
  game.phase          = 'haunt';

  // The chart: the omen, and the room it was found in (even if the explorer has moved since)
  const roomName = (game.hauntDue?.room || '').replace(/[\u2018\u2019]/g, "'");
  const scenarioNum = HAUNT_DATA.lookupTable?.[roomName]?.[game.lastOmenCard] || 1;
  const info        = HAUNT_DATA.haunts.find(h => h.scenario === scenarioNum) || HAUNT_DATA.haunts[0];
  game.hauntScenario = scenarioNum;
  game.hauntTitle    = info.title;
  game.hauntRevealerId = triggeringPlayer.id;

  const traitor = determineTraitor(game, triggeringPlayer, info.traitorDefinition);
  game.hiddenTraitor = /hidden/i.test(info.traitorDefinition);
  if (traitor) traitor.isTraitor = true;
  addLog(game, `🩸 Haunt #${scenarioNum}: "${info.title}" — ${game.hiddenTraitor ? 'one of you is secretly the traitor'
    : traitor ? `${traitor.name} is the traitor` : 'there is no traitor'}.`);
  // A new traitor shakes off Webs and Debris (rulebook p.17). Not a hidden one: it would give them away.
  if (traitor && !game.hiddenTraitor) stuckKinds(traitor).forEach(kind => {
    clearStuck(traitor, kind);
    addLog(game, `${traitor.name} is no longer ${STUCK[kind].text}.`);
  });

  game.hauntFloor = (Object.values(game.board).flatMap(f => Object.values(f)).find(t => t.tileDef.name === game.hauntDue?.room) || tileAt(game, triggeringPlayer.position)).floor;
  game.scenarioOn = !!SCENARIOS[scenarioNum];
  scenario(game)?.setup(game, traitor);

  // Kept on the server, sent one by one (sendSecret). With a hidden traitor, everyone reads the same pages.
  game.secrets = {};
  for (const p of game.players) {
    const role = p.isTraitor ? 'traitor' : 'hero', tome = p.isTraitor && !game.hiddenTraitor;
    const guide = scenario(game)?.guide[tome ? 'traitor' : 'hero'];
    game.secrets[p.id] = { role, scenarioNum, scenarioTitle: info.title,
      winCondition: guide?.goal || (tome ? info.traitor : info.heroes).winCondition,
      instructions: guide ? guide.text.join('<br><br>') : tome ? "Read your Traitor's Tome for full instructions." : 'Read Secrets of Survival for full instructions.' };
  }

  // The first turn goes to the left of the traitor, or of the haunt revealer if nobody is openly the traitor
  const from = traitor && !game.hiddenTraitor ? traitor : triggeringPlayer;
  return { haunted: true, first: seatsFrom(game, from)[1] };
}
function sendSecret(game, player) {
  const secret = game.hauntTriggered && !game.ending && game.secrets?.[player.id];
  if (secret) io.sockets.sockets.get(player.socketId)?.emit('game:secret', secret);
}

// Everyone alive in turn order, which goes left, starting with this player (if alive)
function seatsFrom(game, player) {
  const i = game.players.findIndex(p => p.id === player.id);
  return [...game.players.slice(i), ...game.players.slice(0, i)].filter(p => p.status === 'alive');
}

// Who the haunt chart makes the traitor; null if nobody. On a tie it's the haunt revealer, or else
// whoever sits closest to the revealer's left, so searching in seat order and keeping the first is enough.
function determineTraitor(game, revealer, definition) {
  const d = definition.toLowerCase(), seats = seatsFrom(game, revealer);
  if (d.startsWith('none'))   return null;
  if (d.startsWith('hidden')) return seats[Math.floor(Math.random() * seats.length)];
  if (d.startsWith('haunt revealer')) return revealer;
  const named = seats.find(p => d.startsWith(CHARACTERS[p.character].name.toLowerCase()));
  if (named) return named;   // "Father Rhinehardt or highest Sanity"
  if (/left of (the )?haunt revealer/.test(d)) return seats[1];
  const pool  = d.includes('except') ? seats.slice(1) : seats;
  const first = (score) => pool.reduce((best, p) => score(p) > score(best) ? p : best);
  const trait = d.match(/(highest|lowest) (speed|might|sanity|knowledge)/);
  if (trait) return first(p => p.stats[trait[2]].value * (trait[1] === 'highest' ? 1 : -1));
  const age = d.match(/(oldest|youngest) explorer/);
  if (age)   return first(p => CHARACTERS[p.character].age * (age[1] === 'oldest' ? 1 : -1));
  throw new Error(`Unknown traitor rule: ${definition}`);
}

// ── Game / turn helpers ────────────────────────────────────────────────────
function addLog(game, msg) {
  game.log.push({ msg, ts: Date.now() });
  if (game.log.length > 100) game.log.shift();
  if (game._cap) game._cap.push(msg);   // lets us collect "what just happened" for roll pop-ups
}

const capWord = (w) => (w || '').charAt(0).toUpperCase() + (w || '').slice(1);

const cardRules = (id) => [...CARD_DATA.items, ...CARD_DATA.omens].find(c => c.id === id)?.rules || '';
function cardName(id) {
  return (CARD_DATA.items.find(c => c.id === id) || CARD_DATA.omens.find(c => c.id === id) || {}).name || id;
}

// Run something and return the log lines it produced
function captureLog(game, fn) {
  game._cap = [];
  let out;
  try { fn(); } finally { out = game._cap; delete game._cap; }
  return out;
}

// Every roll that matters ends up here so clients can show a result pop-up.
// entries: [{ playerId, name, label, rolls, total, outcome }]
function recordRoll(game, title, entries, showAll = false) {
  game.rollSeq = (game.rollSeq || 0) + 1;
  game.rollResult = { id: game.rollSeq, title, entries, showAll };
}

// Details of every item/omen currently held, so clients can describe cards
// that were handed out by effects instead of drawn from a room
function heldCardDefs(game) {
  const defs = {};
  const lying = Object.values(game.board).flatMap(f => Object.values(f)).map(t => t.droppedItems || []);
  const held  = [...game.players, ...(game.monsters || [])].map(p => p.items || []);
  for (const ids of [...held, ...lying, (game.companions || []).map(c => c.id)]) {
    for (const id of ids) {
      if (defs[id]) continue;
      const c = CARD_DATA.items.find(x => x.id === id) || CARD_DATA.omens.find(x => x.id === id);
      if (c) defs[id] = { id: c.id, name: c.name, type: c.type, flavorText: c.flavorText, rules: c.rules };
    }
  }
  return defs;
}
function touchGame(game) { game.lastActivity = Date.now(); }

// Drawing a card ends your movement, but not your turn (rulebook p.6)
function endMovement(game) {
  game.movesRemaining = 0;
  game.moveEnded      = true;
}
// The active explorer's turn is over. If they drew an omen, the haunt roll comes first.
// Everything that ends a turn goes through here, except a death.
function finishTurn(game) {
  if (!game.hauntDue || game.phase !== 'exploration') return advanceTurn(game);
  game.pendingSequence = { type: 'haunt_roll', step: 'roll', playerId: game.activePlayerId, tileName: game.hauntDue.room };
}
// Does play pass the seat of whoever moves the monsters, on its way to the next explorer? That player may be dead.
function passesMonsters(game, next) {
  const seats = game.players, from = seats.findIndex(p => p.id === game.activePlayerId), who = monsterController(game);
  for (let n = 0; n < seats.length; n++) {
    const p = seats[(from + n) % seats.length];
    if (n && p.id === next.id) return false;
    if (p.id === who?.id) return true;
  }
  return false;
}
function endMonsterTurn(game) {
  const { asleep, controllerId } = game.monsterTurn;
  // Monsters ignore barriers while they move, but have to end up on one side
  const m = awake(game).find(q => !q.barrierSide && BARRIER_ROLLS[tileAt(game, q.position)?.tileId]);
  if (m) {
    const tile = tileAt(game, m.position);
    return askChoice(game, { id: controllerId }, `Which side of the ${tile.tileDef.name} is ${m.name} on?`, sidesOf(game, tile), { kind: 'monster_side', monsterId: m.id });
  }
  wake(game, asleep);
  const seats = seatsFrom(game, { id: controllerId });
  advanceTurn(game, seats.find(p => p.id !== controllerId) || seats[0]);
}
function advanceTurn(game, first) {
  const seats = seatsFrom(game, { id: game.activePlayerId });
  if (!seats.length) return;
  const next = first || seats.find(p => p.id !== game.activePlayerId) || seats[0];
  const monstersDue = !first && game.monsters?.length && passesMonsters(game, next);

  // Tile rules that fire when a turn ends, and damage still owed (never silently dropped)
  const outgoing  = game.players.find(p => p.id === game.activePlayerId);
  clearLightsOutIfMet(game, outgoing);
  clearGraveDirtIfMet(game, outgoing);
  const endDamage = applyEndOfTurnTileEffects(game, outgoing);
  const owed = [game.pendingDamage, ...(game.damageQueue || [])].filter(Boolean);
  if (endDamage) owed.push(endDamage);

  game.activePlayerId     = next.id;
  game.movesRemaining     = null;
  game.pendingCard        = null;
  game.pendingDamage      = null;
  game.pendingBiteAttack  = null;
  game.pendingEventRoll   = null;
  game.pendingChoice      = null;
  game.pendingItemDiscard = null;
  game.promptQueue        = [];
  game.pendingSequence    = null;
  game.pendingDamage      = owed.shift() || null;
  game.damageQueue        = owed;
  game.barrierAttempted   = false;
  game.exitRollDone       = null;
  game.elevatorUsed       = false;
  game.movedThisTurn      = false;
  game.vaultAttempted     = false;
  game.slideAttempted     = false;
  game.rotationChoice     = null;
  game.tokenUsed          = [];
  game.itemsUsed          = [];
  game.musicRoom          = null;
  game.itemActs           = {};
  game.traded             = false;
  game.attacked           = false;
  game.dropRoom           = null;
  game.pickRoom           = null;
  game.freeAttempts       = [];
  game.moveLocked         = false;
  game.moveEnded          = false;
  game.hauntDue           = null;
  game.startedStuck       = false;
  game.startingTurn       = null;
  game.turnNumber        += 1;
  game.monsterTurn        = null;
  if (monstersDue) {
    if (awake(game).length) {
      game.activePlayerId = null;   // nobody's turn: no explorer can act
      return startMonsterTurn(game);
    }
    addLog(game, 'The monsters are stunned and miss their turn.');
    wake(game, game.monsters.map(m => m.id));
  }
  addLog(game, `It is now ${next.name}'s turn.`);
}

// Start the active explorer's turn, once anything that happens before it is done. Returns their moves.
function beginTurn(game, player) {
  game.startingTurn = null;
  for (const kind of stuckKinds(player)) {
    if ((player.stuckFails?.[kind] || 0) < FREE_MAX_FAILS) continue;
    clearStuck(player, kind);
    addLog(game, `After ${FREE_MAX_FAILS} failed attempts, ${player.name} finally breaks free (${STUCK[kind].label}).`);
  }
  game.startedStuck   = stuckKinds(player).length > 0;
  const moves = game.startedStuck ? 0 : startingMoves(game, player);
  game.movesRemaining = moves;
  game.turnMoves      = moves;
  game.pendingCard    = null;
  addLog(game, `${player.name} starts their turn — ${moves} move${moves!==1?'s':''}.`);
  return moves;
}

const canUseSaved = (game, player) => player.savedRoll != null && player.calledTotal == null && (!!owedRoll(game, player) || !useError(game, player));
// "You can take ALL of it as physical": only before any of it has been taken
const skullWorks  = (game, player) => {
  const pd = game.pendingDamage;
  return !!pd && pd.playerId === player.id && pd.type === 'mental' && pd.remaining === pd.amount && player.items.includes('omen_skull');
};
// Live dice for a roll by one explorer (the Idol can still change them)
function singleDice(game) {
  const per = game.pendingEventRoll, roller = game.players.find(p => p.id === per.playerId);
  const { dice, note } = roller ? eventDice(game, per, roller) : per;
  return { dice, note: note || '' };
}
function publicState(game) {
  return {
    phase: game.phase,
    activePlayerId: game.activePlayerId,
    turnNumber: game.turnNumber,
    movesRemaining: game.movesRemaining,
    turnMoves:      game.turnMoves ?? null,   // moves this turn began with
    pendingSequence:    game.pendingSequence,
    rollResult:         game.rollResult || null,
    vaultAttempted:     !!game.vaultAttempted,
    slideAttempted:     !!game.slideAttempted,
    links:              game.links || {},
    tokenUsed:          game.tokenUsed || [],
    freeAttempts:       game.freeAttempts || [],
    moveLocked:         !!(game.moveLocked || game.moveEnded),
    hauntDue:           !!game.hauntDue,
    startedStuck:       !!game.startedStuck,
    cardDefs:           heldCardDefs(game),
    pendingCard:        game.pendingCard,
    pendingDamage:      game.pendingDamage && { ...game.pendingDamage, only: damageOnly(game) },
    pendingBiteAttack:  game.pendingBiteAttack,
    pendingEventRoll:   game.pendingEventRoll
      ? { type: game.pendingEventRoll.type, playerId: game.pendingEventRoll.playerId,
          stat: game.pendingEventRoll.stat,
          ...singleDice(game), progress: game.pendingEventRoll.progress || '', pending: game.pendingEventRoll.pending,
          results: game.pendingEventRoll.results, cardName: game.pendingEventRoll.cardName,
          pendingNames: (game.pendingEventRoll.pending || []).map(id => {
            const q = game.players.find(x => x.id === id);
            return q ? { id, name: q.name, connected: q.connected } : null;
          }).filter(Boolean) }
      : null,
    pendingChoice:      game.pendingChoice
      ? { playerId: game.pendingChoice.playerId, prompt: game.pendingChoice.prompt,
          choices: game.pendingChoice.choices, tradeFrom: game.pendingChoice.action?.kind === 'trade' ? game.pendingChoice.action.from : null }
      : null,
    pendingItemDiscard: game.pendingItemDiscard
      ? { playerId: game.pendingItemDiscard.playerId, mode: game.pendingItemDiscard.mode || 'discard',
          itemIds: game.pendingItemDiscard.itemIds || null }
      : null,
    hauntTriggered: game.hauntTriggered,
    hauntScenario:  game.hauntScenario,
    hauntTitle:     game.hauntTitle || null,
    hiddenTraitor:  !!game.hiddenTraitor,
    monsters:       (game.monsters || []).map(({ id, kind, name, stats, position, stunned, items }) => ({ id, kind, name, stats, position, stunned, items: items || [] })),
    hauntTokens:    [...(game.hauntTokens || []), ...(game.companions || []).map(c => ({ id: c.id, icon: COMPANIONS[c.id], name: cardName(c.id), tileId: c.tileId }))],
    ending:         game.ending || null,
    monsterTurn:    monsterTurnView(game) || null,
    omenCount:      game.omenCount,
    board:          game.board,
    players: game.players.map(p => ({
      id: p.id, name: p.name, character: p.character, color: p.color,
      connected: p.connected, position: p.position, stats: p.stats,
      items: p.items, status: p.status, isHost: p.isHost,
      activeDebuffs: p.activeDebuffs || [],
      stuck: stuckKinds(p).map(kind => ({ kind, ...STUCK[kind], fails: p.stuckFails?.[kind] || 0 })),
      // Dice per trait in the room they're standing in, so the client never works this out itself
      traitDice: Object.fromEntries(Object.keys(p.stats).map(s => [s, traitDice(game, p, s)])),
      isTraitor: game.hauntTriggered && (!game.hiddenTraitor || p.status === 'dead') ? p.isTraitor : undefined,
      rollBonus:     p.rollBonus || 0,
      calledTotal:   p.calledTotal ?? null,
      calledName:    p.calledName || 'Angel Feather',
      savedRoll:     p.savedRoll ?? null,
      canUseSaved:   canUseSaved(game, p),
      skullWorks:    skullWorks(game, p),
      barrierSide:   p.barrierSide || null,
      pickUps:       pickUps(game, p),
      attacks:       attackOptions(game, p),
      hauntActions:  hauntActions(game, p),
      leaveCost:     leaveCost(game, p),
      canLeave:      p.id === game.activePlayerId && game.movesRemaining !== null && !leaveError(game, p),
      itemHandling:  Object.fromEntries(p.items.map(id => [id, itemHandling(game, p, id)])),
      extraDice:     p.extraDice || 0,
      owedRoll:      owedRoll(game, p),
      heldRoll:      p.heldRoll ? { title: p.heldRoll.title, need: p.heldRoll.need, rolls: p.heldRoll.rolls, bonus: p.heldRoll.bonus,
                       total: heldTotal(p.heldRoll), items: rerollItems(game, p) } : null,
      itemUse:       Object.fromEntries(p.items.map(id => [id, itemUse(game, p, id)]).filter(([, use]) => use)),
    })),
    log: game.log.slice(-30),
    tileStackRemaining: game.decks?.tiles?.length ?? 0,
  };
}

// While the Music Box is open, whoever starts their turn in its room, or enters it, must roll.
// Explorers move in many ways, so this compares rooms each time the state goes out rather than
// hooking into every one. `game.musicRoom` is the active explorer's room when last checked.
function checkMusicBox(game) {
  const p = game.players.find(q => q.id === game.activePlayerId);
  if (!inPlay(game) || game.movesRemaining === null || p?.status !== 'alive' || busy(game)) return;
  const room = tileAt(game, p.position)?.tileId;   // by name, since the Mystic Elevator moves with you in it
  if (!room) return;
  if (room === game.musicRoom) return;
  const starting = !game.musicRoom;
  game.musicRoom = room;
  if (!game.musicOpen) return;
  // Carrying it into a room isn't entering the Music Box's room, so the holder only rolls at the start
  const holder = game.players.find(q => q.status === 'alive' && q.items.includes('music_box'));
  const here   = holder ? (holder.id === p.id ? starting : sameTile(holder, p))
                        : (tileAt(game, p.position)?.droppedItems || []).includes('music_box');
  if (!here) return;
  game.pendingSequence = { type: 'music_box', step: 'roll', playerId: p.id };
  addLog(game, `The Music Box is playing. ${p.name} must make a Sanity roll.`);
  saveGame(game);
}
const inPlay = (game) => game.phase === 'exploration' || game.phase === 'haunt';
const busy = (game) => !!(game.pendingCard || game.pendingSequence || game.pendingDamage || game.pendingEventRoll ||
  game.pendingChoice || game.pendingItemDiscard || game.players.some(p => p.heldRoll && !p.heldRoll.kept));

function broadcastState(game) {
  settleDeaths(game);
  checkCompanions(game);
  if (inPlay(game)) scenario(game)?.check?.(game);
  checkBarrierSides(game);
  checkMusicBox(game);
 io.to(game.code).emit('game:state', publicState(game));
}

function lobbyStateFor(game) {
  return {
    code: game.code, phase: game.phase,
    players: game.players.map(p => ({id:p.id,name:p.name,character:p.character,color:p.color,connected:p.connected,isHost:p.isHost})),
    minPlayers: game.minPlayers, maxPlayers: game.maxPlayers,
    canStart: game.players.length >= game.minPlayers && game.players.every(p => p.character),
  };
}

function getPlayerByToken(token) {
  for (const game of Object.values(games)) {
    const p = game.players.find(p => p.token === token);
    if (p) return { game, player: p };
  }
  return null;
}

// ── Initial game state ─────────────────────────────────────────────────────
function buildInitialGameState(lobbyPlayers) {
  // Single shuffled draw pile of all non-starting tiles
  const drawPileIds = shuffle(TILE_DATA.drawPile.map(t => t.id));

  // Shuffle card decks
  const eventDeck = shuffle(CARD_DATA.events.map(c => c.id));
  const itemDeck  = shuffle(CARD_DATA.items.map(c => c.id));
  const omenDeck  = shuffle(CARD_DATA.omens.map(c => c.id));

  // Place starting tiles
  const board = { ground: {}, upper: {}, basement: {} };
  const startPositions = {
    entrance_hall:    { floor:'ground',   x:4, y:4 },
    foyer:            { floor:'ground',   x:4, y:3 },
    grand_staircase:  { floor:'ground',   x:4, y:2 },
    upper_landing:    { floor:'upper',    x:4, y:2 },
    basement_landing: { floor:'basement', x:7, y:4 },
  };
  for (const st of TILE_DATA.starting) {
    const pos = st.startPosition || startPositions[st.id];
    if (!pos) continue;
    board[pos.floor][`${pos.x},${pos.y}`] = {
      tileId: st.id, tileDef: st, rotation: 0,
      placedDoors: st.doors, x: pos.x, y: pos.y, floor: pos.floor,
      cardDrawn: false, droppedItems: [],
    };
  }

  const players = lobbyPlayers.map(p => {
    const charDef = CHARACTERS[p.character];
    const stats = {};
    for (const stat of ['speed','might','sanity','knowledge']) {
      const idx = charDef.startIdx[stat];
      stats[stat] = { index: idx, value: charDef.statTracks[stat][idx], track: charDef.statTracks[stat] };
    }
    return {
      id: p.id, socketId: p.socketId, token: p.token,
      name: p.name, character: p.character, color: p.color,
      isHost: p.isHost, connected: p.connected,
      position: { floor:'ground', x:4, y:4 },
      stats, items: [], status: 'alive', isTraitor: false,
    };
  });

  return {
    phase: 'exploration',
    activePlayerId: players[0].id,
    turnNumber: 1,
    movesRemaining: null,
    pendingCard:        null,
    pendingDamage:      null,
    pendingBiteAttack:  null,
    pendingEventRoll:   null,
    pendingChoice:      null,
    pendingItemDiscard: null,
    pendingSequence:    null,
    patioQueue:         [],
    damageQueue:        [],
    barrierAttempted:   false,
    exitRollDone:       null,
    elevatorUsed:       false,
    movedThisTurn:      false,
    vaultAttempted:     false,
    slideAttempted:     false,
    rotationChoice:     null,
    links:              {},
    tokenUsed:          [],
    rollSeq:            0,
    rollResult:         null,
    hauntTriggered: false,
    hauntScenario: null,
    omenCount: 0,
    lastOmenCard: null,
    board,
    players,
    monsters: [],
    secrets: {},
    decks: { tiles: drawPileIds, event: eventDeck, item: itemDeck, omen: omenDeck },
    log: [{ msg: 'The game has begun. Good luck — you\'ll need it.', ts: Date.now() }],
    lastActivity: Date.now(),
  };
}

// ── Persistence ─────────────────────────────────────────────────────────────
function ensureSaveDir() { if (!fs.existsSync(SAVE_DIR)) fs.mkdirSync(SAVE_DIR, {recursive:true}); }
function saveGame(game) {
  ensureSaveDir();
  try { fs.writeFileSync(path.join(SAVE_DIR,`${game.code}.json`), JSON.stringify(game,null,2)); }
  catch(e) { console.error(`[save] failed:`, e.message); }
}
function loadSavedGames() {
  ensureSaveDir();
  for (const file of fs.readdirSync(SAVE_DIR).filter(f => f.endsWith('.json'))) {
    try {
      const game = JSON.parse(fs.readFileSync(path.join(SAVE_DIR,file),'utf8'));
      game.players.forEach(p => { p.connected = false; });   // until they rejoin
      games[game.code] = game;
      console.log(`[save] restored ${game.code}`);
    } catch(e) { console.error(`[save] failed to load ${file}:`, e.message); }
  }
}
function deleteSave(code) {
  const file = path.join(SAVE_DIR,`${code}.json`);
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

// ── Idle cleanup ─────────────────────────────────────────────────────────────
setInterval(() => {
  const now = Date.now();
  for (const [code, game] of Object.entries(games)) {
    if (now - (game.lastActivity||0) > IDLE_TIMEOUT_MS) {
      console.log(`[cleanup] removing idle game ${code}`);
      io.to(code).emit('game:expired', { message: 'This game expired due to inactivity.' });
      deleteSave(code);
      delete games[code];
    }
  }
}, IDLE_CHECK_MS);

// ══════════════════════════════════════════════════════════════════════════
// EVENT EFFECT ENGINE
// ══════════════════════════════════════════════════════════════════════════

function playerToRight(game, player) {
  const alive = game.players.filter(p => p.status === 'alive');
  const idx   = alive.findIndex(p => p.id === player.id);
  return alive[(idx - 1 + alive.length) % alive.length];   // turns go left, so your right is the player before you
}

// Rooms you can walk to from here in one step: matching doors, stairs, secret links, and the
// one-way drops (Coal Chute, Gallery to Ballroom).
function roomsNextTo(game, tile) {
  const next = [];
  for (const dir of tile.placedDoors) {
    const nb = neighbourCoord(tile.x, tile.y, dir);
    const t  = game.board[tile.floor]?.[`${nb.x},${nb.y}`];
    if (t?.placedDoors.includes(opposite(dir))) next.push(t.tileId === 'coal_chute' ? findTileObj(game, 'basement_landing') : t);
  }
  const PAIRS = [['grand_staircase', 'upper_landing'], ['foyer', 'basement_stairs'], ...Object.values(game.links || {})];
  for (const pair of PAIRS) {
    if (pair.includes(tile.tileId)) next.push(findTileObj(game, pair.find(id => id !== tile.tileId)));
  }
  if (tile.tileId === 'gallery') next.push(findTileObj(game, 'ballroom'));
  return next.filter(Boolean);
}
// The explorer the fewest steps away on foot. Ties go to whoever's turn comes next after yours.
function nearestPlayer(game, player) {
  const alive  = game.players.filter(p => p.status === 'alive');
  const me     = alive.findIndex(p => p.id === player.id);
  const others = [...alive.slice(me + 1), ...alive.slice(0, me)];
  const seen   = new Set();
  let ring = [tileAt(game, player.position)].filter(Boolean);
  while (ring.length) {
    ring.forEach(t => seen.add(t));
    const found = others.find(p => ring.includes(tileAt(game, p.position)));
    if (found) return found;
    ring = [...new Set(ring.flatMap(t => roomsNextTo(game, t)))].filter(t => !seen.has(t));
  }
  return others[0] || null;   // nobody can be reached on foot
}

// ── Using items ──────────────────────────────────────────────────────────────
// `itemUse` decides whether an item can be used right now, and on whom. The client shows exactly
// what it returns, and `game:useItem` checks it again.
const startIndex = (p, stat) => CHARACTERS[p.character].startIdx[stat];
const belowStart = (p, stat) => Math.max(0, startIndex(p, stat) - p.stats[stat].index);
const sameTile   = (a, b) => a.position.floor === b.position.floor && a.position.x === b.position.x && a.position.y === b.position.y;
// Explorers on opposite sides of a barrier can't do anything with each other (rulebook p.7)
const sameRoom   = (a, b) => sameTile(a, b) && !(a.barrierSide && b.barrierSide && a.barrierSide !== b.barrierSide);
const PHYSICAL   = ['speed', 'might'];

const HEAL_ITEMS = {
  salts:         { stats: ['knowledge'], none: "Nobody in this room has Knowledge below its starting value." },
  healing_salve: { stats: PHYSICAL, none: "Nobody in this room has Might or Speed below its starting value." },
  medical_kit:   { stats: PHYSICAL, none: "Nobody in this room has Might or Speed below its starting value.", oncePerTurn: true },
};
// Why this explorer can't use an item at the moment, or null if they can
function useError(game, player) {
  if (!inPlay(game))                     return 'The game is not being played.';
  if (player.id !== game.activePlayerId) return 'You can use this on your turn.';
  if (game.movesRemaining === null)      return 'Start your turn first.';
  if (busy(game))                        return 'Finish the current step first.';
  return null;
}
// One action per item each turn: use, trade, drop, pick up or steal (rulebook p.11)
const actItem  = (game, itemId, did) => { (game.itemActs = game.itemActs || {})[itemId] = did; };
const actError = (game, itemId) => game.itemActs?.[itemId] ? `You already ${game.itemActs[itemId]} this item this turn.` : null;
// null for an item without a use of its own; otherwise { label, error }, { label, targets } or { label, numbers }
function itemUse(game, player, itemId) {
  const use = baseItemUse(game, player, itemId), error = use && actError(game, itemId);
  return error ? { label: use.label, error } : use;
}
function baseItemUse(game, player, itemId) {
  // Used before a roll: on the prompt, or beforehand on your own turn
  const owed = owedRoll(game, player), used = game.itemsUsed?.includes(itemId);
  if (itemId === 'adrenaline') {
    const label = 'Use: +4 to your next trait roll';
    if (player.rollBonus) return { label, error: 'Your next trait roll already gets +4.' };
    return { label, error: owed?.stat ? null : useError(game, player) };
  }
  if (itemId === 'idol') {
    const label = 'Rub it: 2 more dice on your next roll, but lose 1 Sanity';
    if (player.extraDice) return { label, error: 'Your next trait, combat or event roll already gets 2 more dice.' };
    if (used)             return { label, error: 'Already used this turn.' };
    if (owed?.idol && owed.dice >= MAX_DICE) return { label, error: `You already roll the most dice allowed (${MAX_DICE}).` };
    return { label, error: owed?.idol ? null : useError(game, player) };
  }
  if (itemId === 'angel_feather') {
    const label = 'Choose the total of your next roll';
    if (player.calledTotal != null) return { label, error: `Your next roll will be ${player.calledTotal}.` };
    return { label, error: owed ? null : useError(game, player), numbers: [0, 1, 2, 3, 4, 5, 6, 7, 8] };
  }
  if (itemId === 'rabbits_foot') return { label: '', error: used ? 'Already used this turn.' : 'On your turn, you can use this right after you roll.' };
  if (itemId === 'lucky_stone')  return { label: '', error: 'You can use this right after you roll.' };
  if (itemId === 'music_box')    return { label: game.musicOpen ? 'Close the Music Box' : 'Open the Music Box',
    error: useError(game, player) || stuckError(player) || (used ? 'Already used this turn.' : null) };
  if (itemId === 'dynamite') {
    const label = 'Throw the Dynamite', error = attackError(game, player), here = tileAt(game, player.position);
    if (error) return { label, error };
    const targets = here.placedDoors.filter(dir => !player.barrierSide || dir === player.barrierSide).map(dir => throughDoor(game, here, dir)).filter(Boolean)
      .map(t => ({ t, names: [...inRoom(game, t), ...blastable(game, t)].map(p => p.name) })).filter(({ names }) => names.length)
      .map(({ t, names }) => ({ id: t.tileId, label: `Throw it into the ${t.tileDef.name}`, detail: `Hits ${names.join(', ')}. This is your attack this turn.` }));
    return { label, error: targets.length ? null : 'Nobody is in a room through one of your doors.', targets };
  }
  const yours = useError(game, player) || stuckError(player), oncePer = yours || (used ? 'Already used this turn.' : null);
  if (itemId === 'dark_dice') return { label: 'Roll the Dark Dice (3 dice)', error: oncePer };
  if (itemId === 'omen_mask') return { label: `${player.maskOn ? 'Take off' : 'Put on'} the Mask (Sanity 4+)`, error: oncePer };
  if (itemId === 'omen_spirit_board') return { label: 'Look at the top room tile',
    error: oncePer || (game.movedThisTurn ? 'You can only use this before you move.' : !game.decks.tiles.length ? 'There are no room tiles left.' : null) };
  if (itemId === 'gloves') {
    if (yours) return { label: 'Take an item', error: yours };
    const targets = game.players.filter(p => p.id !== player.id && p.status === 'alive' && sameRoom(p, player)).flatMap(p =>
      p.items.filter(canSteal).map(id => ({ id: `${p.id}:${id}`, label: `Take ${p.name}'s ${cardName(id)}`, detail: 'Uses up the gloves' })));
    return { label: 'Take an item', error: targets.length ? null : 'Nobody in this room has an item you can take.', targets };
  }
  if (itemId === 'omen_dog') {
    if (oncePer) return { label: 'Send the Dog', error: oncePer };
    const rooms = dogRooms(game, player);
    if (!rooms.length) return { label: 'Send the Dog', error: "The Dog can't get to another room from here." };
    const targets = [
      ...rooms.flatMap(({ tile, steps }) => (tile.droppedItems || []).filter(id => !actError(game, id))
        .map(id => ({ id: `take:${id}`, label: `Fetch the ${cardName(id)}`, detail: `${tile.tileDef.name}, ${steps} room${steps > 1 ? 's' : ''} away` }))),
      ...player.items.filter(id => !handError(game, id)).map(id => ({ id: `leave:${id}`, label: `Carry the ${cardName(id)} to a room`, detail: 'You choose the room next' })),
    ];
    return { label: 'Send the Dog', error: targets.length ? null : 'There is nothing for the Dog to fetch or carry.', targets };
  }
  const heal = HEAL_ITEMS[itemId];
  if (!heal && itemId !== 'puzzle_box') return null;
  const once  = !heal || heal.oncePerTurn;
  const label = itemId === 'puzzle_box' ? 'Try to open it (Knowledge 6+)' : itemId === 'medical_kit' ? 'Roll Knowledge to heal' : 'Use on';
  const error = useError(game, player) || stuckError(player) ||
    (once && used ? 'Already used this turn.' : null);
  if (error || !heal) return { label, error };
  const targets = game.players
    .filter(p => p.status === 'alive' && sameRoom(p, player) && heal.stats.some(s => belowStart(p, s)))
    .map(p => ({ id: p.id, detail: heal.stats.filter(s => belowStart(p, s))
      .map(s => `${capWord(s)} ${belowStart(p, s)} step${belowStart(p, s) > 1 ? 's' : ''}`).join(', ') + ' below start' }));
  return targets.length ? { label, error: null, targets } : { label, error: heal.none };
}
const inRoom = (game, tile) => game.players.filter(p => p.status === 'alive' && tileAt(game, p.position) === tile);
const blastable = (game, tile) => (game.monsters || []).filter(m => m.stats.might && m.stats.speed && !m.immune?.includes('speed') && tileAt(game, m.position) === tile);
const canSteal = (id) => id !== 'armor' && (canDrop(id) || id === 'blood_dagger');
// Why this item can't be handed over or put down now, whoever does it
const handError = (game, itemId) => !canDrop(itemId) ? "This card can't be dropped or traded."
  : actError(game, itemId) || (game.itemsUsed?.includes(itemId) ? 'You already used this item this turn.' : null);
// What this explorer can do with a card besides using it. Dropping and picking up are one action
// each per turn, so all of it has to happen in one room.
function itemHandling(game, player, itemId) {
  const error = useError(game, player) || stuckError(player) || handError(game, itemId);
  const canGive = !handError(game, itemId);   // someone else can ask for it in a trade
  if (error) return { drop: false, trade: [], canGive, error };
  const room = tileAt(game, player.position)?.tileId;
  return {
    drop: !game.dropRoom || game.dropRoom === room,
    trade: game.traded ? [] : game.players.filter(p => p.id !== player.id && p.status === 'alive' && p.connected && sameRoom(p, player)).map(p => p.id),
    canGive, error: null,
  };
}
// Items on the floor this explorer can pick up now
function pickUps(game, player) {
  const tile = tileAt(game, player.position);
  if (useError(game, player) || stuckError(player) || (game.pickRoom && game.pickRoom !== tile?.tileId)) return [];
  return (tile?.droppedItems || []).filter(id => !actError(game, id));
}
// Rooms the Dog can reach: up to 6 away by doors and stairs, never through a room that needs a roll
function dogRooms(game, player) {
  const barred = (t) => BARRIER_ROLLS[t.tileId] || EXIT_ROLLS[t.tileId] || ['coal_chute', 'mystic_elevator'].includes(t.tileId);
  const start = tileAt(game, player.position), found = [], seen = new Set([start]);
  if (!start || barred(start)) return found;
  const pairs = [['grand_staircase', 'upper_landing'], ['foyer', 'basement_stairs'], game.links?.secret_stairs || []];
  let ring = [start];
  for (let steps = 1; steps <= 6 && ring.length; steps++) {
    ring = [...new Set(ring.flatMap(t => [
      ...t.placedDoors.map(dir => {
        const nb = neighbourCoord(t.x, t.y, dir), next = game.board[t.floor][`${nb.x},${nb.y}`];
        return next?.placedDoors.includes(opposite(dir)) ? next : null;
      }),
      ...pairs.filter(p => p.includes(t.tileId)).map(p => findTileObj(game, p.find(id => id !== t.tileId))),
    ]))].filter(t => t && !seen.has(t) && !barred(t));
    ring.forEach(t => { seen.add(t); found.push({ tile: t, steps }); });
  }
  return found;
}
// Rooms that share a side with this one; doors don't matter (rulebook glossary, "adjacent")
function adjacentRooms(game, tile) {
  return ['north', 'east', 'south', 'west'].map(d => neighbourCoord(tile.x, tile.y, d))
    .map(nb => game.board[tile.floor][`${nb.x},${nb.y}`]).filter(Boolean);
}
// An effect puts an explorer in a room. Landing in a barrier room asks for a side (checkBarrierSides).
function moveByEffect(game, player, tile) {
  const slide = tile.tileId === 'coal_chute' ? findTileObj(game, 'basement_landing') : null;
  const to = slide || tile;
  player.position = { floor: to.floor, x: to.x, y: to.y };
  player.barrierSide = null;
  addLog(game, `${player.name} moves to the ${tile.tileDef.name}${slide ? ' and slides down to the Basement Landing' : ''}.`);
  if (player.id !== game.activePlayerId) return;
  game.movedThisTurn = true;
  game.exitRollDone  = null;
  if (to.tileId === 'mystic_elevator' && !game.elevatorUsed) {
    game.elevatorUsed = true;
    game.pendingSequence = { type: 'elevator', step: 'roll', playerId: player.id, tileKey: `${to.x},${to.y}`, fromFloor: to.floor, endTurnAfter: false };
  }
}

// ── Choices that don't end the turn by themselves ────────────────────────────
// `pendingChoice.action` = { kind, ...what the answer needs }. Answers come in through game:eventChoice.
function askChoice(game, player, prompt, choices, action) {
  game.pendingChoice = { playerId: player.id, prompt, choices, action, cardName: '' };
}
const CHOICE_ACTIONS = {
  trait: (game, player, a, stat) => raiseTrait(game, player, stat, 1),
  side: (game, player, a, side) => {
    player.barrierSide = side;
    addLog(game, `${player.name} is on the ${side} side of the ${tileAt(game, player.position).tileDef.name}.`);
  },
  haunt: (game, player, a, choice) => scenario(game).chosen(game, player, a, choice),
  omen_search: (game, player, a, id) => triggerRoomCard(game, player, findTileObj(game, a.tileId), id),
  monster_side: (game, player, a, side) => {
    const m = game.monsters.find(q => q.id === a.monsterId);
    m.barrierSide = side;
    addLog(game, `${m.name} is on the ${side} side of the ${tileAt(game, m.position).tileDef.name}.`);
    endMonsterTurn(game);
  },
  join: (game, player, a, id) => {
    const q = game.players.find(p => p.id === id);
    moveByEffect(game, player, tileAt(game, q.position));
    if (sameTile(player, q)) player.barrierSide = q.barrierSide || null;   // "the location of" that explorer
  },
  step: (game, player, a, tileId) => moveByEffect(game, player, findTileObj(game, tileId)),
  push: (game, player, a, choice) => {
    const [id, tileId] = choice.split(':');
    moveByEffect(game, game.players.find(p => p.id === id), findTileObj(game, tileId));
  },
  dog_leave: (game, player, a, tileId) => {
    if (tileId === 'cancel') return;
    const tile = findTileObj(game, tileId);
    (game.itemsUsed = game.itemsUsed || []).push('omen_dog');
    actItem(game, a.itemId, 'dropped');
    (tile.droppedItems = tile.droppedItems || []).push(a.itemId);
    addLog(game, `${player.name}'s Dog leaves the ${cardName(a.itemId)} in the ${tile.tileDef.name}.`);
    loseItem(game, player, a.itemId);
  },
  trade: (game, player, a, answer) => {
    const from = game.players.find(p => p.id === a.from);
    if (answer !== 'yes') return addLog(game, `${player.name} turns down the trade.`);
    game.traded = true;
    addLog(game, `${from.name} gives ${player.name} the ${cardName(a.itemId)}${a.wantId ? ` for the ${cardName(a.wantId)}` : ''}.`);
    for (const id of [a.itemId, a.wantId]) if (id) actItem(game, id, 'traded');
    loseItem(game, from, a.itemId);
    if (a.wantId) loseItem(game, player, a.wantId);
    gainItem(game, player, a.itemId);
    if (a.wantId) gainItem(game, from, a.wantId);
  },
  stack: (game, player, a, stack) => {
    game.pendingSequence = { type: 'peek', step: 'order', playerId: player.id, stack };
    addLog(game, `${player.name} looks at the top of the ${STACK_NAMES[stack]} stack.`);
  },
};
const STACK_NAMES = { tiles: 'room', event: 'event', item: 'item', omen: 'omen' };
// What the player looking at a stack sees. Only ever sent to them, never in the public state.
function describeTop(stack, id) {
  if (stack !== 'tiles') { const c = CARD_DATA[`${stack}s`].find(x => x.id === id); return { id, name: c.name, text: c.rules }; }
  const t = findTileDef(id);
  return { id, name: t.name, text: [`Floors: ${t.floors.join(', ')}.`, t.cardType && `Symbol: ${t.cardType}.`, t.rulesText].filter(Boolean).join(' ') };
}
// Whoever is in a barrier room without a side (a card or tile put them there) chooses one. Checked on
// every broadcast, like the Music Box, so no way of landing there can be missed.
const sidesOf = (game, tile) => tile.placedDoors.map(dir => {
  const nb = neighbourCoord(tile.x, tile.y, dir), next = game.board[tile.floor][`${nb.x},${nb.y}`];
  return { id: dir, label: `${capWord(dir)} side${next ? `, next to the ${next.tileDef.name}` : ''}` };
});
function checkBarrierSides(game) {
  if (!inPlay(game) || busy(game)) return;
  const p = game.players.find(q => q.status === 'alive' && !q.barrierSide && BARRIER_ROLLS[tileAt(game, q.position)?.tileId]);
  if (!p) return;
  const tile = tileAt(game, p.position);
  askChoice(game, p, `You land in the ${tile.tileDef.name}. Which side of the barrier are you on?`, sidesOf(game, tile), { kind: 'side' });
  saveGame(game);
}

// The Dark Dice, by total. Returns what happened, for the roll pop-up.
function darkDice(game, player, total) {
  const others = game.players.filter(p => p.id !== player.id && p.status === 'alive');
  const here   = tileAt(game, player.position);
  if (total >= 6) {
    const far = others.filter(p => !sameTile(p, player) && !(p.isTraitor && !game.hiddenTraitor));
    if (!far.length) return 'Everyone is already here.';
    askChoice(game, player, 'Dark Dice: move to which explorer?', far.map(p => ({ id: p.id, label: `${p.name}, ${tileAt(game, p.position)?.tileDef.name}` })), { kind: 'join' });
    return 'Move to another explorer.';
  }
  const rooms = here ? adjacentRooms(game, here) : [];
  if (total === 5) {
    const near = others.filter(p => sameRoom(p, player));
    if (!near.length || !rooms.length) return 'There is nobody here to move, or nowhere to move them.';
    askChoice(game, player, 'Dark Dice: move which explorer, and where?', near.flatMap(p => rooms.map(t => ({ id: `${p.id}:${t.tileId}`, label: `${p.name} to the ${t.tileDef.name}` }))), { kind: 'push' });
    return 'Move someone here into an adjacent room.';
  }
  if (total === 3) {
    if (!rooms.length) return 'There is no adjacent room.';
    askChoice(game, player, 'Dark Dice: move to which adjacent room?', rooms.map(t => ({ id: t.tileId, label: t.tileDef.name })), { kind: 'step' });
    return 'Move into an adjacent room.';
  }
  if (total === 4 || total === 2) {
    const kind = total === 4 ? 'physical' : 'mental', stats = total === 4 ? PHYSICAL : ['sanity', 'knowledge'];
    askChoice(game, player, `Dark Dice: gain 1 in which ${kind} trait?`, stats.map(s => ({ id: s, label: `${capWord(s)} (now ${player.stats[s].value})` })), { kind: 'trait' });
    return `Gain 1 in a ${kind} trait.`;
  }
  if (total === 1) {
    applyStatEffect(game, player, { type: 'draw_event' });
    return 'Draw an event card.';
  }
  for (const s of Object.keys(player.stats)) if (player.stats[s].index > 1) adjustStat(player, s, 1 - player.stats[s].index, game.hauntTriggered);
  useUp(game, player, 'dark_dice');
  addLog(game, `All of ${player.name}'s traits drop to their lowest value, and the Dark Dice are gone.`);
  return 'All traits drop to their lowest value. The Dark Dice are gone.';
}

// ── Haunt scenarios ──────────────────────────────────────────────────────────
// Each haunt that is built has a file in server/haunts/ with its setup, both sides' instructions, actions and
// win checks. Everything it remembers goes in `game`, so it is saved. `scenario(game)` is undefined for the rest.
const inDeck = (game, id) => game.decks.omen.includes(id);
// (Nor for a game saved in that haunt before its file existed: `scenarioOn` is set with its setup.)
const scenario = (game) => game.scenarioOn ? SCENARIOS[game.hauntScenario] : undefined;
const hauntActions = (game, player) => player.status !== 'alive' || useError(game, player) || stuckError(player) ? [] : scenario(game)?.actions?.(game, player) || [];
function endGame(game, side, text) {
  game.phase  = 'over';
  game.ending = { side, title: side === 'heroes' ? 'The heroes win!' : 'The traitor wins!', text };
  for (const key of ['activePlayerId', 'movesRemaining', 'monsterTurn', 'pendingCard', 'pendingDamage', 'pendingSequence', 'pendingEventRoll', 'pendingChoice', 'pendingItemDiscard', 'pendingBiteAttack']) game[key] = null;
  game.damageQueue = []; game.promptQueue = [];
  game.players.forEach(p => { p.heldRoll = null; });
  addLog(game, `🏁 ${game.ending.title} ${text}`);
  saveGame(game);
}

// Companions without anyone: whoever enters their room next takes them along. `near` are those who were
// already there when the companion was left behind.
const COMPANIONS = { omen_girl: '👧', omen_dog: '🐕', omen_madman: '🧔' };
function placeCompanion(game, id, tile) {
  (game.companions = game.companions || []).push({ id, tileId: tile.tileId, near: game.players.filter(p => tileAt(game, p.position) === tile).map(p => p.id) });
}
function checkCompanions(game) {
  if (!inPlay(game)) return;
  for (const c of [...(game.companions || [])]) {
    const here  = (who) => tileAt(game, who.position)?.tileId === c.tileId;
    const taker = game.players.find(p => p.status === 'alive' && here(p) && !c.near.includes(p.id))
      || (game.monsterTurn && awake(game).find(m => m.custody?.includes(c.id) && here(m)));
    c.near = c.near.filter(id => here(game.players.find(p => p.id === id)));
    if (!taker) continue;
    game.companions.splice(game.companions.indexOf(c), 1);
    gainItem(game, taker, c.id);
    addLog(game, `${taker.name} finds the ${cardName(c.id)} and takes them along.`);
    saveGame(game);
  }
}

// ── Monsters ─────────────────────────────────────────────────────────────────
// { id, kind, name, isMonster, stats: { speed, might, … } (only the traits it has), attack: the trait it
// attacks with, position, stunned }. A haunt puts them in with addMonster. They have their own turn after
// the traitor's seat, even if the traitor is dead. The server makes their rolls: no explorer's items count.
// Optional, when a haunt says so: items (it can carry them), custody (companions it can take), immune (traits
// it can't be attacked with), damageOrder, mustAttack, passageOn (a movement roll this low: go to any room).
function addMonster(game, { kind, name, stats, position, attack = 'might', ...more }) {
  game.monsters = game.monsters || [];
  const monster = { id: `m${game.monsters.length + 1}`, kind, name, isMonster: true, stats, attack, position: { ...position }, stunned: false, ...more };
  game.monsters.push(monster);
  return monster;
}
const awake   = (game) => (game.monsters || []).filter(m => !m.stunned);
const fighter = (game, id) => game.players.find(p => p.id === id) || (game.monsters || []).find(m => m.id === id);
function monsterRoll(monster, stat) {
  const dice = Math.min(MAX_DICE, monster.stats[stat]), { rolls, total } = rollDice(dice);
  return { rolls, total, called: null, label: `${capWord(stat)} (${diceText(dice)})` };
}
function stun(game, monster) {
  monster.stunned = true;   // it wakes at the end of its next turn
  const drops = (monster.items || []).filter(id => !COMPANIONS[id]), tile = tileAt(game, monster.position);
  if (drops.length) {
    monster.items = monster.items.filter(id => COMPANIONS[id]);
    tile.droppedItems = [...(tile.droppedItems || []), ...drops];
  }
  return `${monster.name} is stunned and misses its next turn.${drops.length ? ` It drops: ${drops.map(cardName).join(', ')}.` : ''}`;
}
// Who moves the monsters: the traitor, or the haunt revealer if nobody is openly the traitor
const monsterController = (game) => (!game.hiddenTraitor && game.players.find(p => p.isTraitor)) || game.players.find(p => p.id === game.hauntRevealerId);

// Leaving a room takes 1 extra move for each opponent in it (stunned monsters don't count), but the first
// room of a turn can always be left (rulebook p.17).
function leaveCost(game, who) {
  if (!game.hauntTriggered) return 1;
  return 1 + [...game.players.filter(p => p.status === 'alive'), ...awake(game)].filter(o => areOpponents(game, who, o) && sameRoom(who, o)).length;
}
const canPay = (left, cost, moved) => left >= cost || (left > 0 && !moved);
function leaveError(game, player) {
  const cost = leaveCost(game, player);
  return game.exitRollDone?.playerId === player.id || canPay(game.movesRemaining, cost, game.movedThisTurn) ? null
    : game.movesRemaining <= 0 ? 'No moves remaining.' : `Opponents are in your way: you need ${cost} moves to leave this room.`;
}
// Call before changing the explorer's position
function payToLeave(game, player) {
  game.movesRemaining = Math.max(0, game.movesRemaining - leaveCost(game, player));
  game.movedThisTurn  = true;
}

// Rooms a monster can step into. It never explores, ignores barriers and rolls, and can climb back up
// the Coal Chute, the Collapsed Room and the Gallery.
function monsterSteps(game, monster) {
  const tile = tileAt(game, monster.position);
  const pairs = [['grand_staircase', 'upper_landing'], ['foyer', 'basement_stairs'], ['gallery', 'ballroom'],
    ['coal_chute', 'basement_landing'], ['collapsed_room', game.belowCollapsed], ...Object.values(game.links || {})];
  const rooms = ['north', 'east', 'south', 'west'].map(dir => throughDoor(game, tile, dir));
  for (const pair of pairs) if (pair.includes(tile.tileId)) rooms.push(findTileObj(game, pair.find(id => id !== tile.tileId)));
  // The first to go down through the Collapsed Room picks where it comes out
  if (tile.tileId === 'collapsed_room' && !game.belowCollapsed) rooms.push(...Object.values(game.board.basement));
  return [...new Set(rooms.filter(Boolean))];
}
const monsterPassages = (game, m) => m.passageOn === undefined || game.monsterTurn.rolls[m.id] > m.passageOn || game.monsterTurn.moved.includes(m.id) ? []
  : ALL_FLOORS.flatMap(f => Object.values(game.board[f])).filter(t => t !== tileAt(game, m.position) && !monsterSteps(game, m).includes(t));
const monsterPickUps = (game, m) => m.items && !m.stunned ? (tileAt(game, m.position).droppedItems || []).filter(id => !actError(game, id)) : [];
// Why the monsters' turn can't end yet
function monsterMust(game) {
  const m = awake(game).find(q => q.mustAttack && q.id in game.monsterTurn.moves && !game.monsterTurn.attacked.includes(q.id) && monsterTargets(game, q).length);
  return m ? `${m.name} must attack an explorer in its room first.` : null;
}
const monsterTargets = (game, monster) => game.players.filter(p => p.status === 'alive' && p.stats[monster.attack] && areOpponents(game, monster, p) && sameRoom(monster, p));
function startMonsterTurn(game) {
  const ready = awake(game), moves = {}, rolled = {};
  const entries = [...new Set(ready.map(m => m.kind))].map(kind => {   // one roll for each kind
    const group = ready.filter(m => m.kind === kind), { rolls, total, label } = monsterRoll(group[0], 'speed');
    const n = Math.max(1, total);
    group.forEach(m => { moves[m.id] = n; rolled[m.id] = total; m.barrierSide = null; });
    addLog(game, `${kind}: ${total} (${rolls.join(', ')}) for movement.`);
    return { playerId: null, name: kind, label, rolls, total, outcome: `${group.length > 1 ? 'Each can' : 'Can'} move ${n} room${n === 1 ? '' : 's'}.` };
  });
  recordRoll(game, "The monsters' turn", entries, true);
  game.monsterTurn = { controllerId: monsterController(game).id, moves, rolls: rolled, moved: [], attacked: [], done: [], activeId: null,
    asleep: game.monsters.filter(m => m.stunned).map(m => m.id) };
  addLog(game, `It is the monsters' turn. ${monsterController(game).name} moves them.`);
}
function wake(game, ids) {
  for (const m of game.monsters) if (ids.includes(m.id) && m.stunned) {
    m.stunned = false;
    addLog(game, `${m.name} is no longer stunned.`);
  }
}
// What the controller can do with this monster, or why nothing
function monsterError(game, monster) {
  const mt = game.monsterTurn;
  if (!mt)                          return "It isn't the monsters' turn.";
  if (!monster)                     return 'There is no such monster.';
  if (busy(game))                   return 'Finish the current step first.';
  if (monster.stunned || !(monster.id in mt.moves)) return `${monster.name} is stunned.`;
  if (mt.done.includes(monster.id)) return `${monster.name} has already taken its turn.`;
  return null;
}
function monsterTurnView(game) {
  const mt = game.monsterTurn;
  return mt && { controllerId: mt.controllerId, must: monsterMust(game), activeId: mt.activeId, monsters: game.monsters.filter(m => m.id in mt.moves).map(m => {
    const error = monsterError(game, m), cost = leaveCost(game, m);
    const room = (t) => ({ id: t.tileId, name: t.tileDef.name, floor: t.floor });
    return { id: m.id, name: m.name, left: mt.moves[m.id], cost, done: m.stunned || mt.done.includes(m.id),
      steps:   error || !canPay(mt.moves[m.id], cost, mt.moved.includes(m.id)) ? [] : monsterSteps(game, m).map(room),
      passages: error ? [] : monsterPassages(game, m).map(room),
      pickUps: error ? [] : monsterPickUps(game, m),
      targets: error || mt.attacked.includes(m.id) ? [] : monsterTargets(game, m).map(p => ({ id: p.id, name: p.name, detail: `${capWord(m.attack)}, ${diceText(Math.min(MAX_DICE, m.stats[m.attack]))}` })) };
  }) };
}
// Each monster finishes before the next one starts
function useMonster(game, monster) {
  const mt = game.monsterTurn;
  if (mt.activeId && mt.activeId !== monster.id) mt.done.push(mt.activeId);
  mt.activeId = monster.id;
}

// ── Combat ───────────────────────────────────────────────────────────────────
// Ways to attack besides bare hands. The dice are added to the trait, up to MAX_DICE.
const WEAPONS = {
  axe:                { stat: 'might',  add: 1 },
  omen_spear:         { stat: 'might',  add: 2 },
  sacrificial_dagger: { stat: 'might',  add: 3, cost: 'Knowledge roll first' },
  blood_dagger:       { stat: 'might',  add: 3, cost: 'costs 1 Speed' },
  revolver:           { stat: 'speed',  add: 1, distance: true },
  omen_ring:          { stat: 'sanity', add: 0, cost: 'mental damage' },
};
const FREE_FOR_ALL = [31, 50];   // haunts without a traitor where heroes may attack each other
function areOpponents(game, a, b) {
  if (!game.hauntTriggered || a.id === b.id) return false;
  // Monsters are on the traitor's side. With a hidden traitor they count as everyone's opponents, or
  // whoever isn't slowed down would be given away.
  if (a.isMonster || b.isMonster) return !(a.isMonster && b.isMonster) && (game.hiddenTraitor || !(a.isMonster ? b : a).isTraitor);
  return game.hiddenTraitor || FREE_FOR_ALL.includes(game.hauntScenario) || !!a.isTraitor !== !!b.isTraitor;
}
// The room through a door of this one, if the doors line up
function throughDoor(game, tile, dir) {
  const nb = neighbourCoord(tile.x, tile.y, dir), next = game.board[tile.floor][`${nb.x},${nb.y}`];
  return tile.placedDoors.includes(dir) && next?.placedDoors.includes(opposite(dir)) ? next : null;
}
// Rooms in line of sight: straight through doors. Smoke blocks it.
function roomsInSight(game, tile) {
  const seen = [];
  if (!tile || tile.tokens?.includes('smoke')) return seen;
  for (const dir of ['north', 'east', 'south', 'west'])
    for (let t = throughDoor(game, tile, dir); t && !t.tokens?.includes('smoke'); t = throughDoor(game, t, dir)) seen.push(t);
  return seen;
}
const attackError = (game, player) => !game.hauntTriggered ? "You can't attack before the haunt starts."
  : useError(game, player) || stuckError(player) || (game.attacked ? 'You already attacked this turn.' : null);
// Every attack this explorer can make now: [{ targetId, weapon (null for bare hands), label, detail }]
function attackOptions(game, player) {
  if (attackError(game, player)) return [];
  const ways  = [[null, { stat: 'might', add: 0 }], ...Object.entries(WEAPONS).filter(([id]) =>
    player.items.includes(id) && !actError(game, id) && !game.itemsUsed?.includes(id))];
  const sight = roomsInSight(game, tileAt(game, player.position));
  const foes  = [...game.players.filter(p => p.status === 'alive'), ...(game.monsters || [])].filter(f => areOpponents(game, player, f));
  return foes.flatMap(foe => {
    const near = sameRoom(player, foe), far = !near && sight.includes(tileAt(game, foe.position));
    // A stunned monster can only be attacked to do more than stun it
    const extra = near ? Object.entries(scenario(game)?.attackWays?.(game, player, foe) || {}) : [];
    return [...(foe.stunned ? [] : ways), ...extra].filter(([, w]) => (near || (far && w.distance)) && foe.stats[w.stat] && !foe.immune?.includes(w.stat)).map(([weapon, w]) => {
      const { dice, note } = combatDice(player, w.stat, weaponMods(weapon));
      return { targetId: foe.id, weapon, label: w.label || (weapon ? cardName(weapon) : 'Bare hands'),
        detail: [`${capWord(w.stat)}, ${diceText(dice, note)}`, w.cost, far && `from here, in the ${tileAt(game, foe.position).tileDef.name}`].filter(Boolean).join('; ') };
    });
  });
}
const weaponMods = (weapon) => WEAPONS[weapon]?.add ? [{ label: cardName(weapon), amount: WEAPONS[weapon].add }] : [];

// Both have rolled. Winning by 2 or more physical damage in the same room lets the attacker steal instead.
function compareAttack(game, seq) {
  const atk = fighter(game, seq.attackerId), def = fighter(game, seq.defenderId);
  const lead = seq.attackRoll.total - seq.defendRoll.total;
  const hurt = lead - (def.items?.includes('armor') ? 1 : 0);
  // The handbook lets a monster take something for winning by 2, whatever the damage would be
  const wins = seq.damageType === 'physical' && !seq.distance && (atk.isMonster ? lead : hurt) >= 2;
  const loot = wins && atk.items ? (def.items || []).filter(id => canSteal(id) || atk.custody?.includes(id)) : [];
  if (!loot.length) return finishAttack(game, seq);
  seq.step     = 'steal';
  seq.playerId = atk.isMonster ? game.monsterTurn.controllerId : atk.id;
  seq.options  = [{ id: 'damage', label: def.isMonster ? `Stun ${def.name}` : `Deal ${hurt} damage` }, ...loot.map(id => ({ id, label: `${COMPANIONS[id] ? 'Take' : 'Steal'} the ${cardName(id)}` }))];
}
function finishAttack(game, seq, stolen = null) {
  const atk = fighter(game, seq.attackerId), def = fighter(game, seq.defenderId);
  const lead = seq.attackRoll.total - seq.defendRoll.total;
  game.pendingSequence = null;
  const hit = (who, amount) => {
    if (who.isMonster) return seq.spell ? scenario(game).spellWon(game, atk) : stun(game, who);
    if (who === atk && def.stunned) return `${atk.name} isn't hurt, because ${def.name} is stunned.`;
    const dmg = dealDamage(game, who, seq.damageType, amount, who === def && atk.damageOrder ? { order: atk.damageOrder } : {});
    return `${who.name} ${dmg ? `takes ${dmg} ${seq.damageType} damage` : 'takes no damage'}${dmg < amount ? ' (Armor absorbs 1)' : ''}.`;
  };
  let outcome;
  if (stolen) {
    outcome = `${atk.name} wins by ${lead} and steals the ${cardName(stolen)} instead of dealing damage.`;
    actItem(game, stolen, 'stole');
    loseItem(game, def, stolen);
    gainItem(game, atk, stolen);
    if (stolen === 'blood_dagger' && !def.isMonster) damageDie(game, def, 'physical', 2);
  } else if (!lead)          outcome = 'A tie, so nobody is hurt.';
  else if (lead > 0)         outcome = `${atk.name} wins by ${lead}. ${hit(def, lead)}`;
  else if (seq.distance)     outcome = `${def.name} wins, but ${atk.name} is too far away to be hurt.`;
  else                       outcome = `${def.name} wins by ${-lead}. ${hit(atk, -lead)}`;
  addLog(game, `${atk.name} attacks ${def.name}: ${seq.attackRoll.total} against ${seq.defendRoll.total}. ${outcome}`);
  recordRoll(game, `${atk.name} attacks ${def.name}`, [
    { playerId: atk.id, name: atk.name, label: `Attacks with ${seq.attackRoll.label}`, rolls: seq.attackRoll.rolls, total: seq.attackRoll.total, outcome: '' },
    { playerId: def.id, name: def.name, label: `Defends with ${seq.defendRoll.label}`, rolls: seq.defendRoll.rolls, total: seq.defendRoll.total, outcome },
  ], true);
}

function useUp(game, player, itemId) {
  loseItem(game, player, itemId);
  (game.usedItems = game.usedItems || []).push(itemId);   // the discard pile
}
// An item card raises a trait, which also gets rid of Grave Dirt (an omen card doesn't)
function raiseTrait(game, player, stat, amount) {
  adjustStat(player, stat, amount, game.hauntTriggered);
  addLog(game, `${player.name}'s ${capWord(stat)} goes up to ${player.stats[stat].value}.`);
  clearGraveDirt(game, player);
}
function clearGraveDirt(game, player) {
  if (!hasDebuff(player, 'grave_dirt')) return;
  player.activeDebuffs = player.activeDebuffs.filter(d => d !== 'grave_dirt');
  addLog(game, `${player.name} is rid of the Grave Dirt.`);
}
// Spend the Medical Kit's points, never above a starting value. Asks only when there's a real choice.
function spendHealing(game, healer, target, points) {
  const hurt = PHYSICAL.filter(s => belowStart(target, s));
  const room = hurt.reduce((n, s) => n + belowStart(target, s), 0);
  if (points <= 0 || !hurt.length) return;
  if (hurt.length === 1 || points >= room) {
    hurt.forEach(s => raiseTrait(game, target, s, Math.min(points, belowStart(target, s))));
    return;
  }
  game.pendingChoice = {
    playerId: healer.id, cardName: 'Medical Kit', heal: { targetId: target.id, points },
    prompt: `Medical Kit: raise which of ${target.id === healer.id ? 'your' : `${target.name}'s`} traits by 1? (${points} left)`,
    choices: hurt.map(s => ({ id: s, label: `${capWord(s)} (now ${target.stats[s].value})` })),
  };
}

// ── Prompts for several explorers ────────────────────────────────────────────
// Some results ask more than one explorer to decide something. They queue here and are asked
// one at a time, before the turn moves on.
const canDrop = (id) => [...CARD_DATA.items, ...CARD_DATA.omens].find(c => c.id === id)?.tradeable !== false;
const isItemCard = (id) => CARD_DATA.items.some(c => c.id === id);
// Traits that come and go with a card: gained by whoever takes it, lost by whoever loses it
const TRAITS_WITH_ITEM = {
  omen_book:        { gain: { knowledge: 2 } },
  omen_holy_symbol: { gain: { sanity: 2 } },
  omen_dog:         { gain: { might: 1, sanity: 1 } },
  omen_girl:        { gain: { sanity: 1, knowledge: 1 } },
  omen_madman:      { gain: { might: 2, sanity: -1 } },
  bell:             { gain: { sanity: 1 } },
  amulet:           { gain: { might: 1, speed: 1, knowledge: 1, sanity: 1 }, lose: { might: 3, speed: 3, knowledge: 3, sanity: 3 } },
};
const TRIO = ['bell', 'omen_book', 'candle'], TRIO_NAME = 'Bell, Book, and Candle';
const TRIO_TRAITS = { might: 2, speed: 2, knowledge: 2, sanity: 2 };
// sign 1 gives the traits, -1 takes them away. A gain that would go past the top of a track is
// remembered under `key`, and isn't taken away later (rulebook p.11, "over the top").
function changeTraits(game, player, traits, sign, source, key) {
  const over = (player.over = player.over || {}), parts = [];
  for (const [stat, n] of Object.entries(traits)) {
    const want = sign > 0 ? n : -n + (n > 0 ? over[key]?.[stat] || 0 : 0), before = player.stats[stat].index;
    if (want) adjustStat(player, stat, want, game.hauntTriggered);
    if (sign > 0 && n > 0) (over[key] = over[key] || {})[stat] = n - (player.stats[stat].index - before);
    if (want) parts.push(`${want > 0 ? 'gains' : 'loses'} ${Math.abs(want)} ${capWord(stat)}`);
  }
  if (sign < 0) delete over[key];
  if (parts.length) addLog(game, `${player.name} ${parts.join(', ')} (${source}).`);
}
const MASK_TRAITS = { knowledge: 2, sanity: -2 };
function turnMask(game, player, on) {
  player.maskOn = on;
  changeTraits(game, player, MASK_TRAITS, on ? 1 : -1, on ? 'puts on the Mask' : 'takes off the Mask', 'worn_mask');
}
// Every card that changes hands goes through these two
function gainItem(game, player, itemId) {
  player.items.push(itemId);
  if (player.isMonster) return;   // cards don't change a monster's traits
  const traits = TRAITS_WITH_ITEM[itemId];
  if (traits) changeTraits(game, player, traits.gain, 1, cardName(itemId), itemId);
  const trio = !player.trio && TRIO.every(id => player.items.includes(id));
  if (trio) {
    player.trio = true;
    changeTraits(game, player, TRIO_TRAITS, 1, TRIO_NAME, 'trio');
  }
  if (trio || (traits && isItemCard(itemId))) clearGraveDirt(game, player);
}
function loseItem(game, player, itemId) {
  player.items.splice(player.items.indexOf(itemId), 1);
  if (player.isMonster) return;
  const traits = TRAITS_WITH_ITEM[itemId];
  if (traits) changeTraits(game, player, traits.lose || traits.gain, -1, `lost the ${cardName(itemId)}`, itemId);
  if (itemId === 'omen_mask' && player.maskOn) turnMask(game, player, false);
  if (player.trio && TRIO.includes(itemId)) {
    player.trio = false;
    changeTraits(game, player, TRIO_TRAITS, -1, `no longer has the ${TRIO_NAME}`, 'trio');
  }
}
function shuffleIntoDeck(game, itemId) {
  if (itemId === 'music_box') game.musicOpen = false;
  game.decks.item.splice(Math.floor(Math.random() * (game.decks.item.length + 1)), 0, itemId);
}
function dropInEntranceHall(game, player, itemId) {
  const hall = findTileObj(game, 'entrance_hall');
  (hall.droppedItems = hall.droppedItems || []).push(itemId);
  addLog(game, `${player.name}'s ${cardName(itemId)} is blown to the Entrance Hall.`);
  loseItem(game, player, itemId);
}
// Ask the next queued explorer. Returns false when nobody is left to ask.
function startNextPrompt(game) {
  while (game.promptQueue?.length) {
    const { kind, playerId } = game.promptQueue.shift();
    const p = game.players.find(q => q.id === playerId && q.status === 'alive');
    if (!p) continue;
    if (kind === 'drop_item') {
      const itemIds = p.items.filter(canDrop);
      if (!itemIds.length) continue;
      game.pendingItemDiscard = { playerId: p.id, mode: 'drop', itemIds };
    } else {
      queueStatChoice(game, p, 'Lose 1 from a trait of your choice', Object.keys(p.stats), 'stat_loss', 1);
    }
    return true;
  }
  return false;
}

function applyStatEffect(game, player, effect) {
  // "Gain 1 in a trait of your choice" → ask the player
  if (effect.type === 'stat_gain' && effect.stat === 'choice') {
    queueStatChoice(game, player, effect.prompt || 'Gain 1 in a trait of your choice',
      Object.keys(player.stats), 'stat_gain', effect.amount || 1);
    return;
  }
  // Safety net: a stat name the engine doesn't recognise (e.g. "choice") must
  // never throw, or the socket handler dies and the table hangs on "Waiting…"
  if (effect.stat && !player.stats[effect.stat] &&
      ['stat_gain','stat_loss','stat_drop_to_lowest'].includes(effect.type)) {
    addLog(game, `[${effect.type}] needs a manual choice of stat (${effect.stat}) — apply it by hand.`);
    return;
  }
  if (effect.type === 'stat_gain') {
    adjustStat(player, effect.stat, effect.amount, game.hauntTriggered);
    addLog(game, `${player.name} gains ${effect.amount} ${effect.stat}.`);
  } else if (effect.type === 'stat_loss') {
    adjustStat(player, effect.stat, -effect.amount, game.hauntTriggered);
    addLog(game, `${player.name} loses ${effect.amount} ${effect.stat}.`);
  } else if (effect.type === 'save_roll') {
    player.savedRoll = effect.amount;
    addLog(game, `${player.name} saves a ${effect.amount} for a future roll.`);
  } else if (effect.type === 'damage') {
    // Mists from the Walls: extra dice in a room with an event symbol
    const inEventRoom = tileAt(game, player.position)?.tileDef.cardType === 'event' ? effect.bonus_if_event_room || 0 : 0;
    dealDamage(game, player, effect.damageType || 'any', effect.damage_dice ? rollDice(effect.damage_dice + inEventRoom).total : (effect.amount || 1));
  } else if (effect.type === 'draw_item') {
    const count = effect.count || 1;
    for (let i = 0; i < count; i++) {
      const itemId = game.decks.item.shift();
      if (itemId) {
        addLog(game, `${player.name} draws the item: ${cardName(itemId)}.`);
        gainItem(game, player, itemId);
      }
    }
    // Drawing a card for any reason stops your movement for the turn (rulebook p.6)
    if (game.activePlayerId === player.id && game.movesRemaining !== null) game.movesRemaining = 0;
  } else if (effect.type === 'draw_event') {
    const card = drawCard(game, 'event');
    if (card) {
      const here = tileAt(game, player.position);
      addLog(game, `${player.name} draws the Event: ${card.name}.`);
      game.pendingCard = { cardType: 'event', card, tileName: here?.tileDef?.name || '', x: player.position.x, y: player.position.y };
      if (game.activePlayerId === player.id) game.movesRemaining = 0;
    }
  } else if (effect.type === 'drop_item_to_room') {
    // One of your items lands in the Entrance Hall; you only need asking if there's a choice
    const droppable = player.items.filter(canDrop);
    if (!droppable.length)            addLog(game, `${player.name} has no item to lose.`);
    else if (droppable.length === 1)  dropInEntranceHall(game, player, droppable[0]);
    else {
      (game.promptQueue = game.promptQueue || []).push({ kind: 'drop_item', playerId: player.id });
      addLog(game, `${player.name} must put an item in the Entrance Hall.`);
    }
  } else if (effect.type === 'all_lose_one_chosen') {
    const alive = game.players.filter(p => p.status === 'alive');
    const me    = alive.findIndex(p => p.id === player.id);
    game.promptQueue = [...(game.promptQueue || []),
      ...[...alive.slice(me), ...alive.slice(0, me)].map(p => ({ kind: 'lose_trait', playerId: p.id }))];
    addLog(game, 'Each explorer loses 1 from a trait of their choice.');
  } else if (effect.type === 'remove_token') {
    const here = tileAt(game, player.position);
    if (here?.tokens) {
      here.tokens = here.tokens.filter(t => t !== effect.token);
      addLog(game, `The ${effect.token} token is removed from the ${here.tileDef.name}.`);
    }
  } else if (effect.type === 'link_place') {
    startLinkPlacement(game, player, effect.kind, effect.floors, game.linkFromTileId);
  } else if (effect.type === 'stat_drop_to_lowest') {
    const s = player.stats[effect.stat];
    if (s.index > 1) {
      adjustStat(player, effect.stat, -(s.index - 1), game.hauntTriggered);
      addLog(game, `${player.name}'s ${effect.stat} drops to its lowest value.`);
    } else {
      // Already at its lowest: a different trait takes the hit instead
      const others = Object.keys(player.stats).filter(st => st !== effect.stat && player.stats[st].index > 1);
      addLog(game, `${player.name}'s ${effect.stat} is already at its lowest value.`);
      if (others.length === 1) {
        adjustStat(player, others[0], -(player.stats[others[0]].index - 1), game.hauntTriggered);
        addLog(game, `${player.name}'s ${others[0]} drops to its lowest value instead.`);
      } else if (others.length > 1) {
        queueStatChoice(game, player, 'pick a different trait to drop to its lowest value', others, 'stat_drop_to_lowest', 0);
      }
    }
  } else if (effect.type === 'persistent_debuff') {
    if (addDebuff(player, effect.debuff)) {
      addLog(game, STUCK[effect.debuff] ? `${player.name} is ${STUCK[effect.debuff].text}!` : `${player.name} is affected by ${effect.debuff}.`);
    }
  } else if (effect.type === 'teleport') {
    const dest = effect.dest;
    if (dest !== 'patio') player.barrierSide = null;
    if (dest === 'entrance_hall') {
      player.position = { floor:'ground', x:4, y:4 };
      addLog(game, `${player.name} is teleported to the Entrance Hall.`);
    } else if (dest === 'upper_landing') {
      player.position = { floor:'upper', x:4, y:2 };
      addLog(game, `${player.name} is teleported to the Upper Landing.`);
    } else if (dest === 'patio') {
      const patio = findPlacedTile(game, 'patio');
      if (patio) {
        player.position    = { floor: patio.floor, x: patio.x, y: patio.y };
        player.barrierSide = null;
        addLog(game, `${player.name} jumps to the Patio.`);
      } else {
        // Not in the house yet: it gets searched out and placed once everyone has rolled
        (game.patioQueue = game.patioQueue || []).push(player.id);
        addLog(game, `${player.name} is drawn toward the Patio…`);
      }
    }
  } else if (effect.type === 'slide_control') {
    if (!startChooseRoom(game, player)) addLog(game, 'There is no explored room below the Slide to drop into.');
  } else if (effect.type === 'slide_fall') {
    const placed = dropIntoBasement(game, player);
    damageDie(game, player, 'physical', 1);
    if (placed) {
      if (placed.tileDef.special === 'vault') { placed.vaultOpened = false; placed.vaultEmpty = false; }
      // Only the active explorer draws a card for the new room (rulebook: "if it isn't your turn, don't")
      if (player.id === game.activePlayerId) triggerRoomCard(game, player, placed); else placed.cardDrawn = true;
    }
  } else if (effect.type === 'npc_attack') {
    startNpcAttack(game, player, { name: effect.name || 'An attacker', dice: effect.attackValue || 4,
      onDamage: effect.on_damage, drawnBy: player.id });
  } else if (effect.type === 'random_discard_item') {
    const cards = player.items.filter(isItemCard);   // "not your omen cards"
    if (cards.length > 0) {
      const discarded = cards[Math.floor(Math.random() * cards.length)];
      addLog(game, `Whoops! ${player.name} loses the ${cardName(discarded)}.`);
      loseItem(game, player, discarded);
      shuffleIntoDeck(game, discarded);
    } else {
      addLog(game, `${player.name} has no items to discard.`);
    }
  }
}

function findPlacedTile(game, tileId) {
  for (const [floor, board] of Object.entries(game.board)) {
    for (const tile of Object.values(board)) {
      if (tile.tileId === tileId) return { ...tile, floor };
    }
  }
  return null;
}

function applyThresholdEffects(game, player, thresholds, total, cardName) {
  const match = thresholds.find(t => total >= t.min && total <= t.max);
  if (!match) return;
  for (const eff of (match.effects || [])) {
    const who = eff.target === 'nearest' ? nearestPlayer(game, player) : player;
    if (who) applyStatEffect(game, who, eff);
  }
}
// Does this result reach explorers other than the one who rolled? Then everyone should see it.
const affectsOthers = (thresholds, total) => (thresholds.find(t => total >= t.min && total <= t.max)?.effects || [])
  .some(e => e.target === 'nearest' || e.type === 'all_lose_one_chosen');

// The Hanged Men: a roll for each trait in turn, then a gain if they all passed. False when it's over.
function nextHangedRoll(game, player) {
  const { chain, cardName, drawnBy } = game.pendingEventRoll;
  const all  = Object.keys(player.stats);
  const stat = chain.stats.shift();
  if (stat && player.status === 'alive') {
    const { dice, note } = eventDice(game, { stat, drawnBy }, player);
    game.pendingEventRoll = { type: 'single', playerId: player.id, stat, dice, note, drawnBy, cardName, chain,
      progress: chain.entries.map(e => `${e.trait}: ${e.total}, ${e.passed ? 'passed' : 'lost 1'}.`).join(' '),
      thresholds: [{ min: chain.need, max: 99, effects: [] }, { min: 0, max: chain.need - 1, effects: [{ type: 'stat_loss', stat, amount: 1 }] }] };
    return true;
  }
  recordRoll(game, cardName, chain.entries);
  game.pendingEventRoll = null;
  if (chain.entries.every(e => e.passed)) queueStatChoice(game, player, 'You passed all the rolls! Gain 1 in a trait:', all, 'stat_gain', 1);
  return false;
}

// Returns { needsInteraction: bool, interaction: obj }
function executeEventEffect(game, player, effects, card) {
  const cardName = typeof card === 'string' ? card : card?.name || '';
  const type = effects.type;

  if (type === 'peek_stack') {
    const stacks = Object.keys(STACK_NAMES).filter(s => game.decks[s].length);
    askChoice(game, player, 'Look at the top 3 of which stack?', stacks.map(s => ({ id: s, label: `${capWord(STACK_NAMES[s])} stack` })), { kind: 'stack' });
    return { needsInteraction: true, interaction: { kind: 'choice' } };
  }
  if (type === 'save_roll') {
    game.pendingEventRoll = { type: 'single', playerId: player.id, stat: null, dice: 4, note: '', cardName, drawnBy: player.id,
      thresholds: Array.from({ length: 2 * MAX_DICE + 1 }, (_, n) => ({ min: n, max: n, effects: [{ type: 'save_roll', amount: n }] })) };
    return { needsInteraction: true, interaction: { kind: 'roll' } };
  }

  // ── auto: execute immediately, no input needed ────────────────────────
  if (type === 'mystic_slide') {
    let target = player;
    if (player.position.floor === 'basement') {
      // In the basement: it affects the next explorer to your left who isn't
      const alive = game.players.filter(p => p.status === 'alive');
      const idx = alive.findIndex(p => p.id === player.id);
      target = null;
      for (let i = 1; i < alive.length; i++) {
        const cand = alive[(idx + i) % alive.length];
        if (cand.position.floor !== 'basement') { target = cand; break; }
      }
      if (!target) {
        addLog(game, 'Everyone is in the basement — the Mystic Slide card is discarded.');
        return { needsInteraction: false };
      }
    }
    const tile = tileAt(game, target.position);
    if (tile) { tile.tokens = tile.tokens || []; if (!tile.tokens.includes('slide')) tile.tokens.push('slide'); }
    addLog(game, `A Mystic Slide appears in the ${tile?.tileDef?.name || 'room'}${target.id !== player.id ? ` and affects ${target.name}` : ''}.`);
    startSlideRoll(game, target, true);
    return { needsInteraction: true, interaction: { kind: 'roll', stat: 'might', dice: game.pendingEventRoll.dice, prompt: 'Roll Might' } };
  }

  if (type === 'auto' && (effects.effects || []).some(e => e.type === 'relocate_current_room')) {
    return startRelocateRoom(game, player);
  }

  if (type === 'auto') {
    for (const eff of (effects.effects || [])) {
      applyStatEffect(game, player, eff);
    }
    return { needsInteraction: false };
  }

  // ── stat_roll: roll stat dice vs thresholds ───────────────────────────
  if (type === 'stat_roll' || type === 'dice_roll') {
    const stat  = effects.roll?.stat;
    const { dice, note } = effects.roll?.dice ? { dice: effects.roll.dice, note: '' }
                         : stat ? eventDice(game, { stat, drawnBy: player.id }, player) : { dice: 2, note: '' };
    game.pendingEventRoll = {
      type: 'single',
      playerId: player.id,
      stat: stat || null,
      dice,
      note,
      drawnBy: player.id,
      thresholds: effects.roll?.thresholds || effects.thresholds || [],
      cardName,
    };
    return {
      needsInteraction: true,
      interaction: { kind: 'roll', stat, dice, prompt: stat ? `Roll ${stat}` : `Roll ${dice} dice` }
    };
  }

  // ── affect_all: simultaneous group roll ───────────────────────────────
  if (type === 'affect_all') {
    const filter = effects.filter;
    let targets = game.players.filter(p => p.status === 'alive');

    if (filter === 'in_basement') {
      targets = targets.filter(p => p.position.floor === 'basement');
    } else if (filter && typeof filter === 'object') {
      // Named rooms, plus any room with an outside-facing window
      targets = targets.filter(p => {
        const tile = tileAt(game, p.position);
        return !!tile && ((filter.roomIds || []).includes(tile.tileId) || (filter.windows && tile.tileDef.hasWindows));
      });
    } else if (filter === 'outdoor_or_window') {
      targets = targets.filter(p => {
        const tile = game.board[p.position.floor]?.[`${p.position.x},${p.position.y}`];
        return tile?.tileDef?.isOutdoor || tile?.tileDef?.hasWindows;
      });
    }

    if (!targets.length) {
      addLog(game, `No players affected by ${cardName}.`);
      return { needsInteraction: false };
    }

    const stat = effects.roll?.stat;
    game.pendingEventRoll = {
      type:       'group',
      pending:    targets.map(p => p.id),
      results:    {},
      stat,
      drawnBy:    player.id,
      thresholds: effects.roll?.thresholds || [],
      cardName,
    };
    return {
      needsInteraction: true,
      interaction: { kind: 'group_roll', stat, targets: targets.map(p => p.id),
        prompt: `All affected players: roll ${stat}` }
    };
  }

  // ── player_choice: present options to player ──────────────────────────
  if (type === 'player_choice') {
    const choices = effects.choices || [];
    // Build branches — for stat choices, each branch is a stat_roll
    const branches = {};
    if (typeof choices[0] === 'string') {
      // Trait choices (possession, spider) — each choice triggers a roll on that stat
      choices.forEach(stat => {
        // Replace the "chosen" placeholder with the stat the player actually picked
        const thresholds = JSON.parse(
          JSON.stringify(effects.roll?.thresholds || []).replace(/"chosen"/g, `"${stat}"`)
        );
        branches[stat] = {
          type: 'stat_roll',
          roll: { stat, thresholds }
        };
      });
    } else {
      // Named option choices (it_is_meant_to_be)
      choices.forEach(c => { branches[c.id] = c; });
    }
    game.pendingChoice = {
      playerId: player.id,
      prompt:   effects.prompt,
      choices:  typeof choices[0] === 'string'
        ? choices.map(c => ({ id: c, label: c.charAt(0).toUpperCase()+c.slice(1) }))
        : choices,
      branches,
      cardName,
    };
    return {
      needsInteraction: true,
      interaction: { kind: 'choice', prompt: effects.prompt, choices: game.pendingChoice.choices }
    };
  }

  // ── conditional ───────────────────────────────────────────────────────
  if (type === 'conditional') {
    const cond = effects.condition || {};

    // discard_item_player_choice
    if (effects.effects?.[0]?.type === 'discard_item_player_choice') {
      // Find target (active player or next left with items)
      let target = player;
      if (!player.items.some(isItemCard)) {
        const alive = game.players.filter(p => p.status === 'alive');
        const idx   = alive.findIndex(p => p.id === player.id);
        for (let i = 1; i < alive.length; i++) {
          const cand = alive[(idx + i) % alive.length];          // next explorer to your LEFT = next in turn order
          if (cand.items.some(isItemCard)) { target = cand; break; }
        }
      }
      if (!target.items.some(isItemCard)) {
        addLog(game, `No one has items — ${cardName} has no effect.`);
        return { needsInteraction: false };
      }
      game.pendingItemDiscard = {
        playerId: target.id, itemIds: target.items.filter(isItemCard),
        followUp: effects.effects[0].then || null,
      };
      return {
        needsInteraction: true,
        interaction: { kind: 'discard_item', playerId: target.id,
          items: target.items, prompt: 'Choose an item to discard' }
      };
    }

    // disquieting_sounds: roll 6 dice vs omen count
    if (effects.roll?.compare_to === 'omen_count') {
      game.pendingEventRoll = {
        type: 'single', playerId: player.id, stat: null, dice: effects.roll.dice, note: '', cardName,
        thresholds: [{ min: game.omenCount, max: 99, effects: effects.if_gte }, { min: 0, max: game.omenCount - 1, effects: effects.if_lt }],
      };
      return { needsInteraction: true, interaction: { kind: 'roll', stat: null, dice: effects.roll.dice, prompt: 'Roll 6 dice' } };
    }

    // jonah_s_turn: puzzle box check
    if (cond.any_player_has_item === 'puzzle_box') {
      const holder = game.players.find(p => p.items.includes('puzzle_box'));
      if (holder) {
        useUp(game, holder, 'puzzle_box');
        const itemId = game.decks.item.shift();
        if (itemId) gainItem(game, holder, itemId);
        adjustStat(player, 'sanity', 1, game.hauntTriggered);
        addLog(game, `Jonah's Turn: Puzzle Box discarded, ${holder.name} draws an item, ${player.name} gains 1 Sanity.`);
      } else {
        addLog(game, 'Nobody has the Puzzle Box.');
        damageDie(game, player, 'mental', 1);
      }
      return { needsInteraction: false };
    }

    return { needsInteraction: false };
  }

  // ── place_token: persistent room effect ───────────────────────────────
  if (type === 'place_token') {
    const pos = player.position;
    const key = `${pos.x},${pos.y}`;
    const tile = game.board[pos.floor]?.[key];
    if (tile) {
      tile.tokens = tile.tokens || [];
      if (!tile.tokens.includes(effects.token)) tile.tokens.push(effects.token);
    }
    // Apply any immediate effects
    for (const eff of (effects.immediate || [])) applyStatEffect(game, player, eff);
    if (effects.token) addLog(game, `${effects.token} token placed in ${tile?.tileDef?.name || 'this room'}.`);
    if (tile && effects.token === 'secret_passage') {
      startPassageRoll(game, player, tile.tileId);
      return { needsInteraction: true, interaction: { kind: 'roll', stat: null, dice: 3, prompt: 'Roll 3 dice' } };
    }
    if (tile && effects.token === 'secret_stairs') {
      if (startLinkPlacement(game, player, 'secret_stairs', ALL_FLOORS.filter(f => f !== pos.floor), tile.tileId))
        return { needsInteraction: true, interaction: { kind: 'sequence' } };
    }
    return { needsInteraction: false };
  }

  // ── persistent_debuff (lights_out, grave_dirt at card level) ──────────
  if (type === 'persistent_debuff') {
    if (effects.debuff === 'lights_out' && player.items.includes('candle')) {
      addLog(game, `${player.name}'s Candle keeps the lights on — Lights Out is discarded.`);
      return { needsInteraction: false };
    }
    if (addDebuff(player, effects.debuff)) {
      addLog(game, `${player.name} is afflicted by ${effects.debuff}.`);
    }
    return { needsInteraction: false };
  }

  // ── draw_room ─────────────────────────────────────────────────────────
  if (type === 'draw_room') {
    const floor = effects.floor === 'current' ? player.position.floor : (effects.floor || 'ground');
    // Find an open doorway on that floor to place it
    const board = game.board[floor];
    for (const tile of Object.values(board)) {
      for (const dir of tile.placedDoors) {
        const nb = neighbourCoord(tile.x, tile.y, dir);
        if (!board[`${nb.x},${nb.y}`]) {
          const placed = drawAndPlaceTile(game, nb.x, nb.y, floor);
          if (placed) {
            if (effects.moveExplorerToNewRoom) {
              player.position = { floor, x: nb.x, y: nb.y };
              player.barrierSide = null;
              addLog(game, `${player.name} is pulled into the new ${placed.tileDef.name}!`);
            }
            return { needsInteraction: false };
          }
        }
      }
    }
    return { needsInteraction: false };
  }

  // ── npc_attack: the player on your right rolls for it, you defend ─────
  if (type === 'npc_attack') {
    startNpcAttack(game, player, { name: effects.name || cardName, dice: effects.attackValue || 4,
      onDamage: effects.on_damage, drawnBy: player.id });
    return { needsInteraction: true, interaction: { kind: 'sequence' } };
  }

  // ── multi_stat_roll (hanged_men) ──────────────────────────────────────
  if (type === 'multi_stat_roll') {
    // One roll at a time, so items can be used on each; nextHangedRoll carries on
    game.pendingEventRoll = { cardName, drawnBy: player.id, playerId: player.id,
      chain: { stats: [...(effects.stats || ['speed','might','sanity','knowledge'])], need: effects.threshold || 2, entries: [] } };
    nextHangedRoll(game, player);
    return { needsInteraction: true, interaction: { kind: 'roll' } };
  }

  // ── conditional_roll (footsteps, groundskeeper) ───────────────────────
  if (type === 'conditional_roll') {
    const roll = effects.roll;
    const stat = roll?.stat;
    const pen  = roll?.penalty_if_room;
    const here = tileAt(game, player.position);
    const cardMod = pen && here?.tileId === pen.room ? { label: here.tileDef.name, amount: -pen.penalty_dice } : null;
    const extra   = roll?.bonus_if_room;
    const inBonus = extra && here?.tileId === extra.room;
    const { dice, note } = stat ? eventDice(game, { stat, cardMod, drawnBy: player.id }, player)
      : { dice: (roll?.dice || 2) + (inBonus ? extra.bonus_dice : 0), note: inBonus ? `${here.tileDef.name} +${extra.bonus_dice}` : '' };
    game.pendingEventRoll = {
      type: 'single',
      playerId: player.id,
      stat: stat || null,
      dice,
      note,
      cardMod,
      drawnBy: player.id,
      thresholds: roll?.thresholds || effects.thresholds || [],
      cardName,
    };
    return {
      needsInteraction: true,
      interaction: { kind:'roll', stat, dice: game.pendingEventRoll.dice, prompt: `Roll ${stat || 'dice'}` }
    };
  }

  // Fallback — unknown type, log and continue
  addLog(game, `[${cardName}] effect type '${type}' not yet implemented — resolve manually.`);
  return { needsInteraction: false };
}

// ══════════════════════════════════════════════════════════════════════════
// SOCKET EVENTS
// ══════════════════════════════════════════════════════════════════════════
io.on('connection', (socket) => {
  console.log(`[socket] connected: ${socket.id}`);

  // Someone deciding on a reroll can't do anything else until they have
  socket.use(([event, data, callback], next) => {
    const held = getPlayerByToken(data?.token)?.player.heldRoll;
    if (!held || ['game:reroll', 'game:keepRoll', 'game:rejoin'].includes(event)) return next();
    if (typeof callback === 'function') callback({ok:false,error:'Decide about your roll first.'});
  });

  socket.on('game:create', ({ playerName }, callback) => {
    const code=generateCode(), playerId=uuidv4(), token=uuidv4();
    games[code] = { code, phase:'lobby', players:[{id:playerId,socketId:socket.id,token,name:playerName.trim().slice(0,24),character:null,color:null,connected:true,isHost:true,joinOrder:0}], minPlayers:3, maxPlayers:6, lastActivity:Date.now() };
    socket.join(code);
    callback({ ok:true, playerId, token, code });
    io.to(code).emit('lobby:state', lobbyStateFor(games[code]));
  });

  socket.on('game:join', ({ code, playerName }, callback) => {
    const game = games[code];
    if (!game)                                  return callback({ok:false,error:'Game not found.'});
    if (game.phase !== 'lobby')                 return callback({ok:false,error:'Game already in progress.'});
    if (game.players.length >= game.maxPlayers) return callback({ok:false,error:'Game is full.'});
    const playerId=uuidv4(), token=uuidv4();
    game.players.push({id:playerId,socketId:socket.id,token,name:playerName.trim().slice(0,24),character:null,color:null,connected:true,isHost:false,joinOrder:game.players.length});
    touchGame(game); socket.join(code);
    callback({ok:true,playerId,token,code});
    io.to(code).emit('lobby:state', lobbyStateFor(game));
  });

  socket.on('game:rejoin', ({ token }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Session not found.'});
    const { game, player } = found;
    player.socketId=socket.id; player.connected=true;
    socket.join(game.code); touchGame(game);
    callback({ok:true,playerId:player.id,code:game.code,phase:game.phase});
    if (game.phase==='lobby') { io.to(game.code).emit('lobby:state', lobbyStateFor(game)); }
    else {
      broadcastState(game);   // to everyone, so they see this player is back
      sendSecret(game, player);
    }
  });

  socket.on('lobby:character', ({ token, characterId, color }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (game.phase !== 'lobby') return callback({ok:false,error:'Game already started.'});
    if (game.players.find(p => p.id!==player.id && p.character===characterId)) return callback({ok:false,error:'Character already taken.'});
    player.character=characterId; player.color=color;
    touchGame(game); callback({ok:true});
    io.to(game.code).emit('lobby:state', lobbyStateFor(game));
  });

  socket.on('game:start', ({ token }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (!player.isHost)                        return callback({ok:false,error:'Only the host can start.'});
    if (game.players.length < game.minPlayers) return callback({ok:false,error:`Need at least ${game.minPlayers} players.`});
    if (game.players.some(p => !p.character))  return callback({ok:false,error:'All players must pick a character.'});
    const state = buildInitialGameState(game.players);
    Object.assign(game, state);
    saveGame(game);
    callback({ok:true});
    io.to(game.code).emit('game:started', {});
    broadcastState(game);
  });

  // ── Start turn ─────────────────────────────────────────────────────────
  socket.on('game:roll', ({ token }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (!inPlay(game))                     return callback({ok:false,error:'The game is not being played.'});
    if (player.id !== game.activePlayerId) return callback({ok:false,error:'Not your turn.'});
    if (game.movesRemaining !== null)      return callback({ok:false,error:'Already started your turn.'});
    if (game.pendingDamage)                return callback({ok:false,error:'Resolve pending damage first.'});
    if (hasDebuff(player, 'lights_out') && player.items.includes('candle')) clearLightsOutIfMet(game, player);
    touchGame(game);
    let moves = null;
    if (hasDebuff(player, 'grave_dirt')) {
      // The damage comes first and may lower Speed; applyDamage starts the turn once it's taken
      game.startingTurn = player.id;
      addLog(game, `Grave Dirt: 1 physical damage for ${player.name} at the start of their turn.`);
      dealDamage(game, player, 'physical', 1);
      if (!game.pendingDamage) moves = beginTurn(game, player);
    } else {
      moves = beginTurn(game, player);
    }
    callback({ok:true,moves});
    broadcastState(game);
    saveGame(game);
  });

  // ── Try to free an explorer stuck in Webs or Debris (Might 4+) ─────────
  // Once per turn per stuck explorer. The roller must be in the same room, or be the one stuck.
  socket.on('game:freeAttempt', ({ token, targetId }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (!inPlay(game))                     return callback({ok:false,error:'The game is not being played.'});
    if (player.id !== game.activePlayerId) return callback({ok:false,error:'Not your turn.'});
    if (game.movesRemaining === null)      return callback({ok:false,error:'Start your turn first.'});
    if (game.pendingCard || game.pendingSequence || game.pendingDamage || game.pendingEventRoll || game.pendingChoice || game.pendingItemDiscard)
      return callback({ok:false,error:'Finish the current step first.'});
    const target = game.players.find(p => p.id === targetId && p.status === 'alive');
    const kind   = target && stuckKinds(target)[0];
    if (!kind)                             return callback({ok:false,error:'That explorer is not stuck.'});
    const self = target.id === player.id;
    if (!self && stuckError(player))       return callback({ok:false,error:stuckError(player)});
    if (self && !game.startedStuck)        return callback({ok:false,error:'You can try to break free on your next turn.'});
    if (!sameRoom(player, target))
      return callback({ok:false,error:`You must be in the same room as ${target.name}.`});
    if ((game.freeAttempts || []).includes(target.id))
      return callback({ok:false,error:'That was already tried this turn.'});
    const roll = rollTrait(game, player, 'might', self ? 'Breaking free' : `Freeing ${target.name}`, `Needs ${FREE_TARGET} or more.`);
    if (!roll) return pauseForReroll(game, player, 'game:freeAttempt', { targetId }, callback);
    const { rolls, total, label, tag, diceList } = roll;
    (game.freeAttempts = game.freeAttempts || []).push(target.id);
    const freed = total >= FREE_TARGET;
    let outcome;
    if (freed) {
      clearStuck(target, kind);
      outcome = self ? `${player.name} breaks free!` : `${target.name} is free!`;
      // Freeing yourself lets you take the rest of your turn
      if (self && !stuckKinds(player).length) game.movesRemaining = game.turnMoves = startingMoves(game, player);
    } else {
      const fails = (target.stuckFails = target.stuckFails || {})[kind] = (target.stuckFails[kind] || 0) + 1;
      game.movesRemaining = 0;
      game.moveLocked     = true;
      outcome = `${target.name} is still ${STUCK[kind].text} (failed attempts: ${fails}).` +
        (fails >= FREE_MAX_FAILS ? ` ${target.name} will break free at the start of their next turn.` : '') +
        (self ? '' : ` ${player.name} can't move again this turn.`);
    }
    addLog(game, `${player.name} tries to ${self ? 'break free' : `free ${target.name}`}: Might${tag} ${total} (${diceList}), needs ${FREE_TARGET}+. ${outcome}`);
    recordRoll(game, `${STUCK[kind].label}: ${self ? 'breaking free' : `freeing ${target.name}`}`,
      [{ playerId: player.id, name: player.name, label: `${label} — need ${FREE_TARGET}+`, rolls, total, outcome }], true);
    touchGame(game); saveGame(game);
    broadcastState(game);
    callback({ok:true, freed, rolls, total});
  });

  // ── Use stairs (floor transition) ─────────────────────────────────────
  // Client sends game:useStairs when player is on a stair tile and wants to
  // cross to the connected floor. Costs 1 move.
  socket.on('game:useStairs', ({ token }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;

    if (!inPlay(game))                     return callback({ok:false,error:'The game is not being played.'});
    if (player.id !== game.activePlayerId) return callback({ok:false,error:'Not your turn.'});
    if (game.movesRemaining === null)      return callback({ok:false,error:'Start your turn first.'});
    if (moveError(game, player))           return callback({ok:false,error:moveError(game, player)});
    if (leaveError(game, player))          return callback({ok:false,error:leaveError(game, player)});
    if (game.pendingCard)                  return callback({ok:false,error:'Resolve your card first.'});
    if (busy(game))                        return callback({ok:false,error:'Finish the current step first.'});

    const { floor, x, y } = player.position;
    const tileKey = `${x},${y}`;
    const currentTile = game.board[floor]?.[tileKey];
    const special = currentTile?.tileDef?.special;

    // Grand Staircase ↔ Upper Landing (always connected)
    if (special === 'stairs' && currentTile.tileId === 'grand_staircase') {
      // Upper Landing is at fixed position on upper floor
      const ulPos = { floor:'upper', x:4, y:2 };
      payToLeave(game, player);
      player.position = ulPos;
      addLog(game, `${player.name} climbed the Grand Staircase to the Upper Landing.`);
      touchGame(game); broadcastState(game); saveGame(game);
      return callback({ok:true, newFloor:'upper'});
    }
    if (special === 'stairs' && currentTile.tileId === 'upper_landing') {
      const gsPos = { floor:'ground', x:4, y:2 };
      payToLeave(game, player);
      player.position = gsPos;
      addLog(game, `${player.name} descended the Grand Staircase to the Ground Floor.`);
      touchGame(game); broadcastState(game); saveGame(game);
      return callback({ok:true, newFloor:'ground'});
    }

    // Stairs from Basement ↔ Foyer (secret door)
    if (special === 'basement_stairs' && floor === 'basement' && currentTile.tileId === 'basement_stairs') {
      // Always connects to Foyer at fixed position
      payToLeave(game, player);
      player.position = { floor:'ground', x:4, y:3 };
      addLog(game, `${player.name} climbed the Stairs from Basement to the Foyer.`);
      touchGame(game); broadcastState(game); saveGame(game);
      return callback({ok:true, newFloor:'ground'});
    }
    if (floor === 'ground' && currentTile.tileId === 'foyer') {
      // Foyer connects down to Stairs from Basement — only if that tile is placed
      const bsPlaced = Object.values(game.board.basement).find(t => t.tileId === 'basement_stairs');
      if (!bsPlaced) return callback({ok:false,error:'The Stairs from Basement have not been discovered yet.'});
      payToLeave(game, player);
      player.position = { floor:'basement', x:bsPlaced.x, y:bsPlaced.y };
      addLog(game, `${player.name} descended through the Foyer to the Stairs from Basement.`);
      touchGame(game); broadcastState(game); saveGame(game);
      return callback({ok:true, newFloor:'basement'});
    }

    return callback({ok:false, error:'No stair connection available from this tile.'});
  });

  // ── Move ───────────────────────────────────────────────────────────────
  socket.on('game:move', ({ token, x, y, floor }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (!inPlay(game))                     return callback({ok:false,error:'The game is not being played.'});
    if (player.id !== game.activePlayerId) return callback({ok:false,error:'Not your turn.'});
    if (game.movesRemaining === null)      return callback({ok:false,error:'Start your turn first.'});
    if (moveError(game, player))           return callback({ok:false,error:moveError(game, player)});
    if (leaveError(game, player))          return callback({ok:false,error:leaveError(game, player)});
    if (game.pendingSequence)              return callback({ok:false,error:'Finish the current step first.'});
    if (game.pendingCard)                  return callback({ok:false,error:'Resolve your card first.'});
    if (game.pendingDamage)                return callback({ok:false,error:'Resolve pending damage first.'});

    const activeFloor = floor || player.position.floor;
    const floorBoard  = game.board[activeFloor];
    const currentTile = floorBoard[`${player.position.x},${player.position.y}`];
    const dx = Math.abs(x-player.position.x), dy = Math.abs(y-player.position.y);
    if (!((dx===1&&dy===0)||(dx===0&&dy===1))) return callback({ok:false,error:'Can only move one room at a time.'});

    const dir = x>player.position.x?'east':x<player.position.x?'west':y>player.position.y?'south':'north';
    if (!currentTile?.placedDoors.includes(dir)) return callback({ok:false,error:'No door in that direction.'});

    const curKey = `${player.position.x},${player.position.y}`;

    // Barrier rooms: leaving by the far door means crossing first (once per turn)
    if (currentTile.tileDef.special === 'barrier' && player.barrierSide && dir !== player.barrierSide) {
      if (game.barrierAttempted) return callback({ok:false,error:'You already attempted to cross this turn.'});
      const br = BARRIER_ROLLS[currentTile.tileId];
      game.pendingSequence = {
        type: 'barrier_cross', step: 'roll', playerId: player.id,
        tileName: currentTile.tileDef.name, stat: br.stat, target: br.target,
        crossTo: dir, retryMove: { x, y, floor: activeFloor },
      };
      callback({ok:true, pendingSequence: game.pendingSequence});
      broadcastState(game); saveGame(game);
      return;
    }

    // Exit-roll rooms: roll when you leave (Medallion holders are immune where noted)
    if (needsExitRoll(game, player, { retryMove: { x, y, floor: activeFloor } })) {
      callback({ok:true, pendingSequence: game.pendingSequence});
      broadcastState(game); saveGame(game);
      return;
    }

    let targetTile = floorBoard[`${x},${y}`];
    let wasNewlyPlaced = false;

    if (!targetTile) {
      let chosen = (game.rotationChoice && game.rotationChoice.playerId === player.id &&
        game.rotationChoice.x === x && game.rotationChoice.y === y && game.rotationChoice.floor === activeFloor)
        ? game.rotationChoice : null;
      if (!chosen) {
        const peek = peekDiscoveryTile(game, activeFloor, opposite(dir));
        if (!peek) return callback({ok:false,error:'No valid tile could be placed there.'});
        if (peek.options.length > 1) {
          game.pendingSequence = { type: 'rotate_tile', step: 'choose', playerId: player.id, tileId: peek.tileId,
            tileName: peek.def.name, cardType: peek.def.cardType, floor: activeFloor, x, y,
            originSide: opposite(dir), options: peek.options, retryMove: { x, y, floor: activeFloor } };
          callback({ok:true, pendingSequence: game.pendingSequence});
          broadcastState(game); saveGame(game);
          return;
        }
        chosen = { tileId: peek.tileId, rotation: peek.options[0].rotation };
      }
      game.rotationChoice = null;
      targetTile = placeTileAt(game, chosen.tileId, chosen.rotation, x, y, activeFloor);
      wasNewlyPlaced = true;
    } else if (!targetTile.placedDoors.includes(opposite(dir))) {
      return callback({ok:false,error:'No connecting door on that room.'});
    }

    payToLeave(game, player);
    player.position = { floor:activeFloor, x, y };
    game.exitRollDone   = null;
    // Entering a barrier room puts you on the side you came in from
    player.barrierSide  = targetTile.tileDef.special === 'barrier' ? opposite(dir) : null;
    addLog(game, `${player.name} moved to the ${targetTile.tileDef.name}.`);
    touchGame(game);

    // ── Mystic Elevator: moves as soon as you enter it (once per turn) ─────
    if (targetTile.tileDef.special === 'mystic_elevator') {
      if (game.elevatorUsed) {
        addLog(game, `The Mystic Elevator has already moved this turn.`);
      } else {
        game.elevatorUsed = true;
        game.pendingSequence = {
          type: 'elevator', step: 'roll', playerId: player.id,
          tileKey: `${x},${y}`, fromFloor: activeFloor, endTurnAfter: false,
        };
        addLog(game, `${player.name} steps into the Mystic Elevator…`);
        callback({ok:true, newTile:targetTile, pendingSequence: game.pendingSequence});
        broadcastState(game); saveGame(game);
        return;
      }
    }

    // ── Coal Chute: immediately teleport to Basement Landing ──────────────
    if (targetTile.tileDef.special === 'coal_chute') {
      player.position = { floor:'basement', x:7, y:4 };
      addLog(game, `${player.name} slides down the Coal Chute to the Basement Landing!`);
      callback({ok:true, newTile:targetTile, teleportedTo:'basement_landing'});
      broadcastState(game); saveGame(game);
      return;
    }

    // ── Collapsed Room: discoverer rolls Speed 5+, fail = fall to basement ─
    if (wasNewlyPlaced && targetTile.tileDef.special === 'collapse') {
      // Set up a pending sequence so the player clicks through each step
      game.pendingSequence = {
        type: 'collapsed_room',
        step: 'discovered',   // discovered → roll → result → (fall →) damage
        playerId: player.id,
        tileId: targetTile.tileId,
        tileName: targetTile.tileDef.name,
        x, y, floor: activeFloor,
      };
      addLog(game, `${player.name} discovers the Collapsed Room!`);
      callback({ok:true, newTile:targetTile, pendingSequence: game.pendingSequence});
      broadcastState(game); saveGame(game);
      return;
    }

    // Card trigger — only on first discovery
    if (wasNewlyPlaced) triggerRoomCard(game, player, targetTile);

    callback({ok:true, newTile:targetTile, pendingCard: game.pendingCard});
    broadcastState(game);
    saveGame(game);
  });

  // ── Advance a pending sequence (collapsed room, vault, etc.) ───────────
  socket.on('game:advanceSequence', ({ token }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (!game.pendingSequence) return callback({ok:false,error:'No sequence pending.'});
    if (game.pendingSequence.playerId !== player.id) return callback({ok:false,error:'Not your sequence.'});

    const seq = game.pendingSequence;

    // ── Collapsed Room sequence ──────────────────────────────────────────
    if (seq.type === 'collapsed_room') {
      if (seq.step === 'discovered') {
        seq.step = 'roll';
        saveGame(game);
        callback({ok:true, step:'roll'});
        broadcastState(game);
        return;
      }
      if (seq.step === 'roll') {
        const roll = makeRoll(game, player, player.heldRoll || owedRoll(game, player));
        if (!roll) return pauseForReroll(game, player, 'game:advanceSequence', {}, callback);
        const { rolls, total, bonus, called, tag, diceList } = roll;
        seq.rollResult = { rolls, total, bonus, called };
        seq.passed = total >= 5;
        seq.step = 'result';
        addLog(game, `${player.name} rolls Speed${tag} — ${total} (${diceList}) vs 5+: ${seq.passed ? 'SAFE' : 'FAIL'}.`);
        saveGame(game);
        callback({ok:true, step:'result', rolls, total, passed:seq.passed});
        broadcastState(game);
        return;
      }
      if (seq.step === 'result') {
        if (seq.passed) {
          const tile = game.board[seq.floor]?.[`${seq.x},${seq.y}`];
          if (tile) tile.cardDrawn = true;
          game.pendingSequence = null;
          addLog(game, `${player.name} is safe in the Collapsed Room.`);
          saveGame(game);
          callback({ok:true, step:'done', fell:false});
          broadcastState(game);
          return;
        }
        // Fail — draw basement tile
        const alreadyFell = game.collapsedRoomFell;
        let destPos = { floor:'basement', x:7, y:4 };
        let landedTileName = 'Basement Landing';
        if (!alreadyFell) {
          for (const bt of Object.values(game.board.basement)) {
            for (const dir of bt.placedDoors) {
              const nb = neighbourCoord(bt.x, bt.y, dir);
              if (!game.board.basement[`${nb.x},${nb.y}`]) {
                const placed = drawAndPlaceTile(game, nb.x, nb.y, 'basement');
                if (placed) {
                  destPos = { floor:'basement', x:nb.x, y:nb.y };
                  landedTileName = placed.tileDef.name;
                  // A room discovered by a tile/card effect draws its card (rulebook p.10)
                  if (placed.tileDef.special === 'vault') { placed.vaultOpened = false; placed.vaultEmpty = false; }
                  triggerRoomCard(game, player, placed);
                  break;
                }
              }
            }
            if (landedTileName !== 'Basement Landing') break;
          }
          game.collapsedRoomFell = true;
          game.belowCollapsed = tileAt(game, destPos)?.tileId;   // monsters can climb back up from here
        }
        seq.step = 'fall';
        seq.destPos = destPos;
        seq.landedTileName = landedTileName;
        player.position = destPos;
        const dmgTotal = damageDie(game, player, 'physical', 1);
        seq.fallDamage = dmgTotal;
        addLog(game, `${player.name} crashes through to the ${landedTileName}!`);
        saveGame(game);
        callback({ok:true, step:'fall', destPos, landedTileName, fallDamage:dmgTotal});
        broadcastState(game);
        return;
      }
      if (seq.step === 'fall') {
        game.pendingSequence = null;
        endMovement(game);
        saveGame(game);
        callback({ok:true, step:'done', fell:true});
        broadcastState(game);
        return;
      }
    }

    // ── Barrier crossing (Tower / Catacombs / Chasm) ─────────────────────
    if (seq.type === 'barrier_cross') {
      if (seq.step === 'roll') {
        const roll = makeRoll(game, player, player.heldRoll || owedRoll(game, player));
        if (!roll) return pauseForReroll(game, player, 'game:advanceSequence', {}, callback);
        const { rolls, total, bonus, called, tag } = roll;
        seq.rollResult = { rolls, total, bonus, called };
        seq.passed = total >= seq.target;
        seq.step = 'result';
        game.barrierAttempted = true;
        if (seq.passed) {
          player.barrierSide = seq.crossTo;
          addLog(game, `${player.name} rolls ${seq.stat}${tag} ${total} (need ${seq.target}+) and crosses the ${seq.tileName}.`);
        } else {
          game.movesRemaining = 0;
          addLog(game, `${player.name} rolls ${seq.stat}${tag} ${total} (need ${seq.target}+) and can't cross the ${seq.tileName} — movement ends.`);
        }
        saveGame(game);
        callback({ok:true, step:'result', rolls, total, passed:seq.passed});
        broadcastState(game);
        return;
      }
      if (seq.step === 'result') {
        game.pendingSequence = null;
        saveGame(game);
        callback({ok:true, step:'done', retryMove: seq.passed ? seq.retryMove : null});
        broadcastState(game);
        return;
      }
    }

    // ── Exit roll (Attic / Pentagram Chamber / Junk Room / Graveyard) ────
    if (seq.type === 'exit_roll') {
      if (seq.step === 'roll') {
        const roll = makeRoll(game, player, player.heldRoll || owedRoll(game, player));
        if (!roll) return pauseForReroll(game, player, 'game:advanceSequence', {}, callback);
        const { rolls, total, bonus, called, tag } = roll;
        seq.rollResult = { rolls, total, bonus, called };
        seq.passed = total >= seq.target;
        seq.step = 'result';
        if (seq.passed) {
          addLog(game, `${player.name} rolls ${seq.stat}${tag} ${total} (need ${seq.target}+) and slips out of the ${seq.tileName}.`);
        } else {
          const before = player.stats[seq.lose].value;
          adjustStat(player, seq.lose, -1, game.hauntTriggered);
          const after = player.stats[seq.lose].value;
          addLog(game, `${player.name} rolls ${seq.stat}${tag} ${total} (need ${seq.target}+) and loses 1 ${seq.lose} leaving the ${seq.tileName}.`);
          // Losing Speed mid-turn shrinks the moves you have left — but you still make it out
          if (seq.lose === 'speed' && before > after) {
            game.movesRemaining = Math.max(0, game.movesRemaining - (before - after));
          }
        }
        game.exitRollDone = { playerId: player.id, tileKey: seq.tileKey, free: true };
        saveGame(game);
        callback({ok:true, step:'result', rolls, total, passed:seq.passed});
        broadcastState(game);
        return;
      }
      if (seq.step === 'result') {
        game.pendingSequence = seq.resume?.seq || null;
        if (seq.resume && player.status === 'alive')
          return socket.listeners(seq.resume.event)[0]({ token, ...seq.resume.args }, callback);
        saveGame(game);
        callback({ok:true, step:'done', retryMove: seq.retryMove});
        broadcastState(game);
        return;
      }
    }

    // ── Mystic Elevator: roll 2 dice for the destination floor ───────────
    if (seq.type === 'elevator' && seq.step === 'roll') {
      const roll = makeRoll(game, player, player.heldRoll || owedRoll(game, player));
      if (!roll) return pauseForReroll(game, player, 'game:advanceSequence', {}, callback);
      const { rolls, total, diceList } = roll;
      seq.rollResult = { rolls, total };
      addLog(game, `${player.name} rolls ${total} (${diceList}) for the Mystic Elevator.`);
      if (total === 0) {
        // Everyone riding the elevator takes the damage
        game.players
          .filter(pl => pl.status === 'alive' && pl.position.floor === seq.fromFloor &&
                        `${pl.position.x},${pl.position.y}` === seq.tileKey)
          .forEach(pl => damageDie(game, pl, 'physical', 1));
      }
      if (total >= 4) {
        seq.step = 'floor_choice';
        seq.floorOptions = ['upper', 'ground', 'basement'];
      } else {
        seq.destFloor = { 3:'upper', 2:'ground', 1:'basement', 0:'basement' }[total];
        seq.options   = elevatorOptions(game, seq);
        seq.step      = 'place';
      }
      saveGame(game);
      callback({ok:true, step:seq.step, rolls, total});
      broadcastState(game);
      return;
    }

    // ── Unseen attacker: attacker rolls, then defender rolls ─────────────
    if (seq.type === 'attack') {
      if (!['dagger_roll', 'attacker_roll', 'defender_roll'].includes(seq.step)) return callback({ok:false,error:'Make your choice first.'});
      const roll = makeRoll(game, player, player.heldRoll || owedRoll(game, player));
      if (!roll) return pauseForReroll(game, player, 'game:advanceSequence', {}, callback);
      const { rolls, total, called, label, diceList, tag } = roll;
      if (seq.step === 'dagger_roll') {
        addLog(game, `${player.name} grips the Sacrificial Dagger: Knowledge${tag} ${total} (${diceList}).`);
        if (total <= 2) {
          game.pendingSequence = null;
          const lines = captureLog(game, () => damageDie(game, player, 'physical', 2));
          recordRoll(game, 'Sacrificial Dagger', [{ playerId: player.id, name: player.name, label, rolls, total,
            outcome: `The dagger twists in ${player.name}'s hand, and the attack is lost. ${lines.join(' ')}` }], true);
        } else {
          seq.daggerTotal = total;
          seq.step = total <= 5 ? 'dagger_cost' : 'attacker_roll';
        }
      } else if (seq.step === 'attacker_roll') {
        seq.attackRoll = { rolls, total, called, label };
        seq.step       = 'defender_roll';
        seq.playerId   = seq.defenderId;
        addLog(game, `${player.name} attacks with ${total} (${diceList}).`);
        const monster = (game.monsters || []).find(m => m.id === seq.defenderId);
        if (monster) {
          seq.defendRoll = monsterRoll(monster, seq.stat);
          compareAttack(game, seq);
        }
      } else {
        seq.defendRoll = { rolls, total, called, label };
        compareAttack(game, seq);
      }
      touchGame(game); saveGame(game);
      callback({ok:true, total});
      return broadcastState(game);
    }

    if (seq.type === 'npc_attack') {
      if (seq.step === 'attacker_roll') {
        const roll = makeRoll(game, player, player.heldRoll || owedRoll(game, player));
        if (!roll) return pauseForReroll(game, player, 'game:advanceSequence', {}, callback);
        const { rolls, total, called, label, diceList } = roll;
        seq.attackRoll = { rolls, total, called, label };
        seq.step     = 'defender_roll';
        seq.playerId = seq.defenderId;            // now it's the defender's turn to roll
        addLog(game, `${player.name} rolls ${total} (${diceList}) for ${seq.name}.`);
        saveGame(game);
        callback({ok:true, step:'defender_roll', rolls, total});
        broadcastState(game);
        return;
      }
      if (seq.step === 'defender_roll') {
        const def = game.players.find(q => q.id === seq.defenderId);
        const atk = game.players.find(q => q.id === seq.attackerId);
        const roll = makeRoll(game, player, player.heldRoll || owedRoll(game, player));
        if (!roll) return pauseForReroll(game, player, 'game:advanceSequence', {}, callback);
        const { rolls, total, label, diceList } = roll;
        const hit = seq.attackRoll.total;
        let outcome;
        if (hit > total) {
          const dmg = dealDamage(game, def, seq.damageType, hit - total);
          outcome = `${seq.name} wins by ${hit - total}. ${def.name} ${dmg ? `must take ${dmg} ${seq.damageType} damage` : 'takes no damage'}${dmg < hit - total ? ' (Armor absorbs 1)' : ''}.`;
          for (const eff of (seq.onDamage || [])) {
            if (eff.target === 'spear_holder') {
              const holder = game.players.find(q => q.items.includes('omen_spear') && q.id !== def.id);
              if (holder && !def.items.includes('omen_spear')) {
                adjustStat(holder, 'might', eff.amount, game.hauntTriggered);
                outcome += ` ${holder.name} (holding the Spear) gains ${eff.amount} Might.`;
              }
            }
          }
        } else if (hit === total) {
          outcome = 'A tie — nobody is hurt.';
        } else {
          outcome = `${def.name} fends off the attack.`;
        }
        addLog(game, `${def.name} defends with ${total} (${diceList}) against ${hit}. ${outcome}`);
        recordRoll(game, `${seq.name} attacks ${def.name}`, [
          { playerId: atk.id, name: atk.name, label: `${seq.name} — attack (${seq.attackRoll.label})`, rolls: seq.attackRoll.rolls, total: hit, outcome: '' },
          { playerId: def.id, name: def.name, label: `Defends with ${label}`, rolls, total, outcome },
        ], true);
        game.pendingSequence = null;
        touchGame(game); saveGame(game);
        callback({ok:true, step:'done'});
        broadcastState(game);
        return;
      }
    }

    // ── Haunt roll, at the end of a turn in which an omen was drawn ──────
    if (seq.type === 'haunt_roll') {
      const roll = makeRoll(game, player, player.heldRoll || owedRoll(game, player));
      if (!roll) return pauseForReroll(game, player, 'game:advanceSequence', {}, callback);
      game.pendingSequence = null;
      const { haunted, first } = performHauntRoll(game, player, roll);
      advanceTurn(game, first);
      touchGame(game); saveGame(game);
      callback({ok:true, step:'done', hauntTriggered: haunted});
      broadcastState(game);
      if (haunted) game.players.forEach(p => sendSecret(game, p));
      return;
    }

    // ── A roll the haunt asks for ────────────────────────────────────────
    if (seq.type === 'haunt_step') {
      const roll = makeRoll(game, player, player.heldRoll || owedRoll(game, player));
      if (!roll) return pauseForReroll(game, player, 'game:advanceSequence', {}, callback);
      const { rolls, total, label, tag, diceList } = roll;
      game.pendingSequence = null;
      const outcome = scenario(game).rolled(game, player, seq, total >= seq.target);
      addLog(game, `${seq.title}: ${player.name} rolls ${capWord(seq.stat)}${tag} ${total} (${diceList}), needs ${seq.target}+. ${outcome}`);
      recordRoll(game, seq.title, [{ playerId: player.id, name: player.name, label: `${label} — need ${seq.target}+`, rolls, total, outcome }], true);
      touchGame(game); saveGame(game);
      callback({ok:true, step:'done'});
      return broadcastState(game);
    }

    // ── Music Box: Sanity 4+ or your turn ends ───────────────────────────
    if (seq.type === 'music_box') {
      const roll = makeRoll(game, player, player.heldRoll || owedRoll(game, player));
      if (!roll) return pauseForReroll(game, player, 'game:advanceSequence', {}, callback);
      const { rolls, total, label, tag, diceList } = roll;
      const safe = total >= 4, drops = !safe && player.items.includes('music_box');
      const outcome = safe ? `${player.name} resists the music.`
        : `${player.name} is mesmerized${drops ? ', drops the Music Box' : ''} and their turn ends.`;
      addLog(game, `Music Box: ${player.name} rolls Sanity${tag} ${total} (${diceList}), needs 4+. ${outcome}`);
      recordRoll(game, 'Music Box', [{ playerId: player.id, name: player.name, label: `${label} — need 4+`, rolls, total, outcome }], true);
      if (drops) {
        const tile = tileAt(game, player.position);
        loseItem(game, player, 'music_box');
        (tile.droppedItems = tile.droppedItems || []).push('music_box');
      }
      game.pendingSequence = null;
      if (!safe) finishTurn(game);
      touchGame(game); saveGame(game);
      callback({ok:true, step:'done'});
      return broadcastState(game);
    }

    // ── Vault sequence ───────────────────────────────────────────────────
    if (seq.type === 'vault_attempt') {
      const roll = makeRoll(game, player, player.heldRoll || owedRoll(game, player));
      if (!roll) return pauseForReroll(game, player, 'game:advanceSequence', {}, callback);
      const { rolls, total, label, diceList } = roll;
      const tile = tileAt(game, player.position);
      let opened = false, empty = false, outcome;
      if (tile?.vaultEmpty) {
        empty = true;
        outcome = 'The Vault is already empty.';
      } else if (total >= 6) {
        tile.vaultOpened = true;
        tile.vaultEmpty  = true;
        const names = [];
        for (let i = 0; i < 2; i++) {
          const itemId = game.decks.item.shift();
          if (itemId) { gainItem(game, player, itemId); names.push(cardName(itemId)); }
        }
        opened  = true;
        outcome = `The Vault opens! You find: ${names.join(' and ') || 'nothing (the item deck is empty)'}.`;
      } else {
        outcome = `${total} is less than 6 — the Vault stays locked. You can try again next turn.`;
      }
      addLog(game, `${player.name} attempts to open the Vault — ${total} (${diceList}) vs Knowledge 6+. ${outcome}`);
      recordRoll(game, 'Opening the Vault', [{ playerId: player.id, name: player.name,
        label: `${label} — need 6+`, rolls, total, outcome }]);
      game.pendingSequence = null;
      callback({ok:true, opened, empty, rolls, total});
      broadcastState(game); saveGame(game);
      return;
    }

    callback({ok:false, error:'Unknown sequence step.'});
  });

  // ── Player picks from a sequence (elevator floor / room destination) ───
  socket.on('game:sequenceChoose', ({ token, choice }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    const seq = game.pendingSequence;
    if (!seq) return callback({ok:false,error:'Nothing to choose right now.'});
    if (seq.playerId !== player.id) return callback({ok:false,error:'Not your choice.'});

    // Elevator rolled a 4: pick any floor
    if (seq.type === 'elevator' && seq.step === 'floor_choice') {
      if (!(seq.floorOptions || []).includes(choice)) return callback({ok:false,error:'Pick a floor.'});
      seq.destFloor = choice;
      seq.options   = elevatorOptions(game, seq);
      seq.step      = 'place';
      saveGame(game);
      callback({ok:true});
      broadcastState(game);
      return;
    }

    // Choose where the tile goes (elevator or "What the…?")
    if ((seq.type === 'elevator' || seq.type === 'relocate_room') && seq.step === 'place') {
      const tile = game.board[seq.fromFloor]?.[seq.tileKey];
      if (choice === 'stay') {
        if (seq.options.length) return callback({ok:false,error:'Choose a doorway.'});
        addLog(game, `The ${seq.tileName || 'Mystic Elevator'} has nowhere to go and stays put.`);
      } else {
        const opt = seq.options[Number(choice)];
        if (!opt || !tile) return callback({ok:false,error:'Invalid choice.'});
        relocateTile(game, tile, opt);
        addLog(game, `${player.name} moves the ${tile.tileDef.name} to the ${opt.floor} floor (${opt.label.replace(/^\([a-z]+ floor\) /, '').toLowerCase()}).`);
      }
      game.pendingSequence = null;
      if (seq.endTurnAfter) finishTurn(game);   // the elevator moved because the turn was ending
      touchGame(game); saveGame(game);
      callback({ok:true});
      broadcastState(game);
      return;
    }

    // Put a searched-out tile (the Patio) into the house
    if (seq.type === 'place_new_tile' && seq.step === 'place') {
      const opt = seq.options[Number(choice)];
      if (!opt) return callback({ok:false,error:'Choose a doorway.'});
      const def = [...TILE_DATA.starting, ...TILE_DATA.drawPile].find(t => t.id === seq.tileId);
      const di  = game.decks.tiles.indexOf(seq.tileId);
      if (di >= 0) game.decks.tiles.splice(di, 1);
      game.decks.tiles = shuffle(game.decks.tiles);          // "and shuffle that stack"
      const placed = { tileId: seq.tileId, tileDef: def, rotation: opt.rotation,
        placedDoors: rotateDoors(def.doors, opt.rotation), x: opt.x, y: opt.y, floor: opt.floor,
        cardDrawn: true,                                       // placed by a card, not discovered by walking in
        droppedItems: [] };
      game.board[opt.floor][`${opt.x},${opt.y}`] = placed;
      seq.riders.forEach(id => {
        const pl = game.players.find(q => q.id === id);
        if (pl) { pl.position = { floor: opt.floor, x: opt.x, y: opt.y }; pl.barrierSide = null; }
      });
      addLog(game, `The ${seq.tileName} is put into the house and ${seq.riders.length} explorer${seq.riders.length !== 1 ? 's land' : ' lands'} there.`);
      game.pendingSequence = null;
      touchGame(game); saveGame(game);
      callback({ok:true});
      broadcastState(game);
      return;
    }

    if (seq.type === 'choose_room' && seq.step === 'place') {
      const opt = seq.options[Number(choice)];
      if (!opt) return callback({ok:false,error:'Choose a room.'});
      player.position = { floor: opt.floor, x: opt.x, y: opt.y };
      player.barrierSide = null;
      addLog(game, `${player.name} slides down into the ${tileAt(game, player.position)?.tileDef?.name}.`);
      game.pendingSequence = null;
      touchGame(game); saveGame(game);
      callback({ok:true});
      broadcastState(game);
      return;
    }

    if (seq.type === 'rotate_tile' && seq.step === 'choose') {
      const opt = seq.options[Number(choice)];
      if (!opt) return callback({ok:false,error:'Choose an orientation.'});
      game.rotationChoice = { playerId: player.id, x: seq.x, y: seq.y, floor: seq.floor, tileId: seq.tileId, rotation: opt.rotation };
      game.pendingSequence = null;
      saveGame(game);
      callback({ok:true, retryMove: seq.retryMove});   // the client repeats the move, which now places the tile as chosen
      broadcastState(game);
      return;
    }

    if (seq.type === 'link_place' && seq.step === 'place') {
      const opt  = seq.options[Number(choice)];
      const from = findTileObj(game, seq.fromTileId);
      const dest = opt && findTileObj(game, opt.tileId);
      if (!opt || !from || !dest) return callback({ok:false,error:'Choose a room.'});
      dest.tokens = dest.tokens || [];
      if (!dest.tokens.includes(seq.kind)) dest.tokens.push(seq.kind);
      game.links = game.links || {};
      game.links[seq.kind] = [seq.fromTileId, opt.tileId];
      seq.destTileId = opt.tileId; seq.destName = dest.tileDef.name; seq.destFloor = opt.floor;
      seq.step = 'use_now';
      addLog(game, `The second ${LINK_NAMES[seq.kind]} token goes in the ${dest.tileDef.name} (${opt.floor} floor).`);
      saveGame(game);
      callback({ok:true});
      broadcastState(game);
      return;
    }

    if (seq.type === 'link_place' && seq.step === 'use_now') {
      if (choice === 'yes') {
        const dest = findTileObj(game, seq.destTileId);
        if (!dest) return callback({ok:false,error:'The other end is missing.'});
        if (needsExitRoll(game, player, { resume: { event: 'game:sequenceChoose', args: { choice: 'yes' }, seq } })) {
          saveGame(game);
          callback({ok:true});
          return broadcastState(game);
        }
        game.exitRollDone = null;
        player.position = { floor: dest.floor, x: dest.x, y: dest.y };
        player.barrierSide = null;
        if (game.movesRemaining !== null) game.movesRemaining = Math.max(0, game.movesRemaining - 1);
        game.movedThisTurn = true;
        addLog(game, `${player.name} goes through the ${LINK_NAMES[seq.kind]} to the ${dest.tileDef.name}.`);
        if (seq.kind === 'secret_stairs') {
          // Following the stairs right away draws an event card in the new room
          const card = drawCard(game, 'event');
          if (card) {
            addLog(game, `${player.name} draws the Event: ${card.name}.`);
            game.pendingCard = { cardType: 'event', card, tileName: dest.tileDef.name, x: dest.x, y: dest.y };
            game.movesRemaining = 0;
          }
        }
      }
      game.pendingSequence = null;
      touchGame(game); saveGame(game);
      callback({ok:true});
      broadcastState(game);
      return;
    }

    if (seq.type === 'attack' && seq.step === 'dagger_cost') {
      if (!['sanity', 'knowledge'].includes(choice)) return callback({ok:false,error:'Choose Sanity or Knowledge.'});
      adjustStat(player, choice, -1, game.hauntTriggered);
      addLog(game, `${player.name} loses 1 ${capWord(choice)} to the Sacrificial Dagger.`);
      seq.step = 'attacker_roll';
      touchGame(game); saveGame(game);
      callback({ok:true});
      return broadcastState(game);
    }
    if (seq.type === 'attack' && seq.step === 'steal') {
      if (!seq.options.some(o => o.id === choice)) return callback({ok:false,error:'Pick one of the choices shown.'});
      finishAttack(game, seq, choice === 'damage' ? null : choice);
      touchGame(game); saveGame(game);
      callback({ok:true});
      return broadcastState(game);
    }

    callback({ok:false,error:'Unknown choice step.'});
  });

  // ── Gallery: optionally jump down to the Ballroom ──────────────────────
  socket.on('game:galleryFall', ({ token }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (player.id !== game.activePlayerId) return callback({ok:false,error:'Not your turn.'});
    if (game.movesRemaining === null)      return callback({ok:false,error:'Start your turn first.'});
    if (moveError(game, player))           return callback({ok:false,error:moveError(game, player)});
    if (game.pendingCard || game.pendingSequence || game.pendingDamage)
      return callback({ok:false,error:'Finish the current step first.'});
    const tile = tileAt(game, player.position);
    if (tile?.tileId !== 'gallery') return callback({ok:false,error:'You are not in the Gallery.'});
    const ballroom = Object.values(game.board.ground).find(t => t.tileId === 'ballroom');
    if (!ballroom) return callback({ok:false,error:'The Ballroom has not been discovered yet.'});

    player.position    = { floor:'ground', x:ballroom.x, y:ballroom.y };
    player.barrierSide = null;
    game.movedThisTurn = true;
    addLog(game, `${player.name} leaps from the Gallery and crashes down into the Ballroom!`);
    damageDie(game, player, 'physical', 1);
    touchGame(game); saveGame(game);
    callback({ok:true, newFloor:'ground'});
    broadcastState(game);
  });

  // ── Walk through a Secret Passage / Secret Stairs (costs 1 space) ───────────
  socket.on('game:useLink', ({ token, kind }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (!LINK_NAMES[kind])                 return callback({ok:false,error:'Unknown link.'});
    if (player.id !== game.activePlayerId) return callback({ok:false,error:'Not your turn.'});
    if (game.movesRemaining === null)      return callback({ok:false,error:'Start your turn first.'});
    if (moveError(game, player))           return callback({ok:false,error:moveError(game, player)});
    if (game.pendingCard || game.pendingSequence || game.pendingDamage || game.pendingEventRoll || game.pendingChoice)
      return callback({ok:false,error:'Finish the current step first.'});
    const here = tileAt(game, player.position);
    const pair = game.links?.[kind];
    if (!here || !pair || !pair.includes(here.tileId)) return callback({ok:false,error:`There is no ${LINK_NAMES[kind]} token here.`});
    if (leaveError(game, player))          return callback({ok:false,error:leaveError(game, player)});
    const dest = findTileObj(game, pair.find(id => id !== here.tileId));
    if (!dest) return callback({ok:false,error:'The other end is missing.'});
    if (needsExitRoll(game, player, { resume: { event: 'game:useLink', args: { kind } } })) {
      saveGame(game);
      callback({ok:true});
      return broadcastState(game);
    }
    game.exitRollDone = null;
    payToLeave(game, player);
    player.position = { floor: dest.floor, x: dest.x, y: dest.y };
    player.barrierSide = null;
    addLog(game, `${player.name} goes through the ${LINK_NAMES[kind]} to the ${dest.tileDef.name}.`);
    touchGame(game); saveGame(game);
    callback({ok:true, newFloor: dest.floor});
    broadcastState(game);
  });

  // ── Use a token's action: open the Safe / Closet, search the Skeletons ──────
  socket.on('game:useToken', ({ token, kind }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    const cfg = TOKEN_ACTIONS[kind];
    if (!cfg)                              return callback({ok:false,error:'Unknown token.'});
    if (player.id !== game.activePlayerId) return callback({ok:false,error:'Not your turn.'});
    if (game.movesRemaining === null)      return callback({ok:false,error:'Start your turn first.'});
    if (stuckError(player))                return callback({ok:false,error:stuckError(player)});
    if (game.pendingCard || game.pendingSequence || game.pendingDamage || game.pendingEventRoll || game.pendingChoice)
      return callback({ok:false,error:'Finish the current step first.'});
    const here = tileAt(game, player.position);
    if (!here?.tokens?.includes(kind))     return callback({ok:false,error:`There is no ${cfg.title} token here.`});
    const key = `${kind}@${player.position.floor},${player.position.x},${player.position.y}`;
    if ((game.tokenUsed || []).includes(key)) return callback({ok:false,error:`You already tried the ${cfg.title} this turn.`});
    (game.tokenUsed = game.tokenUsed || []).push(key);
    const { dice, note } = cfg.stat ? traitDice(game, player, cfg.stat) : { dice: cfg.dice, note: '' };
    game.pendingEventRoll = { type: 'single', playerId: player.id, stat: cfg.stat || null, dice, note,
      thresholds: cfg.thresholds, cardName: cfg.title };
    addLog(game, `${player.name} tries the ${cfg.title}.`);
    touchGame(game); saveGame(game);
    callback({ok:true});
    broadcastState(game);
  });

  // ── Pick up an item lying in your room (free, any number, on your own turn) ──
  socket.on('game:pickUp', ({ token, itemId }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (player.id !== game.activePlayerId) return callback({ok:false,error:'Not your turn.'});
    if (game.movesRemaining === null)      return callback({ok:false,error:'Start your turn first.'});
    if (stuckError(player))                return callback({ok:false,error:stuckError(player)});
    if (busy(game))                        return callback({ok:false,error:'Finish the current step first.'});
    const here = tileAt(game, player.position);
    if (actError(game, itemId))            return callback({ok:false,error:actError(game, itemId)});
    if (game.pickRoom && game.pickRoom !== here?.tileId) return callback({ok:false,error:'You already picked up items in another room this turn.'});
    const idx  = (here?.droppedItems || []).indexOf(itemId);
    if (idx === -1)                        return callback({ok:false,error:'That item is not in this room.'});
    here.droppedItems.splice(idx, 1);
    game.pickRoom = here.tileId;
    actItem(game, itemId, 'picked up');
    addLog(game, `${player.name} picks up the ${cardName(itemId)} in the ${here.tileDef.name}.`);
    gainItem(game, player, itemId);
    touchGame(game); saveGame(game);
    broadcastState(game);
    callback({ok:true});
  });

  // ── Attack an opponent: once a turn, during the haunt ──────────────────
  socket.on('game:attack', ({ token, targetId, weapon }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found, error = attackError(game, player);
    if (error) return callback({ok:false,error});
    weapon = weapon || null;
    if (!attackOptions(game, player).some(o => o.targetId === targetId && o.weapon === weapon))
      return callback({ok:false,error:"You can't make that attack."});
    const foe = fighter(game, targetId), stat = weapon === 'spell' ? 'sanity' : WEAPONS[weapon]?.stat || 'might';
    const spell = !!scenario(game)?.isSpell?.(game, player, foe, stat);
    if (weapon === 'spell') weapon = null;
    game.attacked = true;
    if (weapon) actItem(game, weapon, 'attacked with');
    addLog(game, `${player.name} attacks ${foe.name}${weapon ? ` with the ${cardName(weapon)}` : ''}!`);
    if (weapon === 'blood_dagger') {
      adjustStat(player, 'speed', -1, game.hauntTriggered);
      addLog(game, `${player.name} loses 1 Speed to the Blood Dagger.`);
    }
    game.pendingSequence = { type: 'attack', step: weapon === 'sacrificial_dagger' ? 'dagger_roll' : 'attacker_roll',
      playerId: player.id, attackerId: player.id, defenderId: foe.id, weapon, stat, mods: weaponMods(weapon),
      damageType: stat === 'sanity' ? 'mental' : 'physical', distance: !sameTile(player, foe), spell };
    touchGame(game); saveGame(game);
    broadcastState(game);
    callback({ok:true});
  });

  // ── The monsters' turn, played by the traitor (dead or alive) ─────────
  const monsterMaster = (token) => {
    const found = getPlayerByToken(token);
    if (!found) return { error: 'Player not found.' };
    const mt = found.game.monsterTurn;
    if (!mt)                                 return { error: "It isn't the monsters' turn." };
    if (mt.controllerId !== found.player.id) return { error: "You don't control the monsters." };
    return found;
  };
  socket.on('game:monsterMove', ({ token, monsterId, tileId }, callback) => {
    const { game, error } = monsterMaster(token);
    if (error) return callback({ok:false,error});
    const mt = game.monsterTurn, m = game.monsters.find(q => q.id === monsterId), no = monsterError(game, m);
    if (no) return callback({ok:false,error:no});
    const dest = [...monsterSteps(game, m), ...monsterPassages(game, m)].find(t => t.tileId === tileId);
    if (!dest) return callback({ok:false,error:`${m.name} can't get there in one step.`});
    const cost = leaveCost(game, m);
    if (!canPay(mt.moves[m.id], cost, mt.moved.includes(m.id)))
      return callback({ok:false,error: mt.moves[m.id] > 0 ? `${m.name} needs ${cost} moves to leave this room.` : `${m.name} has no moves left.`});
    useMonster(game, m);
    mt.moves[m.id] = Math.max(0, mt.moves[m.id] - cost);
    if (!mt.moved.includes(m.id)) mt.moved.push(m.id);
    // Going onto the Coal Chute slides it down, unless it is climbing up
    const slides = tileId === 'coal_chute' && tileAt(game, m.position).tileId !== 'basement_landing';
    const at = slides ? findTileObj(game, 'basement_landing') : dest;
    if (tileAt(game, m.position).tileId === 'collapsed_room' && at.floor === 'basement') game.belowCollapsed = at.tileId;
    m.position = { floor: at.floor, x: at.x, y: at.y };
    m.barrierSide = null;
    addLog(game, `${m.name} moves to the ${dest.tileDef.name}${slides ? ' and slides down to the Basement Landing' : ''}.`);
    touchGame(game); saveGame(game);
    broadcastState(game);
    callback({ok:true, floor: at.floor});
  });
  socket.on('game:monsterAttack', ({ token, monsterId, targetId }, callback) => {
    const { game, error } = monsterMaster(token);
    if (error) return callback({ok:false,error});
    const mt = game.monsterTurn, m = game.monsters.find(q => q.id === monsterId), no = monsterError(game, m);
    if (no) return callback({ok:false,error:no});
    if (mt.attacked.includes(m.id)) return callback({ok:false,error:`${m.name} already attacked this turn.`});
    const target = monsterTargets(game, m).find(p => p.id === targetId);
    if (!target) return callback({ok:false,error:`${m.name} can't attack them.`});
    useMonster(game, m);
    mt.attacked.push(m.id);
    const attackRoll = monsterRoll(m, m.attack);
    addLog(game, `${m.name} attacks ${target.name} with ${attackRoll.total} (${attackRoll.rolls.join(', ')}).`);
    game.pendingSequence = { type: 'attack', step: 'defender_roll', playerId: target.id, attackerId: m.id, defenderId: target.id,
      weapon: null, stat: m.attack, mods: [], damageType: ['sanity', 'knowledge'].includes(m.attack) ? 'mental' : 'physical', distance: false, attackRoll };
    touchGame(game); saveGame(game);
    broadcastState(game);
    callback({ok:true});
  });
  socket.on('game:monsterPickUp', ({ token, monsterId, itemId }, callback) => {
    const { game, error } = monsterMaster(token);
    if (error) return callback({ok:false,error});
    const m = game.monsters.find(q => q.id === monsterId), no = monsterError(game, m);
    if (no) return callback({ok:false,error:no});
    if (!monsterPickUps(game, m).includes(itemId)) return callback({ok:false,error:`${m.name} can't pick that up.`});
    useMonster(game, m);
    const tile = tileAt(game, m.position);
    tile.droppedItems.splice(tile.droppedItems.indexOf(itemId), 1);
    actItem(game, itemId, 'picked up');
    gainItem(game, m, itemId);
    addLog(game, `${m.name} picks up the ${cardName(itemId)}.`);
    touchGame(game); saveGame(game);
    broadcastState(game);
    callback({ok:true});
  });
  // ── What this haunt lets an explorer do ───────────────────────────────
  socket.on('game:hauntAct', ({ token, actionId }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (!hauntActions(game, player).some(a => a.id === actionId)) return callback({ok:false,error:useError(game, player) || stuckError(player) || "You can't do that now."});
    scenario(game).act(game, player, actionId);
    touchGame(game); saveGame(game);
    broadcastState(game);
    callback({ok:true});
  });
  socket.on('game:endMonsterTurn', ({ token }, callback) => {
    const { game, error } = monsterMaster(token);
    if (error) return callback({ok:false,error});
    if (busy(game)) return callback({ok:false,error:'Finish the current step first.'});
    if (monsterMust(game)) return callback({ok:false,error:monsterMust(game)});
    endMonsterTurn(game);
    touchGame(game); saveGame(game);
    broadcastState(game);
    callback({ok:true});
  });

  // ── Drop an item in your room (any number, in one room each turn) ──────
  socket.on('game:dropItem', ({ token, itemId }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (!player.items.includes(itemId)) return callback({ok:false,error:'You do not have that item.'});
    const can = itemHandling(game, player, itemId);
    if (can.error) return callback({ok:false,error:can.error});
    if (!can.drop) return callback({ok:false,error:'You already dropped items in another room this turn.'});
    const here = tileAt(game, player.position);
    game.dropRoom = here.tileId;
    actItem(game, itemId, 'dropped');
    (here.droppedItems = here.droppedItems || []).push(itemId);
    addLog(game, `${player.name} drops the ${cardName(itemId)} in the ${here.tileDef.name}.`);
    loseItem(game, player, itemId);
    touchGame(game); saveGame(game);
    broadcastState(game);
    callback({ok:true});
  });

  // ── Trade: one a turn, with an explorer in your room, who has to agree ─
  socket.on('game:offerTrade', ({ token, itemId, targetId, wantId }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (!player.items.includes(itemId)) return callback({ok:false,error:'You do not have that item.'});
    const can = itemHandling(game, player, itemId);
    if (can.error)                     return callback({ok:false,error:can.error});
    if (game.traded)                   return callback({ok:false,error:'You already traded this turn.'});
    if (!can.trade.includes(targetId)) return callback({ok:false,error:"You can't trade with that explorer now."});
    const other = game.players.find(p => p.id === targetId);
    if (wantId && (!other.items.includes(wantId) || handError(game, wantId))) return callback({ok:false,error:"You can't ask for that item."});
    askChoice(game, other, wantId ? `${player.name} offers you the ${cardName(itemId)} for your ${cardName(wantId)}.` : `${player.name} wants to give you the ${cardName(itemId)}.`,
      [{ id: 'yes', label: 'Accept' }, { id: 'no', label: 'No thanks' }], { kind: 'trade', from: player.id, itemId, wantId: wantId || null });
    addLog(game, `${player.name} offers ${other.name} the ${cardName(itemId)}${wantId ? ` for the ${cardName(wantId)}` : ''}.`);
    touchGame(game); saveGame(game);
    broadcastState(game);
    callback({ok:true});
  });
  socket.on('game:cancelTrade', ({ token }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (game.pendingChoice?.action?.from !== player.id) return callback({ok:false,error:'You have no trade on offer.'});
    game.pendingChoice = null;
    addLog(game, `${player.name} withdraws the trade.`);
    touchGame(game); saveGame(game);
    broadcastState(game);
    callback({ok:true});
  });

  // ── Skull: take all of a lot of mental damage as physical ──────────────
  socket.on('game:skullDamage', ({ token }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found, pd = game.pendingDamage;
    if (!skullWorks(game, player)) return callback({ok:false,error:"You can't use the Skull now."});
    addLog(game, `${player.name}'s Skull turns ${pd.amount} mental damage into physical damage.`);
    const amount = afterArmor(game, player, 'physical', pd.amount);
    if (amount > 0) Object.assign(pd, { type: 'physical', amount, remaining: amount });
    else {
      releaseDamage(game);
      if (game.startingTurn === player.id && !game.pendingDamage) beginTurn(game, player);
    }
    touchGame(game); saveGame(game);
    broadcastState(game);
    callback({ok:true});
  });

  // ── It Is Meant to Be: use the saved roll, or look at and rearrange a stack ──
  socket.on('game:useSavedRoll', ({ token }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (!canUseSaved(game, player)) return callback({ok:false,error:"You can't use a saved roll now."});
    player.calledTotal = player.savedRoll;
    player.calledName  = 'Saved roll';
    player.savedRoll   = null;
    addLog(game, `${player.name} uses their saved roll of ${player.calledTotal} for their next roll.`);
    touchGame(game); saveGame(game);
    broadcastState(game);
    callback({ok:true});
  });
  const peeking = (game, player) => game.pendingSequence?.type === 'peek' && game.pendingSequence.playerId === player.id
    ? game.decks[game.pendingSequence.stack].slice(0, 3) : null;
  socket.on('game:peek', ({ token }, callback) => {
    const found = getPlayerByToken(token);
    const top   = found && peeking(found.game, found.player);
    if (!top) return callback({ok:false,error:'You are not looking at a stack.'});
    callback({ok:true, cards: top.map(id => describeTop(found.game.pendingSequence.stack, id))});
  });
  socket.on('game:peekOrder', ({ token, order }, callback) => {
    const found = getPlayerByToken(token);
    const top   = found && peeking(found.game, found.player);
    if (!top) return callback({ok:false,error:'You are not looking at a stack.'});
    const { game, player } = found;
    if (!Array.isArray(order) || order.length !== top.length || top.some(id => !order.includes(id)))
      return callback({ok:false,error:'Put the same cards back.'});
    game.decks[game.pendingSequence.stack].splice(0, top.length, ...order);
    game.pendingSequence = null;
    addLog(game, `${player.name} puts them back.`);
    touchGame(game); saveGame(game);
    broadcastState(game);
    callback({ok:true});
  });

  // ── Reroll dice just rolled, or keep them ──────────────────────────────
  // With `kept` set, the request that made the roll runs again and picks up the dice.
  const keepRoll = (player, callback) => {
    const { event, args } = player.heldRoll.resume;
    player.heldRoll.kept = true;
    socket.listeners(event)[0]({ token: player.token, ...args }, callback);
    if (player.heldRoll?.kept) player.heldRoll = null;   // refused after all: don't carry the dice into another roll
  };
  socket.on('game:keepRoll', ({ token }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    if (!found.player.heldRoll) return callback({ok:false,error:'There is no roll to keep.'});
    keepRoll(found.player, callback);
  });
  socket.on('game:reroll', ({ token, itemId, dice }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found, held = player.heldRoll;
    if (!held)                                       return callback({ok:false,error:'There is no roll to change.'});
    if (!rerollItems(game, player).includes(itemId)) return callback({ok:false,error:"You can't use that now."});
    const picked = [...new Set(Array.isArray(dice) ? dice : [])].filter(i => Number.isInteger(i) && i >= 0 && i < held.rolls.length);
    if (!picked.length)                              return callback({ok:false,error:'Pick the dice to reroll.'});
    if (itemId === 'rabbits_foot' && picked.length > 1) return callback({ok:false,error:"The Rabbit's Foot rerolls 1 die."});
    if (itemId === 'lucky_stone') useUp(game, player, itemId);
    else (game.itemsUsed = game.itemsUsed || []).push(itemId);
    const before = held.rolls.join(', ');
    const fresh  = rollDice(picked.length).rolls;
    picked.forEach((i, n) => { held.rolls[i] = fresh[n]; });
    addLog(game, `${player.name} uses the ${cardName(itemId)}: ${before} becomes ${held.rolls.join(', ')} (${heldTotal(held)}).`);
    if (!rerollItems(game, player).length) return keepRoll(player, callback);
    touchGame(game); saveGame(game);
    callback({ok:true, paused:true});
    broadcastState(game);
  });

  // ── Use an item (see itemUse for when and on whom) ─────────────────────
  socket.on('game:useItem', ({ token, itemId, targetId, number }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (!player.items.includes(itemId)) return callback({ok:false,error:'You do not have that item.'});
    const use = itemUse(game, player, itemId);
    if (!use)      return callback({ok:false,error:"That item can't be used like this."});
    if (use.error) return callback({ok:false,error:use.error});
    if (use.targets && !use.targets.some(t => t.id === targetId))
      return callback({ok:false,error:"You can't use it on that explorer."});
    if (use.numbers && !use.numbers.includes(number))
      return callback({ok:false,error:'Pick a number from 0 to 8.'});
    const target = (use.targets && game.players.find(p => p.id === targetId)) || player;
    const onWhom = target.id === player.id ? '' : ` on ${target.name}`;

    let secret;   // only this player gets to see it
    if (itemId === 'dark_dice') {
      const roll = makeRoll(game, player, player.heldRoll || { dice: 3, title: 'Dark Dice', need: cardRules(itemId) });
      if (!roll) return pauseForReroll(game, player, 'game:useItem', { itemId }, callback);
      (game.itemsUsed = game.itemsUsed || []).push(itemId);
      addLog(game, `${player.name} rolls ${roll.total} (${roll.diceList}) with the Dark Dice.`);
      const outcome = darkDice(game, player, roll.total);
      recordRoll(game, 'Dark Dice', [{ playerId: player.id, name: player.name, label: roll.label, rolls: roll.rolls, total: roll.total, outcome }], true);
    } else if (itemId === 'omen_mask') {
      const roll = rollTrait(game, player, 'sanity', 'Mask', 'Needs 4 or more.');
      if (!roll) return pauseForReroll(game, player, 'game:useItem', { itemId }, callback);
      (game.itemsUsed = game.itemsUsed || []).push(itemId);
      const { rolls, total, label, tag, diceList } = roll;
      addLog(game, `${player.name} tries the Mask: Sanity${tag} ${total} (${diceList}), needs 4+.`);
      const lines = total >= 4 ? captureLog(game, () => turnMask(game, player, !player.maskOn)) : ["You can't use the Mask this turn."];
      recordRoll(game, 'Mask', [{ playerId: player.id, name: player.name, label: `${label} — need 4+`, rolls, total, outcome: lines.join(' ') }]);
    } else if (itemId === 'omen_spirit_board') {
      (game.itemsUsed = game.itemsUsed || []).push(itemId);
      const top = describeTop('tiles', game.decks.tiles[0]);
      secret = `The top tile is the ${top.name}. ${top.text}`;
      addLog(game, `${player.name} uses the Spirit Board to look at the top room tile.`);
    } else if (itemId === 'gloves') {
      const [victimId, stolen] = targetId.split(':'), victim = game.players.find(p => p.id === victimId);
      useUp(game, player, itemId);
      addLog(game, `${player.name} uses the Pickpocket's Gloves to take ${victim.name}'s ${cardName(stolen)}.`);
      actItem(game, stolen, 'took');
      loseItem(game, victim, stolen);
      gainItem(game, player, stolen);
      if (stolen === 'blood_dagger') damageDie(game, victim, 'physical', 2);
    } else if (itemId === 'dynamite') {
      const tile = findTileObj(game, targetId), hit = inRoom(game, tile), monsters = blastable(game, tile);
      useUp(game, player, itemId);
      game.attacked = true;
      addLog(game, `${player.name} throws the Dynamite into the ${tile.tileDef.name}! ${[...hit, ...monsters].map(p => p.name).join(', ')} must make a Speed roll of 5+.`);
      const entries = monsters.map(m => {
        const { rolls, total, label } = monsterRoll(m, 'speed'), outcome = total >= 5 ? `${m.name} gets clear.` : stun(game, m);
        addLog(game, `${m.name} rolls ${total}. ${outcome}`);
        return { playerId: null, name: m.name, label, rolls, total, outcome };
      });
      if (entries.length) recordRoll(game, 'Dynamite', entries, true);
      if (hit.length) game.pendingEventRoll = { type: 'group', stat: 'speed', pending: hit.map(p => p.id), results: {}, cardName: 'Dynamite', thresholds: [
        { min: 5, max: 99, effects: [] }, { min: 0, max: 4, effects: [{ type: 'damage', damageType: 'physical', amount: 4 }] }] };
    } else if (itemId === 'omen_dog') {
      const [what, id] = targetId.split(':');
      if (what === 'take') {
        const { tile } = dogRooms(game, player).find(d => d.tile.droppedItems?.includes(id));
        (game.itemsUsed = game.itemsUsed || []).push(itemId);
        tile.droppedItems.splice(tile.droppedItems.indexOf(id), 1);
        actItem(game, id, 'picked up');
        addLog(game, `${player.name}'s Dog fetches the ${cardName(id)} from the ${tile.tileDef.name}.`);
        gainItem(game, player, id);
      } else {
        const rooms = dogRooms(game, player);
        askChoice(game, player, `Where should the Dog leave the ${cardName(id)}?`, [
          ...rooms.map(({ tile, steps }) => ({ id: tile.tileId, label: `${tile.tileDef.name} (${tile.floor} floor, ${steps} away)` })),
          { id: 'cancel', label: 'Never mind' }], { kind: 'dog_leave', itemId: id });
      }
    } else if (itemId === 'adrenaline') {
      useUp(game, player, itemId);
      player.rollBonus = 4;
      addLog(game, `${player.name} uses the Adrenaline Shot: +4 to their next trait roll.`);
    } else if (itemId === 'angel_feather') {
      useUp(game, player, itemId);
      player.calledTotal = number;
      addLog(game, `${player.name} uses the Angel Feather: their next roll will be ${number}.`);
    } else if (itemId === 'idol') {
      (game.itemsUsed = game.itemsUsed || []).push(itemId);
      player.extraDice = 2;
      addLog(game, `${player.name} rubs the Idol: 2 more dice on their next roll.`);
      applyStatEffect(game, player, { type: 'stat_loss', stat: 'sanity', amount: 1 });
    } else if (itemId === 'music_box') {
      (game.itemsUsed = game.itemsUsed || []).push(itemId);
      game.musicOpen = !game.musicOpen;
      addLog(game, `${player.name} ${game.musicOpen ? 'opens' : 'closes'} the Music Box.`);
    } else if (itemId === 'medical_kit' || itemId === 'puzzle_box') {
      const roll = rollTrait(game, player, 'knowledge', cardName(itemId) + onWhom,
        itemId === 'puzzle_box' ? 'Needs 6 or more.' : '8+: 3 points. 6-7: 2 points. 4-5: 1 point. 0-3: nothing.');
      if (!roll) return pauseForReroll(game, player, 'game:useItem', { itemId, targetId }, callback);
      (game.itemsUsed = game.itemsUsed || []).push(itemId);
      const { rolls, total, label, tag, diceList } = roll;
      const lines = [];
      if (itemId === 'puzzle_box') {
        addLog(game, `${player.name} tries to open the Puzzle Box: Knowledge${tag} ${total} (${diceList}), needs 6+.`);
        if (total >= 6) {
          useUp(game, player, itemId);
          lines.push('The box opens!', ...captureLog(game, () => applyStatEffect(game, player, { type: 'draw_item', count: 2 })));
        } else lines.push("It won't open. You can try again next turn.");
      } else {
        const points = total >= 8 ? 3 : total >= 6 ? 2 : total >= 4 ? 1 : 0;
        addLog(game, `${player.name} uses the Medical Kit${onWhom}: Knowledge${tag} ${total} (${diceList}).`);
        lines.push(points ? `Up to ${points} point${points > 1 ? 's' : ''} of healing.` : 'Nothing happens.',
          ...captureLog(game, () => spendHealing(game, player, target, points)));
      }
      recordRoll(game, `${cardName(itemId)}${onWhom}`, [{ playerId: player.id, name: player.name,
        label: label + (itemId === 'puzzle_box' ? ' — need 6+' : ''), rolls, total, outcome: lines.join(' ') }], !!onWhom);
    } else {
      useUp(game, player, itemId);
      addLog(game, `${player.name} uses the ${cardName(itemId)}${onWhom}.`);
      HEAL_ITEMS[itemId].stats.forEach(s => { const n = belowStart(target, s); if (n) raiseTrait(game, target, s, n); });
    }
    touchGame(game); saveGame(game);
    broadcastState(game);
    callback({ok:true, secret});
  });

  // ── Use a Mystic Slide token left in this room (Might roll, once per turn) ──
  socket.on('game:useSlide', ({ token }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (player.id !== game.activePlayerId) return callback({ok:false,error:'Not your turn.'});
    if (game.movesRemaining === null)      return callback({ok:false,error:'Start your turn first.'});
    if (moveError(game, player))           return callback({ok:false,error:moveError(game, player)});
    if (game.pendingCard || game.pendingSequence || game.pendingDamage || game.pendingEventRoll || game.pendingChoice)
      return callback({ok:false,error:'Finish the current step first.'});
    const tile = tileAt(game, player.position);
    if (!tile?.tokens?.includes('slide')) return callback({ok:false,error:'There is no Mystic Slide here.'});
    if (game.slideAttempted) return callback({ok:false,error:'You already tried the Slide this turn.'});
    game.slideAttempted = true;
    addLog(game, `${player.name} tries to use the Mystic Slide.`);
    startSlideRoll(game, player, false);
    touchGame(game); saveGame(game);
    callback({ok:true});
    broadcastState(game);
  });

  // ── Attempt vault (from HUD button while in vault tile) ─────────────────
  socket.on('game:attemptVault', ({ token }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (player.id !== game.activePlayerId) return callback({ok:false,error:'Not your turn.'});
    if (stuckError(player))                return callback({ok:false,error:stuckError(player)});
    const pos  = player.position;
    const tile = game.board[pos.floor]?.[`${pos.x},${pos.y}`];
    if (!tile || tile.tileDef.special !== 'vault') return callback({ok:false,error:'Not in the Vault.'});
    if (tile.vaultEmpty) return callback({ok:false,error:'The Vault is already empty.'});
    if (game.pendingSequence) return callback({ok:false,error:'Another sequence is already in progress.'});
    if (game.vaultAttempted)  return callback({ok:false,error:'You already tried to open the Vault this turn.'});
    game.vaultAttempted = true;
    game.pendingSequence = { type:'vault_attempt', step:'roll', playerId:player.id };
    saveGame(game);
    callback({ok:true});
    broadcastState(game);
  });

  // ── Resolve card ────────────────────────────────────────────────────────
  socket.on('game:resolveCard', ({ token }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (player.id !== game.activePlayerId) return callback({ok:false,error:'Not your turn.'});
    if (!game.pendingCard)                 return callback({ok:false,error:'No card to resolve.'});
    if (game.pendingSequence)              return callback({ok:false,error:'Finish the current step first.'});

    const pc = game.pendingCard;

    endMovement(game);   // the turn itself goes on until the player ends it

    // Omens and items are already in the explorer's hands
    if (pc.cardType !== 'event') {
      game.pendingCard = null;
      if (pc.cardType === 'omen' && !game.hauntTriggered) game.hauntDue = { room: pc.tileName };   // rolled when the turn ends
      addLog(game, `${player.name} keeps the ${pc.card?.name}.`);
      touchGame(game); saveGame(game);
      broadcastState(game);
      callback({ok:true});
      return;
    }

    // Event: run the effect engine
    const card = pc.card;
    const effects = card?.effects;
    game.pendingCard = null;
    addLog(game, `${player.name} draws the Event: ${card?.name}.`);

    if (!effects || effects.type === 'none') {
      touchGame(game); saveGame(game);
      callback({ok:true, needsInteraction: false});
      broadcastState(game);
      return;
    }

    const result = executeEventEffect(game, player, effects, card);
    touchGame(game);

    if (result.needsInteraction) {
      // Broadcast FIRST so client receives new pendingEventRoll/pendingChoice
      // state before the callback fires and potentially clears the modal
      saveGame(game);
      broadcastState(game);
      callback({ok:true, needsInteraction: true, interaction: result.interaction});
    } else {
      saveGame(game);
      broadcastState(game);
      callback({ok:true, needsInteraction: false});
    }
  });

  // ── Submit event roll (stat_roll / dice_roll result from client) ─────────
  socket.on('game:eventRoll', ({ token, roll }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (!game.pendingEventRoll) return callback({ok:false,error:'No event roll pending.'});

    const per = game.pendingEventRoll;

    // Validate this player should be rolling
    if (per.type === 'single' && per.playerId !== player.id)
      return callback({ok:false,error:'Not your roll.'});
    if (per.type === 'group' && !per.pending.includes(player.id))
      return callback({ok:false,error:'Not your roll.'});

    // Perform the actual roll server-side (client just triggers it)
    const stat   = per.stat;
    const target = per.type === 'group'
      ? game.players.find(p => p.id === player.id)
      : game.players.find(p => p.id === per.playerId);

    const res = makeRoll(game, target, player.heldRoll || owedRoll(game, target));
    if (!res) return pauseForReroll(game, player, 'game:eventRoll', {}, callback);
    const { rolls, total, bonus, called, label, diceList, tag } = res;

    if (per.type === 'group') {
      per.results[player.id] = { rolls, total, bonus, called, label };
      per.pending = per.pending.filter(id => id !== player.id);
      addLog(game, `${player.name} rolls ${total} (${diceList})${tag}.`);

      if (per.pending.length === 0) {
        // All rolled — apply effects per player
        const entries = [];
        for (const [pid, res] of Object.entries(per.results)) {
          const p2 = game.players.find(p => p.id === pid);
          if (!p2) continue;
          const lines = captureLog(game, () => applyThresholdEffects(game, p2, per.thresholds, res.total, per.cardName));
          entries.push({ playerId: pid, name: p2.name,
            label: res.label,
            rolls: res.rolls, total: res.total, outcome: lines.join(' ') });
        }
        recordRoll(game, per.cardName, entries);
        game.pendingEventRoll = null;
        if (!startPatioPlacement(game)) startNextPrompt(game);
        saveGame(game);
        callback({ok:true, total, rolls, done:true});
        broadcastState(game);
      } else {
        saveGame(game);
        callback({ok:true, total, rolls, done:false, stillWaiting: per.pending.length});
        broadcastState(game);
      }
    } else {
      // Single player roll
      addLog(game, `${player.name} rolls ${stat ? stat : ''} — ${total} (${diceList})${tag}.`);
      console.log(`[eventRoll] single: player=${player.name} stat=${stat} total=${total} thresholds=${per.thresholds.length}`);
      const lines = captureLog(game, () => applyThresholdEffects(game, target, per.thresholds, total, per.cardName));
      if (per.chain) {
        const passed = total >= per.chain.need;
        per.chain.entries.push({ playerId: target.id, name: `${target.name} — ${capWord(stat)}`, trait: capWord(stat), passed, label, rolls, total,
          outcome: passed ? `Passed (needs ${per.chain.need}+).` : `Fails (needs ${per.chain.need}+). ${lines.join(' ')}` });
        nextHangedRoll(game, target);
        saveGame(game);
        callback({ok:true, total, rolls});
        return broadcastState(game);
      }
      recordRoll(game, per.cardName, [{ playerId: target.id, name: target.name, label, rolls, total, outcome: lines.join(' ') }], affectsOthers(per.thresholds, total));
      game.pendingEventRoll = null;
      console.log(`[eventRoll] after apply: pendingDamage=${!!game.pendingDamage} pendingChoice=${!!game.pendingChoice}`);
      if (!startPatioPlacement(game)) startNextPrompt(game);
      saveGame(game);
      callback({ok:true, total, rolls});
      broadcastState(game);
    }
  });

  // ── Submit event choice (player_choice interaction) ──────────────────────
  socket.on('game:eventChoice', ({ token, choiceId }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (!game.pendingChoice) return callback({ok:false,error:'No choice pending.'});
    if (game.pendingChoice.playerId !== player.id) return callback({ok:false,error:'Not your choice.'});

    const pc = game.pendingChoice;
    if (pc.action) {
      if (!pc.choices.some(c => c.id === choiceId)) return callback({ok:false,error:'Pick one of the choices shown.'});
      game.pendingChoice = null;
      CHOICE_ACTIONS[pc.action.kind](game, player, pc.action, choiceId);
      touchGame(game); saveGame(game);
      broadcastState(game);
      return callback({ok:true});
    }
    if (pc.heal) {   // Medical Kit: one point at a time, and your turn carries on
      if (!pc.choices.some(c => c.id === choiceId)) return callback({ok:false,error:'Pick one of the traits shown.'});
      const target = game.players.find(p => p.id === pc.heal.targetId);
      game.pendingChoice = null;
      raiseTrait(game, target, choiceId, 1);
      spendHealing(game, player, target, pc.heal.points - 1);
      touchGame(game); saveGame(game);
      broadcastState(game);
      return callback({ok:true});
    }
    game.pendingChoice = null;
    addLog(game, `${player.name} chooses: ${choiceId}.`);

    // Execute the chosen branch
    const branch = pc.branches?.[choiceId];
    if (branch) {
      const result = executeEventEffect(game, player, branch, pc.cardName);
      if (result.needsInteraction) {
        saveGame(game);
        // Broadcast FIRST so client gets new state before callback fires
        broadcastState(game);
        callback({ok:true, needsInteraction:true, interaction:result.interaction});
        return;
      }
    }
    startNextPrompt(game);
    saveGame(game);
    broadcastState(game);
    callback({ok:true});
  });

  // ── Discard item for event ───────────────────────────────────────────────
  socket.on('game:discardItem', ({ token, itemId }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (!game.pendingItemDiscard) return callback({ok:false,error:'No item discard pending.'});
    if (game.pendingItemDiscard.playerId !== player.id) return callback({ok:false,error:'Not your discard.'});

    const idx = player.items.indexOf(itemId);
    if (idx === -1) return callback({ok:false,error:'You do not have that item.'});

    if (game.pendingItemDiscard.mode === 'drop') {
      if (!canDrop(itemId)) return callback({ok:false,error:"That can't be dropped."});
      game.pendingItemDiscard = null;
      dropInEntranceHall(game, player, itemId);
      startNextPrompt(game);
      touchGame(game); saveGame(game);
      broadcastState(game);
      return callback({ok:true});
    }

    if (!isItemCard(itemId)) return callback({ok:false,error:'It has to be an item card, not an omen.'});
    addLog(game, `${player.name} shuffles the ${cardName(itemId)} back into the item deck.`);
    loseItem(game, player, itemId);
    shuffleIntoDeck(game, itemId);

    // Apply any follow-up effect (e.g. gain 1 Knowledge)
    const followUp = game.pendingItemDiscard.followUp;
    game.pendingItemDiscard = null;
    if (followUp) applyStatEffect(game, player, followUp);

    touchGame(game); saveGame(game);
    callback({ok:true});
    broadcastState(game);
  });

  // ── Apply damage ────────────────────────────────────────────────────────
  socket.on('game:applyDamage', ({ token, stat, amount }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (!game.pendingDamage || game.pendingDamage.playerId !== player.id) return callback({ok:false,error:'No pending damage for you.'});
    const pd = game.pendingDamage;
    const statCat = ['speed','might'].includes(stat) ? 'physical' : 'mental';
    if (pd.type !== 'any' && pd.type !== statCat) return callback({ok:false,error:`Must take ${pd.type} damage.`});
    if (damageOnly(game) && stat !== damageOnly(game)) return callback({ok:false,error:`This damage lowers ${capWord(damageOnly(game))}.`});
    const delta  = -Math.min(1, pd.remaining);
    const result = adjustStat(player, stat, delta, game.hauntTriggered);
    pd.remaining += delta;
    addLog(game, `${player.name} takes 1 ${stat} damage (now ${result.newValue}).`);
    if (pd.remaining <= 0) releaseDamage(game);
    if (game.startingTurn === player.id && !game.pendingDamage) beginTurn(game, player);
    touchGame(game); saveGame(game);
    callback({ok:true});
    broadcastState(game);
  });

  // ── End turn ────────────────────────────────────────────────────────────
  socket.on('game:endTurn', ({ token }, callback) => {
    const found = getPlayerByToken(token);
    if (!found) return callback({ok:false,error:'Player not found.'});
    const { game, player } = found;
    if (player.id !== game.activePlayerId) return callback({ok:false,error:'Not your turn.'});
    if (game.pendingCard)   return callback({ok:false,error:`Resolve the ${game.pendingCard.cardType} card first.`});
    if (game.pendingDamage) return callback({ok:false,error:'Resolve pending damage first.'});
    if (game.pendingSequence || game.pendingEventRoll || game.pendingChoice || game.pendingItemDiscard)
      return callback({ok:false,error:'Finish the current step first.'});

    // Ending an unstarted turn would dodge the damage
    if (game.movesRemaining === null && hasDebuff(player, 'grave_dirt'))
      return callback({ok:false,error:'Start your turn first: the Grave Dirt deals its damage.'});

    // Can't end turn on the Coal Chute — should never happen due to teleport, but safety check
    const pos = player.position;
    const currentTile = game.board[pos.floor]?.[`${pos.x},${pos.y}`];
    if (currentTile?.tileDef?.special === 'coal_chute') {
      return callback({ok:false, error:'You cannot end your turn on the Coal Chute.'});
    }

    // Parked on the Mystic Elevator all turn without moving: it moves at the end of the turn
    const parked = tileAt(game, pos);
    if (parked?.tileDef?.special === 'mystic_elevator' && !game.elevatorUsed && !game.movedThisTurn) {
      game.elevatorUsed = true;
      game.pendingSequence = {
        type: 'elevator', step: 'roll', playerId: player.id,
        tileKey: `${pos.x},${pos.y}`, fromFloor: pos.floor, endTurnAfter: true,
      };
      addLog(game, `${player.name} ends their turn in the Mystic Elevator — it hums to life…`);
      saveGame(game);
      callback({ok:true, pendingSequence: game.pendingSequence});
      broadcastState(game);
      return;
    }

    // Also can't end turn with moves remaining if player hasn't acted yet (movesRemaining === null means unstarted)
    // movesRemaining = 0 is fine — player used all moves or was stopped by a card

    finishTurn(game); touchGame(game); saveGame(game);
    callback({ok:true});
    broadcastState(game);
  });

  // ── Disconnect ──────────────────────────────────────────────────────────
  socket.on('disconnect', () => {
    for (const game of Object.values(games)) {
      const p = game.players.find(p => p.socketId === socket.id);
      if (!p) continue;
      p.connected = false;
      if (game.phase === 'lobby') {
        if (p.isHost) {
          const next = game.players.find(pl => pl.id!==p.id && pl.connected);
          if (next) { next.isHost=true; p.isHost=false; }
        }
        io.to(game.code).emit('lobby:state', lobbyStateFor(game));
      } else { broadcastState(game); }
      break;
    }
  });
});

const SCENARIOS = {
  1: require('./haunts/01-mummy')({ addLog, addMonster, askChoice, busy, cardName, tileAt, findTileObj, roomsNextTo, sameTile, sameRoom,
    loseItem, gainItem, actItem, actError, handError, inDeck, placeCompanion, endGame, saveGame }),
};

loadSavedGames();
server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🏚  Betrayal server running on http://0.0.0.0:${PORT}\n`);
});

// Lets tests drive the server in-process; has no effect when run with `node server/index.js`
if (require.main !== module) module.exports = { games, io, server, publicState, determineTraitor, addMonster };
