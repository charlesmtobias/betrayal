// Attacks between explorers during the haunt: dice, weapons, damage, stealing, the Revolver and Dynamite.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { newGame, enterRoom, setTrait, publicState, view, withDice, shutdown } = require('./helpers');
after(shutdown);

// The haunt is on and Bob is the traitor. Ann (active) and Bob are in the Dining Room, Cat is elsewhere.
async function fight(annItems = [], bobItems = [], { haunt = true } = {}) {
  const g = await newGame();
  const [ann, bob, cat] = g.players;
  g.players.forEach(p => ['speed', 'might', 'sanity', 'knowledge'].forEach(s => setTrait(p, s, 4)));
  g.tile = enterRoom(g.game, ann, 'dining_room');
  bob.position = { ...ann.position };
  if (haunt) Object.assign(g.game, { hauntTriggered: true, phase: 'haunt', hauntScenario: 1 });
  bob.isTraitor = haunt;
  ann.items = [...annItems]; bob.items = [...bobItems];
  await g.send(0, 'game:roll');
  g.attack  = (weapon = null, foe = bob) => g.send(0, 'game:attack', { targetId: foe.id, weapon });
  g.roll    = (i, faces) => withDice(faces, () => g.send(i, 'game:advanceSequence'));
  g.options = (i = 0) => publicState(g.game).players[i].attacks;
  return { ...g, ann, bob, cat };
}
const owed = (game) => game.pendingDamage && [game.pendingDamage.playerId, game.pendingDamage.type, game.pendingDamage.amount];
// [2 x n, then 0s]: a total of 2n
const faces = (...list) => [...list, 0];

test('the loser takes the difference; a tie hurts nobody; one attack a turn', async () => {
  for (const [a, d, loser, amount] of [[1, [1, 1, 1, 0], 'bob', 1], [[1, 1, 0], 1, 'ann', 2], [1, 1, null, 0]]) {
    const f = await fight();
    assert.equal((await f.attack()).ok, true);
    assert.equal((await f.roll(1, 1)).ok, false, 'the attacker rolls first');
    await f.roll(0, a);
    assert.equal(f.game.pendingSequence.playerId, f.bob.id);
    await f.roll(1, d);
    assert.equal(f.game.pendingSequence, null);
    assert.deepEqual(owed(f.game), loser ? [f[loser].id, 'physical', amount] : null);
    assert.equal(f.game.rollResult.entries.length, 2);
    f.game.pendingDamage = null;
    assert.match((await f.attack()).error, /already attacked/);
    assert.equal(f.game.activePlayerId, f.ann.id, 'the turn goes on');
  }
});

test('who can be attacked', async () => {
  const before = await fight([], [], { haunt: false });
  assert.match((await before.attack()).error, /before the haunt/);
  assert.deepEqual(before.options(), []);

  const f = await fight();
  f.cat.position = { ...f.ann.position };
  assert.deepEqual(f.options().map(o => o.targetId), [f.bob.id], 'not a fellow hero');
  assert.equal((await f.attack(null, f.cat)).ok, false);
  f.game.hiddenTraitor = true;
  assert.equal(f.options().length, 2, 'with a hidden traitor, anyone');
  f.game.hiddenTraitor = false; f.bob.isTraitor = false;
  assert.equal(f.options().length, 0);
  f.game.hauntScenario = 50;
  assert.equal(f.options().length, 2, 'Treasure Hunt: heroes may fight');
  f.game.hauntScenario = 1; f.bob.isTraitor = true;
  f.bob.position = { ...f.cat.position, x: 4, y: 4 };
  assert.equal((await f.attack()).ok, false, 'another room');
  enterRoom(f.game, f.ann, 'tower', { floor: 'upper', doors: ['east', 'west'] });
  f.bob.position = { ...f.ann.position }; f.ann.barrierSide = 'east'; f.bob.barrierSide = 'west';
  assert.equal(f.options().length, 0, 'across the barrier');
});

test('weapons add dice up to 8, only for the attacker, and are then used for the turn', async () => {
  for (const [weapon, dice] of [[null, 4], ['axe', 5], ['omen_spear', 6], ['blood_dagger', 7]]) {
    const f = await fight(['axe', 'omen_spear', 'blood_dagger'], ['axe']);
    await f.attack(weapon);
    assert.equal(publicState(f.game).players[0].owedRoll.dice, dice, `${weapon}`);
    assert.equal(f.ann.stats.speed.index, weapon === 'blood_dagger' ? 3 : 4);
    await f.roll(0, 1);
    assert.equal(publicState(f.game).players[1].owedRoll.dice, 4, 'no weapon when defending');
    assert.equal(f.game.pendingSequence.attackRoll.total, dice);
    await f.roll(1, 1);
    f.game.pendingDamage = null; f.game.pendingSequence = null;
    if (weapon === 'axe') assert.match((await f.send(0, 'game:dropItem', { itemId: 'axe' })).error, /already attacked with/);
  }
  const strong = await fight(['omen_spear']);
  setTrait(strong.ann, 'might', 7);
  await strong.attack('omen_spear');
  assert.equal(publicState(strong.game).players[0].owedRoll.dice, 8);
  const none = await fight();
  assert.equal((await none.attack('axe')).ok, false, 'not carried');
});

