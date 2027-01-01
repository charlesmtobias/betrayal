// Drawing a card ends your movement, not your turn; the haunt roll comes when you end the turn.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { newGame, enterRoom, holdEvent, publicState, view, withDice, shutdown } = require('./helpers');
after(shutdown);

const HAUNTS = require('../server/data/haunts.json');
const CARDS  = require('../server/data/cards.json');

// Ann has just drawn this card in the Dining Room
async function drew(cardType, id) {
  const g = await newGame();
  const [ann] = g.players;
  const tile = enterRoom(g.game, ann, 'dining_room');
  await g.send(0, 'game:roll');
  const card = CARDS[`${cardType}s`].find(c => c.id === id);
  ann.items = [id, 'axe'];
  if (cardType === 'omen') { g.game.omenCount = 3; g.game.lastOmenCard = card.name; }
  g.game.pendingCard = { cardType, card, tileName: tile.tileDef.name, x: 20, y: 20 };
  return g;
}

test('omen: the turn goes on without moving, and the roll comes at the end', async () => {
  const { game, players: [ann, bob], send } = await drew('omen', 'omen_ring');
  enterRoom(game, {}, 'kitchen', { x: 21 });
  assert.equal((await send(0, 'game:resolveCard')).ok, true);
  assert.deepEqual([game.activePlayerId, game.movesRemaining, game.rollResult ?? null], [ann.id, 0, null]);
  assert.match((await send(0, 'game:move', { x: 21, y: 20, floor: 'ground' })).error, /drew a card/);
  assert.equal((await send(0, 'game:dropItem', { itemId: 'axe' })).ok, true, 'items still work');

  const v = view(game, ann.id);
  assert.equal(v.text('#btn-end-turn'), 'End turn and make the haunt roll');
  v.close();
  await send(0, 'game:endTurn');
  assert.deepEqual([game.pendingSequence.type, game.activePlayerId], ['haunt_roll', ann.id]);
  assert.equal(publicState(game).players[0].owedRoll.dice, 6);
  const a = view(game, ann.id), b = view(game, bob.id);
  assert.match(a.text('#seq-sheet'), /less than 3.*Roll 6 dice/);
  assert.match(b.text('#seq-sheet'), /Ann is rolling/);
  a.close(); b.close();
  assert.equal((await send(1, 'game:advanceSequence')).ok, false);

  await withDice(1, () => send(0, 'game:advanceSequence'));
  assert.deepEqual([game.phase, game.activePlayerId, game.hauntDue, game.pendingSequence], ['exploration', bob.id, null, null]);
  await send(1, 'game:roll'); await send(1, 'game:endTurn');
  assert.equal(game.pendingSequence, null, 'no roll for a turn without an omen');
});

test('a low roll starts the haunt, looked up by the room the omen was found in', async () => {
  const { game, players: [ann], send } = await drew('omen', 'omen_ring');
  await send(0, 'game:resolveCard');
  enterRoom(game, ann, 'kitchen', { x: 24 });   // moved by an effect afterwards
  await send(0, 'game:endTurn');
  await withDice(0, () => send(0, 'game:advanceSequence'));
  assert.equal(game.phase, 'haunt');
  const table = HAUNTS.lookupTable;
  // Only rooms on the chart have a row; the explorer's later room must not decide it
  assert.equal(game.hauntScenario, table['Dining Room']?.Ring || 1);
});

test('the chart is read for a room that is on it', async () => {
  const { game, players: [ann], send } = await drew('omen', 'omen_ring');
  const [room, row] = Object.entries(HAUNTS.lookupTable).find(([, r]) => r.Ring > 1);
  game.pendingCard.tileName = room;
  await send(0, 'game:resolveCard');
  enterRoom(game, ann, 'kitchen', { x: 24 });
  await send(0, 'game:endTurn');
  await withDice(0, () => send(0, 'game:advanceSequence'));
  assert.equal(game.hauntScenario, row.Ring);
});

test('item and event: movement ends, the turn does not', async () => {
  const item = await drew('item', 'bell');
  await item.send(0, 'game:resolveCard');
  assert.deepEqual([item.game.activePlayerId, item.game.movesRemaining], [item.players[0].id, 0]);
  await item.send(0, 'game:endTurn');
  assert.equal(item.game.activePlayerId, item.players[1].id);

  const ev = await drew('item', 'bell');
  holdEvent(ev.game, 'footsteps');
  await ev.send(0, 'game:resolveCard');
  await withDice(1, () => ev.send(0, 'game:eventRoll'));
  assert.equal(ev.game.activePlayerId, ev.players[0].id);
  assert.match((await ev.send(0, 'game:move', { x: 20, y: 21, floor: 'ground' })).error, /drew a card/);
  await ev.send(0, 'game:endTurn');
  await ev.send(1, 'game:roll');
  assert.ok(ev.game.movesRemaining > 0);
  assert.equal(ev.game.moveEnded, false);
});

test('the Mystic Elevator and the Music Box end a turn with the haunt roll too', async () => {
  const music = await drew('omen', 'omen_ring');
  await music.send(0, 'game:resolveCard');
  music.game.pendingSequence = { type: 'music_box', step: 'roll', playerId: music.players[0].id };
  await withDice(0, () => music.send(0, 'game:advanceSequence'));
  assert.equal(music.game.pendingSequence.type, 'haunt_roll');

  const lift = await drew('omen', 'omen_ring');
  await lift.send(0, 'game:resolveCard');
  lift.game.pendingSequence = { type: 'elevator', step: 'place', playerId: lift.players[0].id, fromFloor: 'ground', tileKey: '20,20', options: [], endTurnAfter: true };
  await lift.send(0, 'game:sequenceChoose', { choice: 'stay' });
  assert.equal(lift.game.pendingSequence.type, 'haunt_roll');
});
