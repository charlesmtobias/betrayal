// Webs and Debris: stuck explorers, freeing them, and what the table sees.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { newGame, enterRoom, setTrait, holdEvent, publicState, view, withDice, shutdown } = require('./helpers');
after(shutdown);

const stuckOf = (game, p) => publicState(game).players.find(q => q.id === p.id).stuck;
const free = (send, i, target) => send(i, 'game:freeAttempt', { targetId: target.id });

// Ann is stuck; everyone stands in the same room; it is players[turn]'s turn, not yet started.
async function stuckGame({ turn = 0, kind = 'webs', fails = 0, tokens = [], room = 'library' } = {}) {
  const g = await newGame();
  const [ann, bob, cat] = g.players;
  g.tile = enterRoom(g.game, ann, room, { tokens });
  bob.position = { ...ann.position }; cat.position = { ...ann.position };
  g.players.forEach(p => { setTrait(p, 'might', 4); setTrait(p, 'speed', 4); });
  ann.activeDebuffs = [kind]; ann.stuckFails = { [kind]: fails };
  g.game.activePlayerId = g.players[turn].id;
  return g;
}

test('Webs card: 0-3 sticks you, 4+ gains 1 Might', async () => {
  for (const [face, kinds, might] of [[0, ['webs'], 4], [2, [], 5]]) {
    const { game, players: [ann], send } = await newGame();
    setTrait(ann, 'might', 4);
    enterRoom(game, ann, 'library');
    holdEvent(game, 'webs');
    await send(0, 'game:resolveCard');
    await withDice(face, () => send(0, 'game:eventRoll'));
    assert.deepEqual(stuckOf(game, ann).map(s => s.kind), kinds);
    assert.equal(ann.stats.might.value, might);
  }
});

test('Debris card: 0 and 1-2 bury you with damage, 3+ gains 1 Speed', async () => {
  for (const [speed, face, kinds, damage, after] of [[4, 0, ['debris'], 0, 4], [1, 1, ['debris'], 1, 1], [4, 2, [], 0, 5]]) {
    const { game, players: [ann], send } = await newGame();
    setTrait(ann, 'speed', speed);
    enterRoom(game, ann, 'library');
    holdEvent(game, 'debris');
    await send(0, 'game:resolveCard');
    await withDice(face, () => send(0, 'game:eventRoll'));
    assert.deepEqual(stuckOf(game, ann).map(s => s.kind), kinds);
    assert.equal(game.pendingDamage?.remaining || 0, damage);
    assert.equal(ann.stats.speed.value, after);
  }
});

test('buried this turn: no attempt until your next turn', async () => {
  const { game, players: [ann], send } = await newGame();
  setTrait(ann, 'speed', 1);
  enterRoom(game, ann, 'library');
  game.movesRemaining = 0;
  holdEvent(game, 'debris');
  await send(0, 'game:resolveCard');
  await withDice(1, () => send(0, 'game:eventRoll'));
  await send(0, 'game:applyDamage', { stat: 'might' });
  assert.equal(game.pendingDamage, null);
  assert.equal(game.activePlayerId, ann.id);
  assert.match((await free(send, 0, ann)).error, /next turn/);
});

test('a stuck explorer starts with 0 moves and every action is refused', async () => {
  const { game, tile, players: [ann], send } = await stuckGame({ tokens: ['slide', 'safe'] });
  assert.equal((await send(0, 'game:roll')).moves, 0);
  game.movesRemaining = 3;    // so that only the stuck rule can be what refuses
  const at = async (event, data) => assert.match((await send(0, event, data)).error, /stuck in the webs/, event);
  await at('game:move', { x: tile.x, y: tile.y - 1, floor: 'ground' });
  await at('game:useSlide');
  await at('game:useToken', { kind: 'safe' });
  game.links = { secret_passage: ['library', 'foyer'] };
  await at('game:useLink', { kind: 'secret_passage' });
  enterRoom(game, ann, 'vault');   await at('game:attemptVault');
  enterRoom(game, ann, 'gallery'); await at('game:galleryFall');
  ann.position = { floor: 'upper', x: 4, y: 2 }; await at('game:useStairs');
  assert.equal(game.pendingSequence ?? null, null);
  assert.equal((await send(0, 'game:endTurn')).ok, true);
});

test('freeing yourself gives you the rest of your turn', async () => {
  const { game, players: [ann], send } = await stuckGame();
  await send(0, 'game:roll');
  assert.equal((await withDice(2, () => free(send, 0, ann))).freed, true);
  assert.deepEqual(stuckOf(game, ann), []);
  assert.equal(game.movesRemaining, 4);
  assert.equal(ann.stats.might.value, 4, 'no Might gained');
});

test('exactly 4 succeeds, 3 does not', async () => {
  for (const [might, freed] of [[4, true], [3, false]]) {
    const { players: [ann], send } = await stuckGame();
    setTrait(ann, 'might', might);
    await send(0, 'game:roll');
    assert.equal((await withDice(1, () => free(send, 0, ann))).freed, freed);
  }
});

