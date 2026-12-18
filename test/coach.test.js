// Coaching-Tipps fair bewerten (Rotation, Sturm, Endgame): node test/coach.test.js
const assert = require('assert');
global.window = global;
const CFT = require('../app/cft-import.js');
const C = CFT.CFT || global.CFT || CFT;
const F_STORM = 32;

/* --- Bausteine: Zonen und eine Spur, die Sturm-Flags selbst aus der Geometrie setzt --- */
const zone = (s, f, L, N) => ({ start: s, end: f, lx: L[0], ly: L[1], lr: L[2], nx: N[0], ny: N[1], nr: N[2] });
function circleAt(zs, t) {
  let c = null;
  zs.forEach(z => {
    if (t < z.start) { if (!c) c = [z.lx, z.ly, z.lr]; return; }
    const u = Math.min(1, (t - z.start) / (z.end - z.start));
    c = [z.lx + (z.nx - z.lx) * u, z.ly + (z.ny - z.ly) * u, z.lr + (z.nr - z.lr) * u];
  });
  return c;
}
// path(t) -> [x, y]; Spur alle 2 s
function track(zs, path, tEnd) {
  const a = [];
  for (let t = 0; t <= tEnd; t += 2) {
    const [x, y] = path(t), c = circleAt(zs, t);
    a.push([t, x, y, 0, Math.hypot(x - c[0], y - c[1]) > c[2] ? F_STORM : 0]);
  }
  return a;
}
// geradlinig von a nach b mit v cm/s ab t0
const runTo = (a, b, t0, v) => t => {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]), s = Math.min(d, Math.max(0, t - t0) * (v || 600));
  return d ? [a[0] + (b[0] - a[0]) * s / d, a[1] + (b[1] - a[1]) * s / d] : a;
};
function game(zs, path, opts) {
  opts = opts || {};
  const tEnd = opts.tEnd || zs[zs.length - 1].end + 30;
  const d = {
    format: 'cft-1', meta: { playlist: 'Playlist_ShowdownAlt_Solo', startedUtc: '2026-12-18T20:00:00Z', placement: opts.dead != null ? 9 : 1 },
    players: [{ id: 1, name: 'Coco', owner: true, team: 1, placement: 1, deathT: opts.dead }],
    tracks: { 1: track(zs, path, opts.dead != null ? opts.dead : tEnd) }, zones: zs, kills: []
  };
  if (opts.dead != null) d.kills.push({ t: opts.dead, victim: 1, killer: -1 });
  return C.parse(d, 'test.json');
}
const kinds = g => g.mis.map(m => m.kind);
const texts = g => g.mis.map(m => m.txt + ' ' + m.better).join('\n');

// Vorlauf-Zonen, damit die Zonen-Kette stimmt
const pre = [zone(60, 120, [0, 0, 300000], [0, 0, 150000]), zone(180, 240, [0, 0, 150000], [0, 0, 80000])];

/* 1) Bens Fall: Endgame, die Zone wandert aus dem Kreis heraus – ohne Sturm nicht erreichbar.
      Kein Vorwurf "x m außerhalb", keine Sturm-Karte, die Matrix zählt die Rotation nicht als Fehler. */
{
  const zs = pre.concat([zone(300, 360, [0, 0, 80000], [0, 0, 20000]), zone(380, 410, [0, 0, 20000], [42000, 0, 8000])]);
  const start = [-15000, 0], g = game(zs, t => runTo(start, [42000, 0], 360)(t));
  assert.ok(!kinds(g).includes('rot'), 'kein Rotationsvorwurf bei unerreichbarer Zone: ' + texts(g));
  assert.ok(!kinds(g).includes('storm'), 'keine Sturm-Karte, wenn der Sturm erzwungen war: ' + texts(g));
  assert.ok(!/außerhalb der nächsten Zone/.test(texts(g)));
  const r = g.rot[g.rot.length - 1];
  assert.strictEqual(r.forced, true, 'als unerreichbar erkannt');
  assert.strictEqual(r.ok, true, 'Matrix: kein Fehler');
}

