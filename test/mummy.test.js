// Haunt 1, The Mummy Walks, from its setup to both sides' ways to win.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { newGame, enterRoom, setTrait, publicState, view, withDice, shutdown } = require('./helpers');
after(shutdown);

// Ann draws the Girl in the Junk Room and becomes the traitor. Her room is at the west end of a row of rooms
// (x 20 to 27), cut off from the rest. Play goes Bob, Cat, Ann, Mummy.
const ROW = ['junk_room', 'dining_room', 'kitchen', 'chapel', 'library', 'ballroom', 'gardens', 'graveyard'];
async function mummy({ place = 'graveyard', before = () => {} } = {}) {
  const g = await newGame();
  const { game, players: [ann, bob, cat], send } = g;
  g.players.forEach(p => { p.items = []; ['speed', 'might', 'sanity', 'knowledge'].forEach(s => setTrait(p, s, 4)); });
  ROW.forEach((id, i) => enterRoom(game, {}, id, { x: 20 + i, doors: ['east', 'west'] }));
  g.at = (id) => ({ floor: 'ground', x: 20 + ROW.indexOf(id), y: 20 });
  ann.position = g.at('junk_room'); bob.position = g.at('chapel'); cat.position = g.at('chapel');
  ann.items = ['omen_girl'];
  game.decks.omen = ['omen_book', 'omen_ring', 'omen_holy_symbol', 'omen_mask'];
  await send(0, 'game:roll');
  Object.assign(game, { hauntDue: { room: 'Junk Room' }, lastOmenCard: 'Girl', omenCount: 5 });
  before(g);
  await send(0, 'game:endTurn');
  await withDice(0, () => send(0, 'game:advanceSequence'));
  assert.equal(game.hauntScenario, 1);
  g.m = game.monsters[0];
  if (place) assert.equal((await send(0, 'game:eventChoice', { choiceId: place })).ok, true);
  g.seat   = async (i) => { Object.assign(game, { activePlayerId: g.players[i].id, movesRemaining: null, turnNumber: game.turnNumber + 1, attacked: false, itemActs: {}, moveEnded: false }); await send(i, 'game:roll'); };
  g.seq    = (i, faces) => withDice(faces, () => send(i, 'game:advanceSequence'));
  g.choose = (i, choice) => send(i, 'game:sequenceChoose', { choice });
  g.act    = (i, actionId) => send(i, 'game:hauntAct', { actionId });
  g.can    = (i) => publicState(game).players[i].hauntActions.map(a => a.id);
  // Ann's turn ends and the Mummy rolls
  g.mummyTurn = async (faces) => { await g.seat(0); await withDice(faces, () => send(0, 'game:endTurn')); assert.ok(game.monsterTurn); };
  g.step   = (tileId) => send(0, 'game:monsterMove', { monsterId: g.m.id, tileId });
  g.hit    = (p, faces) => withDice(faces, () => send(0, 'game:monsterAttack', { monsterId: g.m.id, targetId: p.id }));
  g.know   = () => { game.mummy.nameTurn = 0; game.mummy.spell = true; };
  return { ...g, ann, bob, cat };
}

test('setup: the Mummy, its Sarcophagus, and the Girl 5 or more rooms away where the traitor chooses', async () => {
  const f = await mummy({ place: null }), { game, ann, m } = f;
  assert.equal(ann.isTraitor, true);
  assert.deepEqual([m.stats, m.position], [{ speed: 3, might: 8, sanity: 5 }, ann.position]);
  assert.deepEqual([ann.items, ann.stats.sanity.index, ann.stats.knowledge.index], [[], 3, 3], 'the Girl and what she gave are gone');
  assert.equal(game.pendingChoice.playerId, ann.id);
  assert.deepEqual(game.pendingChoice.choices.map(c => c.id), ['ballroom', 'gardens', 'graveyard']);
  assert.equal((await f.send(1, 'game:roll')).ok && game.movesRemaining !== null && !game.pendingChoice, false);
  await f.send(0, 'game:eventChoice', { choiceId: 'gardens' });
  assert.deepEqual(publicState(game).hauntTokens.map(t => [t.id, t.tileId]), [['sarcophagus', 'junk_room'], ['omen_girl', 'gardens']]);
  assert.equal(game.activePlayerId, f.bob.id);
});

