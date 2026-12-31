// Dropped connections and server restarts, against a real server process that is really killed.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('child_process');
const net  = require('net');
const fs   = require('fs');
const os   = require('os');
const path = require('path');
const { io } = require('socket.io-client');

const saveDir = fs.mkdtempSync(path.join(os.tmpdir(), 'betrayal-restart-'));
let child, port;
const sockets = [];
after(async () => {
  sockets.forEach(s => s.close());
  await stop();
  fs.rmSync(saveDir, { recursive: true, force: true });
});

const freePort = () => new Promise(done => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => done(p)); }); });
function start() {
  child = spawn(process.execPath, [path.join(__dirname, '../server/index.js')], { env: { ...process.env, PORT: String(port), SAVE_DIR: saveDir } });
  return new Promise((ok, fail) => {
    child.stdout.on('data', d => { if (String(d).includes('running on')) ok(); });
    child.once('exit', c => fail(new Error(`server exited: ${c}`)));
  });
}
function stop() {
  if (!child || child.exitCode !== null || child.signalCode) return;
  const gone = new Promise(r => child.once('exit', r));
  child.kill();
  return gone;
}

// Behaves like the page: rejoins on every connection, and remembers the last state it was sent.
function seat(name) {
  const s = { name, state: null };
  s.socket = io(`http://localhost:${port}`, { forceNew: true, reconnectionDelay: 50, reconnectionDelayMax: 100 });
  sockets.push(s.socket);
  s.send = (event, data = {}) => s.socket.timeout(4000).emitWithAck(event, { token: s.token, ...data });
  s.socket.on('game:state', st => { s.state = st; });
  s.socket.on('connect', () => { if (s.token) s.rejoined = s.send('game:rejoin').catch(e => ({ ok: false, error: e.message })); });
  return s;
}
async function until(what, check) {
  for (let i = 0; i < 200; i++) { if (check()) return; await new Promise(r => setTimeout(r, 25)); }
  throw new Error(`timed out waiting: ${what}`);
}
const connected = (s) => s.state?.players.map(p => p.connected).join();

test('drop, then restart: everyone gets back in and play goes on', async () => {
  port = await freePort();
  await start();
  const seats = ['Ann', 'Bob', 'Cat'].map(seat);
  const [ann, bob, cat] = seats;
  const made = await ann.send('game:create', { playerName: 'Ann' });
  ann.token = made.token;
  for (const s of [bob, cat]) s.token = (await s.send('game:join', { code: made.code, playerName: s.name })).token;
  for (const [i, c] of ['father_rhinehardt', 'zoe_ingstrom', 'ox_bellows'].entries()) await seats[i].send('lobby:character', { characterId: c, color: '#fff' });
  assert.equal((await ann.send('game:start')).ok, true);
  await until('all in the game', () => seats.every(s => connected(s) === 'true,true,true'));

  // Bob's connection drops and comes back: the others see both
  bob.socket.io.engine.close();
  await until('Bob shown as gone', () => connected(ann) === 'true,false,true');
  await until('Bob shown as back', () => connected(ann) === 'true,true,true');

  // Restart with Cat staying away
  cat.socket.disconnect();
  await until('Cat shown as gone', () => connected(ann) === 'true,true,false');
  await stop();
  ann.state = bob.state = null;
  await start();
  await until('Ann and Bob back, Cat not', () => connected(ann) === 'true,true,false' && connected(bob) === 'true,true,false');

  // Updates reach the others again
  const active = seats.find((s, i) => ann.state.players[i].id === ann.state.activePlayerId);
  assert.equal((await active.send('game:roll')).ok, true);
  const watcher = active === ann ? bob : ann;
  await until('the other player sees the turn start', () => watcher.state.movesRemaining !== null);

  cat.socket.connect();
  await until('Cat back', () => connected(ann) === 'true,true,true' && cat.state.movesRemaining !== null);
  seats.forEach(s => s.socket.close());
});

test('a lobby does not survive a restart: rejoining says so', async () => {
  const s = seat('Dee');
  s.token = (await s.send('game:create', { playerName: 'Dee' })).token;
  await stop();
  s.rejoined = null;
  await start();
  await until('reconnected', () => s.rejoined);
  assert.deepEqual(await s.rejoined, { ok: false, error: 'Session not found.' });
});
