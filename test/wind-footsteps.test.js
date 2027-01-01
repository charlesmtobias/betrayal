const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { newGame, enterRoom, setTrait, holdEvent, publicState, view, withDice, shutdown } = require('./helpers');
after(shutdown);

const hall = (game) => Object.values(game.board.ground).find(t => t.tileId === 'entrance_hall');

// ── Shrieking Wind ───────────────────────────────────────────────────────────
// The first `n` explorers stand on the Balcony; each rolls Might with every die showing `face`.
async function wind({ n = 1, might = 4, face = 0, items = [] } = {}) {
  const g = await newGame();
  enterRoom(g.game, g.players[0], 'balcony');
  g.players.slice(0, n).forEach((p, i) => { p.position = { ...g.players[0].position }; setTrait(p, 'might', might); p.items = [...(items[i] || [])]; });
  holdEvent(g.game, 'shrieking_wind');
  await g.send(0, 'game:resolveCard');
  await withDice(face, async () => { for (let i = 0; i < n; i++) await g.send(i, 'game:eventRoll'); });
  return g;
}

test('wind: several explorers hurt at once each take their own damage', async () => {
  const { game, players, send } = await wind({ n: 3, might: 1, face: 1 });
  for (const i of [0, 1, 2]) {
    assert.equal(game.pendingDamage.playerId, players[i].id);
    assert.equal(game.pendingDamage.type, 'mental');
    assert.equal((await send(i, 'game:applyDamage', { stat: 'sanity' })).ok, true);
  }
  assert.equal(game.pendingDamage, null);
  assert.equal((await send(0, 'game:endTurn')).ok, true, 'the turn stays open until it is ended');
  assert.equal(game.activePlayerId, players[1].id);
});

test('wind 0: no items, or none that can be dropped', async () => {
  for (const items of [[], ['omen_dog', 'blood_dagger']]) {
    const { game, players: [ann, bob], send } = await wind({ items: [items] });
    assert.deepEqual(ann.items, items);
    assert.equal(game.pendingItemDiscard, null);
    assert.equal((await send(0, 'game:endTurn')).ok, true, 'the turn stays open until it is ended');
    assert.equal(game.activePlayerId, bob.id);
  }
});

test('wind 0: a single item goes without asking', async () => {
  const { game, players: [ann, bob], send } = await wind({ items: [['axe', 'omen_dog']] });
  assert.deepEqual(ann.items, ['omen_dog']);
  assert.deepEqual(hall(game).droppedItems, ['axe']);
  assert.match(game.rollResult.entries[0].outcome, /Axe is blown to the Entrance Hall/);
  assert.equal((await send(0, 'game:endTurn')).ok, true, 'the turn stays open until it is ended');
  assert.equal(game.activePlayerId, bob.id);
});

test('wind 0: with a choice, you pick, and the turn waits', async () => {
  const { game, players: [ann, bob], send } = await wind({ items: [['axe', 'candle', 'omen_dog']] });
  const deck = game.decks.item.length;
  assert.deepEqual(publicState(game).pendingItemDiscard, { playerId: ann.id, mode: 'drop', itemIds: ['axe', 'candle'] });
  assert.equal(game.activePlayerId, ann.id);
  assert.equal((await send(0, 'game:endTurn')).ok, false);
  assert.equal((await send(1, 'game:discardItem', { itemId: 'axe' })).ok, false);
  assert.equal((await send(0, 'game:discardItem', { itemId: 'omen_dog' })).ok, false);
  assert.equal((await send(0, 'game:discardItem', { itemId: 'candle' })).ok, true);
  assert.deepEqual(ann.items, ['axe', 'omen_dog']);
  assert.deepEqual(hall(game).droppedItems, ['candle']);
  assert.equal(game.decks.item.length, deck, 'not shuffled back into the deck');
  assert.equal((await send(0, 'game:endTurn')).ok, true, 'the turn stays open until it is ended');
  assert.equal(game.activePlayerId, bob.id);
});

test('wind 0: two explorers choose one after the other', async () => {
  const { game, players: [ann, bob], send } = await wind({ n: 2, items: [['axe', 'candle'], ['bell', 'idol']] });
  assert.equal(game.pendingItemDiscard.playerId, ann.id);
  await send(0, 'game:discardItem', { itemId: 'axe' });
  assert.equal(game.pendingItemDiscard.playerId, bob.id);
  await send(1, 'game:discardItem', { itemId: 'idol' });
  assert.deepEqual(hall(game).droppedItems, ['axe', 'idol']);
  assert.equal(game.pendingItemDiscard, null);
  assert.equal((await send(0, 'game:endTurn')).ok, true, 'the turn stays open until it is ended');
  assert.equal(game.activePlayerId, bob.id);
});

test('wind 0: losing the Book costs its 2 Knowledge', async () => {
  const { game, players: [ann], send } = await wind({ items: [['omen_book', 'axe']] });
  setTrait(ann, 'knowledge', 6);
  await send(0, 'game:discardItem', { itemId: 'omen_book' });
  assert.equal(ann.stats.knowledge.value, 4);
  assert.deepEqual(hall(game).droppedItems, ['omen_book']);
});

test('discarding for Image in the Mirror still returns the item to the deck', async () => {
  const { game, players: [ann], send } = await newGame();
  enterRoom(game, ann, 'library');
  ann.items = ['axe', 'candle'];
  const deck = game.decks.item.length;
  holdEvent(game, 'image_in_the_mirror_2');
  await send(0, 'game:resolveCard');
  assert.equal(publicState(game).pendingItemDiscard.mode, 'discard');
  await send(0, 'game:discardItem', { itemId: 'axe' });
  assert.equal(game.decks.item.length, deck + 1);
  assert.deepEqual(hall(game).droppedItems ?? [], []);
});

