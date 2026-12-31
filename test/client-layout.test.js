// The game screen: what the bars, panels and rooms show, and moving the board around.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { newGame, enterRoom, setTrait, view, shutdown } = require('./helpers');
after(shutdown);

const win   = (v) => v.read('#board-area').ownerDocument.defaultView;
const all   = (v, sel) => [...win(v).document.querySelectorAll(sel)];
const words = (v, sel) => all(v, sel).map(el => el.textContent.replace(/\s+/g, ' ').trim());
const point = (v, type, x, y, id = 1) => {
  const e = new (win(v).MouseEvent)(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: 1 });
  Object.defineProperty(e, 'pointerId', { value: id });
  return e;
};
const moved = (v) => v.sent.filter(([e]) => e === 'game:move').map(([, d]) => [d.x, d.y]);

test('moves left are shown out of the moves the turn began with', async () => {
  const { game, players: [ann, bob], send } = await newGame();
  setTrait(ann, 'speed', 5);
  let v = view(game, ann.id);
  assert.equal(v.text('.turn-status'), 'Your turn not started');
  v.close();

  await send(0, 'game:roll');
  game.movesRemaining = 2;
  v = view(game, ann.id);
  assert.equal(v.text('.turn-status'), 'Your turn 2 of 5 moves left');
  v.close();
  v = view(game, bob.id);
  assert.equal(v.text('.turn-status'), "Ann's turn 2 of 5 moves left");
  v.close();

  game.turnMoves = undefined;   // a game saved before this was recorded
  v = view(game, ann.id);
  assert.equal(v.text('.turn-status'), 'Your turn 2 moves left');
  v.close();
});

test('turn buttons only show when they are yours to press', async () => {
  const { game, players: [ann, bob], send } = await newGame();
  const shown = (p) => { const v = view(game, p.id); const r = ['#btn-roll', '#btn-end-turn'].map(s => !v.read(s).hidden); v.close(); return r; };
  assert.deepEqual(shown(ann), [true, true]);
  assert.deepEqual(shown(bob), [false, false]);
  await send(0, 'game:roll');
  assert.deepEqual(shown(ann), [false, true]);
});

test('the top bar shows turn order, omens, the game code and who is on each floor', async () => {
  const { game, players: [ann, bob, cat] } = await newGame();
  game.activePlayerId = cat.id;   // last in the list, so the next turn wraps round
  game.omenCount = 4;
  bob.position = { floor: 'upper', x: 0, y: 0 };
  const v = view(game, bob.id);
  assert.deepEqual(words(v, '.turn-chip'), ['Annnext', 'You', 'Catplaying now']);
  assert.equal(v.text('.omen-count'), '4');
  assert.equal(v.text('.game-code'), game.code);
  assert.deepEqual(all(v, '.floor-tab').map(t => [t.dataset.floor, t.querySelectorAll('.hud-dot').length]), [['upper', 1], ['ground', 2], ['basement', 0]]);
  assert.equal(v.read('.floor-tab.active').dataset.floor, 'upper');   // opens on my own floor
  v.close();
});

test('traits and carried items', async () => {
  const { game, players: [ann, bob] } = await newGame();
  setTrait(ann, 'might', 6);
  ann.items = ['candle']; bob.items = ['axe'];
  const v = view(game, ann.id);
  assert.equal(v.text('#hud-me [data-stat="might"] .pip-active-physical'), '6');
  assert.match(v.text(`.hud-player[data-pid="${bob.id}"] .hud-carrying`), /Carrying: Axe/);
  assert.deepEqual(words(v, '.inv-item-name'), ['Candle']);

  v.read('.inv-item').click();
  assert.equal(v.read('#item-modal').classList.contains('visible'), true);
  assert.equal(v.text('#item-modal-name'), 'Candle');
  assert.notEqual(v.text('#item-modal-rules'), '');
  v.update();   // someone else acting must not close it
  assert.equal(v.read('#item-modal').classList.contains('visible'), true);
  v.read('#btn-item-close').click();
  assert.equal(v.read('#item-modal').classList.contains('visible'), false);
  v.close();
});

