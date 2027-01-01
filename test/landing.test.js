// Leaving rooms that need a roll, landing in barrier rooms, Mists from the Walls, It Is Meant to Be.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { newGame, enterRoom, setTrait, holdEvent, view, publicState, withDice, shutdown } = require('./helpers');
after(shutdown);

const at = (p) => `${p.position.floor} ${p.position.x},${p.position.y}`;

test('leaving the Junk Room by Secret Passage needs the exit roll, once', async () => {
  for (const [face, lost] of [[2, 0], [0, 1]]) {
    const { game, players: [ann], send } = await newGame();
    enterRoom(game, {}, 'kitchen', { x: 25, tokens: ['secret_passage'] });
    enterRoom(game, ann, 'junk_room', { tokens: ['secret_passage'] });
    game.links = { secret_passage: ['junk_room', 'kitchen'] };
    setTrait(ann, 'speed', 3); setTrait(ann, 'might', 3);
    await send(0, 'game:roll');
    await send(0, 'game:useLink', { kind: 'secret_passage' });
    assert.equal(at(ann), 'ground 20,20', 'not out yet');
    assert.equal(game.pendingSequence.type, 'exit_roll');
    await withDice(face, () => send(0, 'game:advanceSequence'));
    assert.equal((await send(0, 'game:advanceSequence')).ok, true);
    assert.equal(at(ann), 'ground 25,20');
    assert.equal(ann.stats.speed.index, 3 - lost);
    assert.equal(game.pendingSequence, null);
  }
});

test('following a new Secret Passage out of the Attic also needs the roll', async () => {
  const { game, players: [ann], send } = await newGame();
  enterRoom(game, {}, 'kitchen', { x: 25 });
  enterRoom(game, ann, 'attic', { floor: 'upper' });
  setTrait(ann, 'speed', 3); setTrait(ann, 'might', 3);
  game.movesRemaining = 0;
  game.pendingSequence = { type: 'link_place', step: 'use_now', playerId: ann.id, kind: 'secret_passage', fromTileId: 'attic',
    destTileId: 'kitchen', destName: 'Kitchen', destFloor: 'ground' };
  await send(0, 'game:sequenceChoose', { choice: 'yes' });
  assert.equal(game.pendingSequence.type, 'exit_roll');
  await withDice(0, () => send(0, 'game:advanceSequence'));
  await send(0, 'game:advanceSequence');
  assert.equal(at(ann), 'ground 25,20');
  assert.equal(ann.stats.might.index, 2);
  assert.equal((await send(0, 'game:endTurn')).ok, true, 'the turn stays open until it is ended');
  assert.notEqual(game.activePlayerId, ann.id, 'play moves on');
});

test('landing in a barrier room: that explorer picks a side before play goes on', async () => {
  const { game, players: [ann, bob], send } = await newGame();
  enterRoom(game, bob, 'tower', { floor: 'upper', doors: ['east', 'west'] });
  bob.barrierSide = null;
  await send(0, 'game:roll');
  assert.equal(game.pendingChoice.playerId, bob.id);
  const v = view(game, bob.id);
  assert.match(v.text('#event-modal'), /You land in the Tower.*East side.*West side/);
  v.close();
  assert.equal((await send(0, 'game:endTurn')).ok, false);
  await send(1, 'game:eventChoice', { choiceId: 'west' });
  assert.deepEqual([bob.barrierSide, game.pendingChoice, game.activePlayerId], ['west', null, ann.id]);
});

test('Mists from the Walls: extra dice only in a room with an event symbol', async () => {
  // Every die shows 1 for damage, so the amount is the number of dice
  for (const [room, faces, dice] of [['dining_room', [0, 0, 0, 1], 1], ['attic', [0, 0, 0, 1], 3], ['attic', [1, 0, 0, 1], 2]]) {
    const { game, players: [ann, bob, cat], send } = await newGame();
    enterRoom(game, ann, 'dining_room', { x: 30 });
    enterRoom(game, bob, 'dining_room', { x: 31 });
    enterRoom(game, cat, room, { floor: 'basement' });
    setTrait(cat, 'sanity', 3);
    holdEvent(game, 'mists_from_the_walls');
    await send(0, 'game:resolveCard');
    const per = game.pendingEventRoll;
    assert.deepEqual(per.pending, [cat.id], 'only explorers in the basement roll');
    await withDice(faces, () => send(2, 'game:eventRoll'));
    assert.deepEqual([game.pendingDamage.playerId, game.pendingDamage.amount], [cat.id, dice], `${room} ${faces}`);
  }
});

test('It Is Meant to Be: look at a stack in secret and rearrange it', async () => {
  const { game, players: [ann, bob], send } = await newGame();
  await send(0, 'game:roll');
  holdEvent(game, 'it_is_meant_to_be');
  await send(0, 'game:resolveCard');
  await send(0, 'game:eventChoice', { choiceId: 'peek' });
  assert.deepEqual(game.pendingChoice.choices.map(c => c.id), ['tiles', 'event', 'item', 'omen']);
  await send(0, 'game:eventChoice', { choiceId: 'item' });
  const top = game.decks.item.slice(0, 3), rest = game.decks.item.slice(3);
  assert.equal((await send(1, 'game:peek')).ok, false, 'Bob may not look');
  const seen = await send(0, 'game:peek');
  assert.deepEqual(seen.cards.map(c => c.id), top);
  assert.doesNotMatch(JSON.stringify(publicState(game).pendingSequence), new RegExp(top.join('|')));

  const v = view(game, ann.id);
  v.reply('game:peek', seen);
  v.read('#seq-sheet').querySelectorAll('.peek-up')[2].click();
  v.read('#peek-done').click();
  const order = [top[0], top[2], top[1]];
  assert.deepEqual(v.sent.at(-1), ['game:peekOrder', { token: 't', order }]);
  v.close();

  assert.equal((await send(0, 'game:peekOrder', { order: [top[0], top[0], top[1]] })).ok, false);
  assert.equal((await send(0, 'game:peekOrder', { order: [top[0], top[1], 'axe!'] })).ok, false);
  await send(0, 'game:peekOrder', { order });
  assert.deepEqual(game.decks.item, [...order, ...rest]);
  assert.equal((await send(0, 'game:endTurn')).ok, true, 'the turn stays open until it is ended');
  assert.equal(game.activePlayerId, bob.id);
});

test('It Is Meant to Be: a saved roll replaces one later roll, up to its maximum', async () => {
  const { game, players: [ann], send } = await newGame();
  await send(0, 'game:roll');
  holdEvent(game, 'it_is_meant_to_be');
  await send(0, 'game:resolveCard');
  await send(0, 'game:eventChoice', { choiceId: 'save_roll' });
  await withDice([2, 2, 2, 1], () => send(0, 'game:eventRoll'));
  assert.equal(ann.savedRoll, 7);

  game.activePlayerId = ann.id;
  setTrait(ann, 'speed', 2);
  holdEvent(game, 'something_slimy');
  await send(0, 'game:resolveCard');
  const v = view(game, ann.id);
  const btn = [...v.read('#event-modal').querySelectorAll('.boost-btn')].find(b => /saved roll: 4/.test(b.textContent));
  btn.click();
  assert.equal(v.sent.at(-1)[0], 'game:useSavedRoll');
  v.close();
  assert.equal((await send(1, 'game:useSavedRoll')).ok, false);
  await send(0, 'game:useSavedRoll');
  await withDice(0, () => send(0, 'game:eventRoll'));
  assert.equal(game.rollResult.entries[0].total, 4, '7 is more than 2 dice can show');
  assert.equal(ann.savedRoll, null);
});