test('wind: what players see', async () => {
  const { game, players: [ann, bob], send } = await wind({ items: [['axe', 'candle', 'omen_dog']] });
  let v = view(game, ann.id);
  assert.match(v.text('#event-sheet'), /The wind takes an item.*lands in the Entrance Hall: *Axe *Candle$/);
  v.close();
  v = view(game, bob.id);
  assert.match(v.text('#event-sheet'), /Ann is choosing an item to lose to the wind/);
  v.close();
  await send(0, 'game:discardItem', { itemId: 'candle' });
  v = view(game, bob.id);
  assert.equal(v.read('.dropped-items').title, 'Lying here: Candle');
  v.close();
});

// ── Footsteps ────────────────────────────────────────────────────────────────
// Ann in the Library at 20,20 with every trait at 4; the others stay in the Entrance Hall unless moved.
async function footsteps(room = 'library') {
  const g = await newGame();
  g.players.forEach(p => ['speed', 'might', 'sanity', 'knowledge'].forEach(s => setTrait(p, s, 4)));
  enterRoom(g.game, g.players[0], room);
  g.players[0].usedRooms = ['library', 'chapel'];   // their once-per-game bonus would blur the results
  g.play = async (face) => {
    holdEvent(g.game, 'footsteps');
    await g.send(0, 'game:resolveCard');
    return withDice(face, () => g.send(0, 'game:eventRoll'));
  };
  g.traits = () => g.players.map(p => ['speed', 'might', 'sanity', 'knowledge'].map(s => p.stats[s].value).join(''));
  return g;
}

test('footsteps 1 and 2 affect only you', async () => {
  for (const [face, traits] of [[1, '3444'], [2, '4434']]) {
    const { game, play, send, traits: now, players } = await footsteps();
    assert.equal((await play(face)).rolls.length, 1);
    assert.deepEqual(now(), [traits, '4444', '4444']);
    assert.equal((await send(0, 'game:endTurn')).ok, true, 'the turn stays open until it is ended');
    assert.equal(game.activePlayerId, players[1].id);
  }
});

test('footsteps in the Chapel: a second die, so 4 is possible', async () => {
  const { game, play, traits, players: [, bob] } = await footsteps('chapel');
  bob.position = { floor: 'ground', x: 20, y: 20 };
  assert.equal((await play(2)).rolls.length, 2);
  assert.deepEqual(traits(), ['4544', '4544', '4444']);
  assert.equal(game.rollResult.entries[0].label, '2 dice: Chapel +1');
  assert.equal(game.rollResult.showAll, true);
});

test('footsteps 3: you gain Might, the nearest loses Sanity', async () => {
  const { game, send, traits, players: [ann, , cat] } = await footsteps('chapel');
  cat.position = { ...ann.position };
  holdEvent(game, 'footsteps');
  await send(0, 'game:resolveCard');
  await withDice([1, 2], () => send(0, 'game:eventRoll'));
  assert.deepEqual(traits(), ['4544', '4444', '4434']);
});

test('nearest is measured on foot, through matching doors', async () => {
  const { game, play, traits, players: [ann, bob, cat] } = await footsteps('chapel');
  // Bob is next door but behind a wall; Cat is two rooms away with open doors
  enterRoom(game, bob, 'larder', { x: 21, doors: ['south'] });
  enterRoom(game, cat, 'attic', { x: 19, doors: ['west', 'east'] });
  enterRoom(game, cat, 'crypt', { x: 18, doors: ['east'] });
  assert.deepEqual([ann.position.x, bob.position.x, cat.position.x], [20, 21, 18]);
  await play(2);
  assert.deepEqual(traits(), ['4544', '4444', '4544']);
});

test('nearest uses stairs, not position on the map', async () => {
  const { game, play, traits, players: [ann, bob, cat] } = await footsteps('chapel');
  // Ann's Chapel opens onto the Upper Landing; Cat is down the stairs, Bob further on in the Entrance Hall
  delete game.board.ground['20,20'];
  enterRoom(game, ann, 'chapel', { floor: 'upper', x: 5, y: 2 });
  bob.position = { floor: 'ground', x: 4, y: 4 };
  cat.position = { floor: 'ground', x: 4, y: 2 };
  await play(2);
  assert.deepEqual(traits(), ['4544', '4444', '4544']);
});

test('nearest: a tie goes to the next explorer in turn order; unreachable explorers still count', async () => {
  const { play, traits } = await footsteps('chapel');
  await play(2);     // nobody can reach the far-off Chapel
  assert.deepEqual(traits(), ['4544', '4544', '4444']);
});

test('footsteps 0: every explorer in turn picks a trait to lose, then play moves on', async () => {
  const { game, play, send, traits, players } = await footsteps();
  await play(0);
  const picks = ['speed', 'might', 'knowledge'];
  for (const i of [0, 1, 2]) {
    assert.equal(game.pendingChoice.playerId, players[i].id);
    assert.equal(game.activePlayerId, players[0].id);
    assert.equal((await send((i + 1) % 3, 'game:eventChoice', { choiceId: 'might' })).ok, false);
    if (i === 1) {
      const v = view(game, players[1].id);
      assert.match(v.text('#event-sheet'), /Lose 1 from a trait of your choice/);
      v.close();
    }
    await send(i, 'game:eventChoice', { choiceId: picks[i] });
  }
  assert.deepEqual(traits(), ['3444', '4344', '4443']);
  assert.equal(game.pendingChoice, null);
  assert.equal((await send(0, 'game:endTurn')).ok, true, 'the turn stays open until it is ended');
  assert.equal(game.activePlayerId, players[1].id);
});
