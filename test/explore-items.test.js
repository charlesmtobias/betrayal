// Dark Dice, Mask, Spirit Board, Dog and Skull.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { newGame, enterRoom, setTrait, view, publicState, withDice, shutdown } = require('./helpers');
after(shutdown);

async function holding(items) {
  const g = await newGame();
  g.tile = enterRoom(g.game, g.players[0], 'dining_room');
  g.players[0].items = [...items];
  await g.send(0, 'game:roll');
  return g;
}
const use    = (send, itemId, targetId) => send(0, 'game:useItem', { itemId, targetId });
const choose = (send, choiceId) => send(0, 'game:eventChoice', { choiceId });
const at     = (p) => `${p.position.floor} ${p.position.x},${p.position.y}`;

test('Dark Dice 6: move to any explorer, once per turn', async () => {
  const { game, players: [ann, bob, cat], send } = await holding(['dark_dice']);
  enterRoom(game, bob, 'chapel', { x: 30 });
  await withDice(2, () => use(send, 'dark_dice'));
  assert.deepEqual(game.pendingChoice.choices.map(c => c.id), [bob.id, cat.id]);
  await choose(send, bob.id);
  assert.equal(at(ann), at(bob));
  assert.equal(game.activePlayerId, ann.id, 'the turn goes on');
  assert.match((await use(send, 'dark_dice')).error, /Already used/);
});

test('Dark Dice 5 and 3: adjacent rooms, with or without a door', async () => {
  for (const [dice, mover] of [[[2, 2, 1], 1], [[1, 1, 1], 0]]) {
    const { game, players, send } = await holding(['dark_dice']);
    players[1].position = { ...players[0].position };
    enterRoom(game, { }, 'kitchen', { x: 21, doors: ['east'] });
    const moves = game.movesRemaining;
    await withDice(dice, () => use(send, 'dark_dice'));
    assert.equal(game.pendingChoice.choices.length, 1);
    await choose(send, game.pendingChoice.choices[0].id);
    assert.equal(at(players[mover]), 'ground 21,20');
    assert.equal(at(players[1 - mover]), 'ground 20,20');
    assert.equal(game.movesRemaining, moves, 'costs no movement');
  }
});

test('Dark Dice 4, 2, 1 and 0', async () => {
  for (const [dice, options] of [[[2, 2, 0], ['speed', 'might']], [[1, 1, 0], ['sanity', 'knowledge']]]) {
    const { game, players: [ann], send } = await holding(['dark_dice']);
    for (const s of options) setTrait(ann, s, 3);
    await withDice(dice, () => use(send, 'dark_dice'));
    assert.deepEqual(game.pendingChoice.choices.map(c => c.id).sort(), [...options].sort());
    assert.equal((await choose(send, 'nonsense')).ok, false);
    await choose(send, options[1]);
    assert.deepEqual(options.map(s => ann.stats[s].index), [3, 4]);
  }
  const one = await holding(['dark_dice']);
  await withDice([1, 0, 0], () => use(one.send, 'dark_dice'));
  assert.equal(one.game.pendingCard.cardType, 'event');

  const zero = await holding(['dark_dice']);
  await withDice(0, () => use(zero.send, 'dark_dice'));
  assert.deepEqual(Object.values(zero.players[0].stats).map(s => s.index), [1, 1, 1, 1]);
  assert.deepEqual([zero.players[0].items, zero.game.usedItems], [[], ['dark_dice']]);
});

test('Mask: on and off, one try a turn, and it comes off when lost', async () => {
  const { game, players: [ann], send } = await holding(['omen_mask']);
  setTrait(ann, 'sanity', 5); setTrait(ann, 'knowledge', 3);
  const now = () => [ann.stats.sanity.index, ann.stats.knowledge.index];
  await withDice(0, () => use(send, 'omen_mask'));
  assert.deepEqual(now(), [5, 3]);
  assert.match((await use(send, 'omen_mask')).error, /Already used/);
  game.itemsUsed = [];
  await withDice(1, () => use(send, 'omen_mask'));
  assert.deepEqual([now(), ann.maskOn], [[3, 5], true]);
  game.itemsUsed = [];
  await withDice(2, () => use(send, 'omen_mask'));
  assert.deepEqual([now(), ann.maskOn], [[5, 3], false]);
  game.itemsUsed = [];
  await withDice(1, () => use(send, 'omen_mask'));
  game.itemsUsed = [];
  assert.equal((await send(0, 'game:dropItem', { itemId: 'omen_mask' })).ok, true);
  assert.deepEqual([now(), ann.maskOn], [[5, 3], false]);
});

