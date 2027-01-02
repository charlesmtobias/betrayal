// The start of the haunt: who the traitor is, whose turn it is, and that play goes on.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { newGame, enterRoom, setTrait, publicState, view, withDice, shutdown } = require('./helpers');
const { determineTraitor } = require('../server/index.js');
const HAUNTS = require('../server/data/haunts.json').haunts;
after(shutdown);

const TRAITS = ['speed', 'might', 'sanity', 'knowledge'];
const rule = (n) => HAUNTS.find(h => h.scenario === n).traitorDefinition;
const level = (players, n = 4) => players.forEach(p => TRAITS.forEach(s => setTrait(p, s, n)));

// Ann (Father Rhinehardt, 62), Bob (Zoe Ingstrom, 8), Cat (Ox Bellows, 23). `revealer` ends their turn with a haunt due.
async function haunt(scenario, { revealer = 0, before = () => {} } = {}) {
  const g = await newGame();
  const { game, players, send } = g;
  level(players);
  players.forEach((p, i) => { if (i) return; enterRoom(game, p, 'dining_room'); });
  const { lookupTable } = require('../server/data/haunts.json');
  for (const [room, row] of Object.entries(lookupTable)) for (const [omen, n] of Object.entries(row))
    if (n === scenario) { game.hauntDue = { room }; game.lastOmenCard = omen; }
  assert.ok(game.hauntDue, `haunt ${scenario} is on the chart`);
  const due = game.hauntDue;
  game.activePlayerId = players[revealer].id;
  before(g);
  await send(revealer, 'game:roll');
  game.hauntDue = due; game.omenCount = 5;
  await send(revealer, 'game:endTurn');
  await withDice(0, () => send(revealer, 'game:advanceSequence'));
  assert.deepEqual([game.phase, game.hauntScenario], ['haunt', scenario]);
  return g;
}

test('every one of the 50 traitor rules is understood', async () => {
  const { game, players } = await newGame();
  level(players);
  for (const h of HAUNTS) {
    const t = determineTraitor(game, players[1], h.traitorDefinition), d = h.traitorDefinition;
    if (/^None/.test(d)) assert.equal(t, null, d);
    else assert.ok(players.includes(t), d);
    if (/^Haunt revealer/.test(d)) assert.equal(t, players[1], d);
    if (/except/.test(d)) assert.notEqual(t, players[1], d);
  }
});

test('left of the haunt revealer is the next player, also around the table', async () => {
  const { game, players: [ann, bob, cat] } = await newGame();
  assert.equal(determineTraitor(game, ann, rule(16)), bob);
  assert.equal(determineTraitor(game, cat, rule(16)), ann);
});

test('highest and lowest: ties go to the revealer, then to their left', async () => {
  const { game, players } = await newGame();
  const [ann, bob, cat] = players;
  level(players);
  assert.equal(determineTraitor(game, bob, rule(42)), bob, 'all tied: the revealer');
  setTrait(ann, 'might', 6); setTrait(cat, 'might', 6);
  assert.equal(determineTraitor(game, bob, rule(42)), cat, 'closest to the left of Bob');
  setTrait(ann, 'might', 7);
  assert.equal(determineTraitor(game, bob, rule(42)), ann);
  setTrait(bob, 'might', 8);
  assert.equal(determineTraitor(game, bob, rule(4)), ann, 'not the revealer, even with the highest');
  setTrait(cat, 'sanity', 2);
  assert.equal(determineTraitor(game, bob, rule(6)), cat);
});

test('named explorers come first if they are playing; ages', async () => {
  const { game, players } = await newGame();
  const [ann, bob, cat] = players;
  level(players); setTrait(cat, 'sanity', 7); setTrait(cat, 'knowledge', 7); setTrait(cat, 'speed', 1);
  assert.equal(determineTraitor(game, bob, rule(7)), ann, 'Father Rhinehardt');
  assert.equal(determineTraitor(game, cat, rule(25)), bob, 'Zoe Ingstrom');
  assert.equal(determineTraitor(game, bob, rule(24)), cat, 'Brandon is not playing: lowest Speed');
  assert.equal(determineTraitor(game, bob, rule(20)), cat, 'Vivian is not playing: left of the revealer');
  assert.equal(determineTraitor(game, cat, rule(21)), ann, 'oldest');
  assert.equal(determineTraitor(game, ann, rule(21)), cat, 'oldest except the revealer');
  assert.equal(determineTraitor(game, ann, rule(44)), bob, 'youngest');
});

test('the first turn goes to the left of the traitor, and the traitor comes last', async () => {
  const { game, players: [ann, bob, cat], send } = await haunt(16);   // Bob, left of Ann, is the traitor
  assert.equal(bob.isTraitor, true);
  const order = [];
  for (let n = 0; n < 4; n++) {
    const i = game.players.findIndex(p => p.id === game.activePlayerId);
    order.push(game.players[i].name);
    assert.equal((await send(i, 'game:roll')).ok, true);
    assert.equal((await send(i, 'game:endTurn')).ok, true);
  }
  assert.deepEqual(order, ['Cat', 'Ann', 'Bob', 'Cat']);
  assert.deepEqual(publicState(game).players.map(p => p.isTraitor), [false, true, false]);
  assert.ok(ann && cat);
});