test('setup: with no room that far, the Girl is as far away as possible', async () => {
  const f = await mummy({ place: null, before: ({ game }) => { for (let x = 23; x <= 27; x++) delete game.board.ground[`${x},20`];
    game.players.slice(1).forEach(p => { p.position = { floor: 'ground', x: 21, y: 20 }; }); } });
  assert.equal(f.game.pendingChoice, null);
  assert.equal(f.game.companions[0].tileId, 'kitchen');
});

test('each side gets its own instructions, and the other side never sees them in the game state', async () => {
  const f = await mummy();
  const s = f.game.secrets;
  assert.match(s[f.ann.id].winCondition, /^Bring the Girl/);
  assert.match(s[f.bob.id].winCondition, /^Banish the Mummy/);
  assert.doesNotMatch(JSON.stringify(publicState(f.game)), /Bring the Girl|Banish the Mummy/);
});

test('whoever enters the Girl\'s room takes her; she waits where her holder dies', async () => {
  const f = await mummy({ place: 'ballroom' });
  f.bob.position = f.at('library');
  await f.seat(1);
  await f.send(1, 'game:move', { ...f.at('ballroom') });
  assert.deepEqual([f.bob.items, f.bob.stats.sanity.index, f.game.companions.length], [['omen_girl'], 5, 0]);
  f.cat.position = f.at('ballroom');
  f.bob.stats.speed.index = 0;
  await f.send(1, 'game:rejoin');
  assert.equal(f.bob.status, 'dead');
  assert.deepEqual([f.cat.items, f.game.companions[0].tileId], [[], 'ballroom'], 'Cat was already there');
  f.cat.position = f.at('library'); await f.send(1, 'game:rejoin');
  await f.seat(2);
  await f.send(2, 'game:move', { ...f.at('ballroom') });
  assert.deepEqual(f.cat.items, ['omen_girl']);
});

test('the heroes\' steps: the name, then the spell on a later turn, one try each a turn', async () => {
  const f = await mummy();
  await f.seat(1);
  assert.deepEqual(f.can(1), [], 'not in the Chapel');
  f.bob.position = f.at('library'); f.bob.items = ['omen_book'];
  assert.deepEqual(f.can(1), ['name']);
  await f.act(1, 'name'); await f.seq(1, 1);
  assert.deepEqual([f.game.mummy.nameTurn, f.can(1)], [null, []], 'a 4 is not enough, and it was this turn\'s try');
  await f.seat(2);
  f.cat.position = f.at('junk_room');
  assert.deepEqual(f.can(2), ['name'], 'at the Sarcophagus');
  await f.act(2, 'name'); await f.seq(2, 2);
  assert.equal(f.game.mummy.nameTurn, f.game.turnNumber);
  assert.deepEqual(f.can(2), []);
  await f.seat(1);
  f.bob.position = f.at('kitchen');
  assert.deepEqual(f.can(1), ['spell']);
  await f.act(1, 'spell'); await f.seq(1, 2);
  assert.equal(f.game.mummy.spell, true);
  await f.seat(0);
  f.ann.position = f.at('library');
  assert.deepEqual(f.can(0), [], 'never the traitor');
});

