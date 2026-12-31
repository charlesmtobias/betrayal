// Draws the real client page in jsdom, with a fake socket, and reads the roll prompts.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs   = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { newGame, enterRoom, setTrait, holdEvent, publicState, shutdown } = require('./helpers');
after(shutdown);

const HTML = fs.readFileSync(path.join(__dirname, '../client/public/index.html'), 'utf8')
  .replace('<script src="/socket.io/socket.io.js"></script>', '');

function view(game, playerId) {
  const handlers = {}, errors = [];
  const dom = new JSDOM(HTML, {
    url: 'http://localhost/', runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(window) {
      window.localStorage.setItem('betrayal_session', JSON.stringify({ token: 't', playerId, code: game.code }));
      window.io = () => ({ on: (e, f) => { handlers[e] = f; }, emit() {} });
      window.fetch = async () => ({ json: async () => ({ v: 'x' }) });
      window.addEventListener('error', e => errors.push(e.message));
    },
  });
  handlers['game:state'](JSON.parse(JSON.stringify(publicState(game))));
  assert.deepEqual(errors, []);
  const read = (sel) => dom.window.document.querySelector(sel);
  return { read, text: (sel) => read(sel)?.textContent.replace(/\s+/g, ' ').trim() ?? '', close: () => dom.window.close() };
}

test('single roll prompt', async () => {
  const { game, players: [ann], send } = await newGame();
  setTrait(ann, 'speed', 4);
  enterRoom(game, ann, 'library', { tokens: ['drip'] });
  holdEvent(game, 'something_slimy');
  await send(0, 'game:resolveCard');
  const v = view(game, ann.id);
  assert.equal(v.text('#evt-roll-btn'), 'Roll Speed (3 dice: Drip −1)');
  v.close();
});

test('group roll prompt', async () => {
  const { game, players: [ann, bob], send } = await newGame();
  setTrait(bob, 'sanity', 3);
  enterRoom(game, bob, 'library', { tokens: ['smoke'] });
  holdEvent(game, 'hideous_shriek');
  await send(0, 'game:resolveCard');
  const v = view(game, bob.id);
  assert.equal(v.text('#evt-roll-btn'), 'Roll Sanity (1 die: Smoke −2)');
  v.close();
});

test('room prompts, and what other players see', async () => {
  const { game, players: [ann, bob] } = await newGame();
  ['speed', 'might', 'knowledge'].forEach(s => { setTrait(ann, s, 4); setTrait(bob, s, 7); });
  enterRoom(game, ann, 'library', { tokens: ['blessing'] });
  const base = { playerId: ann.id, step: 'roll', tileName: 'Room', target: 3, lose: 'speed' };
  const show = (seq, id) => { game.pendingSequence = { ...base, ...seq }; const v = view(game, id); const t = v.text('#seq-sheet'); v.close(); return t; };

  assert.match(show({ type: 'barrier_cross', stat: 'speed' }, ann.id), /Roll Speed \(5 dice: Blessing \+1\)/);
  assert.match(show({ type: 'exit_roll', stat: 'might' }, ann.id), /Roll Might \(5 dice: Blessing \+1\)/);
  assert.match(show({ type: 'npc_attack', step: 'defender_roll', defenderId: ann.id, attackerId: bob.id, name: 'X', attackRoll: { rolls: [1], total: 1 } }, ann.id),
    /Defend: roll Might \(5 dice: Blessing \+1\)/);
  // Bob watches Ann roll: he must see her dice, not his own
  assert.match(show({ type: 'vault_attempt' }, bob.id), /Knowledge \(5 dice: Blessing \+1\)/);
  assert.match(show({ type: 'collapsed_room' }, bob.id), /Rolling 5 dice: Blessing \+1/);
});