/* 2) Ein paar Meter außerhalb der nächsten Zone, aber genug Zeit, ihr zu folgen: kein Vorwurf
      (vorher: "du warst 70 m außerhalb der Zone, als sie sich zuzog") */
{
  const zs = pre.concat([zone(300, 360, [0, 0, 80000], [20000, 0, 30000])]);
  const start = [-17000, 0]; // 70 m außerhalb der neuen Zone, mitten im alten Kreis
  const g = game(zs, t => runTo(start, [0, 0], 300)(t));
  assert.ok(!kinds(g).includes('rot'), 'kein Vorwurf, wenn die Zone locker erreichbar war: ' + texts(g));
  assert.ok(!kinds(g).includes('storm'));
}

/* 3) Zone war lange sichtbar und erreichbar, du bleibst stehen und wirst vom Sturm erwischt: Vorwurf mit Zahlen */
{
  const zs = pre.concat([zone(420, 450, [0, 0, 80000], [40000, 0, 20000])]); // 180 s sichtbar
  const start = [-75000, 0];
  const g = game(zs, t => runTo(start, [40000, 0], 420)(t));
  const m = g.mis.find(x => x.kind === 'rot');
  assert.ok(m, 'Rotationsfehler erkannt: ' + texts(g));
  assert.strictEqual(m.zone, 4);
  assert.ok(/früher losgelaufen/.test(m.better) && /erreichbar/.test(m.better));
  assert.ok(m.facts.some(f => /HP Sturmschaden/.test(f)), 'Sturmschaden geschätzt');
  assert.strictEqual(g.rot[g.rot.length - 1].ok, false);
}

/* 4) Tod im Sturm bei unerreichbarer Zone: keine Schuldzuweisung "zu spät", sondern Zonen-Pech + sinnvoller Endgame-Tipp */
{
  const zs = pre.concat([zone(300, 360, [0, 0, 80000], [0, 0, 20000]), zone(380, 410, [0, 0, 20000], [42000, 0, 8000])]);
  const start = [-15000, 0], g = game(zs, t => t < 380 ? start : runTo(start, [42000, 0], 380)(t), { dead: 420 });
  const m = g.mis.find(x => x.val === 'Game over');
  assert.ok(m && m.kind === 'storm', 'Todeskarte vorhanden');
  assert.ok(/nicht mehr ohne Sturm erreichbar/.test(m.txt), m.txt);
  assert.ok(!/zu spät/.test(m.txt));
  assert.ok(/zentral/.test(m.better));
}

/* 5) Kurzer Abstecher in den frühen Sturm (1 HP/s) ist keine Fehler-Karte wert */
{
  const zs = pre.concat([zone(300, 360, [0, 0, 80000], [0, 0, 30000])]);
  const g = game(zs, t => (t >= 130 && t < 140) ? [155000, 0] : [0, 0]);
  assert.ok(!kinds(g).includes('storm'), 'kein Sturm-Tipp für 10 s in Zone 2: ' + texts(g));
}

/* 6) Langes, vermeidbares Stehen im Sturm wird weiterhin gemeldet */
{
  const zs = pre.concat([zone(300, 360, [0, 0, 80000], [0, 0, 30000])]);
  const g = game(zs, t => (t >= 370 && t < 400) ? [40000, 0] : [0, 0]);
  const m = g.mis.find(x => x.kind === 'storm');
  assert.ok(m, 'Sturm-Karte: ' + texts(g));
  assert.ok(/HP/.test(m.txt));
}

/* 7) Hilfsfunktion direkt */
{
  const z = { s: 0, f: 30, L: { x: 0, y: 0, r: 20000 }, N: { x: 42000, y: 0, r: 8000 } };
  assert.ok(C.stormLag(z, [0, 0], 0).cm > 1500, 'wandernde Zone schneller als Laufen');
  assert.ok(C.stormLag({ s: 0, f: 60, L: { x: 0, y: 0, r: 80000 }, N: { x: 0, y: 0, r: 30000 } }, [0, 0], 0).cm <= 0, 'in der Mitte immer sicher');
  assert.strictEqual(C.stormDps(2), 1); assert.strictEqual(C.stormDps(7), 10);
}
console.log('coach ok');
