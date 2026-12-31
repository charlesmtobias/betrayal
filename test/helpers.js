// Runs the real server in this process, on a random port with a throwaway save folder.
const fs   = require('fs');
const os   = require('os');
const path = require('path');
const saveDir = fs.mkdtempSync(path.join(os.tmpdir(), 'betrayal-test-'));
process.env.SAVE_DIR = saveDir;
process.env.PORT = '0';

const { games, io, server, publicState } = require('../server/index.js');
const { io: connect } = require('socket.io-client');
const TILES = require('../server/data/tiles.json');
const CARDS = require('../server/data/cards.json');

const ALL_TILES = [...TILES.starting, ...TILES.drawPile];
const sockets = [];

// Start a game with three explorers. Returns the live server-side game plus a way to act as each player.
async function newGame() {
  if (!server.listening) await new Promise(r => server.once('listening', r));
  const url = `http://localhost:${server.address().port}`;
  const seats = ['Ann', 'Bob', 'Cat'].map(name => ({ name, socket: connect(url, { forceNew: true }) }));
  seats.forEach(s => sockets.push(s.socket));
  const send = async (i, event, data = {}) =>
    seats[i].socket.timeout(4000).emitWithAck(event, { token: seats[i].token, ...data });

  const made = await send(0, 'game:create', { playerName: 'Ann' });
  seats[0].token = made.token;
  for (const i of [1, 2]) seats[i].token = (await send(i, 'game:join', { code: made.code, playerName: seats[i].name })).token;
  const characters = ['father_rhinehardt', 'zoe_ingstrom', 'ox_bellows'];
  for (const i of [0, 1, 2]) await send(i, 'lobby:character', { characterId: characters[i], color: '#fff' });
  const started = await send(0, 'game:start');
  if (!started.ok) throw new Error(started.error);

  const game = games[made.code];
  const players = seats.map(s => game.players.find(p => p.token === s.token));
  game.activePlayerId = players[0].id;
  return { game, players, send };
}

// Put a room on the board, away from the starting rooms, and move an explorer into it.
function enterRoom(game, player, tileId, { tokens = [], floor = 'ground', x = 20, y = 20, doors = ['north', 'south', 'east', 'west'] } = {}) {
  const tileDef = ALL_TILES.find(t => t.id === tileId);
  if (!tileDef) throw new Error(`No tile ${tileId}`);
  const tile = { tileId, tileDef, floor, x, y, rotation: 0, placedDoors: doors, cardDrawn: true, tokens: [...tokens] };
  game.board[floor][`${x},${y}`] = tile;
  player.position = { floor, x, y };
  return tile;
}

// Set a trait to an exact number of dice, whatever the character's own track says.
function setTrait(player, stat, value) {
  const s = player.stats[stat];
  s.track = [0, 1, 2, 3, 4, 5, 6, 7, 8]; s.index = value; s.value = value;
}

function holdEvent(game, id) {
  const card = CARDS.events.find(c => c.id === id);
  if (!card) throw new Error(`No event ${id}`);
  game.pendingCard = { cardType: 'event', card };
}

// Draw the real client page in jsdom with a fake socket, as one player sees it.
// `sent` collects what the page emits; `reply` answers the page's last request of that kind.
// Pass { state: false } to load the page without giving it the game yet, then call update().
const { JSDOM } = require('jsdom');
const HTML = fs.readFileSync(path.join(__dirname, '../client/public/index.html'), 'utf8')
  .replace('<script src="/socket.io/socket.io.js"></script>', '');

function view(game, playerId, { state = true } = {}) {
  const handlers = {}, errors = [], sent = [], alerts = [], callbacks = {};
  const dom = new JSDOM(HTML, {
    url: 'http://localhost/', runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(window) {
      window.localStorage.setItem('betrayal_session', JSON.stringify({ token: 't', playerId, code: game.code }));
      window.alert = (msg) => { alerts.push(msg); };
      window.io = () => ({ on: (e, f) => { handlers[e] = f; }, emit: (event, data, cb) => { sent.push([event, structuredClone(data)]); callbacks[event] = cb; } });
      window.fetch = async () => ({ json: async () => ({ v: 'x' }) });
      window.addEventListener('error', e => errors.push(e.message));
    },
  });
  const update = () => {
    handlers['game:state'](JSON.parse(JSON.stringify(publicState(game))));
    if (errors.length) throw new Error(errors.join('\n'));
  };
  const connect = () => handlers.connect();
  connect();
  if (state) update();
  const read = (sel) => dom.window.document.querySelector(sel);
  return { read, sent, alerts, connect, update, storage: dom.window.localStorage, reply: (event, res) => callbacks[event](res), text: (sel) => read(sel)?.textContent.replace(/\s+/g, ' ').trim() ?? '', close: () => dom.window.close() };
}

// Run fn with every die landing on the same face (0, 1 or 2), or on a list of faces in order
// (the last one repeats).
async function withDice(faces, fn) {
  const real = Math.random, list = [].concat(faces);
  Math.random = () => ((list.length > 1 ? list.shift() : list[0]) * 2 + 0.5) / 6;
  try { return await fn(); } finally { Math.random = real; }
}

function shutdown() {
  sockets.forEach(s => s.close());
  io.close();
  fs.rmSync(saveDir, { recursive: true, force: true });
}

module.exports = { newGame, enterRoom, setTrait, holdEvent, publicState, view, withDice, shutdown };