test('banishing: any hero with the Book in the room, by Sanity; the heroes win and the game stops', async () => {
  const f = await mummy(), { game, bob, cat, m } = f;
  await f.seat(1);
  m.position = { ...f.at('chapel') };
  const ways = () => publicState(game).players[1].attacks.map(a => a.weapon);
  cat.items = ['omen_book'];
  assert.deepEqual(ways(), [null], 'no spell yet');
  f.know();
  assert.deepEqual(ways(), [null, 'spell']);
  cat.position = f.at('library');
  assert.deepEqual(ways(), [null], 'the Book is elsewhere');
  cat.position = f.at('chapel');
  m.stunned = true;
  assert.deepEqual(ways(), ['spell'], 'stunned, it can still be banished');

  await f.send(1, 'game:attack', { targetId: m.id, weapon: 'spell' });
  await f.seq(1, [0, 0, 0, 0, 2]);
  assert.deepEqual([game.phase, game.pendingDamage], ['haunt', null], 'losing to a stunned monster does not hurt');
  await f.seat(2);
  m.stunned = false;
  await f.send(2, 'game:attack', { targetId: m.id, weapon: 'spell' });
  await f.seq(2, [2, 2, 2, 2, 0]);
  assert.deepEqual([game.phase, game.ending.side, game.activePlayerId], ['over', 'heroes', null]);
  assert.equal((await f.send(0, 'game:roll')).ok, false);
  assert.equal((await f.send(0, 'game:endTurn')).ok, false);

  const ring = await mummy();
  ring.know(); ring.bob.items = ['omen_ring', 'omen_book']; ring.m.position = { ...ring.at('chapel') };
  await ring.seat(1);
  await ring.send(1, 'game:attack', { targetId: ring.m.id, weapon: 'omen_ring' });
  await ring.seq(1, [2, 2, 2, 2, 0]);
  assert.equal(ring.game.ending?.side, 'heroes', 'the Ring is Sanity combat too');
});

test('other attacks only stun it; Speed attacks do nothing', async () => {
  const f = await mummy();
  f.m.position = { ...f.at('library') }; f.bob.items = ['revolver', 'dynamite'];
  await f.seat(1);
  assert.deepEqual(publicState(f.game).players[1].attacks.filter(a => a.targetId === f.m.id), []);
  assert.match(publicState(f.game).players[1].itemUse.dynamite.error, /Nobody/);
  f.m.position = { ...f.at('chapel') }; f.m.items = ['omen_ring', 'omen_girl'];
  await f.send(1, 'game:attack', { targetId: f.m.id, weapon: null });
  await f.seq(1, [1, 0, 0, 0, 0]);
  assert.deepEqual([f.m.stunned, f.m.items], [true, ['omen_girl']], 'the Girl is not an item');
  assert.deepEqual(f.game.board.ground['23,20'].droppedItems, ['omen_ring']);
});

test('the Mummy\'s attack: it must attack, Speed goes first and then Might, and it can steal the Girl', async () => {
  const f = await mummy(), { game, bob, m } = f;
  m.position = { ...f.at('chapel') }; f.cat.position = f.at('gardens');
  setTrait(bob, 'speed', 4); bob.stats.speed.index = 3; bob.stats.might.index = 5;
  await f.mummyTurn(1);
  assert.match((await f.send(0, 'game:endMonsterTurn')).error, /must attack/);
  await f.hit(bob, [1, 1, 1, 0]);
  await f.seq(1, 0);
  assert.deepEqual([game.pendingDamage.amount, publicState(game).pendingDamage.only], [3, 'speed']);
  assert.equal((await f.send(1, 'game:applyDamage', { stat: 'might' })).ok, false);
  for (const stat of ['speed', 'speed', 'might']) assert.equal((await f.send(1, 'game:applyDamage', { stat })).ok, true, stat);
  assert.deepEqual([bob.stats.speed.index, bob.stats.might.index, game.pendingDamage], [1, 4, null]);
  assert.equal((await f.send(0, 'game:endMonsterTurn')).ok, true);

  bob.items = ['omen_girl', 'armor', 'axe'];
  await f.mummyTurn(1);
  await f.hit(bob, [1, 1, 0]);
  await f.seq(1, 0);
  assert.deepEqual([game.pendingSequence.step, game.pendingSequence.playerId, game.pendingSequence.options.map(o => o.id)], ['steal', f.ann.id, ['damage', 'omen_girl', 'axe']]);
  await f.choose(0, 'omen_girl');
  assert.deepEqual([m.items, bob.items, game.pendingDamage], [['omen_girl'], ['armor', 'axe'], null]);
});

