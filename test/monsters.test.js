// Opponents slowing you down, and the monsters' turn: moving, attacking, being stunned.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { newGame, enterRoom, setTrait, publicState, view, withDice, shutdown } = require('./helpers');
const { addMonster } = require('../server/index.js');
after(shutdown);

// Bob is the traitor. A row of ground-floor rooms: chapel (19), dining_room (20), kitchen (21), gardens (22).
// Ann is in the dining room with her turn started; Bob and Cat are far away in the gardens.
async function haunt({ monsters = [], start = true } = {}) {
  const g = await newGame();
  const [ann, bob, cat] = g.players;
  g.players.forEach(p => { p.items = []; ['speed', 'might', 'sanity', 'knowledge'].forEach(s => setTrait(p, s, 4)); });
  g.at = (x) => ({ floor: 'ground', x, y: 20 });
  ['chapel', 'dining_room', 'kitchen', 'gardens'].forEach((id, i) => enterRoom(g.game, {}, id, { x: 19 + i, doors: ['east', 'west'] }));
  ann.position = g.at(20); bob.position = g.at(22); cat.position = g.at(22);
  Object.assign(g.game, { hauntTriggered: true, phase: 'haunt', hauntScenario: 1, hauntRevealerId: ann.id });
  bob.isTraitor = true;
  g.m = monsters.map(([x, more]) => addMonster(g.game, { kind: 'Zombie', name: 'Zombie', stats: { speed: 3, might: 5 }, position: g.at(x), ...more }));
  g.walk  = (i, x) => g.send(i, 'game:move', { x, y: 20, floor: 'ground' });
  g.step  = (m, tileId, i = 1) => g.send(i, 'game:monsterMove', { monsterId: m.id, tileId });
  g.hit   = (m, p, i = 1) => g.send(i, 'game:monsterAttack', { monsterId: m.id, targetId: p.id });
  // Bob's turn ends, and the monsters' starts
  g.bobEnds = async (faces = 1) => { g.game.activePlayerId = bob.id; g.game.movesRemaining = 4; return withDice(faces, () => g.send(1, 'game:endTurn')); };
  if (start) await g.send(0, 'game:roll');
  return { ...g, ann, bob, cat };
}

test('each opponent in the room costs 1 extra move to leave, but the first room can always be left', async () => {
  const f = await haunt({ monsters: [[20], [20], [21], [21, { kind: 'Ghost' }]] });
  f.cat.position = f.at(20);
  assert.equal(publicState(f.game).players[0].leaveCost, 3, 'two monsters; Cat is a fellow hero');
  assert.equal((await f.walk(0, 21)).ok, true);
  assert.equal(f.game.movesRemaining, 1);
  assert.equal(publicState(f.game).players[0].canLeave, false);
  assert.match((await f.walk(0, 22)).error, /you need 3 moves/);
  f.m[2].stunned = true; f.m[3].stunned = true;
  assert.equal((await f.walk(0, 22)).ok, true, 'stunned monsters do not slow you');

  const slow = await haunt({ monsters: [[20], [20], [20]] });
  slow.game.movesRemaining = 1;
  assert.equal((await slow.walk(0, 21)).ok, true);
  assert.equal(slow.game.movesRemaining, 0);
});

test('explorers slow each other, and nobody is slowed before the haunt or across a barrier', async () => {
  const f = await haunt();
  f.bob.position = f.at(20);
  const cost = () => publicState(f.game).players.map(p => p.leaveCost);
  assert.deepEqual(cost(), [2, 2, 1]);
  f.game.hauntTriggered = false;
  assert.deepEqual(cost(), [1, 1, 1]);
  f.game.hauntTriggered = true;
  f.ann.barrierSide = 'east'; f.bob.barrierSide = 'west';
  assert.deepEqual(cost(), [1, 1, 1]);
});