test('exploring goes on during the haunt: move, use items, draw omens without a haunt roll', async () => {
  const { game, players: [ann], send } = await haunt(16);
  game.activePlayerId = ann.id;
  enterRoom(game, {}, 'kitchen', { x: 21 });
  await send(0, 'game:roll');
  assert.equal((await send(0, 'game:move', { x: 21, y: 20, floor: 'ground' })).ok, true);
  ann.items = ['axe'];
  game.pendingCard = { cardType: 'omen', card: { id: 'omen_ring', name: 'Ring' }, tileName: 'Kitchen' };
  await send(0, 'game:resolveCard');
  assert.equal((await send(0, 'game:dropItem', { itemId: 'axe' })).ok, true);
  await send(0, 'game:endTurn');
  assert.equal(game.pendingSequence, null);
  assert.notEqual(game.activePlayerId, ann.id);
});

test('a new traitor is freed from Webs; a hero is not', async () => {
  const { players: [ann, bob] } = await haunt(16, { before: ({ players: [, b, c] }) => { b.activeDebuffs = ['webs']; c.activeDebuffs = ['debris']; } });
  assert.deepEqual(bob.activeDebuffs, []);
  assert.equal(ann.isTraitor, false);
});

test('no traitor: play starts left of the revealer', async () => {
  const { game, players: [ann, bob, cat] } = await haunt(12, { revealer: 1 });
  assert.equal([ann, bob, cat].some(p => p.isTraitor), false);
  assert.equal(game.activePlayerId, cat.id);
  const v = view(game, ann.id);
  assert.equal(v.read('.traitor-badge'), null);
  v.close();
});

test('hidden traitor: one is chosen, and only they are told', async () => {
  const { game, players } = await haunt(34);
  const traitor = players.find(p => p.isTraitor);
  assert.ok(traitor);
  assert.equal(game.activePlayerId, players[1].id, 'left of the revealer, whoever the traitor is');
  const open = publicState(game);
  assert.deepEqual(open.players.map(p => p.isTraitor), [undefined, undefined, undefined]);
  assert.equal(open.hiddenTraitor, true);
  assert.equal(open.log.some(l => l.msg.includes('is the traitor')), false);
  assert.deepEqual(players.map(p => game.secrets[p.id].role === 'traitor'), players.map(p => p === traitor));
});

test('death: items drop, turn order holds, and nothing waits for the dead', async () => {
  const { game, players: [ann, bob, cat], send } = await haunt(16);
  // Cat (active, last seat) dies with two lots of damage waiting; Bob is owed one too
  await send(2, 'game:roll');
  cat.items = ['axe', 'omen_bite'];
  setTrait(cat, 'might', 1);
  game.pendingDamage = { playerId: cat.id, type: 'physical', amount: 2, remaining: 2 };
  game.damageQueue   = [{ playerId: cat.id, type: 'mental', amount: 1, remaining: 1 }, { playerId: bob.id, type: 'mental', amount: 1, remaining: 1 }];
  await send(2, 'game:applyDamage', { stat: 'might', amount: 1 });
  assert.deepEqual([cat.status, cat.items], ['dead', []]);
  assert.deepEqual(game.board[cat.position.floor][`${cat.position.x},${cat.position.y}`].droppedItems, ['axe']);
  assert.equal(game.activePlayerId, ann.id);
  assert.equal(game.pendingDamage.playerId, bob.id);
  await send(1, 'game:applyDamage', { stat: 'sanity', amount: 1 });

  // Bob dies while it isn't his turn and a question is waiting for him: after Ann comes Ann
  game.pendingChoice = { playerId: bob.id, prompt: 'x', choices: [], branches: {}, cardName: '' };
  bob.stats.speed.index = 0;
  await send(0, 'game:roll');
  assert.deepEqual([bob.status, game.pendingChoice, game.activePlayerId], ['dead', null, ann.id]);
  await send(0, 'game:endTurn');
  assert.equal(game.activePlayerId, ann.id);
  assert.equal(game.movesRemaining, null);
});

test('the middle seat dying on their own turn passes play to the next seat', async () => {
  const { game, players: [, bob, cat], send } = await haunt(16);
  game.activePlayerId = bob.id;
  await send(1, 'game:roll');
  setTrait(bob, 'sanity', 1);
  game.pendingDamage = { playerId: bob.id, type: 'mental', amount: 1, remaining: 1 };
  await send(1, 'game:applyDamage', { stat: 'sanity', amount: 1 });
  assert.equal(game.activePlayerId, cat.id);
});

test('the page names the traitor to everyone', async () => {
  const { game, players: [ann] } = await haunt(16);
  const v = view(game, ann.id);
  assert.match(v.text('#turn-order'), /Bob🩸/);
  assert.equal(v.read('#hud-players').querySelectorAll('.traitor-badge').length, 1);
  v.close();
});

test('Collapsed Room: passing the Speed roll keeps your remaining moves', async () => {
  const { game, players: [ann], send } = await newGame();
  enterRoom(game, ann, 'dining_room');
  setTrait(ann, 'speed', 4);
  await send(0, 'game:roll');
  const d = game.decks.tiles;
  d.unshift(...d.splice(d.indexOf('collapsed_room'), 1));
  const moved = await send(0, 'game:move', { x: 21, y: 20, floor: 'ground' });
  assert.equal(moved.ok, true, moved.error);
  if (game.pendingSequence.type === 'rotate_tile') {
    const res = await send(0, 'game:sequenceChoose', { choice: 0 });
    await send(0, 'game:move', res.retryMove);
  }
  assert.equal(game.pendingSequence.type, 'collapsed_room');
  await send(0, 'game:advanceSequence');
  await withDice(2, () => send(0, 'game:advanceSequence'));
  await send(0, 'game:advanceSequence');
  assert.deepEqual([game.pendingSequence, game.movesRemaining, game.activePlayerId], [null, 3, ann.id]);
  assert.equal((await send(0, 'game:move', { x: 20, y: 20, floor: 'ground' })).ok, true);
});
