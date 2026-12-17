// Kamalak Okey multiplayer relay.
// The player who opens a table (the host) runs the game and its bots; this server only
// keeps tables, matches players and passes messages between the phones at one table.
const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8787;
const QUICK_WAIT = 20000;          // quick match: start with bots after this long if 2+ players are waiting
const rooms = new Map();           // code -> { code, quick, started, seats: [ws|null x4], names: [] }
let quickRoom = null;

const send = (ws, m) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };
const code4 = () => { let c; do { c = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join(''); } while (rooms.has(c)); return c; };
const clean = s => String(s || '').replace(/[<>&"]/g, '').trim().slice(0, 16) || 'Oyuncu';
const info = r => ({ t: 'room', code: r.code, quick: r.quick, names: r.seats.map((w, i) => (w ? r.names[i] : null)) });
const tell = r => r.seats.forEach((w, i) => w && send(w, { ...info(r), seat: i }));

function newRoom(quick) { const r = { code: code4(), quick, started: false, seats: [null, null, null, null], names: [] }; rooms.set(r.code, r); return r; }
function seatIn(r, ws, name) {
  const i = r.seats.indexOf(null); if (i < 0) return false;
  r.seats[i] = ws; r.names[i] = clean(name); ws.room = r; ws.seat = i; tell(r); return true;
}
function startQuick(r) {
  if (r.started || r !== quickRoom) return; clearTimeout(r.timer); quickRoom = null;
  if (r.seats.filter(Boolean).length >= 2) send(r.seats[0], { t: 'autostart' });
  else { r.timer = setTimeout(() => startQuick(r), QUICK_WAIT); quickRoom = r; }   // keep waiting alone
}
function leave(ws) {
  const r = ws.room; if (!r) return; ws.room = null;
  const i = r.seats.indexOf(ws); if (i < 0) return; r.seats[i] = null;
  if (i === 0) {                   // host left: the table ends for everyone
    r.seats.forEach(w => { if (w) { send(w, { t: 'hostLeft' }); w.room = null; } });
    rooms.delete(r.code); if (quickRoom === r) quickRoom = null; clearTimeout(r.timer); return;
  }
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
        if (x.started) return send(ws, { t: 'err', e: 'started' });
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
      case 'leave': { leave(ws); break; }
    }
  });
  ws.on('close', () => leave(ws));
});

// drop dead connections (phones that lost signal) so their seat goes to a bot
setInterval(() => wss.clients.forEach(ws => { if (!ws.alive) return ws.terminate(); ws.alive = false; ws.ping(); }), 15000);

server.listen(PORT, () => console.log('Kamalak Okey server on port ' + PORT));
