// Drip, Smoke and Blessing change every trait roll made in their room.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { newGame, enterRoom, setTrait, holdEvent, publicState, shutdown } = require('./helpers');
after(shutdown);

const lastRoll = (game) => game.rollResult.entries.at(-1);

test('dice limits', async (t) => {
  const { game, players: [ann] } = await newGame();
  const cases = [
    // trait, tokens, traitor, dice, note
    [4, [],                             false, 4, ''],
    [4, ['drip'],                       false, 3, 'Drip −1'],
    [1, ['drip'],                       false, 1, 'Drip −1'],
    [4, ['smoke'],                      false, 2, 'Smoke −2'],
    [2, ['smoke'],                      false, 1, 'Smoke −2'],
    [4, ['drip', 'smoke'],              false, 1, 'Drip −1, Smoke −2'],
    [4, ['blessing'],                   false, 5, 'Blessing +1'],
    [8, ['blessing'],                   false, 8, 'Blessing +1'],
    [4, ['blessing'],                   true,  4, ''],
    [4, ['drip', 'blessing'],           false, 4, 'Drip −1, Blessing +1'],
    [4, ['blessing', 'drip'],           false, 4, 'Drip −1, Blessing +1'],
    [4, ['slide', 'safe', 'skeletons'], false, 4, ''],
  ];
  for (const [value, tokens, isTraitor, dice, note] of cases) {
    await t.test(`trait ${value}, [${tokens}]${isTraitor ? ', traitor' : ''} → ${dice}`, () => {
      setTrait(ann, 'might', value);
      ann.isTraitor = isTraitor;
      enterRoom(game, ann, 'library', { tokens });
      const shown = publicState(game).players.find(p => p.id === ann.id).traitDice.might;
      assert.deepEqual(shown, { dice, note });
    });
  }
});

test('only the explorer in the room is affected', async () => {
  const { game, players: [ann, bob] } = await newGame();
  setTrait(ann, 'speed', 4); setTrait(bob, 'speed', 4);
  enterRoom(game, ann, 'library', { tokens: ['drip'] });
  const dice = publicState(game).players.map(p => p.traitDice.speed.dice);
  assert.deepEqual(dice.slice(0, 2), [3, 4]);
});

test('drawing the cards puts down tokens that change dice', async () => {
  for (const [event, dice] of [['drip_drip_drip', 3], ['smoke', 2], ['a_moment_of_hope', 5]]) {
    const { game, players: [ann], send } = await newGame();
    setTrait(ann, 'sanity', 4);
    enterRoom(game, ann, 'library');
    holdEvent(game, event);
    assert.equal((await send(0, 'game:resolveCard')).ok, true);
    assert.equal(publicState(game).players[0].traitDice.sanity.dice, dice, event);
  }
});

test('event roll', async () => {
  const { game, players: [ann], send } = await newGame();
  setTrait(ann, 'speed', 4);
  enterRoom(game, ann, 'library', { tokens: ['drip'] });
  holdEvent(game, 'something_slimy');
  await send(0, 'game:resolveCard');
  assert.equal(publicState(game).pendingEventRoll.dice, 3);
  assert.equal(publicState(game).pendingEventRoll.note, 'Drip −1');
  assert.equal((await send(0, 'game:eventRoll')).rolls.length, 3);
  assert.equal(lastRoll(game).label, 'Speed (3 dice: Drip −1)');
});

test('group event roll uses each explorer\'s own room', async () => {
  const { game, players, send } = await newGame();
  players.forEach(p => setTrait(p, 'sanity', 4));
  enterRoom(game, players[0], 'library',  { tokens: ['smoke'] });
  enterRoom(game, players[1], 'gymnasium', { tokens: ['blessing'], x: 24 });
  holdEvent(game, 'hideous_shriek');
  await send(0, 'game:resolveCard');
  const counts = [];
  for (const i of [0, 1, 2]) counts.push((await send(i, 'game:eventRoll')).rolls.length);
  assert.deepEqual(counts, [2, 5, 4]);
  assert.deepEqual(game.rollResult.entries.map(e => e.label),
    ['Sanity (2 dice: Smoke −2)', 'Sanity (5 dice: Blessing +1)', 'Sanity (4 dice)']);
});

test('trait picked from a choice (Possession)', async () => {
  const { game, players: [ann], send } = await newGame();
  setTrait(ann, 'might', 4);
  enterRoom(game, ann, 'library', { tokens: ['drip'] });
  holdEvent(game, 'possession');
  await send(0, 'game:resolveCard');
  await send(0, 'game:eventChoice', { choiceId: 'might' });
  assert.equal((await send(0, 'game:eventRoll')).rolls.length, 3);
});

