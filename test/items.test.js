const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { newGame, enterRoom, setTrait, holdEvent, view, withDice, shutdown } = require('./helpers');
after(shutdown);

const use = (send, i, itemId, targetId) => send(i, 'game:useItem', { itemId, targetId });
// Move a trait up or down from its starting value, on the character's own track
function shift(player, stat, by) {
  const s = player.stats[stat];
  s.index += by; s.value = s.track[s.index];
}
const snapshot = (p) => Object.fromEntries(Object.entries(p.stats).map(([k, s]) => [k, s.index]));

// Ann's turn has started, she holds these items, and Bob is in the room with her. Cat is elsewhere.
async function holding(items, { start = true } = {}) {
  const g = await newGame();
  const [ann, bob] = g.players;
  enterRoom(g.game, ann, 'library');
  bob.position = { ...ann.position };
  ann.items = [...items];
  g.begin = g.players.map(snapshot);
  if (start) await g.send(0, 'game:roll');
  return g;
}

test('Healing Salve restores Might and Speed to their starting values, and is used up', async () => {
  const { game, players: [ann], send, begin } = await holding(['healing_salve']);
  shift(ann, 'might', -2); shift(ann, 'speed', -1); shift(ann, 'sanity', -1);
  const moves = game.movesRemaining;
  assert.equal((await use(send, 0, 'healing_salve', ann.id)).ok, true);
  assert.equal(ann.stats.might.index, begin[0].might);
  assert.equal(ann.stats.speed.index, begin[0].speed);
  assert.equal(ann.stats.sanity.index, begin[0].sanity - 1, 'not a mental heal');
  assert.deepEqual(ann.items, []);
  assert.deepEqual(game.usedItems, ['healing_salve']);
  assert.equal(game.decks.item.filter(id => id === 'healing_salve').length, 1, 'the deck itself is untouched');
  assert.deepEqual([game.activePlayerId, game.movesRemaining], [ann.id, moves], 'the turn carries on');
});

test('Healing Salve never lowers a trait that is above its starting value', async () => {
  const { players: [ann], send, begin } = await holding(['healing_salve']);
  shift(ann, 'might', 1); shift(ann, 'speed', -1);
  await use(send, 0, 'healing_salve', ann.id);
  assert.deepEqual([ann.stats.might.index, ann.stats.speed.index], [begin[0].might + 1, begin[0].speed]);
});

test('Salve and Smelling Salts need the same room', async () => {
  const { players: [ann, bob, cat], send, begin } = await holding(['healing_salve', 'salts']);
  shift(cat, 'might', -1); shift(cat, 'knowledge', -2); shift(bob, 'might', -1);
  assert.match((await use(send, 0, 'healing_salve', cat.id)).error, /that explorer/);
  assert.equal((await use(send, 0, 'healing_salve', bob.id)).ok, true);
  assert.equal(bob.stats.might.index, begin[1].might);
  assert.equal((await use(send, 0, 'salts', cat.id)).ok, false);
  cat.position = { ...ann.position };
  assert.equal((await use(send, 0, 'salts', cat.id)).ok, true);
  assert.equal(cat.stats.knowledge.index, begin[2].knowledge);
  assert.deepEqual(ann.items, []);
});

test('nothing to heal: refused and the item is kept', async () => {
  const { players: [ann], send } = await holding(['salts', 'healing_salve', 'medical_kit']);
  for (const id of [...ann.items]) assert.match((await use(send, 0, id, ann.id)).error, /below its starting value/);
  assert.equal(ann.items.length, 3);
});

