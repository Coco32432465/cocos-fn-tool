// Fest eingebaute Karten: Battle Royale (Barrier Bay) und Reload (Doomsday Island)
const assert = require('assert');
global.window = global;
const CFT = require('../app/cft-import.js');
const C = CFT.CFT || global.CFT || CFT;

assert.ok(C.MAPS.br && C.MAPS.reload, 'beide Karten vorhanden');
['br', 'reload'].forEach(id => {
  const M = C.MAPS[id];
  assert.ok(/^data:image\/webp;base64,/.test(M.src), id + ': Bild als data-URL');
  assert.ok(M.pois.length >= 8, id + ': POIs');
  M.pois.forEach(p => assert.ok(p[1] > 0 && p[1] < 1 && p[2] > 0 && p[2] < 1, id + ': POI im Bild ' + p[0]));
});

// BR: echte Weltkoordinaten (fortnite-api.com) landen am POI im Bild
C.useMap('br');
const near = (w, name) => { const q = C.poiAt(w[0], w[1]); assert.strictEqual(q.name, name); assert.ok(q.near, name + ' nah'); assert.ok(q.d < 0.01, name + ' Abstand ' + q.d); };
near([1017, -113174], 'Signal Summit');
near([-97160, 10339], 'Flaming Fields');
near([62337, 35507], 'Burdies');
near([-42478, 23759], 'Hungry Heights');
near([76610, -15642], 'Wallside Watch');

// Kartenwahl nach Playlist und Datum
assert.deepStrictEqual(C.mapFor('Playlist_Respawn_Squad', '2026-12-18T20:00:00Z'), { id: 'reload', old: false });
assert.deepStrictEqual(C.mapFor('Playlist_ShowdownAlt_Solo', '2026-12-18T20:00:00Z'), { id: 'br', old: false });
assert.deepStrictEqual(C.mapFor('Playlist_DefaultDuo', '2026-11-01T20:00:00Z'), { id: 'br', old: true });
assert.deepStrictEqual(C.mapFor('Playlist_Reload_Duos', '2026-12-10T20:00:00Z'), { id: 'reload', old: true });
assert.strictEqual(C.mapFor('Playlist_PlaygroundV2', ''), null);
assert.deepStrictEqual(C.mapFor('', ''), { id: 'br', old: false });

// Synthetisches Replay: Spieler verteilt über eine Insel (Reload) -> Auto-Fit legt sie auf den Inselrand
function replay(playlist, spread, cx, cy) {
  let s = 7; const r = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const players = [], tracks = {};
  for (let i = 0; i < 40; i++) {
    players.push({ id: i, name: i ? 'P' + i : 'Coco', owner: i === 0, team: Math.floor(i / 2), placement: i ? 2 + i : 1, kills: 0 });
    const pts = [];
    let x = cx + (r() - 0.5) * spread, y = cy + (r() - 0.5) * spread;
    for (let t = 0; t < 600; t += 5) { if (t > 40) { x += (r() - 0.5) * 2000; y += (r() - 0.5) * 2000; } pts.push(t <= 40 ? [t, x, y, 30000, 2] : [t, x, y, 0, 0]); }
    tracks[i] = pts;
  }
  return { format: 'cft-1', meta: { playlist, startedUtc: '2026-12-18T20:00:00Z', ownerId: 0 }, players, tracks, zones: [], kills: [] };
}
const g = C.add(replay('Playlist_Respawn_Duo', 80000, 12000, -6000), 'reload.json');
assert.strictEqual(g.real.meta.map, 'reload');
assert.strictEqual(g.real.meta.mapOn, true);
const f = g.real.meta.mapFit; assert.ok(f && f.H > 20000 && f.H < 90000, 'Fit-Skala ' + JSON.stringify(f));
C.useMap('reload', f);
const L = C.MAPS.reload.land, mid = C.proj(12000, -6000);
assert.ok(Math.abs(mid[0] - (L[0] + L[2]) / 2) < 0.03 && Math.abs(mid[1] - (L[1] + L[3]) / 2) < 0.03, 'Mitte der Bewegungen = Inselmitte ' + mid);
const edge = C.proj(12000 + 40000, -6000); assert.ok(edge[0] > 0.8 && edge[0] < 1.05, 'Rand ' + edge);
assert.ok(C.MAPS.reload.pois.some(p => p[0] === g.real.meta.landName || g.real.meta.landName.endsWith(p[0])), 'Landeort aus Reload-Karte: ' + g.real.meta.landName);

const b = C.add(replay('Playlist_DefaultSquad', 150000, 0, 0), 'br.json');
assert.strictEqual(b.real.meta.map, 'br'); assert.strictEqual(b.real.meta.mapFit, null);
assert.ok(C.MAPS.br.pois.some(p => b.real.meta.landName.endsWith(p[0])), 'Landeort aus BR-Karte: ' + b.real.meta.landName);
console.log('maps ok');