test('Hanged Men rolls every trait with the modifier', async () => {
  const { game, players: [ann], send } = await newGame();
  ['speed', 'might', 'sanity', 'knowledge'].forEach(s => setTrait(ann, s, 4));
  enterRoom(game, ann, 'library', { tokens: ['drip'] });
  holdEvent(game, 'hanged_men');
  await send(0, 'game:resolveCard');
  for (let i = 0; i < 4; i++) assert.equal((await send(0, 'game:eventRoll')).ok, true);
  assert.deepEqual(game.rollResult.entries.map(e => e.rolls.length), [3, 3, 3, 3]);
});

test('Groundskeeper: Gardens penalty combines with the room', async () => {
  const { game, players: [ann], send } = await newGame();
  setTrait(ann, 'knowledge', 5);
  enterRoom(game, ann, 'gardens', { tokens: ['drip'] });
  holdEvent(game, 'groundskeeper');
  await send(0, 'game:resolveCard');
  assert.equal(game.pendingEventRoll.dice, 2);
  assert.equal(game.pendingEventRoll.note, 'Drip −1, Gardens −2');
});

test('dice that are not trait rolls are unchanged', async () => {
  const { game, players: [ann], send } = await newGame();
  enterRoom(game, ann, 'library', { tokens: ['smoke', 'closet'] });
  game.movesRemaining = 3;
  await send(0, 'game:useToken', { kind: 'closet' });
  assert.equal((await send(0, 'game:eventRoll')).rolls.length, 2);
});

test('Safe, Skeletons and Mystic Slide tokens', async () => {
  for (const [kind, stat] of [['safe', 'knowledge'], ['skeletons', 'sanity'], ['slide', 'might']]) {
    const { game, players: [ann], send } = await newGame();
    setTrait(ann, stat, 4);
    enterRoom(game, ann, 'library', { tokens: ['drip', kind] });
    game.movesRemaining = 3;
    const used = kind === 'slide' ? await send(0, 'game:useSlide') : await send(0, 'game:useToken', { kind });
    assert.equal(used.ok, true, used.error);
    assert.equal((await send(0, 'game:eventRoll')).rolls.length, 3, kind);
  }
});

test('Vault', async () => {
  const { game, players: [ann], send } = await newGame();
  setTrait(ann, 'knowledge', 4);
  enterRoom(game, ann, 'vault', { tokens: ['drip'] });
  game.movesRemaining = 3;
  await send(0, 'game:attemptVault');
  assert.equal((await send(0, 'game:advanceSequence')).rolls.length, 3);
  assert.equal(lastRoll(game).label, 'Knowledge (3 dice: Drip −1) — need 6+');
});

test('Collapsed Room', async () => {
  const { game, players: [ann], send } = await newGame();
  setTrait(ann, 'speed', 4);
  const tile = enterRoom(game, ann, 'collapsed_room', { tokens: ['blessing'] });
  game.pendingSequence = { type: 'collapsed_room', step: 'roll', playerId: ann.id, floor: 'ground', x: tile.x, y: tile.y };
  assert.equal((await send(0, 'game:advanceSequence')).rolls.length, 5);
});

test('barrier and exit rolls', async () => {
  for (const [room, stat] of [['chasm', 'speed'], ['junk_room', 'might']]) {
    const { game, players: [ann], send } = await newGame();
    setTrait(ann, stat, 4);
    const tile = enterRoom(game, ann, room, { tokens: ['drip'] });
    ann.barrierSide = room === 'chasm' ? 'south' : null;
    game.movesRemaining = 3;
    const moved = await send(0, 'game:move', { x: tile.x, y: tile.y - 1, floor: 'ground' });
    assert.equal(moved.pendingSequence?.step, 'roll', moved.error);
    assert.equal((await send(0, 'game:advanceSequence')).rolls.length, 3, room);
    assert.match(game.log.map(l => l.msg ?? l.message ?? l.text ?? l).join('\n'), /\[Drip −1\]/);
  }
});

test('attack: the defender is affected, the attacker\'s fixed dice are not', async () => {
  const { game, players: [ann, , cat], send } = await newGame();
  setTrait(ann, 'might', 4);
  enterRoom(game, ann, 'library', { tokens: ['drip'] });
  holdEvent(game, 'creepy_puppet');
  await send(0, 'game:resolveCard');
  assert.equal(game.pendingSequence.playerId, cat.id);
  assert.equal((await send(2, 'game:advanceSequence')).rolls.length, 4);
  await send(0, 'game:advanceSequence');
  assert.equal(lastRoll(game).rolls.length, 3);
  assert.equal(lastRoll(game).label, 'Defends with Might (3 dice: Drip −1)');
});