test('attack rolls are not trait rolls: Drip and the Adrenaline Shot do nothing, the Idol does', async () => {
  const f = await fight(['idol', 'adrenaline']);
  f.tile.tokens = ['drip'];
  f.ann.rollBonus = 4;
  await f.attack();
  await f.send(0, 'game:useItem', { itemId: 'idol' });
  assert.equal(publicState(f.game).players[0].owedRoll.dice, 6);
  await f.roll(0, 1);
  assert.equal(f.game.pendingSequence.attackRoll.total, 6);
  assert.equal(f.ann.rollBonus, 4, 'kept for a trait roll');
  await f.roll(1, 1);
});

test('the Lucky Stone can reroll an attack', async () => {
  const f = await fight(['lucky_stone']);
  await f.attack();
  await f.roll(0, 0);
  assert.equal(f.game.pendingSequence.step, 'attacker_roll');
  await withDice(2, () => f.send(0, 'game:reroll', { itemId: 'lucky_stone', dice: [0, 1, 2, 3] }));
  assert.equal(f.game.pendingSequence.attackRoll.total, 8);
});

test('stealing: 2 or more physical damage in the same room, and the card changes hands', async () => {
  const win = async (f, by) => { await f.attack(); await f.roll(0, 1); await f.roll(1, faces(...Array(4 - by).fill(1))); };
  const f = await fight([], ['axe', 'omen_dog', 'bell']);
  await win(f, 2);
  assert.deepEqual([f.game.pendingSequence.step, f.game.pendingSequence.options.map(o => o.id)], ['steal', ['damage', 'axe', 'bell']]);
  assert.equal((await f.send(0, 'game:sequenceChoose', { choice: 'omen_dog' })).ok, false);
  assert.equal((await f.send(1, 'game:sequenceChoose', { choice: 'damage' })).ok, false);
  await f.send(0, 'game:sequenceChoose', { choice: 'bell' });
  assert.deepEqual([f.ann.items, f.bob.items, f.game.pendingDamage], [['bell'], ['axe', 'omen_dog'], null]);
  assert.deepEqual([f.ann.stats.sanity.index, f.bob.stats.sanity.index], [5, 3]);

  const hurt = await fight([], ['axe']);
  await win(hurt, 2);
  await hurt.send(0, 'game:sequenceChoose', { choice: 'damage' });
  assert.deepEqual(owed(hurt.game), [hurt.bob.id, 'physical', 2]);

  const one = await fight([], ['axe']);
  await win(one, 1);
  assert.equal(one.game.pendingSequence, null, 'only 1 damage');
  const armored = await fight([], ['axe', 'armor']);
  await win(armored, 2);
  assert.equal(armored.game.pendingSequence, null, 'Armor leaves 1 damage');
  assert.deepEqual(owed(armored.game), [armored.bob.id, 'physical', 1]);

  const dagger = await fight([], ['blood_dagger']);
  await win(dagger, 3);
  await withDice(1, () => dagger.send(0, 'game:sequenceChoose', { choice: 'blood_dagger' }));
  assert.deepEqual(owed(dagger.game), [dagger.bob.id, 'physical', 2], 'losing it costs 2 dice');
});

test('a defender who wins cannot steal', async () => {
  const f = await fight(['axe']);
  await f.attack();
  await f.roll(0, 0); await f.roll(1, 1);
  assert.equal(f.game.pendingSequence, null);
  assert.deepEqual(owed(f.game), [f.ann.id, 'physical', 4]);
});

test('Ring: Sanity against Sanity, mental damage, no stealing', async () => {
  const f = await fight(['omen_ring'], ['axe']);
  setTrait(f.ann, 'sanity', 6); setTrait(f.bob, 'sanity', 2);
  await f.attack('omen_ring');
  assert.equal(publicState(f.game).players[0].owedRoll.dice, 6);
  await f.roll(0, 1);
  assert.equal(publicState(f.game).players[1].owedRoll.dice, 2);
  await f.roll(1, 1);
  assert.deepEqual(owed(f.game), [f.bob.id, 'mental', 4]);
});

test('Sacrificial Dagger: a Knowledge roll first', async () => {
  const good = await fight(['sacrificial_dagger']);
  await good.attack('sacrificial_dagger');
  await good.roll(0, faces(2, 2, 2));
  assert.equal(good.game.pendingSequence.step, 'attacker_roll');
  assert.equal(publicState(good.game).players[0].owedRoll.dice, 7);

  const cost = await fight(['sacrificial_dagger']);
  await cost.attack('sacrificial_dagger');
  await cost.roll(0, 1);
  assert.equal(cost.game.pendingSequence.step, 'dagger_cost');
  assert.equal((await cost.roll(0, 1)).ok, false);
  assert.equal((await cost.send(0, 'game:sequenceChoose', { choice: 'might' })).ok, false);
  await cost.send(0, 'game:sequenceChoose', { choice: 'sanity' });
  assert.deepEqual([cost.ann.stats.sanity.index, cost.game.pendingSequence.step], [3, 'attacker_roll']);

  const bad = await fight(['sacrificial_dagger']);
  await bad.attack('sacrificial_dagger');
  await bad.roll(0, [0, 0, 0, 0, 1]);
  assert.equal(bad.game.pendingSequence, null);
  assert.deepEqual(owed(bad.game), [bad.ann.id, 'physical', 2]);
  bad.game.pendingDamage = null;
  assert.match((await bad.attack()).error, /already attacked/);
});