test('freeing a friend keeps your moves', async () => {
  const { game, tile, players: [ann], send } = await stuckGame({ turn: 1 });
  await send(1, 'game:roll');
  assert.equal((await withDice(2, () => free(send, 1, ann))).freed, true);
  assert.equal(game.movesRemaining, 4);
  assert.deepEqual(stuckOf(game, ann), []);
  assert.equal((await send(1, 'game:move', { x: tile.x, y: tile.y - 1, floor: 'ground' })).ok, true);
});

test('a failed attempt ends your movement, but not your other actions', async () => {
  const { game, tile, players: [ann, bob], send } = await stuckGame({ turn: 1, tokens: ['slide', 'closet'] });
  await send(1, 'game:roll');
  assert.equal((await withDice(0, () => free(send, 1, ann))).freed, false);
  assert.equal(game.movesRemaining, 0);
  assert.equal(stuckOf(game, ann)[0].fails, 1);
  assert.match((await free(send, 1, ann)).error, /already tried/);
  assert.match((await send(1, 'game:useSlide')).error, /can't move/);
  assert.match((await send(1, 'game:move', { x: tile.x, y: tile.y - 1, floor: 'ground' })).error, /can't move/);
  enterRoom(game, bob, 'gallery', { x: 30 });
  assert.match((await send(1, 'game:galleryFall')).error, /can't move/);
  bob.position = { ...ann.position };
  assert.equal((await send(1, 'game:useToken', { kind: 'closet' })).ok, true);
});

test('the limits lift on the next turn', async () => {
  const { game, players: [ann], send } = await stuckGame({ turn: 1 });
  await send(1, 'game:roll');
  await withDice(0, () => free(send, 1, ann));
  await send(1, 'game:endTurn');
  assert.equal((await send(2, 'game:roll')).moves, 4);
  assert.equal(publicState(game).moveLocked, false);
  assert.equal((await withDice(0, () => free(send, 2, ann))).ok, true);
  assert.equal(stuckOf(game, ann)[0].fails, 2);
});

test('three failures by anyone: free at the start of your next turn, with full moves', async () => {
  const { game, players: [ann], send } = await stuckGame();
  for (const i of [0, 1, 2]) {
    await send(i, 'game:roll');
    await withDice(0, () => free(send, i, ann));
    await send(i, 'game:endTurn');
    assert.equal(stuckOf(game, ann)[0].fails, i + 1);
  }
  assert.equal((await send(0, 'game:roll')).moves, 4);
  assert.deepEqual(stuckOf(game, ann), []);
});

test('refused attempts', async () => {
  const { game, players: [ann, bob, cat], send } = await stuckGame({ turn: 1 });
  assert.match((await free(send, 1, ann)).error, /Start your turn/);
  await send(1, 'game:roll');
  assert.match((await free(send, 2, ann)).error, /Not your turn/);
  assert.match((await free(send, 1, cat)).error, /not stuck/);
  assert.match((await free(send, 1, { id: 'nobody' })).error, /not stuck/);
  bob.position = { floor: 'ground', x: 4, y: 4 };
  assert.match((await free(send, 1, ann)).error, /same room/);
  bob.position = { ...ann.position };
  bob.activeDebuffs = ['debris'];
  assert.match((await free(send, 1, ann)).error, /buried in debris/);
  assert.equal(stuckOf(game, ann)[0].fails, 0);
});

test('room dice modifiers and Lights Out still apply', async () => {
  const { game, players: [ann], send } = await stuckGame({ tokens: ['drip'] });
  ann.activeDebuffs.push('lights_out');
  ann.position = { ...ann.position };
  await send(0, 'game:roll');
  const r = await withDice(2, () => free(send, 0, ann));
  assert.equal(r.rolls.length, 3);
  assert.equal(r.freed, true);
  assert.equal(game.movesRemaining, 1);
});

test('what each player sees', async () => {
  const { game, players: [ann, bob], send } = await stuckGame({ turn: 1, fails: 1, tokens: ['drip', 'slide'] });
  await send(1, 'game:roll');
  let v = view(game, bob.id);
  assert.equal(v.text('.free-btn'), '🕸 Try to free Ann (Might 4+, 3 dice: Drip −1)');
  assert.equal(v.text('.stuck-badge'), '🕸 stuck');
  assert.match(v.read('.stuck-badge').title, /Failed attempts to free: 1 of 3/);
  assert.equal(v.read('.player-token.stuck').textContent, 'A');
  v.read('.free-btn').click();
  assert.deepEqual(v.sent.at(-1), ['game:freeAttempt', { token: 't', targetId: ann.id }]);
  v.close();

  v = view(game, ann.id); assert.equal(v.read('.free-btn'), null); v.close();   // not Ann's turn

  await withDice(0, () => free(send, 1, ann));
  v = view(game, bob.id);
  assert.equal(v.read('.free-btn').disabled, true);
  assert.equal(v.read('#btn-slide').classList.contains('visible'), false);
  v.close();

  await send(1, 'game:endTurn'); await send(2, 'game:endTurn'); await send(0, 'game:roll');
  v = view(game, ann.id);
  assert.match(v.text('.free-btn'), /Try to break free \(Might 4\+/);
  assert.equal(v.text('#hud-moves-label'), "stuck in the webs — can't act");
  assert.equal(v.read('#btn-slide').classList.contains('visible'), false);
  v.close();
});
