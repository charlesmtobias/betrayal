const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { newGame, enterRoom, setTrait, holdEvent, publicState, view, withDice, shutdown } = require('./helpers');
after(shutdown);

const TRAITS = ['speed', 'might', 'sanity', 'knowledge'];
const use  = (send, i, itemId, more = {}) => send(i, 'game:useItem', { itemId, ...more });
const values = (p) => TRAITS.map(s => p.stats[s].value);
const card = (type, id) => require('../server/data/cards.json')[`${type}s`].find(c => c.id === id);

// Ann's turn has started, every trait is 4, and she holds these items. Bob is in the room, Cat isn't.
async function holding(items, { start = true } = {}) {
  const g = await newGame();
  const [ann, bob] = g.players;
  g.players.forEach(p => TRAITS.forEach(s => setTrait(p, s, 4)));
  g.tile = enterRoom(g.game, ann, 'dining_room');
  bob.position = { ...ann.position };
  ann.items = [...items];
  if (start) await g.send(0, 'game:roll');
  return g;
}

// ── Always on ──
test('Armor takes 1 off each lot of physical damage, and nothing off mental', async () => {
  const { game, players: [ann], send } = await holding(['armor']);
  game.pendingEventRoll = { type: 'single', playerId: ann.id, stat: null, dice: 1, endsTurn: false, cardName: 'Test', thresholds: [{ min: 0, max: 99, effects: [
    { type: 'damage', damageType: 'physical', amount: 3 }, { type: 'damage', damageType: 'physical', amount: 1 }, { type: 'damage', damageType: 'mental', amount: 2 }] }] };
  await send(0, 'game:eventRoll');
  assert.deepEqual([game.pendingDamage, ...game.damageQueue].map(d => [d.type, d.amount]), [['physical', 2], ['mental', 2]]);
});

test('Armor: Grave Dirt, end of turn in the Furnace Room, and attacks', async () => {
  const { game, players: [ann, bob, cat], send } = await holding(['armor'], { start: false });
  ann.activeDebuffs = ['grave_dirt'];
  assert.equal((await send(0, 'game:roll')).moves, 4, 'the turn starts at once');
  assert.equal(game.pendingDamage, null);
  enterRoom(game, ann, 'furnace_room', { x: 25 });
  await send(0, 'game:endTurn');
  assert.equal(game.pendingDamage, null);
  assert.equal(game.activePlayerId, bob.id);

  game.pendingSequence = { type: 'npc_attack', step: 'defender_roll', playerId: ann.id, attackerId: cat.id, defenderId: ann.id, name: 'X',
    dice: 4, defendStat: 'might', damageType: 'physical', attackRoll: { rolls: [2, 1], total: 3 }, onDamage: [] };
  await withDice(0, () => send(0, 'game:advanceSequence'));
  assert.equal(game.pendingDamage.amount, 2);
  assert.match(game.rollResult.entries[1].outcome, /must take 2 physical damage \(Armor absorbs 1\)/);
});

test('Amulet and Bell raise traits when drawn, lower them when lost, and end Grave Dirt', async () => {
  const { game, players: [ann], send } = await holding([]);
  ann.activeDebuffs = ['grave_dirt'];
  game.decks.item = ['amulet', 'bell'];
  game.pendingEventRoll = { type: 'single', playerId: ann.id, stat: null, dice: 1, endsTurn: false, cardName: 'Test', thresholds: [{ min: 0, max: 99, effects: [{ type: 'draw_item', count: 2 }] }] };
  await send(0, 'game:eventRoll');
  assert.deepEqual(ann.items, ['amulet', 'bell']);
  assert.deepEqual(values(ann), [5, 5, 6, 5]);
  assert.deepEqual(ann.activeDebuffs, []);
  game.pendingItemDiscard = { playerId: ann.id, mode: 'drop' };
  await send(0, 'game:discardItem', { itemId: 'amulet' });
  assert.deepEqual(values(ann), [2, 2, 3, 2]);
});

test('omens still give their traits once when drawn', async () => {
  const { tile, players: [ann], send } = await holding([]);
  for (const [id, expect] of [['omen_book', [4, 4, 4, 6]], ['omen_madman', [4, 6, 3, 4]], ['omen_dog', [4, 5, 5, 4]]]) {
    TRAITS.forEach(s => setTrait(ann, s, 4));
    ann.items = [];
    // lying in the room is the same path as every other way of getting a card
    tile.droppedItems = [id];
    assert.equal((await send(0, 'game:pickUp', { itemId: id })).ok, true);
    assert.deepEqual(values(ann), expect, id);
  }
});