test('Revolver: along a straight line of doors, and out of reach', async () => {
  const f = await fight(['revolver', 'axe'], ['bell']);
  const mid = enterRoom(f.game, {}, 'kitchen', { x: 21 });
  const far = enterRoom(f.game, {}, 'chapel', { x: 22 });
  f.bob.position = { floor: 'ground', x: 22, y: 20 };
  assert.deepEqual(f.options().map(o => o.weapon), ['revolver']);
  mid.tokens = ['smoke'];
  assert.deepEqual(f.options(), [], 'Smoke is in the way');
  mid.tokens = []; far.placedDoors = ['north'];
  assert.deepEqual(f.options(), [], 'no door');
  far.placedDoors = ['west'];
  enterRoom(f.game, {}, 'gardens', { x: 21, y: 21 });
  await f.attack('revolver');
  assert.equal(publicState(f.game).players[0].owedRoll.dice, 5);
  await f.roll(0, 0); await f.roll(1, 1);
  assert.equal(f.game.pendingDamage, null, 'losing from afar does no harm');

  f.game.attacked = false; f.game.itemActs = {};
  await f.attack('revolver');
  await f.roll(0, 1); await f.roll(1, 0);
  assert.equal(f.game.pendingSequence, null, 'no stealing from afar');
  assert.deepEqual(owed(f.game), [f.bob.id, 'physical', 5]);
});

test('Dynamite: everyone in the next room rolls Speed, friend or foe', async () => {
  const f = await fight(['dynamite']);
  enterRoom(f.game, {}, 'kitchen', { x: 21 });
  enterRoom(f.game, {}, 'chapel', { x: 19, doors: ['north'] });
  const error = () => publicState(f.game).players[0].itemUse.dynamite;
  assert.match(error().error, /Nobody/);
  f.bob.position = { floor: 'ground', x: 21, y: 20 }; f.cat.position = { ...f.bob.position };
  assert.deepEqual(error().targets.map(t => t.id), ['kitchen']);
  await f.send(0, 'game:useItem', { itemId: 'dynamite', targetId: 'kitchen' });
  assert.deepEqual(f.game.pendingEventRoll.pending, [f.bob.id, f.cat.id]);
  await withDice(2, () => f.send(1, 'game:eventRoll'));
  await withDice(1, () => f.send(2, 'game:eventRoll'));
  assert.deepEqual(owed(f.game), [f.cat.id, 'physical', 4]);
  assert.deepEqual([f.ann.items, f.game.usedItems], [[], ['dynamite']]);
  f.game.pendingDamage = null;
  assert.match((await f.attack()).error, /already attacked/);
});

test('an attack can kill, and the Blood Dagger can kill its user', async () => {
  const f = await fight(['blood_dagger']);
  setTrait(f.ann, 'speed', 1);
  await f.attack('blood_dagger');
  assert.deepEqual([f.ann.status, f.game.pendingSequence, f.game.activePlayerId], ['dead', null, f.bob.id]);
});

test('the page: choosing an attack, rolling, defending, stealing', async () => {
  const f = await fight(['axe'], ['bell']);
  const { game, ann, bob } = f;
  const v = view(game, ann.id);
  v.read('.attack-btn').click();
  const opts = [...v.read('#attack-sheet').querySelectorAll('.attack-opt')];
  assert.deepEqual(opts.map(b => b.textContent), ['Bare handsMight, 4 dice', 'AxeMight, 5 dice: Axe +1']);
  opts[1].click();
  assert.deepEqual(v.sent.at(-1), ['game:attack', { token: 't', targetId: bob.id, weapon: 'axe' }]);
  v.close();

  await f.attack('axe');
  const show = (p) => { const w = view(game, p.id), t = w.text('#seq-sheet'); w.close(); return t; };
  assert.match(show(ann), /Ann attacks Bob with the Axe!.*Attack: roll Might \(5 dice: Axe \+1\)/);
  assert.match(show(bob), /Waiting for Ann/);
  await f.roll(0, 1);
  assert.match(show(bob), /Ann rolled 5.*Defend: roll Might \(4 dice\)/);
  await f.roll(1, 0);
  assert.match(show(ann), /Deal 5 damage.*Steal the Bell/);
  assert.match(show(bob), /Waiting for Ann/);
  const b = view(game, bob.id);
  assert.equal(b.read('.attack-btn'), null);
  b.close();
});
