/* Ninjago Tools – Auswertungen über mehrere Games (Trend, Schwächen, Trainingsplan, Landeorte, Rotation)
 * Reine Funktionen auf CFT.games (siehe cft-import.js). Läuft im Browser (window.CFT.stats) und in Node (Tests). */
(function (root) {
  'use strict';
  var CFT = root.CFT || (typeof require === 'function' ? require('./cft-import.js') : {});
  root.CFT = CFT;
  var S = CFT.stats = {};

  var DAY = 864e5;
  var avg = function (a) { return a.length ? a.reduce(function (s, v) { return s + v; }, 0) / a.length : 0; };
  var r1 = function (v) { return Math.round(v * 10) / 10; };
  var pl = function (g) { return (g.m && g.m.pl > 0) ? g.m.pl : 0; };
  var ts = function (g) { return g.mtime || 0; };

  S.LABEL = { rot: 'Zu spät rotiert', storm: 'Sturmschaden', early: 'Früher Tod / Hot Drop', alone: 'Allein unterwegs', death: 'Kritischer Fehler', team: 'Mate zu weit weg', spread: 'Team zu weit auseinander', edge: 'Am Zonenrand gestanden', height: 'Höhenvorteil verloren', outnum: 'In Unterzahl gekämpft', lowground: 'Tiefer als die Gegner', range: 'Auf Distanz erwischt', aftermate: 'Nach Mate-Verlust gestorben', lowhp: 'Wenig HP bei Zonenstart', unheal: 'Heilung nicht genutzt' };

  S.sorted = function (games) { return (games || []).filter(function (g) { return g && g.m; }).slice().sort(function (a, b) { return ts(a) - ts(b); }); };

  /** Games der letzten `days` Tage (0/null = alle). `now` nur für Tests. */
  S.period = function (games, days, now) {
    var G = S.sorted(games);
    if (!days) return G;
    var from = (now || Date.now()) - days * DAY;
    return G.filter(function (g) { return ts(g) >= from; });
  };
  S.previous = function (games, days, now) {
    if (!days) return [];
    var n = now || Date.now(), a = n - 2 * days * DAY, b = n - days * DAY;
    return S.sorted(games).filter(function (g) { return ts(g) >= a && ts(g) < b; });
  };

  S.summary = function (G) {
    var places = G.map(pl).filter(function (p) { return p > 0; });
    var ph = [0, 1, 2].map(function (i) { return r1(avg(G.map(function (g) { return (g.ph || [])[i] || 0; }))); });
    return {
      n: G.length, score: r1(avg(G.map(function (g) { return g.tot || 0; }))), ph: ph,
      place: places.length ? r1(avg(places)) : 0, best: places.length ? Math.min.apply(null, places) : 0,
      wins: G.filter(function (g) { return pl(g) === 1; }).length, top10: places.filter(function (p) { return p <= 10; }).length,
      kills: G.reduce(function (s, g) { return s + ((g.m && g.m.k) || 0); }, 0),
      kpg: G.length ? r1(G.reduce(function (s, g) { return s + ((g.m && g.m.k) || 0); }, 0) / G.length) : 0
    };
  };

  /** Verlauf je Game + gleitender Durchschnitt (Fenster w) */
  S.series = function (G, w) {
    w = w || 5;
    return G.map(function (g, i) {
      var win = G.slice(Math.max(0, i - w + 1), i + 1);
      return { t: ts(g), tot: g.tot || 0, ma: r1(avg(win.map(function (x) { return x.tot || 0; }))), place: pl(g), kills: (g.m && g.m.k) || 0, win: pl(g) === 1, name: g.m && g.m.n };
    });
  };

  /** Differenz zur Vorperiode; good = true wenn Veränderung positiv zu werten ist */
  S.delta = function (cur, prev, key, lowerBetter) {
    if (!prev.n || !cur.n || !prev[key] || !cur[key]) return null;
    var d = r1(cur[key] - prev[key]);
    return { d: d, good: lowerBetter ? d < 0 : d > 0, flat: Math.abs(d) < 0.05 };
  };

  /** Häufigste Fehlerarten: Anteil der Games, in denen die Art vorkam */
  S.weaknesses = function (G) {
    var cnt = {}, sev = {};
    G.forEach(function (g) {
      var seen = {};
      (g.mis || (g.m && g.m.mis) || []).forEach(function (x) {
        if (!x || !S.LABEL[x.kind]) return;
        if (!seen[x.kind]) { seen[x.kind] = 1; cnt[x.kind] = (cnt[x.kind] || 0) + 1; sev[x.kind] = (sev[x.kind] || 0) + (x.sev || 0); }
      });
    });
    return Object.keys(cnt).map(function (k) { return { kind: k, label: S.LABEL[k], n: cnt[k], pct: G.length ? Math.round(100 * cnt[k] / G.length) : 0, sev: sev[k] / cnt[k] }; })
      .sort(function (a, b) { return (b.pct * (0.5 + b.sev / 1000)) - (a.pct * (0.5 + a.sev / 1000)); });
  };

  S.PHASES = ['Offspawn', 'Midgame', 'Endgame'];
  S.phases = function (sum) {
    var P = sum.ph.map(function (v, i) { return { name: S.PHASES[i], v: v }; });
    var s = P.slice().sort(function (a, b) { return a.v - b.v; });
    return { list: P, weak: s[0], strong: s[s.length - 1] };
  };

  /** Kurze Textbewertung des Trends (letzte Hälfte vs. erste Hälfte der Games) */
  S.trendText = function (G) {
    if (G.length < 4) return null;
    var h = Math.floor(G.length / 2), a = avg(G.slice(0, h).map(function (g) { return g.tot || 0; })), b = avg(G.slice(h).map(function (g) { return g.tot || 0; }));
    var d = r1(b - a);
    return d >= 2 ? { dir: 'up', d: d } : d <= -2 ? { dir: 'down', d: d } : { dir: 'flat', d: d };
  };

  /* ---------- Landeorte ---------- */
  var hasKind = function (g, k) { return (g.mis || (g.m && g.m.mis) || []).some(function (x) { return x && x.kind === k; }); };
  var meta = function (g) { return (g.real && g.real.meta) || {}; };

  /** Landeorte gruppiert: Anzahl, Ø Note, Ø Platz, Elims, Früh-Tod-Quote, Koordinaten für die Karte */
  S.drops = function (G) {
    var M = {};
    G.forEach(function (g) {
      var me = meta(g), n = me.landName; if (!n) return;
      var o = M[n] || (M[n] = { name: n, c: 0, tot: 0, pl: [], k: 0, early: 0, wins: 0, pts: [], near: me.landNear !== false, map: me.map || 'br' });
      o.c++; o.tot += g.tot || 0; o.k += (g.m && g.m.k) || 0;
      if (pl(g) > 0) o.pl.push(pl(g));
      if (pl(g) === 1) o.wins++;
      if (hasKind(g, 'early')) o.early++;
      if (me.landPt) o.pts.push(me.landPt);
    });
    return Object.keys(M).map(function (k) {
      var o = M[k];
      return { name: o.name, c: o.c, score: r1(o.tot / o.c), place: o.pl.length ? r1(avg(o.pl)) : 0, kpg: r1(o.k / o.c), wins: o.wins, earlyPct: Math.round(100 * o.early / o.c), pts: o.pts, near: o.near, map: o.map };
    }).sort(function (a, b) { return b.c - a.c || b.score - a.score; });
  };
  /** Beste/schwächste Landung (ab 2 Landungen) und Textempfehlung */
  S.dropAdvice = function (L) {
    var pool = L.filter(function (x) { return x.c >= 2; });
    if (pool.length < 2) return { best: null, worst: null, text: L.length ? 'Landungen werden aussagekräftig, sobald du an einem Ort mindestens zweimal gelandet bist.' : '' };
    var by = pool.slice().sort(function (a, b) { return b.score - a.score; }), best = by[0], worst = by[by.length - 1];
    var t = 'Dein stärkster Landeort ist <b>' + best.name + '</b> (Ø Note ' + r1(best.score / 10) + (best.place ? ', Ø Platz #' + Math.round(best.place) : '') + ').';
    if (worst.name !== best.name && best.score - worst.score >= 5) t += ' Am schwächsten läuft es bei <b>' + worst.name + '</b>' + (worst.earlyPct >= 40 ? ': dort stirbst du in ' + worst.earlyPct + ' % der Games früh. Probier einen ruhigeren Ort.' : ' (Ø Note ' + r1(worst.score / 10) + ').');
    return { best: best, worst: worst, text: t };
  };

  /** Rotation: je Zonenzug Anteil der Games, in denen du rechtzeitig in der nächsten Zone warst */
  S.rotation = function (G) {
    var Z = {}, any = 0, okAll = 0, storm = 0, stormSec = 0, stormN = 0, team = 0;
    G.forEach(function (g) {
      (g.rot || []).forEach(function (r) {
        if (r.ok == null) return;
        var z = Z[r.k] || (Z[r.k] = { k: r.k, n: 0, ok: 0, gap: 0, gapN: 0 });
        z.n++; any++; if (r.ok) { z.ok++; okAll++; }
        if (r.gap != null && r.gap > 0) { z.gap += r.gap; z.gapN++; }
      });
      if (hasKind(g, 'storm')) storm++;
      var ss = meta(g).stormSec; if (ss > 0) { stormSec += ss; stormN++; }
      if (hasKind(g, 'team') || hasKind(g, 'spread')) team++;
    });
    var zones = Object.keys(Z).map(function (k) { var z = Z[k]; return { k: z.k, n: z.n, okPct: Math.round(100 * z.ok / z.n), gapM: z.gapN ? Math.round(z.gap / z.gapN / 100) : 0 }; }).sort(function (a, b) { return a.k - b.k; });
    var weak = zones.filter(function (z) { return z.n >= 2; }).sort(function (a, b) { return a.okPct - b.okPct; })[0] || null;
    var tips = [];
    if (any) {
      var early = zones.filter(function (z) { return z.k <= 3 && z.n >= 2; }), late = zones.filter(function (z) { return z.k >= 6 && z.n >= 2; });
      var lowE = early.length && avg(early.map(function (z) { return z.okPct; })) < 60, lowL = late.length && avg(late.map(function (z) { return z.okPct; })) < 60;
      if (lowE) tips.push('In den frühen Zonen erwischt dich oft der Sturm. Starte direkt, wenn die neue Zone erscheint, und nutze die Zeit zum Looten unterwegs.');
      if (lowL) tips.push('In den späten Zonen erwischt dich der Sturm oft, obwohl die Zone erreichbar war. Lege vor Zone 6 deine Endposition fest und rotiere direkt beim Zonen-Ping.');
      if (storm >= Math.max(2, G.length * 0.3)) tips.push('In ' + Math.round(100 * storm / G.length) + ' % deiner Games nimmst du Sturmschaden. Fülle vor jedem Zonenzug Heilung auf und plane den Weg zuerst.');
      if (team >= Math.max(2, G.length * 0.3)) tips.push('Dein Team ist oft zu weit auseinander (' + Math.round(100 * team / G.length) + ' % der Games). Rotiert gemeinsam und sagt den Weg an.');
      if (!tips.length) tips.push('Deine Rotation ist solide. Achte weiter auf den hohen Layer in den späten Zonen.');
    }
    return { n: any, okPct: any ? Math.round(100 * okAll / any) : 0, zones: zones, weak: weak, stormPct: G.length ? Math.round(100 * storm / G.length) : 0, stormSecAvg: stormN ? Math.round(stormSec / stormN) : 0, teamPct: G.length ? Math.round(100 * team / G.length) : 0, tips: tips };
  };

  /* ---------- Training: Übungen je Fehlerart, fertige Pläne, Auto-Plan ---------- */
  S.DRILLS = {
    rot: { goal: 'Rechtzeitig in der nächsten Zone sein', tasks: ['Öffne bei jedem Zonenzug sofort die Map und lege dein nächstes Ziel fest', 'Starte die Rotation, wenn die neue Zone erscheint, nicht erst wenn der Sturm näher kommt', 'Spiele 3 Games und peile immer die Innenseite des Kreises an', 'Schau nach jedem Game im Replay, bei welchem Zonenzug du zu spät warst'] },
    storm: { goal: 'Keinen Schaden mehr im Sturm nehmen', tasks: ['Fülle vor jedem Zonenzug Heilung und Schild auf', 'Merke dir die Sturm-Timer: bei Zonenstart sofort loslaufen', 'Plane den Weg vor dem Loot: erst Ziel, dann Items', 'Spiele 3 Games ohne einen Tick Sturmschaden'] },
    early: { goal: 'Die erste Minute überleben', tasks: ['Lande 3 Games an einem ruhigeren Ort (siehe Landung & Rotation)', 'Hol dir zuerst Waffe und Heilung, bevor du den ersten Fight nimmst', 'Nimm Fights in der ersten Minute nur, wenn dein Mate in der Nähe ist', 'Prüfe im Replay, wie viele Gegner beim Landen in 150 m waren'] },
    alone: { goal: 'Nie allein gegen mehrere kämpfen', tasks: ['Bleib in den ersten 5 Minuten unter 40 m zu deinem Mate', 'Sag vor jeder Rotation an, wohin ihr lauft', 'Warte vor dem Fight kurz auf deinen Mate und lass ihn mitschießen', 'Spiele 3 Games, in denen ihr beim ersten Fight beide dabei seid'] },
    team: { goal: 'Näher an deinem Mate bleiben', tasks: ['Bleib in den ersten 5 Minuten unter 40 m zu deinem Mate', 'Rotiert gemeinsam und sagt den Weg an', 'Benutze Pings für Gegner, Loot und Ziel', 'Prüfe im Replay die Stelle, an der ihr euch getrennt habt'] },
    spread: { goal: 'Das Team zusammenhalten', tasks: ['Rotiert gemeinsam und sagt den Weg an', 'Bleibt im Midgame unter 70 m Abstand', 'Teilt Heilung und Mats, bevor ihr trennt', 'Spielt 3 Games mit der festen Regel: beide in der gleichen Zone'] },
    aftermate: { goal: 'Nach einem Verlust nicht sofort in den nächsten Fight', tasks: ['Resette nach jedem Down: heilen, Mats prüfen, Deckung suchen', 'Gib bei Unterzahl Position auf statt zu pushen', 'Sammle den Loot deines Mates ein, bevor du weiterläufst', 'Prüfe im Replay, was direkt nach dem Verlust passierte'] },
    death: { goal: 'Bessere Entscheidungen vor Fights', tasks: ['Prüfe vor jedem Fight Zone, Heilung und Deckung', 'Nimm nur Fights, in denen du Höhe oder Deckung hast', 'Reviewe nach jedem Tod eine Minute: Was war die Entscheidung?', 'Spiele 3 Games mit der Regel: lieber resetten als pushen'] },
    edge: { goal: 'Besser in der Zone stehen', tasks: ['Stell dich in den späten Zonen auf die Innenseite des Kreises', 'Bleib nicht am Rand stehen, wenn der Kreis sich schließt', 'Lege vor Zone 6 deine Endposition fest', 'Prüfe im Replay, wie weit du am Zonenrand warst'] },
    height: { goal: 'Den hohen Layer halten', tasks: ['Nimm vor Fights zuerst Höhe: Rampe oder Gelände', 'Sammle ab Zone 5 genug Mats für Höhe (mind. 300)', 'Halte den hohen Layer, auch wenn ein Gegner pusht', 'Prüfe im Replay, wann die Gegner höher standen'] },
    lowground: { goal: 'Nie tiefer als die Gegner kämpfen', tasks: ['Nimm vor Fights zuerst Höhe: Rampe oder Gelände', 'Lauf nicht frontal gegen höhere Gegner an', 'Wechsle die Position, statt unten zu bleiben', 'Prüfe im Replay, wo die Gegner höher standen als du'] },
    outnum: { goal: 'Keine Fights in Unterzahl', tasks: ['Zähle vor dem Fight die Gegner und pinge sie', 'Geh bei Unterzahl raus, statt zu pushen', 'Warte auf deinen Mate, bevor du anfängst', 'Prüfe im Replay, wie viele Gegner in der Nähe waren'] },
    range: { goal: 'Nicht auf Distanz erwischt werden', tasks: ['Laufe von Deckung zu Deckung, nicht über offenes Gelände', 'Baue beim Kreuzen eine Wand', 'Weiche Snipern aus, statt zurück zu schießen', 'Prüfe im Replay, wo du offen gerannt bist'] },
    lowhp: { goal: 'Mit vollen Werten in jeden Zonenzug', tasks: ['Fülle vor jedem Zonenzug auf 100 HP und 100 Schild', 'Behalte immer mindestens 2 Heilitems', 'Heile nach jedem Fight, bevor du weiterläufst', 'Zähle im Replay, bei welchen Zonen du zu wenig HP hattest'] },
    unheal: { goal: 'Heilung nutzen, bevor du stirbst', tasks: ['Heile bei unter 70 HP sofort, bevor du etwas anderes machst', 'Lege Heilung auf feste Hotkeys', 'Heile nach jedem Fight, nicht erst vor dem nächsten', 'Prüfe im Replay, wann du Heilung übrig hattest'] }
  };

  S.PRESETS = [
    { id: 'aim', name: 'Aim & Tracking', blurb: 'Treffsicherheit und Crosshair-Kontrolle, 10 Minuten am Tag', tasks: ['Mache vor jeder Session 5 Minuten Aim-Aufwärmen (Flicks und Tracking)', 'Spiele 1 Game nur mit bewusstem Crosshair auf Kopfhöhe', 'Ändere diese Woche deine Sensitivity nicht', 'Reviewe 3 verlorene Fights: Warum hast du nicht getroffen?', 'Spiele 3 Games und schau, wie viele Schüsse du auf Distanz wirklich triffst'] },
    { id: 'rotation', name: 'Rotation', blurb: 'Früh und sicher durch jede Zone', tasks: ['Öffne bei jedem Zonenzug sofort die Map', 'Spiele 5 Games und peile immer die Innenseite des Kreises an', 'Fülle vor jedem Zonenzug Heilung und Schild auf', 'Reviewe die Rotation in Zone 5 bis 8 im Replay', 'Spiele 3 Games ohne Sturmschaden'] },
    { id: 'endgame', name: 'Endgame', blurb: 'Bessere Positionen in den letzten Zonen', tasks: ['Sammle vor Zone 5 mindestens 300 Mats', 'Nimm ab Zone 6 früh Höhe', 'Kämpfe im Endgame nur, wenn dein Mate nah ist', 'Spiele 3 Runden mit Fokus auf die Endposition', 'Reviewe jedes Endgame: Wer hatte die Höhe?'] },
    { id: 'team', name: 'Team-Play', blurb: 'Zusammen spielen statt allein verlieren', tasks: ['Bleib in den ersten 5 Minuten unter 40 m zu deinem Mate', 'Sagt vor jeder Rotation an, wohin ihr lauft', 'Benutze Pings für Gegner, Loot und Ziel', 'Teilt Heilung und Mats gleichmäßig', 'Reviewe, wann ihr euch getrennt habt'] },
    { id: 'boxfight', name: 'Boxfights & Edits', blurb: 'Nahkampf, Edits und schnelle Entscheidungen', tasks: ['Mache täglich 10 Minuten Edit-Aufwärmen', 'Spiele 5 Boxfights gegen Freunde oder in einer Übungsumgebung', 'Übe Reset-Edits: raus aus der Box, neue Wand, wieder rein', 'Benutze im Fight bewusst eine Wand pro Schuss-Wechsel', 'Reviewe 3 Nahkämpfe: Wer hat zuerst gebaut?'] }
  ];

  S.weekKey = function (now) { var d = new Date(now || Date.now()); var t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); var day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); var y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return t.getUTCFullYear() + '-W' + Math.ceil(((t - y0) / DAY + 1) / 7); };

  /** Auto-Plan aus den häufigsten Fehlern (max. 3). Ohne ausreichend Daten: null. */
  S.autoPlan = function (games, now) {
    var G = S.period(games, 30, now); if (G.length < 3) G = S.sorted(games);
    if (G.length < 3) return null;
    var W = S.weaknesses(G).filter(function (w) { return S.DRILLS[w.kind] && w.pct >= 20; }).slice(0, 3);
    if (!W.length) return null;
    return {
      type: 'auto', name: 'Dein Wochenplan', started: now || Date.now(), week: S.weekKey(now),
      items: W.map(function (w) {
        var D = S.DRILLS[w.kind];
        return { id: w.kind, title: w.label, goal: D.goal + ': von ' + w.pct + ' % auf unter ' + Math.max(5, Math.round(w.pct * 0.6)) + ' % der Games', kind: w.kind, base: w.pct, target: Math.max(5, Math.round(w.pct * 0.6)), tasks: D.tasks.slice(0, 3).map(function (t) { return { t: t, done: false }; }) };
      })
    };
  };
  S.presetPlan = function (id, now) {
    var P = S.PRESETS.filter(function (p) { return p.id === id; })[0]; if (!P) return null;
    return { type: 'preset', name: P.name, started: now || Date.now(), week: S.weekKey(now), items: [{ id: P.id, title: P.name, goal: P.blurb, tasks: P.tasks.map(function (t) { return { t: t, done: false }; }) }] };
  };
  /** Fortschritt: erledigte Aufgaben + Fehlerquote seit Planstart (ab 3 neuen Games) */
  S.planProgress = function (plan, games) {
    var total = 0, done = 0;
    plan.items.forEach(function (it) { it.tasks.forEach(function (t) { total++; if (t.done) done++; }); });
    var G = S.sorted(games).filter(function (g) { return (g.mtime || 0) >= plan.started; });
    var items = plan.items.map(function (it) {
      if (!it.kind) return { id: it.id, now: null };
      if (G.length < 3) return { id: it.id, now: null, need: 3 - G.length };
      var w = S.weaknesses(G).filter(function (x) { return x.kind === it.kind; })[0], pct = w ? w.pct : 0;
      return { id: it.id, now: pct, n: G.length, good: pct < it.base, reached: pct <= it.target };
    });
    return { total: total, done: done, pct: total ? Math.round(100 * done / total) : 0, items: items, newGames: G.length };
  };

  /** Letzte Session = Games mit höchstens `gapMin` Minuten Abstand (Standard 90). Liefert Zusammenfassung, beste/schlechteste Runde, 2 größte Fehler, Ziel. */
  S.session = function (games, gapMin) {
    var G = S.sorted(games); if (!G.length) return null;
    var gap = (gapMin || 90) * 60000, a = G.length - 1;
    while (a > 0 && ts(G[a]) - ts(G[a - 1]) <= gap) a--;
    var L = G.slice(a), sum = S.summary(L);
    var best = L[0], worst = L[0];
    L.forEach(function (g) { if ((g.tot || 0) > (best.tot || 0)) best = g; if ((g.tot || 0) < (worst.tot || 0)) worst = g; });
    var W = S.weaknesses(L).slice(0, 2), top = W[0] && S.DRILLS[W[0].kind];
    var goal = top ? top.goal + ' (häufigster Fehler: ' + W[0].label + ')' : (sum.n >= 2 ? 'Halte deine Note stabil und versuche, die schwächste Phase anzuheben.' : 'Spiele mehr Games, damit ich Muster erkennen kann.');
    return { games: L, n: L.length, from: ts(L[0]), to: ts(L[L.length - 1]), sum: sum, best: best, worst: worst, mistakes: W, goal: goal,
      curve: sum.ph, same: best === worst };
  };

  /** Vergleich mit der Community: mine = S.summary, ref = {avgScore, avgPlace, kpg, winPct}. */
  S.compare = function (sum, ref) {
    if (!sum || !sum.n || !ref) return [];
    var wp = r1(100 * sum.wins / sum.n);
    return [
      { key: 'score', label: 'Ø Note', mine: sum.score, ref: r1(ref.avgScore), unit: '', scale: 100, lower: false, div: 10 },
      { key: 'place', label: 'Ø Platz', mine: sum.place, ref: r1(ref.avgPlace), unit: '#', scale: 100, lower: true, div: 1 },
      { key: 'kpg', label: 'Elims pro Game', mine: sum.kpg, ref: r1(ref.kpg), unit: '', scale: 10, lower: false, div: 1 },
      { key: 'win', label: 'Siegquote', mine: wp, ref: r1(ref.winPct), unit: '', suffix: ' %', scale: 100, lower: false, div: 1 }
    ].filter(function (x) { return x.mine && x.ref; }).map(function (x) {
      x.better = x.lower ? x.mine < x.ref : x.mine > x.ref; x.diff = r1(Math.abs(x.mine - x.ref) / x.div); return x;
    });
  };

  /** Team: das teilt ein Spieler mit seinem Coach (nur Gesamtwerte, keine Replays). Nur echte Runden. */
  S.teamPayload = function (games) {
    var G = S.sorted((games || []).filter(function (g) { return g && g.real; })); if (!G.length) return null;
    var sum = S.summary(G);
    return { games: sum.n, avgScore: sum.score, wins: sum.wins, kills: sum.kills, avgPlace: sum.place, bestPlace: sum.best,
      weak: S.weaknesses(G).slice(0, 3).map(function (w) { return { kind: w.kind, pct: w.pct }; }),
      trend: G.slice(-12).map(function (g) { return Math.round(g.tot || 0); }) };
  };

  /** Team-Auswertung fuer den Coach: Durchschnitt, Staerkster/Schwaechster, gemeinsame Schwaeche. members = [{name, stats}] */
  S.teamInsight = function (members) {
    var M = (members || []).filter(function (m) { return m && m.stats && m.stats.games > 0; });
    if (!M.length) return null;
    var av = r1(avg(M.map(function (m) { return m.stats.avgScore; })));
    var byScore = M.slice().sort(function (a, b) { return b.stats.avgScore - a.stats.avgScore; });
    var cnt = {};
    M.forEach(function (m) { (m.stats.weak || []).slice(0, 2).forEach(function (w) { if (S.LABEL[w.kind]) cnt[w.kind] = (cnt[w.kind] || 0) + 1; }); });
    var kinds = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; });
    var shared = kinds.length && cnt[kinds[0]] >= 2 ? { kind: kinds[0], label: S.LABEL[kinds[0]], count: cnt[kinds[0]], total: M.length } : null;
    function slope(t) { return t && t.length >= 4 ? r1(avg(t.slice(-3)) - avg(t.slice(0, 3))) : 0; }
    return { n: M.length, avg: av, best: byScore[0], worst: byScore.length > 1 ? byScore[byScore.length - 1] : null, shared: shared,
      rising: M.map(function (m) { return { m: m, d: slope(m.stats.trend) }; }).sort(function (a, b) { return b.d - a.d; })[0] };
  };

  /* ---------- Season-Pass: Aufgaben, XP, Level (kalendermonatlich, Berlin-Zeit). Belohnungs-Tage holt der Server ab. ---------- */
  var BERLIN = null;
  function berlinParts(t) {
    try {
      BERLIN = BERLIN || new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' });
      var p = {}; BERLIN.formatToParts(new Date(t)).forEach(function (x) { p[x.type] = x.value; });
      return { y: +p.year, m: +p.month, d: +p.day };
    } catch (e) { var d = new Date(t); return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }; }
  }
  S.seasonId = function (t) { var b = berlinParts(t == null ? Date.now() : t); return b.y + '-' + (b.m < 10 ? '0' : '') + b.m; };
  S.seasonDaysLeft = function (t) { var b = berlinParts(t == null ? Date.now() : t); return new Date(Date.UTC(b.y, b.m, 0)).getUTCDate() - b.d + 1; };
  S.LEVEL_XP = 100; S.MAX_LEVEL = 10; S.PASS_BOOST = 1.25;
  S.PASS = [ // Level -> Belohnung. days = Bonustage (Server), theme/title = Kosmetik (bleibt dauerhaft)
    { lvl: 1, free: { type: 'title', id: 'Rookie' } },
    { lvl: 2, free: { type: 'theme', id: 'neon', label: 'Neon Pink' }, prem: { type: 'theme', id: 'sunset', label: 'Sunset' } },
    { lvl: 3, free: { type: 'days', days: 1 } },
    { lvl: 4, free: { type: 'title', id: 'Grinder' }, prem: { type: 'title', id: 'Season Elite' } },
    { lvl: 5, free: { type: 'theme', id: 'cyan', label: 'Cyan' } },
    { lvl: 6, free: { type: 'days', days: 1 }, prem: { type: 'theme', id: 'ice', label: 'Ice' } },
    { lvl: 7, free: { type: 'title', id: 'Veteran' } },
    { lvl: 8, free: { type: 'theme', id: 'toxic', label: 'Toxic' }, prem: { type: 'title', id: 'Legende' } },
    { lvl: 9, free: { type: 'title', id: 'Elite' } },
    { lvl: 10, free: { type: 'days', days: 2 }, prem: { type: 'theme', id: 'prism', label: 'Prism' } }
  ];
  S.SEASON_TASKS = [
    { id: 'analyze', title: 'Replays analysieren', unit: 'Replays', tiers: [[10, 60], [25, 100], [50, 140]] },
    { id: 'wins', title: 'Siege holen', unit: 'Siege', tiers: [[1, 60], [3, 100], [6, 140]] },
    { id: 'top10', title: 'Top-10-Platzierungen', unit: 'Top 10', tiers: [[5, 40], [15, 80], [30, 120]] },
    { id: 'elims', title: 'Elims sammeln', unit: 'Elims', tiers: [[20, 40], [60, 80], [120, 120]] },
    { id: 'score', title: 'Ø Note der letzten 10 Games', unit: 'Ø Note', tiers: [[55, 50], [65, 80], [75, 120]] },
    { id: 'streak', title: 'Tage in Folge gespielt', unit: 'Tage', tiers: [[2, 40], [4, 70], [7, 110]] },
    { id: 'clean', title: 'Games ohne erkannten Fehler', unit: 'Games', tiers: [[3, 50], [8, 90], [15, 130]] },
    { id: 'team', title: 'Einem Team beitreten', unit: '', tiers: [[1, 50]] }
  ];
  /** Fortschritt in der aktuellen Season. opts: { now, premium, teamIn } */
  /* ---------- Daily Spin: einmal pro Berliner Tag, Bonus-XP fuer den Season-Pass ---------- */
  S.SPIN_CAP = 1500; // Bonus-XP je Season hoechstens (15 Level)
  S.SPIN_PRIZES = [
    { id: 'xp20', xp: 20, w: 34, label: '+20 XP', tier: 'c' }, { id: 'xp40', xp: 40, w: 28, label: '+40 XP', tier: 'c' },
    { id: 'xp60', xp: 60, w: 18, label: '+60 XP', tier: 'r' }, { id: 'xp100', xp: 100, w: 12, label: '+100 XP', tier: 'r' },
    { id: 'xp200', xp: 200, w: 6, label: '+200 XP', tier: 'e' }, { id: 'jack', xp: 400, w: 2, label: 'JACKPOT +400 XP', tier: 'j' }
  ];
  S.SPIN_MISSIONS = [
    'Lande heute an einem Ort, den du sonst meidest, und vergleiche danach die Zahlen.', 'Spiele eine Runde nur mit Fokus auf frühe Rotation: vor dem ersten Zonenschluss in der Mitte sein.',
    'Analysiere heute ein Replay und finde den einen Fehler, der dich am meisten Platz gekostet hat.', 'Übe 10 Minuten Bauen und Editieren im Kreativmodus vor dem ersten Match.',
    'Spiele heute defensiv: keinen Kampf nehmen, in dem du nicht höher stehst.', 'Schau dir dein letztes Top-10-Replay an und notiere, was die Gegner in Zone 4 gemacht haben.',
    'Setz dir heute ein Ziel: 3 Eliminierungen, bevor du dich zurückziehst.', 'Fang jede Runde mit einem festen Loot-Plan an: Waffen, Heilung, dann Mobilität.'
  ];
  S.dayKey = function (now) { var b = berlinParts(now == null ? Date.now() : now); return b.y * 10000 + b.m * 100 + b.d; };
  S.spinState = function (raw, now) {
    var st = raw && typeof raw === 'object' ? raw : {}, today = S.dayKey(now), sid = S.seasonId(now == null ? Date.now() : now);
    var bonus = st.season === sid ? (+st.bonus || 0) : 0, last = +st.last || 0;
    var y = new Date(now == null ? Date.now() : now); y.setUTCDate(y.getUTCDate() - 1);
    var streak = last === today ? (+st.streak || 1) : last === S.dayKey(y.getTime()) ? (+st.streak || 0) : 0;
    return { last: last, streak: streak, bonus: bonus, season: sid, can: last !== today, today: today, total: +st.total || 0, spins: +st.spins || 0, prize: last === today ? st.prize || null : null, mission: last === today ? st.mission || null : null, rare: last === today ? st.rare || null : null };
  };
  /* ---------- Erinnerung: heute noch nicht gedreht ---------- */
  S.NOTIFY_DEFAULT = { spin: true, upd: true, hour: 18 };
  S.notifyPrefs = function (raw) { var p = raw && typeof raw === 'object' ? raw : {}, h = Math.round(+p.hour); return { spin: p.spin !== false, upd: p.upd !== false, hour: h >= 0 && h <= 23 ? h : S.NOTIFY_DEFAULT.hour }; };
  /** null = keine Erinnerung, sonst { day, streak } (day als cft_spinrem speichern, damit es nur einmal am Tag kommt) */
  S.spinRemind = function (rawSpin, rawPrefs, now, lastDay) {
    var t = now == null ? Date.now() : now, p = S.notifyPrefs(rawPrefs), sp = S.spinState(rawSpin, t);
    if (!p.spin || !sp.can || new Date(t).getHours() < p.hour || +lastDay === sp.today) return null;
    return { day: sp.today, streak: sp.streak };
  };
  S.spinPick = function (rnd) { // rnd in [0,1)
    var sum = S.SPIN_PRIZES.reduce(function (a, p) { return a + p.w; }, 0), x = rnd * sum;
    for (var i = 0; i < S.SPIN_PRIZES.length; i++) { x -= S.SPIN_PRIZES[i].w; if (x < 0) return S.SPIN_PRIZES[i]; }
    return S.SPIN_PRIZES[0];
  };
  // Dreht (falls heute noch nicht gedreht) und liefert den neuen Zustand zum Speichern
  S.spinDo = function (raw, now, rnd1, rnd2) {
    var cur = S.spinState(raw, now); if (!cur.can) return { ok: false, state: cur };
    var streak = cur.streak + 1, pr = S.spinPick(rnd1), sb = Math.min(7, streak) * 5, gain = pr.xp + sb;
    var bonus = Math.min(S.SPIN_CAP, cur.bonus + gain), mi = Math.floor(rnd2 * S.SPIN_MISSIONS.length) % S.SPIN_MISSIONS.length;
    return { ok: true, gain: gain, streakBonus: sb, prize: pr, state: { last: cur.today, streak: streak, bonus: bonus, season: cur.season, total: cur.total + gain, spins: cur.spins + 1, prize: { id: pr.id, label: pr.label, xp: pr.xp, tier: pr.tier, gain: gain, sb: sb }, mission: S.SPIN_MISSIONS[mi] } };
  };

  S.season = function (games, opts) {
    opts = opts || {}; var now = opts.now == null ? Date.now() : opts.now, id = S.seasonId(now);
    var G = S.sorted((games || []).filter(function (g) { return g && g.real && g.m && S.seasonId(ts(g)) === id; }));
    var days = {}; G.forEach(function (g) { var b = berlinParts(ts(g)); days[b.y * 10000 + b.m * 100 + b.d] = Date.UTC(b.y, b.m - 1, b.d); });
    var keys = Object.keys(days).map(function (k) { return days[k]; }).sort(function (a, b) { return a - b; }), best = 0, run = 0;
    keys.forEach(function (d, i) { run = i && d - keys[i - 1] === DAY ? run + 1 : 1; if (run > best) best = run; });
    var last10 = G.slice(-10), V = {
      analyze: G.length, wins: G.filter(function (g) { return pl(g) === 1; }).length, top10: G.filter(function (g) { return pl(g) > 0 && pl(g) <= 10; }).length,
      elims: G.reduce(function (s, g) { return s + ((g.m && g.m.k) || 0); }, 0), score: last10.length >= 5 ? r1(avg(last10.map(function (g) { return g.tot || 0; }))) : 0,
      streak: best, clean: G.filter(function (g) { var m = g.mis || (g.m && g.m.mis); return Array.isArray(m) && m.length === 0; }).length, team: opts.teamIn ? 1 : 0
    };
    var base = Math.max(0, Math.min(S.SPIN_CAP, Math.round(opts.bonus || 0))), tasks = S.SEASON_TASKS.map(function (t) {
      var v = V[t.id] || 0, xp = 0, next = null;
      var tiers = t.tiers.map(function (x) { var done = v >= x[0]; if (done) xp += x[1]; else if (!next) next = x; return { need: x[0], xp: x[1], done: done }; });
      base += xp; return { id: t.id, title: t.title, unit: t.unit, value: v, tiers: tiers, xp: xp, next: next ? { need: next[0], xp: next[1] } : null };
    });
    var xp = Math.round(base * (opts.premium ? S.PASS_BOOST : 1)), cap = S.MAX_LEVEL * S.LEVEL_XP;
    var level = Math.min(S.MAX_LEVEL, Math.floor(xp / S.LEVEL_XP));
    return { id: id, daysLeft: S.seasonDaysLeft(now), games: G.length, tasks: tasks, base: base, xp: xp, level: level, premium: !!opts.premium,
      into: level >= S.MAX_LEVEL ? S.LEVEL_XP : xp - level * S.LEVEL_XP, pct: Math.min(100, Math.round(100 * xp / cap)), max: level >= S.MAX_LEVEL };
  };
  /** Titel, die der Server vergibt (Entitlements), z. B. Clip des Monats */
  S.ENT_TITLES = { 'title:clip': '🎬 Clip des Monats', 'title:spin': '🍀 Glückspilz' };
  S.entTitles = function (ents) { return (ents || []).map(function (e) { return S.ENT_TITLES[e]; }).filter(Boolean); };
  /** Farbschemas, die der Server vergibt (seltener Daily-Spin-Gewinn) */
  S.ENT_THEMES = { 'theme:spin': 'glueck' };
  S.entThemes = function (ents) { return (ents || []).map(function (e) { return S.ENT_THEMES[e]; }).filter(Boolean); };
  /** seltene Daily-Spin-Gewinne (würfelt der Server, Gewichte je 100 Drehs wie in license-server/src/season.js) */
  S.SPIN_RARE = [{ id: 'day', w: 2, label: '+1 Bonustag', ent: '' }, { id: 'theme', w: 3, label: 'Farbschema Glückspilz', ent: 'theme:spin' }, { id: 'title', w: 4, label: 'Titel 🍀 Glückspilz', ent: 'title:spin' }];
  S.spinRareInfo = function (id) { return { day: 'Deine Lizenz läuft einen Tag länger.', theme: 'Einstellungen → Farbschema → Glückspilz', title: 'Season-Pass → Dein Titel → 🍀 Glückspilz' }[id] || ''; };
  /** Kosmetik, die zu Level/Premium freigeschaltet ist: { themes: [...], titles: [...] } */
  S.passCosmetics = function (level, premium) {
    var out = { themes: [], titles: [] };
    S.PASS.forEach(function (r) {
      if (r.lvl > level) return;
      [r.free, premium ? r.prem : null].forEach(function (x) { if (!x) return; if (x.type === 'theme') out.themes.push(x.id); if (x.type === 'title') out.titles.push(x.id); });
    });
    return out;
  };

  /* ---------- Replay-Bibliothek: Suche, Filter, Sortierung, Favoriten ---------- */
  /** stabiler Schlüssel je Replay (für Favoriten), auch nach Neustart gleich */
  S.libKey = function (g) { return String(g.path || g.fname || ((g.mtime || 0) + '|' + ((g.m && g.m.n) || ''))); };
  /** Dateiname des Replays (Schlüssel für den Replay-Tresor) */
  S.fileName = function (g) { return String((g && (g.path || g.fname)) || '').replace(/^.*[\\/]/, ''); };
  var gMode = function (g) { var md = g.real && g.real.meta && g.real.meta.mode; return md || ''; };
  /** alle vorkommenden Modi, häufigste zuerst */
  S.libModes = function (games) {
    var c = {}; S.sorted(games).forEach(function (g) { var md = gMode(g); if (md) c[md] = (c[md] || 0) + 1; });
    return Object.keys(c).sort(function (a, b) { return c[b] - c[a] || a.localeCompare(b); });
  };
  S.LIB_SORTS = [['new', 'Neueste'], ['old', 'Älteste'], ['score', 'Beste Note'], ['place', 'Beste Platzierung'], ['kills', 'Meiste Elims']];
  S.LIB_RES = [['all', 'Alle'], ['win', 'Siege'], ['top10', 'Top 10'], ['rest', 'Ohne Top 10']];
  /** Filtern + sortieren. o: { q, mode ('' = alle), res, days, favs: {key:1}, favOnly, vault: {datei: notiz}, vaultOnly, sort }. `now` nur für Tests. */
  S.library = function (games, o, now) {
    o = o || {};
    var q = String(o.q || '').trim().toLowerCase(), favs = o.favs || {}, vault = o.vault || {}, from = o.days ? (now || Date.now()) - o.days * DAY : 0;
    var L = S.sorted(games).filter(function (g) {
      if (from && ts(g) < from) return false;
      if (o.mode && gMode(g) !== o.mode) return false;
      var p = pl(g);
      if (o.res === 'win' && p !== 1) return false;
      if (o.res === 'top10' && !(p > 0 && p <= 10)) return false;
      if (o.res === 'rest' && p > 0 && p <= 10) return false;
      if (o.favOnly && !favs[S.libKey(g)]) return false;
      var vn = vault[S.fileName(g)];
      if (o.vaultOnly && vn == null) return false;
      if (q) {
        var me = (g.real && g.real.meta) || {};
        var hay = [g.m.n, g.fname, gMode(g), me.landPoi, me.landName, g.m.g, p ? '#' + p : '', typeof vn === 'string' ? vn : ''].join(' ').toLowerCase();
        if (q.split(/\s+/).some(function (w) { return hay.indexOf(w) < 0; })) return false;
      }
      return true;
    });
    var plc = function (g) { return pl(g) || 999; }, kills = function (g) { return (g.m && g.m.k) || 0; };
    var by = {
      new: function (a, b) { return ts(b) - ts(a); }, old: function (a, b) { return ts(a) - ts(b); },
      score: function (a, b) { return (b.tot || 0) - (a.tot || 0) || ts(b) - ts(a); },
      place: function (a, b) { return plc(a) - plc(b) || ts(b) - ts(a); },
      kills: function (a, b) { return kills(b) - kills(a) || ts(b) - ts(a); }
    }[o.sort] || function (a, b) { return ts(b) - ts(a); };
    L.sort(by);
    var P = L.filter(function (g) { return pl(g) > 0; });
    return { list: L, n: L.length, wins: L.filter(function (g) { return pl(g) === 1; }).length,
      avg: L.length ? r1(avg(L.map(function (g) { return g.tot || 0; }))) : 0, place: P.length ? r1(avg(P.map(pl))) : 0,
      kills: L.reduce(function (s, g) { return s + kills(g); }, 0) };
  };

  /** Replay-Tresor: die besten Runden (Note) und Siege, die noch nicht gesichert sind. vault: {datei: notiz} */
  S.vaultSuggest = function (games, vault, n) {
    vault = vault || {};
    return S.sorted(games).filter(function (g) { return g.path && S.fileName(g) && vault[S.fileName(g)] == null && (pl(g) === 1 || (g.tot || 0) >= 70); })
      .sort(function (a, b) { return (pl(b) === 1) - (pl(a) === 1) || (b.tot || 0) - (a.tot || 0) || ts(b) - ts(a); }).slice(0, n || 3);
  };

  /* ---------- Coach-Notizen: Marker mit Kommentar je Replay ---------- */
  S.NOTE_MAX = 280;
  var mmss = function (t) { var m = Math.floor(t / 60), x = Math.floor(t % 60); return (m < 10 ? '0' : '') + m + ':' + (x < 10 ? '0' : '') + x; };
  S.mmss = mmss;
  /** alte Marker (nur Sekunden) und neue ({t, txt}) einheitlich, nach Zeit sortiert */
  S.marksNorm = function (list) {
    return (Array.isArray(list) ? list : []).map(function (x) { return typeof x === 'number' ? { t: x, txt: '' } : x && typeof x === 'object' && isFinite(+x.t) ? { t: Math.max(0, Math.round(+x.t)), txt: String(x.txt || '').slice(0, S.NOTE_MAX) } : null; })
      .filter(Boolean).sort(function (a, b) { return a.t - b.t; });
  };
  /** Notiz setzen: in 2 s Nähe eines bestehenden Markers wird dessen Text ersetzt */
  S.marksSet = function (list, t, txt) {
    var L = S.marksNorm(list), tt = Math.max(0, Math.round(+t || 0)), x = String(txt || '').replace(/\s+/g, ' ').trim().slice(0, S.NOTE_MAX);
    var hit = L.filter(function (m) { return Math.abs(m.t - tt) < 2; })[0];
    if (hit) hit.txt = x; else L.push({ t: tt, txt: x });
    return S.marksNorm(L);
  };
  /** Notizen als Text (zum Teilen mit Coach oder Team) */
  S.marksText = function (list, title) {
    var L = S.marksNorm(list); if (!L.length) return '';
    return (title ? title + '\n' : '') + L.map(function (m) { return mmss(m.t) + '  ' + (m.txt || '(Marker)'); }).join('\n');
  };

  /* ---------- Duo-Synergie: du und deine Mates im Vergleich ---------- */
  var dd = function (a, b) { return Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1])); };
  var aliveAt = function (p, t) { return p.dead == null || t < p.dead; };
  /** erste Zeit im Fenster [a, b], zu der p im Kreis N steht (3-s-Schritte), sonst null */
  var enterAt = function (p, N, a, b) {
    for (var t = a; t <= b; t += 3) { if (!aliveAt(p, t)) return null; var q = CFT.posAt(p, t); if (q && dd(q, [N.x, N.y]) <= N.r) return t; }
    return null;
  };
  /** Eine Runde: je Mate wer zuerst stirbt, wer früher in die nächste Zone rotiert, Abstand */
  S.duoGame = function (R) {
    if (!R || !R.players || !(R.tn >= 2) || !CFT.posAt) return [];
    var me = R.players[0], Z = R.zones || [], out = [];
    for (var i = 1; i < R.tn; i++) {
      var p = R.players[i]; if (!p || !p.pts || !p.pts.length) continue;
      var first = me.dead == null && p.dead == null ? '' : p.dead == null ? 'me' : me.dead == null ? 'mate' : Math.abs(me.dead - p.dead) < 1 ? '' : me.dead < p.dead ? 'me' : 'mate';
      var rot = { me: 0, mate: 0, tie: 0 };
      Z.forEach(function (z) {
        var a = Math.max(0, z.s - 90), b = z.f; if (!aliveAt(me, a) || !aliveAt(p, a)) return;
        var em = enterAt(me, z.N, a, b), ep = enterAt(p, z.N, a, b);
        if (em == null && ep == null) return;
        if (ep == null || (em != null && ep - em > 3)) rot.me++; else if (em == null || em - ep > 3) rot.mate++; else rot.tie++;
      });
      var end = Math.min(R.dur || 0, me.dead == null ? 1e9 : me.dead, p.dead == null ? 1e9 : p.dead), n = 0, sum = 0, near = 0;
      var t0 = Math.max(me.pts[0] ? me.pts[0][0] : 0, p.pts[0][0]) + 60;
      for (var t = t0; t < end; t += 10) { var a1 = CFT.posAt(me, t), b1 = CFT.posAt(p, t); if (!a1 || !b1) continue; var d = dd(a1, b1); n++; sum += d; if (d <= 6000) near++; }
      out.push({ name: String(p.name || 'Mate ' + i), bot: !!p.bot, first: first, rot: rot, dist: n ? sum / n / 100 : null, near: n ? near / n : null });
    }
    return out;
  };
  /** über alle Runden je Mate (Name) zusammengefasst, meiste gemeinsame Runden zuerst */
  S.duo = function (games) {
    var M = {};
    S.sorted(games).forEach(function (g) {
      if (!g.real) return;
      S.duoGame(g.real).forEach(function (x) {
        if (x.bot) return;
        var k = x.name.toLowerCase(), m = M[k] || (M[k] = { name: x.name, games: 0, meFirst: 0, mateFirst: 0, rotMe: 0, rotMate: 0, rotTie: 0, dist: [], near: [], places: [], wins: 0, last: 0 });
        m.games++; if (x.first === 'me') m.meFirst++; if (x.first === 'mate') m.mateFirst++;
        m.rotMe += x.rot.me; m.rotMate += x.rot.mate; m.rotTie += x.rot.tie;
        if (x.dist != null) { m.dist.push(x.dist); m.near.push(x.near); }
        if (pl(g)) m.places.push(pl(g)); if (pl(g) === 1) m.wins++; m.last = Math.max(m.last, ts(g));
      });
    });
    return Object.keys(M).map(function (k) {
      var m = M[k];
      return { name: m.name, games: m.games, meFirst: m.meFirst, mateFirst: m.mateFirst, rotMe: m.rotMe, rotMate: m.rotMate, rotTie: m.rotTie,
        dist: m.dist.length ? Math.round(avg(m.dist)) : null, near: m.near.length ? Math.round(100 * avg(m.near)) : null,
        place: m.places.length ? r1(avg(m.places)) : 0, wins: m.wins, last: m.last };
    }).sort(function (a, b) { return b.games - a.games || b.last - a.last; });
  };
  /** kurze Tipps aus einem Duo-Eintrag */
  S.duoTips = function (d) {
    var T = [], dec = d.meFirst + d.mateFirst, rt = d.rotMe + d.rotMate;
    if (d.games < 2) return ['Spiel noch ein paar Runden mit ' + d.name + ', dann werden die Werte aussagekräftig.'];
    if (dec >= 2 && d.meFirst >= 2 * d.mateFirst && d.meFirst >= 2) T.push('Du stirbst in ' + d.meFirst + ' von ' + dec + ' Runden zuerst. Nimm Kämpfe erst, wenn ' + d.name + ' in Reichweite ist, und spiel die erste Zone vorsichtiger.');
    else if (dec >= 2 && d.mateFirst >= 2 * d.meFirst && d.mateFirst >= 2) T.push(d.name + ' stirbt in ' + d.mateFirst + ' von ' + dec + ' Runden zuerst. Bleib näher dran und gib Deckung, bevor ' + d.name + ' pusht.');
    if (rt >= 3 && d.rotMate >= 2 * d.rotMe && d.rotMate >= 2) T.push(d.name + ' ist bei ' + d.rotMate + ' von ' + rt + ' Zonen früher in der nächsten Zone. Starte deine Rotation zusammen mit ' + d.name + '.');
    else if (rt >= 3 && d.rotMe >= 2 * d.rotMate && d.rotMe >= 2) T.push('Du bist bei ' + d.rotMe + ' von ' + rt + ' Zonen früher drin als ' + d.name + '. Sag die Rotation laut an, damit ihr gemeinsam lauft.');
    if (d.near != null && d.near < 50) T.push('Ihr seid nur ' + d.near + ' % der Zeit nah beieinander (unter 60 m). Getrennte Duos verlieren die meisten 2-gegen-1.');
    if (!T.length) T.push('Ihr spielt ausgeglichen zusammen. Weiter so!');
    return T;
  };

  /* ---------- Gegner-Scouting: wie spielen die Gegner in einer Zone? ---------- */
  /** Zeitfenster der Zone n (wie im Viewer: Zone n läuft ab dem Zonenzug zu ihr) */
  S.zoneWindow = function (R, n) {
    var Z = (R && R.zones) || [];
    if (n < 2 || !Z[n - 2]) return null;
    return { s: Z[n - 2].s, e: Z[n - 1] ? Z[n - 1].s : R.dur };
  };
  S.scoutZones = function (R) { var Z = (R && R.zones) || [], o = []; for (var i = 0; i < Z.length; i++) o.push(i + 2); return o; };
  S.scout = function (R, n) {
    var W = S.zoneWindow(R, n); if (!W || !R.players || !CFT.zoneState) return null;
    var tn = R.tn || 1, me = R.players[0], s0 = W.s, e0 = W.e;
    var inW = function (p) { return p.pts.filter(function (a) { return a[0] >= s0 && a[0] <= e0 && (p.dead == null || a[0] <= p.dead); }); };
    var mz = me && aliveAt(me, s0) ? avg(inW(me).map(function (a) { return +a[3] || 0; })) : null;
    var opp = R.players.filter(function (p, i) { return i >= tn && p.pts && p.pts.length && p.pts[0][0] <= s0 && aliveAt(p, s0); });
    var out = { zone: n, s: s0, e: e0, alive: opp.length, teams: 0, died: 0, mid: 0, edge: 0, storm: 0, mobile: 0, camp: 0, high: mz == null ? null : 0, kills: 0, onUs: 0, top: [] };
    var teams = {};
    opp.forEach(function (p) {
      teams[p.team >= 0 ? 't' + p.team : 'p' + p.id] = 1;
      if (p.dead != null && p.dead <= e0) out.died++;
      var A = inW(p); if (A.length < 2) return;
      var rel = A.map(function (a) { var c = CFT.zoneState(R, a[0]).c; return c[2] > 0 ? dd([a[1], a[2]], [c[0], c[1]]) / c[2] : 0; });
      var med = rel.slice().sort(function (x, y) { return x - y; })[rel.length >> 1];
      if (avg(rel.slice(0, Math.ceil(rel.length / 4))) > 1) out.storm++; // zu Beginn der Zone noch draußen
      else if (med < 0.45) out.mid++; else out.edge++;
      var path = 0; for (var i = 1; i < A.length; i++) path += dd([A[i][1], A[i][2]], [A[i - 1][1], A[i - 1][2]]);
      var mpm = path / 100 / Math.max(1, A[A.length - 1][0] - A[0][0]) * 60; // Meter pro Minute
      if (mpm > 150) out.mobile++; else if (mpm < 40) out.camp++;
      if (mz != null && avg(A.map(function (a) { return +a[3] || 0; })) - mz >= 1000) out.high++;
    });
    out.teams = Object.keys(teams).length;
    var K = {};
    (R.ev || []).forEach(function (e) {
      if (e.down || e.t < s0 || e.t > e0 || !(e.k >= tn)) return;
      out.kills++; if (e.v < tn) out.onUs++; K[e.k] = (K[e.k] || 0) + 1;
    });
    out.top = Object.keys(K).map(function (k) { return { name: String((R.players[k] || {}).name || 'Gegner'), kills: K[k] }; }).sort(function (a, b) { return b.kills - a.kills || a.name.localeCompare(b.name); }).slice(0, 3);
    return out;
  };
  /** Zusammenfassung und Tipps als Sätze */
  S.scoutText = function (c) {
    if (!c) return { lines: [], tips: [] };
    if (c.alive < 2) return { lines: ['In Zone ' + c.zone + ' waren kaum noch Gegner unterwegs.'], tips: [] };
    var L = [], T = [], cls = c.mid + c.edge + c.storm;
    L.push('Zu Beginn von Zone ' + c.zone + ' lebten noch ' + c.alive + ' Gegner in ' + c.teams + ' Team' + (c.teams === 1 ? '' : 's') + ', ' + c.died + ' davon sind in dieser Zone ausgeschieden.');
    if (cls) L.push('Position: ' + c.mid + ' hielten die Mitte, ' + c.edge + ' spielten am Zonenrand, ' + c.storm + ' kamen spät aus dem Sturm.');
    if (cls) L.push('Bewegung: ' + c.mobile + ' rotierten viel, ' + c.camp + ' blieben fast an einer Stelle.');
    if (c.high != null && cls) L.push('Höhe: ' + c.high + ' Gegner standen im Schnitt mindestens 10 m höher als du.');
    if (c.kills) L.push('Kills durch Gegner: ' + c.kills + (c.onUs ? ', davon ' + c.onUs + ' gegen dein Team' : '') + '.' + (c.top.length ? ' Am gefährlichsten: ' + c.top.map(function (x) { return x.name + ' (' + x.kills + ')'; }).join(', ') + '.' : ''));
    if (cls && c.mid >= cls / 2) T.push('Die meisten Gegner sitzen in der Mitte. Rotier früh hinein oder spiel den Rand mit Deckung im Rücken, statt quer durch die Mitte zu laufen.');
    if (cls && c.storm >= Math.max(2, cls / 4)) T.push('Viele kommen spät aus dem Sturm. Halte die Kante zum Sturm und nimm die Nachzügler, bevor sie heilen können.');
    if (cls && c.camp >= cls / 2) T.push('Viele Gegner bewegen sich kaum. Sichere dir Höhe und Mats, bevor du sie angreifst, und meide offene Wege an ihren Positionen.');
    if (c.high != null && cls && c.high >= Math.max(2, cls / 3)) T.push('Gegner hatten oft Höhe über dir. Nimm in dieser Zone früher Höhe oder rotier über Gelände mit Deckung.');
    if (c.onUs) T.push('Dein Team wurde in dieser Zone ' + c.onUs + '× eliminiert. Schau dir im Viewer an, aus welcher Richtung die Kills kamen.');
    if (!T.length) T.push('Die Gegner waren gut verteilt. Spiel deine Position ruhig und nimm nur Kämpfe mit Vorteil.');
    return { lines: L, tips: T };
  };

  /* ---------- Wochenziele ---------- */
  /** Montag 00:00 (lokale Zeit) der Woche von `now` */
  S.weekStart = function (now) { var d = new Date(now == null ? Date.now() : now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
  S.GOAL_KINDS = [
    { id: 'games', title: 'Runden analysieren', unit: 'Runden', min: 3, step: 1 },
    { id: 'top10', title: 'Top-10-Platzierungen', unit: 'mal', min: 1, step: 1 },
    { id: 'elims', title: 'Elims', unit: 'Elims', min: 5, step: 1 },
    { id: 'score', title: 'Ø Note', unit: '/ 10', min: 5, step: 0.5, avg: true }
  ];
  var weekVals = function (G) {
    return { games: G.length, top10: G.filter(function (g) { return pl(g) > 0 && pl(g) <= 10; }).length,
      elims: G.reduce(function (s, g) { return s + ((g.m && g.m.k) || 0); }, 0), score: G.length ? r1(avg(G.map(function (g) { return g.tot || 0; })) / 10) : 0 };
  };
  /** Vorschlag: Schnitt der letzten 4 Wochen (+10 %), mindestens der Startwert */
  S.suggestGoals = function (games, now) {
    var ws = S.weekStart(now), G = S.sorted(games), out = {};
    var past = [1, 2, 3, 4].map(function (i) { var a = ws - i * 7 * DAY; return weekVals(G.filter(function (g) { return ts(g) >= a && ts(g) < a + 7 * DAY; })); }).filter(function (v) { return v.games > 0; });
    S.GOAL_KINDS.forEach(function (k) {
      var base = past.length ? avg(past.map(function (v) { return v[k.id]; })) * 1.1 : k.min;
      var v = Math.max(k.min, base); out[k.id] = k.step < 1 ? Math.min(10, Math.ceil(v / k.step) * k.step) : Math.ceil(v);
    });
    return out;
  };
  /** Stand der Woche gegen die Ziele */
  S.weekGoals = function (games, goals, now) {
    var ws = S.weekStart(now), G = S.sorted(games).filter(function (g) { return ts(g) >= ws && ts(g) < ws + 7 * DAY; }), v = weekVals(G);
    goals = goals || S.suggestGoals(games, now);
    var items = S.GOAL_KINDS.map(function (k) {
      var goal = +goals[k.id] || k.min, val = v[k.id], pct = Math.min(100, Math.round(100 * val / goal));
      if (k.avg && v.games < 3) pct = Math.min(pct, 99); // Ø zählt erst ab 3 Runden
      return { id: k.id, title: k.title, unit: k.unit, goal: goal, value: val, pct: pct, done: pct >= 100 };
    });
    var dayLeft = Math.max(0, Math.ceil((ws + 7 * DAY - (now == null ? Date.now() : now)) / DAY));
    return { week: S.weekKey(ws + 3 * DAY), start: ws, games: G, values: v, items: items, done: items.filter(function (i) { return i.done; }).length, daysLeft: dayLeft };
  };

  /* ---------- Wöchentlicher Cup ---------- */
  S.CUP_MIN = 3; S.CUP_BEST = 5;
  /** Cup-Werte der Woche: score = Ø der besten 5 Noten (0–100), gewertet ab 3 Runden */
  S.cupWeek = function (games, now) {
    var ws = S.weekStart(now), G = S.sorted(games).filter(function (g) { return ts(g) >= ws && ts(g) < ws + 7 * DAY; });
    var top = G.map(function (g) { return g.tot || 0; }).sort(function (a, b) { return b - a; }).slice(0, S.CUP_BEST);
    return { games: G.length, score: top.length ? r1(avg(top)) : 0, best: top.length ? Math.round(top[0]) : 0, wins: G.filter(function (g) { return pl(g) === 1; }).length,
      kills: G.reduce(function (s, g) { return s + ((g.m && g.m.k) || 0); }, 0), counted: top.length, ranked: G.length >= S.CUP_MIN };
  };

  /* ---------- Erfolge / Abzeichen ---------- */
  S.BADGES = [
    { id: 'first', icon: '🎬', title: 'Erster Review', desc: 'Dein erstes Replay analysiert', need: 1, of: 'games' },
    { id: 'ten', icon: '📼', title: 'Videothek', desc: '10 Replays analysiert', need: 10, of: 'games' },
    { id: 'fifty', icon: '🗄️', title: 'Archivar', desc: '50 Replays analysiert', need: 50, of: 'games' },
    { id: 'top10', icon: '🏅', title: 'Top 10', desc: 'Erstes Mal unter den letzten 10', need: 1, of: 'top10' },
    { id: 'win', icon: '👑', title: 'Victory Royale', desc: 'Eine Runde gewonnen', need: 1, of: 'wins' },
    { id: 'wins5', icon: '🏆', title: 'Serien-Sieger', desc: '5 Runden gewonnen', need: 5, of: 'wins' },
    { id: 'grade', icon: '⭐', title: 'Note A', desc: 'Eine Runde mit Note A', need: 1, of: 'gradeA' },
    { id: 'clean', icon: '✨', title: 'Fehlerfrei', desc: 'Eine Runde ohne erkannte Fehler', need: 1, of: 'clean' },
    { id: 'elims10', icon: '🎯', title: 'Zehner', desc: '10 Elims in einer Runde', need: 10, of: 'maxElims' },
    { id: 'streak3', icon: '🔥', title: 'Dranbleiben', desc: '3 Tage in Folge gespielt', need: 3, of: 'streak' },
    { id: 'streak7', icon: '⚡', title: 'Eine Woche Grind', desc: '7 Tage in Folge gespielt', need: 7, of: 'streak' },
    { id: 'week', icon: '📅', title: 'Wochenziel', desc: 'Alle Wochenziele einer Woche geschafft', need: 1, of: 'weeks' }
  ];
  /** Abzeichen mit Fortschritt. extra: { weeks: geschaffte Wochen } */
  S.badges = function (games, extra) {
    var G = S.sorted(games), days = {};
    G.forEach(function (g) { var b = berlinParts(ts(g)); days[Date.UTC(b.y, b.m - 1, b.d)] = 1; });
    var keys = Object.keys(days).map(Number).sort(function (a, b) { return a - b; }), best = 0, run = 0;
    keys.forEach(function (d, i) { run = i && d - keys[i - 1] === DAY ? run + 1 : 1; if (run > best) best = run; });
    var V = { games: G.length, top10: G.filter(function (g) { return pl(g) > 0 && pl(g) <= 10; }).length, wins: G.filter(function (g) { return pl(g) === 1; }).length,
      gradeA: G.filter(function (g) { return (g.tot || 0) >= 75; }).length, clean: G.filter(function (g) { var m = g.mis || (g.m && g.m.mis); return Array.isArray(m) && m.length === 0; }).length,
      maxElims: G.reduce(function (s, g) { return Math.max(s, (g.m && g.m.k) || 0); }, 0), streak: best, weeks: (extra && extra.weeks) || 0 };
    var L = S.BADGES.map(function (b) { var v = Math.min(b.need, V[b.of] || 0); return { id: b.id, icon: b.icon, title: b.title, desc: b.desc, value: v, need: b.need, done: v >= b.need, pct: Math.round(100 * v / b.need) }; });
    return { list: L, done: L.filter(function (b) { return b.done; }).length, total: L.length };
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = CFT;
})(typeof window !== 'undefined' ? window : globalThis);