test('Bell, Book, and Candle: 2 in each trait together, lost with the first of them only', async () => {
  const { game, tile, players: [ann], send } = await holding(['omen_book', 'candle']);
  tile.droppedItems = ['bell'];
  await send(0, 'game:pickUp', { itemId: 'bell' });
  assert.deepEqual(values(ann), [6, 6, 7, 6]);           // +2 each, and 1 Sanity from the Bell
  const drop = async (itemId) => { game.activePlayerId = ann.id; game.pendingItemDiscard = { playerId: ann.id, mode: 'drop' }; await send(0, 'game:discardItem', { itemId }); };
  await drop('candle');
  assert.deepEqual(values(ann), [4, 4, 5, 4]);
  await drop('bell');
  assert.deepEqual(values(ann), [4, 4, 4, 4]);
});

test('Candle: 1 more die on trait rolls of an event you drew, and only those', async () => {
  const { game, players: [ann, bob], send } = await holding(['candle']);
  holdEvent(game, 'grave_dirt');
  await send(0, 'game:resolveCard');
  assert.deepEqual([publicState(game).pendingEventRoll.dice, publicState(game).pendingEventRoll.note], [5, 'Candle +1']);
  assert.equal((await send(0, 'game:eventRoll')).rolls.length, 5);

  setTrait(ann, 'might', 4);
  // A group event drawn by Bob gives Ann's Candle nothing
  game.pendingEventRoll = { type: 'group', stat: 'might', drawnBy: bob.id, pending: [ann.id, bob.id], results: {}, thresholds: [], cardName: 'Test' };
  assert.equal((await send(0, 'game:eventRoll')).rolls.length, 4);
});

test('Candle does not count when defending: that is not a trait roll', async () => {
  const { game, players: [ann, , cat], send } = await holding(['candle']);
  holdEvent(game, 'creepy_puppet');
  await send(0, 'game:resolveCard');
  assert.equal(game.pendingSequence.playerId, cat.id);
  await send(2, 'game:advanceSequence');
  assert.equal(publicState(game).players.find(p => p.id === ann.id).owedRoll.dice, 4);
  await send(0, 'game:advanceSequence');
  assert.equal(game.rollResult.entries[1].rolls.length, 4);
});

// ── Before the roll ──
test('Idol: 2 more dice up to 8, costs 1 Sanity, once per turn', async () => {
  const { game, players: [ann], send } = await holding(['idol', 'puzzle_box']);
  setTrait(ann, 'knowledge', 7);
  assert.equal((await use(send, 0, 'idol')).ok, true);
  assert.equal(ann.stats.sanity.value, 3);
  await withDice(0, () => use(send, 0, 'puzzle_box'));
  assert.equal(game.rollResult.entries[0].rolls.length, 8);
  assert.equal(ann.extraDice, 0);
  assert.match((await use(send, 0, 'idol')).error, /Already used/);
  assert.deepEqual(ann.items, ['idol', 'puzzle_box'], 'kept');
});

test('Idol on a Sanity roll already on screen: the lost Sanity counts', async () => {
  const { game, players: [ann], send } = await holding(['idol']);
  game.pendingEventRoll = { type: 'single', playerId: ann.id, stat: 'sanity', dice: 4, thresholds: [], cardName: 'Test' };
  await use(send, 0, 'idol');
  assert.deepEqual([publicState(game).pendingEventRoll.dice, publicState(game).pendingEventRoll.note], [5, 'Idol +2']);
  assert.equal((await send(0, 'game:eventRoll')).rolls.length, 5);
});

test('Idol works on an event\'s plain dice, but not on the Mystic Elevator', async () => {
  const { game, players: [ann], send } = await holding(['idol']);
  game.pendingSequence = { type: 'elevator', step: 'roll', playerId: ann.id, tileKey: '20,20', fromFloor: 'ground' };
  assert.match((await use(send, 0, 'idol')).error, /Finish/);
  game.pendingSequence = null;
  game.pendingEventRoll = { type: 'single', playerId: ann.id, stat: null, dice: 2, thresholds: [], cardName: 'Test' };
  await use(send, 0, 'idol');
  assert.equal((await send(0, 'game:eventRoll')).rolls.length, 4);
});