test('names are shown as text, never as page code', async () => {
  const { game, players: [ann, bob] } = await newGame();
  bob.name = '<img src=x>';
  const v = view(game, ann.id);
  assert.equal(all(v, '#screen-game img').length, 0);
  assert.match(v.text('#turn-order'), /<img src=x>/);
  v.close();
});

test('panels: the tabs switch them, and the side panel hides and comes back', async () => {
  const { game, players: [ann] } = await newGame();
  const v = view(game, ann.id), screen = v.read('#screen-game');
  const pressed = (bar) => all(v, `${bar} [aria-pressed="true"]`).map(b => b.dataset.show);
  assert.deepEqual([screen.dataset.panel, pressed('.phone-tabs'), pressed('.side-tabs')], ['you', ['you'], ['log']]);
  v.read('.phone-tabs [data-show="players"]').click();
  v.update();
  assert.deepEqual([screen.dataset.panel, pressed('.phone-tabs'), pressed('.side-tabs')], ['players', ['players'], ['players']]);
  v.read('#btn-hide-side').click();
  v.update();
  assert.equal(screen.classList.contains('side-hidden'), true);
  v.read('#btn-show-side').click();
  assert.equal(screen.classList.contains('side-hidden'), false);
  v.close();
});

test('rooms: explorers, floor items and where you can go', async () => {
  const { game, players: [ann, bob], send } = await newGame();
  const room = enterRoom(game, ann, 'dusty_hall', { doors: ['north'] });
  bob.position = { ...ann.position };
  room.droppedItems = ['axe'];
  await send(0, 'game:roll');
  const v = view(game, ann.id);
  assert.deepEqual(words(v, '.tile.mine .player-token'), ['A', 'B']);
  assert.match(v.text('.tile.mine .dropped-items'), /Axe/);
  assert.deepEqual(words(v, '.tile-ghost'), ['Explore']);
  v.read('.tile-ghost').click();
  assert.deepEqual(moved(v), [[20, 19]]);

  game.moveLocked = true;   // nothing may look reachable when it isn't
  v.update();
  assert.equal(v.read('.tile-ghost'), null);
  assert.equal(v.read('.can-leave'), null);
  v.close();
});

test('dragging moves the board and never counts as a move in the game', async () => {
  const { game, players: [ann], send } = await newGame();
  enterRoom(game, ann, 'dusty_hall', { doors: ['north'] });
  await send(0, 'game:roll');
  const v = view(game, ann.id), at = () => v.read('#board-canvas').style.transform;
  const press = (fromX, toX) => {
    const room = v.read('.tile-ghost');
    room.dispatchEvent(point(v, 'pointerdown', fromX, 50));
    win(v).dispatchEvent(point(v, 'pointermove', toX, 50));
    win(v).dispatchEvent(point(v, 'pointerup', toX, 50));
    room.dispatchEvent(point(v, 'click', toX, 50));
  };
  const start = at();
  press(100, 160);
  const dragged = at();
  assert.notEqual(dragged, start);
  assert.deepEqual(moved(v), []);
  v.update();
  assert.equal(at(), dragged);   // other players acting must not move my view

  v.read('.tile-ghost').click();  // the keyboard still works after a drag
  assert.deepEqual(moved(v), [[20, 19]]);
  press(100, 103);               // a slightly shaky tap is still a tap
  assert.equal(at(), dragged);
  assert.deepEqual(moved(v), [[20, 19], [20, 19]]);
  v.read('#btn-center').click();
  assert.equal(at(), start);
  v.close();
});

test('zoom stays within limits', async () => {
  const { game, players: [ann] } = await newGame();
  const v = view(game, ann.id);
  const zoom = () => Number(v.read('#board-canvas').style.transform.match(/scale\((.+)\)/)[1]);
  for (let i = 0; i < 20; i++) v.read('#btn-zoom-in').click();
  assert.equal(zoom(), 1.8);
  for (let i = 0; i < 40; i++) v.read('#btn-zoom-out').click();
  assert.equal(zoom(), 0.4);
  v.close();
});

test('the phone layout starts at the same width in the styles and the script', () => {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '../client/public/index.html'), 'utf8');
  const query = html.match(/COMPACT = window\.matchMedia\?\.\('(.+?)'\)/)[1];
  assert.ok(html.includes(`@media ${query} {`), query);
});