test('a movement roll of 0 or 1 opens a secret passage to any room, as the first move', async () => {
  const f = await mummy();
  const passages = () => publicState(f.game).monsterTurn.monsters[0].passages.map(t => t.id);
  await f.mummyTurn([1, 0, 0]);
  assert.ok(passages().includes('upper_landing'));
  await f.step('graveyard');
  assert.deepEqual([f.m.position, f.m.items, passages()], [f.at('graveyard'), ['omen_girl'], []], 'it takes the Girl it finds');
  await f.send(0, 'game:endMonsterTurn');
  await f.mummyTurn([1, 1, 0]);
  assert.deepEqual(passages(), []);
  assert.equal((await f.step('junk_room')).ok, false);
});

test('the traitor wins when the Mummy brings the Girl and a treasure home; it can pick up and be handed things', async () => {
  const f = await mummy();
  f.m.position = { ...f.at('dining_room') }; f.ann.position = f.at('dining_room');
  f.ann.items = ['omen_girl', 'axe'];
  f.game.board.ground['21,20'].droppedItems = ['omen_holy_symbol'];
  await f.seat(0);
  assert.deepEqual(f.can(0), ['give:omen_girl', 'give:axe']);
  await f.act(0, 'give:omen_girl');
  assert.deepEqual([f.ann.items, f.m.items], [['axe'], ['omen_girl']]);
  await withDice(1, () => f.send(0, 'game:endTurn'));
  await f.step('junk_room');
  assert.equal(f.game.phase, 'haunt', 'nothing without the Ring or the Holy Symbol');
  await f.step('dining_room');
  assert.equal((await f.send(0, 'game:monsterPickUp', { monsterId: f.m.id, itemId: 'omen_holy_symbol' })).ok, true);
  await f.step('junk_room');
  assert.deepEqual([f.game.phase, f.game.ending.side], ['over', 'traitor']);
});

test('the traitor wins when every hero is dead, but not when the traitor dies', async () => {
  const f = await mummy();
  f.ann.stats.might.index = 0;
  await f.send(1, 'game:rejoin');
  assert.deepEqual([f.ann.status, f.game.phase], ['dead', 'haunt']);
  f.bob.stats.might.index = 0; await f.send(1, 'game:rejoin');
  assert.equal(f.game.phase, 'haunt');
  f.cat.stats.might.index = 0; await f.send(1, 'game:rejoin');
  assert.equal(f.game.ending?.side, 'traitor');
});