test('Angel Feather: the number replaces the dice, once, on any kind of roll', async () => {
  const { game, players: [ann], send } = await holding(['angel_feather', 'puzzle_box']);
  for (const number of [9, -1, 1.5, '6', undefined]) assert.match((await use(send, 0, 'angel_feather', { number })).error, /0 to 8/);
  await use(send, 0, 'angel_feather', { number: 5 });
  assert.deepEqual(ann.items, ['puzzle_box']);
  await use(send, 0, 'puzzle_box');
  assert.deepEqual([game.rollResult.entries[0].total, game.rollResult.entries[0].rolls], [5, []]);
  assert.match(game.rollResult.entries[0].label, /Angel Feather/);
  game.itemsUsed = [];
  await withDice(0, () => use(send, 0, 'puzzle_box'));
  assert.equal(game.rollResult.entries[0].total, 0);
});

test('Angel Feather on the haunt roll', async () => {
  const { game, players: [ann, bob], send } = await holding(['angel_feather']);
  game.omenCount = 6;
  game.hauntDue = { room: 'Library' };
  await send(0, 'game:endTurn');
  assert.equal((await use(send, 0, 'angel_feather', { number: 6 })).ok, true);
  assert.equal((await send(0, 'game:advanceSequence')).hauntTriggered, false);
  assert.deepEqual([game.phase, game.activePlayerId], ['exploration', bob.id]);
  assert.equal(ann.calledTotal, null);
});

// ── After the roll ──
test('Lucky Stone: pick dice, reroll once, and the item is gone', async () => {
  const { game, players: [ann], send } = await holding(['lucky_stone', 'puzzle_box']);
  game.decks.item = ['axe', 'bell', 'candle'];
  const first = await withDice([0, 1, 0, 2], () => use(send, 0, 'puzzle_box'));
  assert.deepEqual([first.paused, ann.heldRoll.rolls, ann.items.length], [true, [0, 1, 0, 2], 2]);
  assert.equal(game.rollResult, null, 'nothing has happened yet');
  assert.match((await send(0, 'game:reroll', { itemId: 'lucky_stone', dice: [] })).error, /Pick/);
  assert.match((await send(0, 'game:reroll', { itemId: 'lucky_stone', dice: [7, 'a'] })).error, /Pick/);
  await withDice(2, () => send(0, 'game:reroll', { itemId: 'lucky_stone', dice: [0, 2, 2] }));
  assert.equal(ann.heldRoll, null);
  assert.deepEqual([game.rollResult.entries[0].rolls, game.rollResult.entries[0].total], [[2, 1, 2, 2], 7]);
  assert.deepEqual(ann.items, ['axe', 'bell'], 'the box opened');
  assert.deepEqual(game.usedItems, ['lucky_stone', 'puzzle_box']);
});

test('keeping a roll uses the same dice and keeps the item', async () => {
  const { game, players: [ann], send } = await holding(['lucky_stone']);
  holdEvent(game, 'grave_dirt');
  await send(0, 'game:resolveCard');
  await withDice(1, () => send(0, 'game:eventRoll'));
  assert.ok(game.pendingEventRoll);
  await withDice(0, () => send(0, 'game:keepRoll'));
  assert.equal(game.rollResult.entries[0].total, 4);
  assert.equal(ann.stats.might.value, 5);
  assert.deepEqual([ann.items, ann.heldRoll, game.pendingEventRoll], [['lucky_stone'], null, null]);
  assert.match((await send(0, 'game:keepRoll')).error, /no roll/);
});

test('nothing else can be done until the roll is settled', async () => {
  const { game, players: [ann], send } = await holding(['lucky_stone', 'medical_kit']);
  setTrait(ann, 'might', 1);
  await withDice(0, () => use(send, 0, 'medical_kit', { targetId: ann.id }));
  assert.ok(ann.heldRoll);
  for (const [event, data] of [['game:endTurn'], ['game:move', { x: 20, y: 19, floor: 'ground' }], ['game:useItem', { itemId: 'medical_kit', targetId: ann.id }]])
    assert.match((await send(0, event, data)).error, /Decide about your roll/);
  assert.equal(game.activePlayerId, ann.id);
  await send(0, 'game:keepRoll');
  assert.equal((await send(0, 'game:endTurn')).ok, true);
});

