const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { newGame, enterRoom, setTrait, holdEvent, view, withDice, shutdown } = require('./helpers');
after(shutdown);

const pickUp = (send, i, itemId) => send(i, 'game:pickUp', { itemId });

// Ann's turn has started, in a room with these items on the floor.
async function roomWith(items, { start = true } = {}) {
  const g = await newGame();
  g.tile = enterRoom(g.game, g.players[0], 'library');
  g.tile.droppedItems = [...items];
  if (start) await g.send(0, 'game:roll');
  return g;
}

test('pick up any number, at no cost in moves', async () => {
  const { game, tile, players: [ann], send } = await roomWith(['axe', 'candle', 'bell']);
  const moves = game.movesRemaining;
  assert.equal((await pickUp(send, 0, 'candle')).ok, true);
  assert.equal((await pickUp(send, 0, 'axe')).ok, true);
  assert.deepEqual(ann.items, ['candle', 'axe']);
  assert.deepEqual(tile.droppedItems, ['bell']);
  assert.equal(game.movesRemaining, moves);
  assert.equal(game.activePlayerId, ann.id);
  assert.equal((await pickUp(send, 0, 'axe')).ok, false, 'only once');
  assert.deepEqual(ann.items, ['candle', 'axe']);
});

test('still allowed with no moves left', async () => {
  const { game, players: [ann], send } = await roomWith(['axe']);
  game.movesRemaining = 0;
  assert.equal((await pickUp(send, 0, 'axe')).ok, true);
  assert.deepEqual(ann.items, ['axe']);
});

test('refused: wrong turn, not started, wrong room, stuck, or mid-step', async () => {
  const { game, tile, players: [ann, bob], send } = await roomWith(['axe'], { start: false });
  bob.position = { ...ann.position };
  assert.match((await pickUp(send, 0, 'axe')).error, /Start your turn/);
  await send(0, 'game:roll');
  assert.match((await pickUp(send, 1, 'axe')).error, /Not your turn/);
  assert.match((await pickUp(send, 0, 'candle')).error, /not in this room/);
  ann.activeDebuffs = ['webs'];
  assert.match((await pickUp(send, 0, 'axe')).error, /stuck/);
  ann.activeDebuffs = [];
  game.pendingDamage = { playerId: bob.id, type: 'physical', amount: 1, remaining: 1 };
  assert.match((await pickUp(send, 0, 'axe')).error, /Finish/);
  game.pendingDamage = null;
  ann.position = { floor: 'ground', x: 4, y: 4 };
  assert.match((await pickUp(send, 0, 'axe')).error, /not in this room/);
  assert.deepEqual(tile.droppedItems, ['axe']);
});

test('whoever picks up the Book or Holy Symbol gains its 2 points', async () => {
  for (const [item, stat] of [['omen_book', 'knowledge'], ['omen_holy_symbol', 'sanity']]) {
    const { game, players: [ann], send } = await roomWith([item]);
    setTrait(ann, stat, 4);
    const omens = game.omenCount;
    await pickUp(send, 0, item);
    assert.equal(ann.stats[stat].value, 6);
    assert.equal(game.omenCount, omens, 'not a newly drawn omen');
    assert.equal(game.pendingCard, null, 'no haunt roll');
  }
});

test('Shrieking Wind takes an item, and a friend picks it up in the Entrance Hall', async () => {
  const { game, players: [ann, bob], send } = await newGame();
  enterRoom(game, ann, 'balcony');
  ann.items = ['axe'];
  holdEvent(game, 'shrieking_wind');
  await send(0, 'game:resolveCard');
  await withDice(0, () => send(0, 'game:eventRoll'));
  assert.equal((await send(0, 'game:endTurn')).ok, true, 'the turn stays open until it is ended');
  assert.equal(game.activePlayerId, bob.id);
  await send(1, 'game:roll');
  assert.equal((await pickUp(send, 1, 'axe')).ok, true);
  assert.deepEqual([ann.items, bob.items], [[], ['axe']]);
});

test('buttons: one per item, only for the explorer who can use them', async () => {
  const { game, players: [ann, bob], send } = await roomWith(['axe', 'candle'], { start: false });
  bob.position = { ...ann.position };
  const shown = (p) => { const v = view(game, p.id); const n = v.read('.pickup-btn'); const r = n && n.textContent; v.close(); return r; };
  assert.equal(shown(ann), null, 'turn not started');
  await send(0, 'game:roll');
  assert.equal(shown(ann), '🎒 Pick up: Axe');
  assert.equal(shown(bob), null, "not Bob's turn");
  const v = view(game, ann.id);
  v.read('.pickup-btn').click();
  assert.deepEqual(v.sent.at(-1), ['game:pickUp', { token: 't', itemId: 'axe' }]);
  v.close();
  ann.activeDebuffs = ['webs'];
  assert.equal(shown(ann), null, 'stuck');
  ann.activeDebuffs = [];
  await pickUp(send, 0, 'axe');
  assert.equal(shown(ann), '🎒 Pick up: Candle');
});
