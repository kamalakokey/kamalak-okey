// Kamalak Okey multiplayer relay.
// The player who opens a table (the host) runs the game and its bots; this server only
// keeps tables, matches players and passes messages between the phones at one table.
const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8787;
const QUICK_WAIT = 20000;
const HOST_WAIT = 120000;         // a table waits this long for its host to come back
const crypto = require('crypto');          // quick match: start with bots after this long if 2+ players are waiting
const rooms = new Map();           // code -> { code, quick, started, seats: [ws|null x4], names: [] }
let quickRoom = null;

const send = (ws, m) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };
const code4 = () => { let c; do { c = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join(''); } while (rooms.has(c)); return c; };
const clean = s => String(s || '').replace(/[<>&"]/g, '').trim().slice(0, 16) || 'Oyuncu';
const info = r => ({ t: 'room', code: r.code, quick: r.quick, names: r.seats.map((w, i) => (w ? r.names[i] : null)) });
const tell = r => r.seats.forEach((w, i) => w && send(w, { ...info(r), seat: i }));

function newRoom(quick) { const r = { code: code4(), quick, started: false, seats: [null, null, null, null], names: [], tokens: [], away: [false, false, false, false], idle: 0 }; rooms.set(r.code, r); return r; }
function seatIn(r, ws, name) {
  const i = r.seats.indexOf(null); if (i < 0) return false;
  r.seats[i] = ws; r.names[i] = clean(name); r.tokens[i] = crypto.randomBytes(12).toString('hex'); ws.room = r; ws.seat = i;
  send(ws, { t: 'token', token: r.tokens[i] }); tell(r); return true;
}
function startQuick(r) {
  if (r.started || r !== quickRoom) return; clearTimeout(r.timer); quickRoom = null;
  if (r.seats.filter(Boolean).length >= 2) send(r.seats[0], { t: 'autostart' });
  else { r.timer = setTimeout(() => startQuick(r), QUICK_WAIT); quickRoom = r; }   // keep waiting alone
}
function closeRoom(r) {
  r.seats.forEach(w => { if (w) { send(w, { t: 'hostLeft' }); w.room = null; } });
  rooms.delete(r.code); if (quickRoom === r) quickRoom = null; clearTimeout(r.timer); clearTimeout(r.hostTimer);
}
function leave(ws, explicit) {
  const r = ws.room; if (!r) return; ws.room = null;
  const i = r.seats.indexOf(ws); if (i < 0) return; r.seats[i] = null;
  if (r.started && !explicit) {          // lost connection during a game: keep the seat, a bot plays until they rejoin
    r.away[i] = true;
    if (i === 0) { r.seats.forEach(w => w && send(w, { t: 'hostAway' })); r.hostTimer = setTimeout(() => closeRoom(r), HOST_WAIT); }
    else send(r.seats[0], { t: 'away', seat: i });
    return;
  }
  r.tokens[i] = null; r.away[i] = false;
  if (i === 0) { closeRoom(r); return; }   // host left on purpose: the table ends for everyone
  send(r.seats[0], { t: 'left', seat: i }); tell(r);
  if (!r.seats.some(Boolean)) rooms.delete(r.code);
}

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'access-control-allow-origin': '*' });
  res.end('Kamalak Okey server OK · tables: ' + rooms.size);
});
const wss = new WebSocketServer({ server, maxPayload: 64 * 1024 });

wss.on('connection', ws => {
  ws.alive = true; ws.on('pong', () => (ws.alive = true));
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    const r = ws.room;
    switch (m.t) {
      case 'create': { if (r) leave(ws); seatIn(newRoom(false), ws, m.name); break; }
      case 'join': {
        if (r) leave(ws);
        const x = rooms.get(String(m.code || '').toUpperCase().trim());
        if (!x || x.quick) return send(ws, { t: 'err', e: 'nocode' });
        if (x.started) {                // a player who dropped out can take their seat back with the code and the same name
          const nm = clean(m.name).toLowerCase();
          const i = x.names.findIndex((n, k) => k > 0 && x.tokens[k] && n && n.toLowerCase() === nm && (x.away[k] || !x.seats[k]));
          if (i < 0) return send(ws, { t: 'err', e: 'started' });
          const old = x.seats[i]; if (old && old !== ws) { old.room = null; try { old.terminate(); } catch {} }
          x.tokens[i] = crypto.randomBytes(12).toString('hex'); x.seats[i] = ws; x.away[i] = false; ws.room = x; ws.seat = i;
          send(ws, { t: 'token', token: x.tokens[i] });
          send(ws, { t: 'rejoined', seat: i, code: x.code, names: x.names, present: x.seats.map(Boolean) });
          send(x.seats[0], { t: 'back', seat: i });
          return;
        }
        if (!seatIn(x, ws, m.name)) send(ws, { t: 'err', e: 'full' });
        break;
      }
      case 'quick': {
        if (r) leave(ws);
        if (!quickRoom || quickRoom.started || !quickRoom.seats.includes(null) || !quickRoom.seats[0]) {
          quickRoom = newRoom(true); quickRoom.timer = setTimeout(() => startQuick(quickRoom), QUICK_WAIT);
        }
        const q = quickRoom; seatIn(q, ws, m.name);
        if (!q.seats.includes(null)) startQuick(q);
        break;
      }
      case 'start': {                 // host starts the game; empty seats become bots
        if (!r || ws.seat !== 0) return;
        r.started = true; if (quickRoom === r) quickRoom = null; clearTimeout(r.timer);
        r.seats.forEach((w, i) => i && send(w, { t: 'started' }));
        break;
      }
      case 'to': { if (r && ws.seat === 0 && m.seat > 0) send(r.seats[m.seat], { t: 'h', d: m.d }); break; }   // host -> one guest
      case 'h': { if (r && ws.seat > 0) send(r.seats[0], { t: 'g', seat: ws.seat, d: m.d }); break; }           // guest -> host
      case 'leave': { leave(ws, true); break; }
      case 'rejoin': {
        if (r) leave(ws, true);
        const x = rooms.get(String(m.code || '').toUpperCase());
        const i = x ? x.tokens.indexOf(String(m.token || '')) : -1;
        if (!x || i < 0 || !x.started) return send(ws, { t: 'err', e: 'gone' });
        const old = x.seats[i]; if (old && old !== ws) { old.room = null; try { old.terminate(); } catch {} }
        x.seats[i] = ws; x.away[i] = false; ws.room = x; ws.seat = i;
        send(ws, { t: 'rejoined', seat: i, code: x.code, names: x.names, present: x.seats.map(Boolean) });
        if (i === 0) { clearTimeout(x.hostTimer); x.seats.forEach((w, k) => k && w && send(w, { t: 'hostBack' })); }
        else send(x.seats[0], { t: 'back', seat: i });
        break;
      }
    }
  });
  ws.on('close', () => leave(ws));
});

// forget started tables nobody has been connected to for 10 minutes
setInterval(() => rooms.forEach(r => { if (r.seats.some(Boolean)) r.idle = 0; else if (++r.idle > 10) rooms.delete(r.code); }), 60000);

// drop dead connections (phones that lost signal) so their seat goes to a bot
setInterval(() => wss.clients.forEach(ws => { if (!ws.alive) return ws.terminate(); ws.alive = false; ws.ping(); }), 15000);

server.listen(PORT, () => console.log('Kamalak Okey server on port ' + PORT));