test('Rabbit\'s Foot: 1 die, once, only on your own turn', async () => {
  const { game, players: [ann, bob], send } = await holding(['rabbits_foot', 'puzzle_box']);
  await withDice(0, () => use(send, 0, 'puzzle_box'));
  assert.match((await send(0, 'game:reroll', { itemId: 'rabbits_foot', dice: [0, 1] })).error, /1 die/);
  assert.match((await send(0, 'game:reroll', { itemId: 'lucky_stone', dice: [0] })).error, /can't use/);
  await withDice(2, () => send(0, 'game:reroll', { itemId: 'rabbits_foot', dice: [3] }));
  assert.deepEqual(game.rollResult.entries[0].rolls, [0, 0, 0, 2]);
  assert.deepEqual(ann.items, ['rabbits_foot', 'puzzle_box']);
  game.itemsUsed = ['rabbits_foot'];
  await use(send, 0, 'puzzle_box');
  assert.equal(ann.heldRoll, null, 'used this turn: no more asking');

  game.itemsUsed = []; game.activePlayerId = bob.id;
  game.pendingEventRoll = { type: 'group', stat: 'might', pending: game.players.map(p => p.id), results: {}, thresholds: [], cardName: 'Test' };
  await send(0, 'game:eventRoll');
  assert.equal(ann.heldRoll, null, "not on Bob's turn");
});

test('both reroll items on one roll, with the Adrenaline Shot counted once', async () => {
  const { game, players: [ann], send } = await holding(['rabbits_foot', 'lucky_stone', 'adrenaline', 'puzzle_box']);
  await use(send, 0, 'adrenaline');
  await withDice(0, () => use(send, 0, 'puzzle_box'));
  assert.equal(publicState(game).players.find(p => p.id === ann.id).heldRoll.total, 4);
  await withDice(1, () => send(0, 'game:reroll', { itemId: 'rabbits_foot', dice: [0] }));
  assert.ok(ann.heldRoll, 'the stone can still be used');
  await withDice(0, () => send(0, 'game:reroll', { itemId: 'lucky_stone', dice: [1, 2] }));
  assert.equal(game.rollResult.entries[0].total, 5);
});

test('a group roll goes on around someone deciding on a reroll', async () => {
  const { game, players: [ann, bob, cat], send } = await holding(['lucky_stone']);
  bob.items = ['rabbits_foot'];
  game.pendingEventRoll = { type: 'group', stat: 'might', pending: game.players.map(p => p.id), results: {}, thresholds: [], cardName: 'Test' };
  await withDice(1, () => send(0, 'game:eventRoll'));
  await send(1, 'game:eventRoll'); await send(2, 'game:eventRoll');
  assert.deepEqual(game.pendingEventRoll.pending, [ann.id]);
  assert.ok(game.pendingEventRoll.results[cat.id]);
  await send(0, 'game:keepRoll');
  assert.equal(game.pendingEventRoll, null);
  assert.equal(game.rollResult.entries.find(e => e.playerId === ann.id).total, 4);
});

test('rerolls work on every kind of roll', async () => {
  const setups = {
    collapsed: (g, a) => { g.pendingSequence = { type: 'collapsed_room', step: 'roll', playerId: a.id, floor: 'ground', x: 20, y: 20 }; },
    barrier:   (g, a) => { g.pendingSequence = { type: 'barrier_cross', step: 'roll', playerId: a.id, stat: 'might', target: 3, tileName: 'Tower' }; },
    exit:      (g, a) => { g.pendingSequence = { type: 'exit_roll', step: 'roll', playerId: a.id, stat: 'might', target: 3, lose: 'speed', tileName: 'Junk Room' }; },
    elevator:  (g, a) => { g.pendingSequence = { type: 'elevator', step: 'roll', playerId: a.id, tileKey: '20,20', fromFloor: 'ground' }; },
    attacker:  (g, a, b) => { g.pendingSequence = { type: 'npc_attack', step: 'attacker_roll', playerId: a.id, attackerId: a.id, defenderId: b.id, name: 'X', dice: 4, defendStat: 'might', damageType: 'physical', onDamage: [] }; },
    vault:     (g, a) => { g.pendingSequence = { type: 'vault_attempt', step: 'roll', playerId: a.id }; },
    music:     (g, a) => { g.pendingSequence = { type: 'music_box', step: 'roll', playerId: a.id }; },
  };
  const { game, players: [ann, bob], send } = await holding(['lucky_stone']);
  for (const [name, set] of Object.entries(setups)) {
    game.activePlayerId = ann.id;
    set(game, ann, bob);
    const step = game.pendingSequence.step;
    await withDice(2, () => send(0, 'game:advanceSequence'));
    assert.ok(ann.heldRoll, `${name}: held`);
    assert.equal(game.pendingSequence.step, step, `${name}: nothing has happened yet`);
    assert.equal((await send(0, 'game:keepRoll')).ok, true, name);
    assert.equal(ann.heldRoll, null, `${name}: settled`);
  }
  game.pendingSequence = null; game.activePlayerId = ann.id; game.movesRemaining = 4;
  bob.activeDebuffs = ['webs'];
  await withDice(2, () => send(0, 'game:freeAttempt', { targetId: bob.id }));
  assert.deepEqual(bob.activeDebuffs, ['webs']);
  assert.equal((await send(0, 'game:keepRoll')).freed, true);

  ann.items = ['lucky_stone'];   // the Vault above gave random items
  game.omenCount = 1;
  game.hauntDue = { room: 'Library' };
  await send(0, 'game:endTurn');
  await withDice(0, () => send(0, 'game:advanceSequence'));
  assert.equal(game.phase, 'exploration', 'the haunt waits for the decision');
  await withDice(2, () => send(0, 'game:reroll', { itemId: 'lucky_stone', dice: [0] }));
  assert.equal(game.phase, 'exploration');
  assert.equal(game.rollResult.entries[0].total, 2);
});

// ── Events that used to roll by themselves ──
test('Hanged Men: one roll at a time; all passed gives a choice of trait', async () => {
  for (const [face, after] of [[1, [5, 4, 4, 4]], [0, [3, 3, 3, 3]]]) {
    const { game, players: [ann, bob], send } = await holding([]);
    holdEvent(game, 'hanged_men');
    await send(0, 'game:resolveCard');
    for (const stat of TRAITS) {
      assert.equal(game.pendingEventRoll.stat, stat);
      await withDice(face, () => send(0, 'game:eventRoll'));
    }
    if (face) await send(0, 'game:eventChoice', { choiceId: 'speed' });
    assert.deepEqual(values(ann), after);
    assert.equal((await send(0, 'game:endTurn')).ok, true, 'the turn stays open until it is ended');
    assert.equal(game.activePlayerId, bob.id);
  }
});

test('Disquieting Sounds: you roll it yourself', async () => {
  const { game, players: [ann, bob], send } = await holding([]);
  game.omenCount = 6;
  holdEvent(game, 'disquieting_sounds');
  await send(0, 'game:resolveCard');
  assert.equal(game.activePlayerId, ann.id);
  await withDice(1, () => send(0, 'game:eventRoll'));
  assert.equal(ann.stats.sanity.value, 5);
  assert.equal((await send(0, 'game:endTurn')).ok, true, 'the turn stays open until it is ended');
  assert.equal(game.activePlayerId, bob.id);
});

test('Whoops! and the Mirror only take item cards, and the traits go too', async () => {
  const { game, players: [ann], send } = await holding(['omen_book', 'bell']);
  holdEvent(game, 'whoops');
  await send(0, 'game:resolveCard');
  assert.deepEqual([ann.items, ann.stats.sanity.value], [['omen_book'], 3]);
  assert.ok(game.decks.item.includes('bell'));

  game.activePlayerId = ann.id;
  ann.items = ['omen_ring', 'axe'];
  holdEvent(game, 'image_in_the_mirror_2');
  await send(0, 'game:resolveCard');
  assert.deepEqual(publicState(game).pendingItemDiscard.itemIds, ['axe']);
  assert.match((await send(0, 'game:discardItem', { itemId: 'omen_ring' })).error, /item card/);
  await send(0, 'game:discardItem', { itemId: 'axe' });
  assert.equal(ann.stats.knowledge.value, 5, 'gains 1 Knowledge');
});

// ── Music Box ──
test('Music Box: whoever starts a turn in its room rolls; failing ends the turn', async () => {
  const { game, players: [, , cat], send } = await holding(['music_box']);
  await use(send, 0, 'music_box');
  assert.equal(game.musicOpen, true);
  assert.equal(game.pendingSequence, null, 'opening it is safe for you this turn');
  assert.match((await use(send, 0, 'music_box')).error, /Already used/);
  await send(0, 'game:endTurn');
  await send(1, 'game:roll');
  assert.equal(game.pendingSequence?.type, 'music_box');
  assert.equal((await send(1, 'game:endTurn')).ok, false);
  await withDice(0, () => send(1, 'game:advanceSequence'));
  assert.equal(game.activePlayerId, cat.id);
  await send(2, 'game:roll');
  assert.equal(game.pendingSequence, null, 'Cat is somewhere else');
});

test('Music Box: passing lets you play on, and you are not asked again in the same room', async () => {
  const { game, players: [, bob], send } = await holding(['music_box']);
  await use(send, 0, 'music_box');
  await send(0, 'game:endTurn');
  await send(1, 'game:roll');
  await withDice(1, () => send(1, 'game:advanceSequence'));
  assert.deepEqual([game.pendingSequence, game.activePlayerId, game.movesRemaining], [null, bob.id, 4]);
  await send(1, 'game:pickUp', { itemId: 'none' });
  await send(1, 'game:rejoin');
  assert.equal(game.pendingSequence, null);
});

test('Music Box: its mesmerized holder drops it, still open, and walking in means rolling', async () => {
  const { game, tile, players: [ann, bob, cat], send } = await holding(['music_box']);
  game.musicOpen = true;
  game.activePlayerId = ann.id; game.movesRemaining = null; game.musicRoom = null;
  await send(0, 'game:roll');
  await withDice(0, () => send(0, 'game:advanceSequence'));
  assert.deepEqual([ann.items, tile.droppedItems, game.musicOpen, game.activePlayerId], [[], ['music_box'], true, bob.id]);

  enterRoom(game, cat, 'dusty_hall', { x: 20, y: 19 });
  game.activePlayerId = cat.id;
  await send(2, 'game:roll');
  assert.equal(game.pendingSequence, null);
  assert.equal((await send(2, 'game:move', { x: 20, y: 20, floor: 'ground' })).ok, true);
  assert.equal(game.pendingSequence?.type, 'music_box');
});

// ── What players see ──
test('roll prompt: Idol and Angel Feather buttons', async () => {
  const { game, players: [ann], send } = await holding(['idol', 'angel_feather']);
  holdEvent(game, 'grave_dirt');
  await send(0, 'game:resolveCard');
  const v = view(game, ann.id);
  v.read('.boost-btn[data-item="idol"]').click();
  assert.deepEqual(v.sent.at(-1), ['game:useItem', { token: 't', itemId: 'idol' }]);
  v.read('.boost-btn[data-item="angel_feather"]').click();
  v.read('.boost-numbers button:nth-child(7)').click();
  assert.deepEqual(v.sent.at(-1), ['game:useItem', { token: 't', itemId: 'angel_feather', number: 6 }]);
  await use(send, 0, 'idol'); await use(send, 0, 'angel_feather', { number: 6 });
  v.update();
  assert.equal(v.read('.boost-btn'), null);
  assert.match(v.text('#event-sheet'), /this roll will be 6.*Idol/);
  v.close();
});

test('reroll pop-up: pick dice, keep picks while others act, and nobody else sees it', async () => {
  const { game, players: [ann, bob], send } = await holding(['rabbits_foot', 'lucky_stone', 'puzzle_box']);
  await withDice([0, 1, 2, 0], () => use(send, 0, 'puzzle_box'));
  const v = view(game, ann.id), other = view(game, bob.id);
  assert.equal(other.read('#hold-modal.visible'), null);
  assert.match(v.text('#hold-modal.visible'), /Puzzle Box *3 *Needs 6 or more/);
  const foot = () => v.read('.hold-use[data-item="rabbits_foot"]').disabled, stone = () => v.read('.hold-use[data-item="lucky_stone"]').disabled;
  assert.deepEqual([foot(), stone()], [true, true]);
  v.read('.hold-die[data-die="0"]').click();
  v.update();
  assert.deepEqual([foot(), stone()], [false, false]);
  v.read('.hold-die[data-die="3"]').click();
  assert.deepEqual([foot(), stone()], [true, false]);
  v.read('.hold-use[data-item="lucky_stone"]').click();
  assert.deepEqual(v.sent.at(-1), ['game:reroll', { token: 't', itemId: 'lucky_stone', dice: [0, 3] }]);
  await send(0, 'game:keepRoll');
  v.update();
  assert.equal(v.read('#hold-modal.visible'), null);
  v.close(); other.close();
});