test('Spirit Board: only before moving, and only the player sees the tile', async () => {
  const { game, players: [ann], send } = await holding(['omen_spirit_board']);
  const i = game.decks.tiles.indexOf('chapel');
  game.decks.tiles.unshift(...game.decks.tiles.splice(i, 1));
  const v = view(game, ann.id);
  v.read('#hud-inventory button').click();
  v.read('#item-use button').click();
  const res = await use(send, 'omen_spirit_board');
  assert.match(res.secret, /Chapel/);
  assert.doesNotMatch(JSON.stringify(publicState(game)), /top tile is|"Chapel"/);
  v.update();
  v.reply('game:useItem', res);
  assert.equal(v.text('#item-hand'), '', 'used, so it can no longer be dropped or traded this turn');
  assert.match(v.text('#item-use'), /The top tile is the Chapel/);
  v.close();
  assert.equal(game.decks.tiles[0], 'chapel');
  game.itemsUsed = []; game.movedThisTurn = true;
  assert.match((await use(send, 'omen_spirit_board')).error, /before you move/);
});

test('Dog: fetches and carries up to 6 rooms away, not through rooms that need a roll', async () => {
  const { game, players: [ann], send } = await holding(['omen_dog', 'axe']);
  const rooms = ['kitchen', 'chapel', 'gardens', 'ballroom', 'patio', 'larder', 'gymnasium'];
  rooms.forEach((id, n) => enterRoom(game, {}, id, { x: 21 + n }));
  enterRoom(game, {}, 'junk_room', { x: 19 });
  enterRoom(game, {}, 'crypt', { x: 18 });
  game.board.ground['26,20'].droppedItems = ['bell'];     // 6 away
  game.board.ground['27,20'].droppedItems = ['salts'];    // 7 away
  game.board.ground['18,20'].droppedItems = ['candle'];   // behind the Junk Room
  const targets = publicState(game).players[0].itemUse.omen_dog.targets.map(t => t.id);
  assert.deepEqual(targets, ['take:bell', 'leave:axe']);
  assert.equal((await use(send, 'omen_dog', 'take:salts')).ok, false);

  await use(send, 'omen_dog', 'leave:axe');
  await choose(send, 'cancel');
  assert.deepEqual(ann.items, ['omen_dog', 'axe'], 'changing your mind costs nothing');
  await use(send, 'omen_dog', 'leave:axe');
  assert.equal(game.pendingChoice.choices.length, 7);
  await choose(send, 'chapel');
  assert.deepEqual(game.board.ground['22,20'].droppedItems, ['axe']);
  assert.match((await use(send, 'omen_dog', 'take:bell')).error, /Already used/);
  game.itemsUsed = [];
  assert.equal((await use(send, 'omen_dog', 'take:bell')).ok, true);
  assert.deepEqual(ann.items, ['omen_dog', 'bell']);
  assert.equal(at(ann), 'ground 20,20');
});

test('Skull: all of the mental damage becomes physical, or none', async () => {
  const { game, players: [ann, bob], send } = await holding([]);
  setTrait(bob, 'might', 5); setTrait(bob, 'sanity', 5);
  bob.items = ['omen_skull', 'armor'];
  const hurt = (type) => { game.pendingDamage = { playerId: bob.id, type, amount: 3, remaining: 3 }; };
  hurt('physical');
  assert.equal((await send(1, 'game:skullDamage')).ok, false);
  hurt('mental');
  const v = view(game, bob.id);
  v.read('.skull-btn').click();
  assert.equal(v.sent.at(-1)[0], 'game:skullDamage');
  v.close();
  assert.equal((await send(0, 'game:skullDamage')).ok, false);
  await send(1, 'game:skullDamage');
  assert.deepEqual([game.pendingDamage.type, game.pendingDamage.remaining], ['physical', 2], 'Armor stops 1');
  hurt('mental');
  await send(1, 'game:applyDamage', { stat: 'sanity', amount: 1 });
  assert.equal((await send(1, 'game:skullDamage')).ok, false, 'too late once some is taken');
  assert.equal(ann.items.length, 0);
});