test('refused: wrong turn, not started, stuck, mid-step, dead target, not yours, or no use yet', async () => {
  const { game, players: [ann, bob], send } = await holding(['salts', 'axe'], { start: false });
  shift(ann, 'knowledge', -1); shift(bob, 'knowledge', -1);
  assert.match((await use(send, 0, 'salts', ann.id)).error, /Start your turn/);
  await send(0, 'game:roll');
  assert.match((await use(send, 1, 'salts', bob.id)).error, /do not have/);
  bob.items = ['salts'];
  assert.match((await use(send, 1, 'salts', bob.id)).error, /on your turn/);
  ann.activeDebuffs = ['webs'];
  assert.match((await use(send, 0, 'salts', ann.id)).error, /stuck/);
  ann.activeDebuffs = [];
  game.pendingDamage = { playerId: bob.id, type: 'physical', amount: 1, remaining: 1 };
  assert.match((await use(send, 0, 'salts', ann.id)).error, /Finish/);
  game.pendingDamage = null;
  bob.status = 'dead';
  assert.match((await use(send, 0, 'salts', bob.id)).error, /that explorer/);
  assert.match((await use(send, 0, 'axe')).error, /can't be used/);
  assert.deepEqual(ann.items, ['salts', 'axe']);
});

test('Medical Kit heals by its table, once per turn, and is kept', async () => {
  // [Knowledge, die face, points]
  for (const [dice, face, points] of [[3, 1, 0], [4, 1, 1], [5, 1, 1], [6, 1, 2], [7, 1, 2], [4, 2, 3]]) {
    const { players: [ann, bob], send, begin } = await holding(['medical_kit']);
    setTrait(ann, 'knowledge', dice);
    shift(bob, 'might', -3);
    assert.equal((await withDice(face, () => use(send, 0, 'medical_kit', bob.id))).ok, true);
    assert.equal(bob.stats.might.index, begin[1].might - 3 + points, `total ${dice * face}`);
    assert.deepEqual(ann.items, ['medical_kit']);
    shift(bob, 'speed', -1);
    assert.match((await use(send, 0, 'medical_kit', bob.id)).error, /Already used/);
  }
});

test('Medical Kit: the healer splits the points, and the turn carries on', async () => {
  const { game, players: [ann, bob], send, begin } = await holding(['medical_kit']);
  setTrait(ann, 'knowledge', 4);
  shift(bob, 'might', -2); shift(bob, 'speed', -2);
  await withDice(2, () => use(send, 0, 'medical_kit', bob.id));   // 8: three points
  assert.equal(game.pendingChoice.playerId, ann.id);
  assert.match((await send(0, 'game:eventChoice', { choiceId: 'sanity' })).error, /Pick one/);
  await send(0, 'game:eventChoice', { choiceId: 'might' });
  assert.match(game.pendingChoice.prompt, /2 left/);
  await send(0, 'game:eventChoice', { choiceId: 'might' });
  // Might is healed, so the last point goes to Speed without asking
  assert.equal(game.pendingChoice, null);
  assert.deepEqual([bob.stats.might.index, bob.stats.speed.index], [begin[1].might, begin[1].speed - 1]);
  assert.equal(game.activePlayerId, ann.id);
});

test('the once-per-turn items come back next turn', async () => {
  const { game, players: [ann], send } = await holding(['puzzle_box']);
  await withDice(0, () => use(send, 0, 'puzzle_box'));
  assert.match((await use(send, 0, 'puzzle_box')).error, /Already used/);
  for (const i of [0, 1, 2]) { if (i) await send(i, 'game:roll'); assert.equal((await send(i, 'game:endTurn')).ok, true); }
  await send(0, 'game:roll');
  assert.equal(game.activePlayerId, ann.id);
  assert.equal((await withDice(0, () => use(send, 0, 'puzzle_box'))).ok, true);
});

test('Puzzle Box: 6+ gives two items and uses up the box; less does nothing', async () => {
  const { game, players: [ann], send } = await holding(['puzzle_box']);
  game.decks.item = ['axe', 'candle', 'bell'];
  setTrait(ann, 'knowledge', 5);
  const moves = game.movesRemaining;
  await withDice(1, () => use(send, 0, 'puzzle_box'));
  assert.deepEqual([ann.items, game.movesRemaining], [['puzzle_box'], moves]);
  game.itemsUsed = [];
  setTrait(ann, 'knowledge', 6);
  await withDice(1, () => use(send, 0, 'puzzle_box'));
  assert.deepEqual(ann.items, ['axe', 'candle']);
  assert.equal(game.movesRemaining, 0, 'drawing a card ends movement');
  assert.equal(game.activePlayerId, ann.id);
});

test('Adrenaline Shot adds 4 to one trait roll only', async () => {
  const { game, players: [ann], send } = await holding(['adrenaline', 'puzzle_box']);
  setTrait(ann, 'knowledge', 1);
  assert.equal((await use(send, 0, 'adrenaline')).ok, true);
  assert.deepEqual(ann.items, ['puzzle_box']);
  await withDice(1, () => use(send, 0, 'puzzle_box'));
  assert.equal(game.rollResult.entries[0].total, 5);
  assert.match(game.rollResult.entries[0].label, /Adrenaline Shot \+4/);
  game.itemsUsed = [];
  await withDice(1, () => use(send, 0, 'puzzle_box'));
  assert.equal(game.rollResult.entries[0].total, 1);
});

test('Adrenaline Shot with an event roll already on screen', async () => {
  const { game, players: [ann], send, begin } = await holding(['adrenaline']);
  holdEvent(game, 'grave_dirt');
  await send(0, 'game:resolveCard');
  assert.equal((await use(send, 0, 'adrenaline')).ok, true);
  await withDice(0, () => send(0, 'game:eventRoll'));   // 0 + 4 passes the 4+
  assert.equal(ann.stats.might.index, begin[0].might + 1);
  assert.deepEqual(ann.activeDebuffs || [], []);
});

test('Adrenaline Shot on another explorer\'s turn, only for your own part of a group roll', async () => {
  const { game, players: [, bob], send } = await holding([]);
  bob.items = ['adrenaline'];
  assert.match((await use(send, 1, 'adrenaline')).error, /on your turn/);
  game.pendingEventRoll = { type: 'group', stat: 'might', pending: game.players.map(p => p.id), results: {},
    thresholds: [{ min: 0, max: 99, effects: [] }], cardName: 'Test' };
  assert.equal((await use(send, 1, 'adrenaline')).ok, true);
  await withDice(0, () => send(1, 'game:eventRoll'));
  await withDice(0, () => send(0, 'game:eventRoll'));
  const { results } = game.pendingEventRoll;
  assert.deepEqual([results[bob.id].total, results[game.players[0].id].total], [4, 0]);
});

test('Adrenaline Shot is not spent on rolls that are not trait rolls', async () => {
  const { game, players: [ann], send } = await holding(['adrenaline']);
  await use(send, 0, 'adrenaline');
  game.pendingEventRoll = { type: 'single', playerId: ann.id, stat: null, dice: 2, thresholds: [{ min: 0, max: 99, effects: [] }], cardName: 'Test', endsTurn: false };
  await withDice(0, () => send(0, 'game:eventRoll'));
  assert.equal(game.rollResult.entries[0].total, 0);
  assert.equal(ann.rollBonus, 4);
});

test('Adrenaline Shot counts in step-by-step rolls', async () => {
  const { game, players: [ann], send } = await holding(['adrenaline']);
  game.pendingSequence = { type: 'collapsed_room', step: 'roll', playerId: ann.id, floor: 'ground', x: 20, y: 20 };
  assert.equal((await use(send, 0, 'adrenaline')).ok, true);
  setTrait(ann, 'speed', 1);
  await withDice(1, () => send(0, 'game:advanceSequence'));
  assert.deepEqual([game.pendingSequence.rollResult.total, game.pendingSequence.passed], [5, true]);
  const v = view(game, ann.id);
  assert.match(v.text('#seq-sheet'), /\+4 Adrenaline Shot/);
  v.close();
});

test('an item that raises a trait gets rid of Grave Dirt; a failed roll does not', async () => {
  const { players: [ann, bob], send } = await holding(['medical_kit', 'salts']);
  bob.activeDebuffs = ['grave_dirt', 'lights_out'];
  shift(bob, 'might', -1); shift(bob, 'knowledge', -1);
  await withDice(0, () => use(send, 0, 'medical_kit', bob.id));
  assert.deepEqual(bob.activeDebuffs, ['grave_dirt', 'lights_out']);
  await use(send, 0, 'salts', bob.id);
  assert.deepEqual(bob.activeDebuffs, ['lights_out']);
  assert.deepEqual(ann.items, ['medical_kit']);
});

test('pop-up: a Use button per explorer it would help, or the reason it can\'t be used', async () => {
  const { game, players: [ann, bob], send } = await holding(['healing_salve', 'axe']);
  const v = view(game, ann.id);
  const open = (n) => v.read(`.inv-item:nth-of-type(${n})`).click();
  open(1);
  assert.match(v.text('#item-use'), /Nobody in this room/);
  assert.equal(v.read('.inv-item.usable'), null);
  shift(ann, 'might', -1); shift(bob, 'speed', -1);
  v.update();
  assert.match(v.text('#item-use'), /Use on yourself *Might 1 step below start *Use on Bob *Speed 1 step below start/, 'an open pop-up keeps up');
  v.read('.use-btn:nth-of-type(2)').click();
  assert.deepEqual(v.sent.at(-1), ['game:useItem', { token: 't', itemId: 'healing_salve', targetId: bob.id }]);
  v.reply('game:useItem', { ok: false, error: 'Not now' });
  assert.equal(v.text('#item-use'), 'Not now');
  await use(send, 0, 'healing_salve', bob.id);
  v.update();
  assert.equal(v.read('#item-modal.visible'), null, 'closes when the item is gone');
  open(1);
  assert.equal(v.text('#item-use'), '', 'no use for the Axe yet');
  v.close();
});

test('roll prompt: offers the Adrenaline Shot, then shows it has been used', async () => {
  const { game, players: [ann, bob], send } = await holding(['adrenaline']);
  holdEvent(game, 'grave_dirt');
  await send(0, 'game:resolveCard');
  const v = view(game, ann.id), other = view(game, bob.id);
  assert.equal(other.read('.boost'), null);
  v.read('.boost-btn').click();
  assert.deepEqual(v.sent.at(-1), ['game:useItem', { token: 't', itemId: 'adrenaline' }]);
  await use(send, 0, 'adrenaline');
  v.update();
  assert.equal(v.read('.boost-btn'), null);
  assert.match(v.text('.boost-note'), /\+4 from the Adrenaline Shot/);
  v.close(); other.close();
});

test('the next prompt stays on screen after answering one', async () => {
  const { game, players: [ann, bob], send } = await holding(['medical_kit']);
  setTrait(ann, 'knowledge', 3);
  shift(bob, 'might', -2); shift(bob, 'speed', -2);
  bob.name = '<b>Bob</b>';
  await withDice(2, () => use(send, 0, 'medical_kit', bob.id));   // 6: two points
  game.rollResult = null;
  const v = view(game, ann.id);
  assert.match(v.text('#event-modal.visible'), /<b>Bob<\/b>'s traits by 1\? \(2 left\)/);
  v.read('#event-modal .event-choice-btn').click();
  await send(0, 'game:eventChoice', { choiceId: 'speed' });
  v.update();                                                     // the server sends the state first...
  v.reply('game:eventChoice', { ok: true });                      // ...and then answers the click
  assert.match(v.text('#event-modal.visible'), /1 left/);
  await send(0, 'game:eventChoice', { choiceId: 'speed' });
  v.update();
  assert.equal(v.read('#event-modal.visible'), null);
  v.close();
});
