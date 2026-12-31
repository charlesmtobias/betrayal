// Coming back to a game after a refresh, and which roll results pop up.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { newGame, enterRoom, setTrait, holdEvent, view, shutdown } = require('./helpers');
after(shutdown);

const onGame = (v) => v.read('#screen-game').classList.contains('active');
const popup  = (v) => v.read('#roll-modal').classList.contains('visible');
async function rollEvent(game, player, send) {
  game.activePlayerId = player.id; game.pendingDamage = null; game.pendingEventRoll = null;
  setTrait(player, 'speed', 4);
  enterRoom(game, player, 'library');
  holdEvent(game, 'something_slimy');
  await send(0, 'game:resolveCard');
  await send(0, 'game:eventRoll');
}

test('refreshing mid-game returns you to the game', async () => {
  const { game, players: [ann] } = await newGame();
  const v = view(game, ann.id, { state: false });
  assert.equal(v.sent[0][0], 'game:rejoin');
  assert.equal(onGame(v), false);
  v.reply('game:rejoin', { ok: true, phase: 'exploration' });
  v.update();
  assert.equal(onGame(v), true);
  assert.equal(v.read('#lobby-wrap').style.display, 'none');
  v.close();
});

test('refreshing in the lobby, or with an expired game, does not open the game', async () => {
  const { game, players: [ann] } = await newGame();
  for (const res of [{ ok: true, phase: 'lobby' }, { ok: false, error: 'Session not found.' }]) {
    const v = view(game, ann.id, { state: false });
    v.reply('game:rejoin', res);
    assert.equal(onGame(v), false);
    v.close();
  }
});

test('the first roll of the game pops up, and so does the next', async () => {
  const { game, players: [ann], send } = await newGame();
  const v = view(game, ann.id);
  assert.equal(popup(v), false);
  for (let n = 0; n < 2; n++) {
    await rollEvent(game, ann, send);
    v.update();
    assert.equal(popup(v), true);
    v.read('#roll-ok-btn').click();
    v.update();
    assert.equal(popup(v), false);
  }
  v.close();
});

test('a result from before you arrived is not replayed', async () => {
  const { game, players: [ann], send } = await newGame();
  await rollEvent(game, ann, send);
  const v = view(game, ann.id);
  assert.equal(popup(v), false);
  v.close();
});

test('a reconnect rejoins the game, without losing your place', async () => {
  const { game, players: [ann] } = await newGame();
  const v = view(game, ann.id);
  v.reply('game:rejoin', { ok: true, phase: 'exploration' });
  v.connect();
  assert.equal(v.sent.filter(([e]) => e === 'game:rejoin').length, 2);
  v.reply('game:rejoin', { ok: true, phase: 'exploration' });
  assert.equal(onGame(v), true);
  assert.deepEqual(v.alerts, []);
  v.close();
});

test('a reconnect to a game that is gone says so', async () => {
  const { game, players: [ann] } = await newGame();
  const v = view(game, ann.id);
  v.reply('game:rejoin', { ok: true, phase: 'exploration' });
  v.connect();
  v.reply('game:rejoin', { ok: false, error: 'Session not found.' });
  assert.match(v.alerts[0], /no longer on the server/);
  assert.equal(v.storage.getItem('betrayal_session'), null);
  v.close();
});