test('stairs and secret passages are slowed too', async () => {
  const f = await haunt({ monsters: [[20]] });
  f.ann.position = { floor: 'ground', x: 4, y: 2 }; f.m[0].position = { ...f.ann.position };
  await f.send(0, 'game:useStairs');
  assert.deepEqual([f.ann.position.floor, f.game.movesRemaining], ['upper', 2]);
  f.m[0].position = { ...f.ann.position }; f.game.movesRemaining = 1;
  assert.equal((await f.send(0, 'game:useStairs')).ok, false);
});

test('the monsters go after the traitor, moved only by the traitor, one roll for each kind', async () => {
  const f = await haunt({ monsters: [[21], [21], [19, { kind: 'Mummy', name: 'The Mummy', stats: { speed: 2, might: 8 } }]] });
  await f.send(0, 'game:endTurn');
  assert.equal(f.game.activePlayerId, f.bob.id);
  assert.equal(f.game.monsterTurn, null, 'not after Ann');
  await f.bobEnds([2, 2, 1, 0, 0]);
  const { monsterTurn: mt } = f.game;
  assert.deepEqual([f.game.activePlayerId, mt.controllerId, mt.moves], [null, f.bob.id, { m1: 5, m2: 5, m3: 1 }], 'a 0 still moves 1');
  assert.equal(f.game.rollResult.entries.length, 2);
  assert.match((await f.step(f.m[0], 'dining_room', 0)).error, /don't control/);
  assert.equal((await f.send(2, 'game:roll')).ok, false, 'not Cat yet');

  assert.equal((await f.step(f.m[0], 'chapel')).ok, false, 'two rooms away');
  await f.step(f.m[0], 'dining_room');
  assert.equal(mt.moves.m1, 4);
  await f.step(f.m[0], 'chapel');
  assert.equal(mt.moves.m1, 2, 'Ann was in the way');
  await f.step(f.m[1], 'dining_room');
  assert.match((await f.step(f.m[0], 'dining_room')).error, /already taken its turn/);
  assert.equal((await f.send(1, 'game:endMonsterTurn')).ok, true);
  assert.deepEqual([f.game.monsterTurn, f.game.activePlayerId], [null, f.cat.id]);
  assert.equal((await f.send(2, 'game:roll')).ok, true);
});

test('a dead traitor still moves the monsters; monsters alone with no traitor go after the revealer', async () => {
  const f = await haunt({ monsters: [[21]] });
  f.bob.status = 'dead';
  await withDice(1, () => f.send(0, 'game:endTurn'));
  assert.equal(f.game.monsterTurn?.controllerId, f.bob.id);
  await f.step(f.m[0], 'dining_room');
  await f.send(1, 'game:endMonsterTurn');
  assert.equal(f.game.activePlayerId, f.cat.id);
  await f.send(2, 'game:roll'); await f.send(2, 'game:endTurn');
  assert.equal(f.game.activePlayerId, f.ann.id, 'no monsters between Cat and Ann');

  const none = await haunt({ monsters: [[21]] });
  none.bob.isTraitor = false;
  await none.send(0, 'game:endTurn');
  assert.equal(none.game.monsterTurn?.controllerId, none.ann.id);
});

test('a monster attacks once; a hero who loses is hurt, a monster that loses is stunned for its next turn', async () => {
  const f = await haunt({ monsters: [[20], [20]] });
  f.cat.position = f.at(21);
  await f.bobEnds();
  assert.equal((await f.hit(f.m[0], f.cat)).ok, false, 'not in the room');
  assert.equal((await f.hit(f.m[0], f.bob)).ok, false, 'never the traitor');
  await withDice(1, () => f.hit(f.m[0], f.ann));
  assert.equal(publicState(f.game).players[0].owedRoll.dice, 4);
  assert.equal((await f.send(1, 'game:endMonsterTurn')).ok, false);
  await withDice(0, () => f.send(0, 'game:advanceSequence'));
  assert.deepEqual([f.game.pendingDamage.playerId, f.game.pendingDamage.amount], [f.ann.id, 5]);
  f.game.pendingDamage = null;
  assert.match((await f.hit(f.m[0], f.ann)).error, /already attacked/);

  await withDice(0, () => f.hit(f.m[1], f.ann));
  await withDice(1, () => f.send(0, 'game:advanceSequence'));
  assert.deepEqual([f.m[1].stunned, f.game.pendingDamage], [true, null]);
  assert.equal((await f.step(f.m[1], 'kitchen')).ok, false);
  await f.send(1, 'game:endMonsterTurn');
  assert.equal(f.m[1].stunned, true);
  f.m[0].stunned = true;
  await f.bobEnds();
  assert.deepEqual([f.game.monsterTurn, f.game.activePlayerId, f.m.map(m => m.stunned)], [null, f.cat.id, [false, false]], 'they miss one turn, then wake');
});

test('a monster that kills an explorer does not stop the monsters\' turn', async () => {
  const f = await haunt({ monsters: [[20]] });
  setTrait(f.ann, 'speed', 1); setTrait(f.ann, 'might', 1);
  await f.bobEnds();
  await withDice(2, () => f.hit(f.m[0], f.ann));
  await withDice(0, () => f.send(0, 'game:advanceSequence'));
  const { amount } = f.game.pendingDamage;
  assert.equal(amount, 10);
  for (let i = 0; i < 10 && f.game.pendingDamage; i++) {
    const r = await f.send(0, 'game:applyDamage', { stat: f.ann.stats.speed.index ? 'speed' : 'might', allocation: { speed: 5, might: 5 } });
    if (!r.ok) assert.fail(r.error);
  }
  assert.equal(f.ann.status, 'dead');
  assert.ok(f.game.monsterTurn);
  assert.equal((await f.send(1, 'game:endMonsterTurn')).ok, true);
  assert.equal(f.game.activePlayerId, f.cat.id);
});

test('heroes attack monsters: a win stuns, there is nothing to steal, and only traits it has can be attacked', async () => {
  const f = await haunt({ monsters: [[20]] });
  f.ann.items = ['omen_ring'];
  assert.deepEqual(publicState(f.game).players[0].attacks.map(o => o.weapon), [null], 'it has no Sanity');
  await f.send(0, 'game:attack', { targetId: 'm1', weapon: null });
  await withDice([2, 2, 2, 2, 0], () => f.send(0, 'game:advanceSequence'));
  assert.equal(f.game.pendingSequence, null, 'the server rolls for the monster');
  assert.equal(f.m[0].stunned, true);
  assert.equal(f.game.rollResult.entries[1].rolls.length, 5);
  assert.deepEqual(publicState(f.game).players[0].attacks, []);

  const lose = await haunt({ monsters: [[20]] });
  await lose.send(0, 'game:attack', { targetId: 'm1', weapon: null });
  await withDice([0, 0, 0, 0, 1], () => lose.send(0, 'game:advanceSequence'));
  assert.deepEqual([lose.game.pendingDamage.playerId, lose.game.pendingDamage.amount], [lose.ann.id, 5]);
});

test('the Revolver and Dynamite work on monsters', async () => {
  const f = await haunt({ monsters: [[21], [21]] });
  f.ann.items = ['revolver', 'dynamite'];
  assert.deepEqual(publicState(f.game).players[0].attacks.map(o => [o.targetId, o.weapon]), [['m1', 'revolver'], ['m2', 'revolver'], [f.bob.id, 'revolver']].sort((a, b) => (a[0] === f.bob.id ? -1 : b[0] === f.bob.id ? 1 : 0)));
  await withDice([2, 2, 2, 0], () => f.send(0, 'game:useItem', { itemId: 'dynamite', targetId: 'kitchen' }));
  assert.deepEqual([f.m.map(m => m.stunned), f.game.pendingEventRoll], [[false, true], null]);
});

test('monsters ignore barriers and exit rolls, never explore, and stop on the side the traitor picks', async () => {
  const f = await haunt({ monsters: [[19]] });
  enterRoom(f.game, {}, 'chasm', { x: 20, doors: ['east', 'west'] });
  f.ann.position = f.at(20); f.ann.barrierSide = 'east';
  await f.bobEnds(2);
  assert.deepEqual(publicState(f.game).monsterTurn.monsters[0].steps.map(s => s.id), ['chasm'], 'the unexplored door is not offered');
  await f.step(f.m[0], 'chasm');
  assert.equal(publicState(f.game).monsterTurn.monsters[0].targets.length, 1);
  await f.send(1, 'game:endMonsterTurn');
  assert.equal(f.game.pendingChoice.playerId, f.bob.id);
  assert.equal((await f.send(1, 'game:eventChoice', { choiceId: 'west' })).ok, true);
  assert.deepEqual([f.m[0].barrierSide, f.game.monsterTurn, f.game.activePlayerId], ['west', null, f.cat.id]);
  assert.equal(publicState(f.game).players[0].leaveCost, 1, 'on the other side of it');
});

test('monsters use the stairs, slide down the Coal Chute, and can climb back up', async () => {
  const f = await haunt({ monsters: [[19]] });
  enterRoom(f.game, {}, 'coal_chute', { x: 20, doors: ['west'] });
  enterRoom(f.game, {}, 'collapsed_room', { x: 18, doors: ['east'] });
  await f.bobEnds(2);
  f.game.monsterTurn.moves.m1 = 20;
  const steps = () => publicState(f.game).monsterTurn.monsters[0].steps.map(s => s.id);
  await f.step(f.m[0], 'coal_chute');
  assert.deepEqual(f.m[0].position, { floor: 'basement', x: 7, y: 4 });
  assert.ok(steps().includes('coal_chute'));
  await f.step(f.m[0], 'coal_chute');
  assert.equal(f.m[0].position.floor, 'ground');
  await f.step(f.m[0], 'chapel');
  await f.step(f.m[0], 'collapsed_room');
  await f.step(f.m[0], 'basement_landing');
  assert.equal(f.game.belowCollapsed, 'basement_landing');
  assert.ok(steps().includes('collapsed_room'));
  f.m[0].position = { floor: 'ground', x: 4, y: 2 };
  assert.ok(steps().includes('upper_landing'));
});

test('the page: the traitor moves and attacks, others wait, and monsters are on the board', async () => {
  const f = await haunt({ monsters: [[20], [21, { name: 'Zombie 2' }]] });
  await f.bobEnds(1);
  f.game.rollResult = null;
  const b = view(f.game, f.bob.id), texts = () => [...b.read('#screen-game').querySelectorAll('.monster-pick, .monster-attack, .monster-step')].map(x => x.textContent);
  assert.equal(b.text('#hud-turn-name'), "Your monsters' turn");
  assert.deepEqual(texts(), ['👹 Zombie: 3 moves left', '👹 Zombie 2: 3 moves left', '⚔️ Attack Ann (Might, 5 dice)', 'Move to the Kitchen', 'Move to the Chapel', "End the monsters' turn"]);
  assert.match(b.text('.monster-note'), /3 moves left, 2 to leave this room/);
  b.read('.monster-attack').click();
  assert.deepEqual(b.sent.at(-1), ['game:monsterAttack', { token: 't', monsterId: 'm1', targetId: f.ann.id }]);
  [...b.read('#screen-game').querySelectorAll('.monster-pick')][1].click();
  assert.ok(texts().includes('Move to the Dining Room'));
  b.close();

  const a = view(f.game, f.ann.id);
  assert.equal(a.text('#hud-turn-name'), "The monsters' turn");
  assert.match(a.text('#turn-order'), /Monsters/);
  assert.equal(a.read('.monster-step'), null);
  assert.equal(a.read('#board-canvas').querySelectorAll('.monster-token').length, 2);
  await withDice(1, () => f.hit(f.m[0], f.ann));
  a.update();
  assert.match(a.text('#seq-sheet'), /Zombie attacks Ann!.*Defend: roll Might \(4 dice\)/);
  a.close();
});
