const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { newGame, enterRoom, setTrait, holdEvent, view, withDice, shutdown } = require('./helpers');
after(shutdown);

const dirty = (p) => (p.activeDebuffs || []).includes('grave_dirt');
async function dirtGame(room = 'library') {
  const g = await newGame();
  const [ann] = g.players;
  setTrait(ann, 'speed', 4); setTrait(ann, 'might', 4);
  enterRoom(g.game, ann, room);
  ann.activeDebuffs = ['grave_dirt'];
  return g;
}

test('card: 0-3 dirties you with no damage yet, 4+ gains 1 Might', async () => {
  for (const [face, isDirty, might] of [[0, true, 4], [2, false, 5]]) {
    const { game, players: [ann, bob], send } = await dirtGame();
    ann.activeDebuffs = [];
    holdEvent(game, 'grave_dirt');
    await send(0, 'game:resolveCard');
    await withDice(face, () => send(0, 'game:eventRoll'));
    assert.equal(dirty(ann), isDirty);
    assert.equal(ann.stats.might.value, might);
    assert.equal(game.pendingDamage, null);
    assert.equal((await send(0, 'game:endTurn')).ok, true, 'the turn stays open until it is ended');
    assert.equal(game.activePlayerId, bob.id);
  }
});

test('damage comes before moves: losing Speed shortens the turn, losing Might does not', async () => {
  for (const [stat, moves] of [['speed', 3], ['might', 4]]) {
    const { game, players: [ann], send } = await dirtGame();
    assert.equal((await send(0, 'game:roll')).ok, true);
    assert.deepEqual([game.pendingDamage.type, game.pendingDamage.remaining], ['physical', 1]);
    assert.equal(game.movesRemaining, null);
    assert.equal((await send(0, 'game:roll')).ok, false);
    assert.equal((await send(0, 'game:applyDamage', { stat: 'sanity' })).ok, false);
    await send(0, 'game:applyDamage', { stat });
    assert.equal(ann.stats[stat].value, 3);
    assert.equal(game.movesRemaining, moves);
    assert.equal(game.pendingDamage, null);
  }
});

test('it repeats every turn, and only on your own', async () => {
  const { game, players: [ann], send } = await dirtGame();
  for (const might of [3, 2]) {
    await send(0, 'game:roll');
    await send(0, 'game:applyDamage', { stat: 'might' });
    assert.equal(ann.stats.might.value, might);
    await send(0, 'game:endTurn');
    for (const i of [1, 2]) {
      assert.notEqual((await send(i, 'game:roll')).moves, null);
      assert.equal(game.pendingDamage, null);
      await send(i, 'game:endTurn');
    }
  }
  assert.equal(dirty(ann), true);
});

test('you can\'t dodge it by ending an unstarted turn', async () => {
  const { game, players: [ann, bob], send } = await dirtGame();
  assert.match((await send(0, 'game:endTurn')).error, /Grave Dirt/);
  const v = view(game, ann.id);
  assert.equal(v.read('#btn-end-turn').disabled, true);
  assert.equal(v.read('#btn-roll').disabled, false);
  assert.match(v.text('.debuff-badge'), /dirt/);
  v.close();
  game.activePlayerId = bob.id;
  assert.equal((await send(1, 'game:endTurn')).ok, true, 'others are unaffected');
});

test('before the haunt it never kills', async () => {
  const { game, players: [ann], send } = await dirtGame();
  setTrait(ann, 'might', 1);
  await send(0, 'game:roll');
  await send(0, 'game:applyDamage', { stat: 'might' });
  assert.equal(ann.stats.might.value, 1);
  assert.equal(ann.status, 'alive');
  assert.equal(game.movesRemaining, 4);
});

test('ending your turn in a listed room clears it; other rooms do not', async () => {
  const cases = { balcony: false, gardens: false, graveyard: false, gymnasium: false, larder: false, patio: false, tower: false, library: true, chapel: true };
  await Promise.all(Object.entries(cases).map(async ([room, still]) => {
    const { game, players: [ann], send } = await dirtGame(room);
    game.movesRemaining = 0;
    assert.equal((await send(0, 'game:endTurn')).ok, true, room);
    assert.equal(dirty(ann), still, room);
  }));
});

test('someone else ending a turn there does not clear yours', async () => {
  const { game, players: [ann, bob], send } = await dirtGame('gardens');
  bob.position = { ...ann.position };
  game.activePlayerId = bob.id; game.movesRemaining = 0;
  await send(1, 'game:endTurn');
  assert.equal(dirty(ann), true);
});

test('stuck as well: damage, then still stuck with 0 moves', async () => {
  const { game, players: [ann], send } = await dirtGame();
  ann.activeDebuffs.push('webs'); ann.stuckFails = { webs: 0 };
  await send(0, 'game:roll');
  await send(0, 'game:applyDamage', { stat: 'might' });
  assert.equal(game.movesRemaining, 0);
  assert.equal(game.startedStuck, true);
});
