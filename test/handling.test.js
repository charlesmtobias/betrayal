// Dropping, trading, stealing, and "one action per item each turn".
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { newGame, enterRoom, setTrait, holdEvent, view, publicState, withDice, shutdown } = require('./helpers');
after(shutdown);

// Ann's turn has started; Bob is with her in the Dining Room, Cat is elsewhere.
async function together(annItems, bobItems = []) {
  const g = await newGame();
  const [ann, bob] = g.players;
  g.tile = enterRoom(g.game, ann, 'dining_room');
  bob.position = { ...ann.position };
  ann.items = [...annItems]; bob.items = [...bobItems];
  await g.send(0, 'game:roll');
  return g;
}
const drop  = (send, i, itemId) => send(i, 'game:dropItem', { itemId });
const offer = (send, itemId, targetId, wantId) => send(0, 'game:offerTrade', { itemId, targetId, wantId });
const answer = (send, i, choiceId) => send(i, 'game:eventChoice', { choiceId });

test('drop any number in one room, but not in a second room', async () => {
  const { game, players: [ann], send, tile } = await together(['axe', 'bell', 'salts', 'omen_dog']);
  assert.equal((await drop(send, 0, 'axe')).ok, true);
  assert.equal((await drop(send, 0, 'bell')).ok, true);
  assert.deepEqual(tile.droppedItems, ['axe', 'bell']);
  assert.match((await drop(send, 0, 'omen_dog')).error, /can't be dropped/);
  assert.match((await drop(send, 0, 'axe')).error, /do not have/);
  assert.match((await send(0, 'game:pickUp', { itemId: 'axe' })).error, /already dropped this item/);
  enterRoom(game, ann, 'kitchen', { x: 24 });
  assert.match((await drop(send, 0, 'salts')).error, /another room/);
  assert.match((await drop(send, 1, 'salts')).error, /do not have/);
  assert.deepEqual(ann.items, ['salts', 'omen_dog']);
});

test('dropping an item takes its traits, but only what was really gained', async () => {
  const { players: [ann], send, tile } = await together([]);
  setTrait(ann, 'sanity', 7);                       // one below the top of the track
  tile.droppedItems = ['omen_holy_symbol'];         // +2 Sanity
  await send(0, 'game:pickUp', { itemId: 'omen_holy_symbol' });
  assert.equal(ann.stats.sanity.index, 8);
  assert.match((await drop(send, 0, 'omen_holy_symbol')).error, /already picked up/);
  await send(0, 'game:endTurn'); await send(1, 'game:roll'); await send(1, 'game:endTurn');
  await send(2, 'game:roll'); await send(2, 'game:endTurn'); await send(0, 'game:roll');
  assert.equal((await drop(send, 0, 'omen_holy_symbol')).ok, true);
  assert.equal(ann.stats.sanity.index, 7);
});

test('trade: the other explorer has to agree; one trade a turn', async () => {
  const { game, players: [ann, bob, cat], send } = await together(['axe', 'salts'], ['bell', 'omen_girl']);
  assert.match((await offer(send, 'axe', cat.id)).error, /can't trade with/);
  assert.match((await offer(send, 'axe', bob.id, 'omen_girl')).error, /can't ask/);
  assert.equal((await offer(send, 'axe', bob.id, 'bell')).ok, true);
  assert.equal((await answer(send, 0, 'yes')).ok, false, 'Ann cannot answer for Bob');
  assert.equal((await send(0, 'game:endTurn')).ok, false, 'the offer is open');
  await answer(send, 1, 'no');
  assert.deepEqual([ann.items, bob.items], [['axe', 'salts'], ['bell', 'omen_girl']]);

  const sanity = ann.stats.sanity.index;
  await offer(send, 'axe', bob.id, 'bell');
  assert.equal((await answer(send, 1, 'yes')).ok, true);
  assert.deepEqual([ann.items, bob.items], [['salts', 'bell'], ['omen_girl', 'axe']]);
  assert.equal(ann.stats.sanity.index, sanity + 1, "the Bell's Sanity comes along");
  assert.match((await offer(send, 'salts', bob.id)).error, /already traded/);
  assert.match((await drop(send, 0, 'bell')).error, /already traded this item/);
  assert.equal(game.activePlayerId, ann.id);
});

test('trade: withdraw, and give for nothing', async () => {
  const { game, players: [ann, bob], send } = await together(['axe']);
  await offer(send, 'axe', bob.id);
  assert.equal((await send(1, 'game:cancelTrade')).ok, false);
  assert.equal((await send(0, 'game:cancelTrade')).ok, true);
  assert.equal(game.pendingChoice, null);
  await offer(send, 'axe', bob.id);
  await answer(send, 1, 'yes');
  assert.deepEqual([ann.items, bob.items], [[], ['axe']]);
});

test('no trading or helping across a barrier', async () => {
  const { game, players: [ann, bob], send } = await together(['salts']);
  enterRoom(game, ann, 'tower', { floor: 'upper', doors: ['east', 'west'] });
  bob.position = { ...ann.position };
  ann.barrierSide = 'east'; bob.barrierSide = 'west';
  bob.stats.knowledge.index -= 1;
  assert.match((await offer(send, 'salts', bob.id)).error, /can't trade with/);
  assert.equal((await send(0, 'game:useItem', { itemId: 'salts', targetId: bob.id })).ok, false);
  bob.barrierSide = 'east';
  assert.equal((await send(0, 'game:useItem', { itemId: 'salts', targetId: bob.id })).ok, true);
});

test('an item used this turn cannot be dropped', async () => {
  const { players: [ann], send } = await together(['omen_mask']);
  setTrait(ann, 'sanity', 4);
  await withDice(0, () => send(0, 'game:useItem', { itemId: 'omen_mask' }));
  assert.match((await drop(send, 0, 'omen_mask')).error, /already used/);
});

test("Pickpocket's Gloves: take an item, not armor, companions or anything out of reach", async () => {
  const { game, players: [ann, bob, cat], send } = await together(['gloves'], ['armor', 'omen_dog', 'blood_dagger', 'bell']);
  cat.items = ['axe'];
  const steal = (id) => send(0, 'game:useItem', { itemId: 'gloves', targetId: id });
  assert.deepEqual(publicState(game).players[0].itemUse.gloves.targets.map(t => t.id), [`${bob.id}:blood_dagger`, `${bob.id}:bell`]);
  assert.equal((await steal(`${bob.id}:armor`)).ok, false);
  assert.equal((await steal(`${cat.id}:axe`)).ok, false);
  await withDice(1, () => steal(`${bob.id}:blood_dagger`));
  assert.deepEqual(ann.items, ['blood_dagger']);
  assert.deepEqual(bob.items, ['armor', 'omen_dog', 'bell']);
  assert.deepEqual(game.usedItems, ['gloves']);
  assert.deepEqual([game.pendingDamage.playerId, game.pendingDamage.type, game.pendingDamage.amount], [bob.id, 'physical', 1], '2 dice, less 1 for Armor');
});

test('Shrieking Wind can take an omen, but not a companion', async () => {
  const { game, players: [ann], send } = await newGame();
  enterRoom(game, ann, 'gardens');
  setTrait(ann, 'might', 2);
  ann.items = ['omen_dog', 'omen_girl', 'omen_madman', 'omen_bite', 'omen_skull'];
  holdEvent(game, 'shrieking_wind');
  await send(0, 'game:resolveCard');
  await withDice(0, async () => { for (const i of [0, 1, 2]) await send(i, 'game:eventRoll'); });
  if (game.pendingChoice) assert.deepEqual(game.pendingChoice.choices.map(c => c.id), ['omen_skull']);
  else assert.equal(ann.items.includes('omen_skull'), false);
  assert.equal(ann.items.filter(i => i !== 'omen_skull').length, 4);
});

test('the pop-up offers drop and trade, and shows the offer to the other player', async () => {
  const { game, players: [ann, bob], send } = await together(['axe'], ['bell', 'omen_girl']);
  bob.name = '<b>Bob</b>';
  const v = view(game, ann.id);
  v.read('#hud-inventory button').click();
  const buttons = () => [...v.read('#item-hand').querySelectorAll('button')].map(b => b.textContent);
  assert.deepEqual(buttons(), ['Trade with <b>Bob</b>', 'Drop it in this room']);
  v.read('#item-hand button').click();
  assert.deepEqual(buttons(), ['Nothing, just give it', 'Bell', '← Back']);
  v.read('#item-hand').querySelectorAll('button')[1].click();
  assert.deepEqual(v.sent.at(-1), ['game:offerTrade', { token: 't', itemId: 'axe', targetId: bob.id, wantId: 'bell' }]);
  v.close();

  await offer(send, 'axe', bob.id, 'bell');
  const b = view(game, bob.id);
  assert.match(b.text('#event-modal'), /offers you the Axe for your Bell.*Accept.*No thanks/);
  b.close();
  const a = view(game, ann.id);
  a.read('#btn-cancel-trade').click();
  assert.equal(a.sent.at(-1)[0], 'game:cancelTrade');
  a.close();
});