test('searching the omen stack: the Book for a hero, the Ring or the Holy Symbol for the traitor', async () => {
  const { drawPile } = require('../server/data/tiles.json');
  const omen = drawPile.find(t => t.cardType === 'omen' && !t.special && t.doors.length === 4) || drawPile.find(t => t.cardType === 'omen' && !t.special && (t.floors || []).includes('ground'));
  const explore = async (f, i) => {
    f.game.decks.tiles = [omen.id, ...f.game.decks.tiles.filter(t => t !== omen.id)];
    delete f.game.board.ground['27,20'];             // the Graveyard needs an exit roll
    f.players[i].position = f.at('gardens');
    await f.seat(i);
    await f.send(i, 'game:move', { floor: 'ground', x: 27, y: 20 });
    if (f.game.pendingSequence?.type === 'rotate_tile') {
      await f.choose(i, '0');
      if (!f.game.pendingCard && !f.game.pendingChoice) await f.send(i, 'game:move', { floor: 'ground', x: 27, y: 20 });
    }
  };
  const hero = await mummy({ place: 'ballroom' });
  hero.game.decks.omen = ['omen_mask', 'omen_ring', 'omen_book'];
  await explore(hero, 1);
  assert.equal(hero.game.pendingCard?.card.id, 'omen_book');
  assert.ok(hero.bob.items.includes('omen_book'));
  assert.deepEqual([...hero.game.decks.omen].sort(), ['omen_mask', 'omen_ring']);

  const evil = await mummy({ place: 'ballroom' });
  await explore(evil, 0);
  assert.deepEqual(evil.game.pendingChoice?.choices.map(c => c.id), ['omen_ring', 'omen_holy_symbol']);
  await evil.send(0, 'game:eventChoice', { choiceId: 'omen_holy_symbol' });
  assert.equal(evil.game.pendingCard?.card.id, 'omen_holy_symbol');
  assert.ok(evil.ann.items.includes('omen_holy_symbol'));

  const late = await mummy({ place: 'ballroom' });
  late.game.decks.omen = ['omen_mask', 'omen_ring']; late.cat.items = ['omen_holy_symbol'];
  await explore(late, 0);
  assert.equal(late.game.pendingCard?.card.id, 'omen_mask', 'one is in play, so an ordinary draw');
});

test('the Mystic Elevator takes the Mummy along when it moves', async () => {
  const f = await mummy();
  enterRoom(f.game, f.bob, 'mystic_elevator', { x: 40, y: 20, doors: ['north'] });
  f.m.position = { ...f.bob.position };
  await f.seat(1);
  f.game.pendingSequence = { type: 'elevator', step: 'floor_choice', playerId: f.bob.id, tileKey: '40,20', fromFloor: 'ground', floorOptions: ['upper'] };
  await f.choose(1, 'upper');
  assert.equal((await f.choose(1, '0')).ok, true);
  assert.equal(f.bob.position.floor, 'upper');
  assert.deepEqual(f.m.position, f.bob.position);
});

test('a game saved in haunt 1 before it was built carries on without its rules', async () => {
  const f = await mummy();
  delete f.game.scenarioOn; delete f.game.mummy;
  await f.seat(1);
  assert.deepEqual(f.can(1), []);
});

test('the page: the heroes\' step, the Mummy\'s turn, tokens on the board and the result', async () => {
  const f = await mummy();
  await f.seat(1);
  f.bob.position = f.at('library');
  let v = view(f.game, f.bob.id);
  assert.match(v.text('.haunt-act'), /Look up the Mummy's history \(Knowledge 6\+, 4 dice\)/);
  v.read('.haunt-act').click();
  assert.deepEqual(v.sent.at(-1), ['game:hauntAct', { token: 't', actionId: 'name' }]);
  assert.match(v.text('#board-canvas'), /Sarcophagus.*Girl/);
  v.close();
  await f.act(1, 'name');
  v = view(f.game, f.bob.id);
  assert.match(v.text('#seq-sheet'), /true name.*Roll Knowledge \(4 dice\)/);
  v.close();
  await f.seq(1, 0);

  f.m.position = { ...f.at('chapel') };
  await f.mummyTurn([1, 0, 0]);
  f.game.rollResult = null;
  v = view(f.game, f.ann.id);
  assert.ok(v.read('.passage-pick'));
  assert.equal(v.read('.monster-end').disabled, true);
  assert.match(v.text('.monster-end'), /must attack/);
  v.close();

  f.bob.stats.might.index = 0; f.cat.stats.might.index = 0;
  await f.send(1, 'game:rejoin');
  v = view(f.game, f.bob.id);
  assert.ok(v.read('#ending-overlay').classList.contains('visible'));
  assert.equal(v.text('#ending-title'), 'The traitor wins!');
  v.read('#ending-close').click();
  assert.equal(v.read('#ending-overlay').classList.contains('visible'), false);
  assert.equal(v.text('#hud-turn-name'), 'The traitor wins!');
  v.close();
});
