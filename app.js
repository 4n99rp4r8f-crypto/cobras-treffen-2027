(function () {
  "use strict";

  var C = window.CONFIG || {};
  var DEMO = !C.SUPABASE_URL || !C.SUPABASE_KEY;
  var OFFEN = C.ABSTIMMUNG_OFFEN !== false;
  var VIBES = ["Wandern", "Hütte", "See", "Stadt", "Party", "Nix tun"];
  // Mögliche Zeiträume: Startwochentag (0 = Sonntag ... 6 = Samstag) und Anzahl Tage, jeweils bis Sonntag
  var MUSTER = [
    { name: "Do–So", start: 4, tage: 4 },
    { name: "Fr–So", start: 5, tage: 3 }
  ];
  var DAUER = MUSTER.map(function (m) { return m.name; });
  var VON = C.ZEITRAUM_VON || "2027-01-01";
  var BIS = C.ZEITRAUM_BIS || "2027-03-31";
  var MONATSNAMEN = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
  var WOCHENTAGE = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
  var AVATAR_FARBEN = ["#ffc9a8", "#ffd98a", "#b7e4d3", "#f6b8c9", "#c9d8ff", "#e2c9ff"];
  // Eigene Schlüssel, damit sich die Seite nicht mit anderen Umfragen unter derselben github.io-Adresse vermischt
  var MEIN_NAME_KEY = "cobras-mein-name";
  var DEMO_KEY = "cobras-demo-daten";

  var state = {
    einzeln: false,
    rows: [],
    muster: 0,
    fokusTag: null,
    form: { tage: new Set(), vibes: new Set(), dauer: new Set() },
    bearbeiteName: null,
    monatEingabe: monatsStart(new Date()),
    monatErgebnis: monatsStart(new Date())
  };

  /* ---------- Hilfsfunktionen ---------- */
  function $(id) { return document.getElementById(id); }
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function parse(s) { var p = s.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function tagesStart(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function monatsStart(d) { return new Date(d.getFullYear(), d.getMonth(), 1); }
  function addMonate(d, n) { return new Date(d.getFullYear(), d.getMonth() + n, 1); }
  function heuteIso() { return iso(new Date()); }
  function kw(d) {
    var t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    var tag = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - tag);
    var jahr0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return Math.ceil(((t - jahr0) / 86400000 + 1) / 7);
  }
  function kurz(s) { var d = parse(s); return pad(d.getDate()) + "." + pad(d.getMonth() + 1) + "."; }
  function mitWt(s) { var d = parse(s); return WOCHENTAGE[(d.getDay() + 6) % 7] + " " + kurz(s); }
  function lang(s) { var d = parse(s); return WOCHENTAGE[(d.getDay() + 6) % 7] + ", " + kurz(s) + d.getFullYear(); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function euro(n) { return Math.round(n).toLocaleString("de-DE") + " €"; }
  function median(arr) {
    if (!arr.length) return null;
    var a = arr.slice().sort(function (x, y) { return x - y; });
    var m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }
  function zaehle(rows, feld) {
    var m = {};
    rows.forEach(function (r) { (r[feld] || []).forEach(function (v) { m[v] = (m[v] || 0) + 1; }); });
    return Object.keys(m).map(function (k) { return [k, m[k]]; }).sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0]); });
  }
  function avatarFarbe(name) {
    var h = 0;
    for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    return AVATAR_FARBEN[h % AVATAR_FARBEN.length];
  }
  function toast(text) {
    var t = $("toast");
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toast.t);
    toast.t = setTimeout(function () { t.hidden = true; }, 3200);
  }
  function zeigeFehler(text) {
    var f = $("fehler");
    if (!text) { f.hidden = true; return; }
    f.textContent = text;
    f.hidden = false;
  }
  function normalisiere(r) {
    return {
      name: r.name || "",
      tage: Array.isArray(r.tage) ? r.tage : [],
      budget: r.budget == null ? null : r.budget,
      vibes: Array.isArray(r.vibes) ? r.vibes : [],
      dauer: Array.isArray(r.dauer) ? r.dauer : [],
      orte: r.orte || "",
      notiz: r.notiz || "",
      aktualisiert: r.aktualisiert || ""
    };
  }

  /* ---------- Speicher (Supabase oder Demo) ---------- */
  function kopf(extra) {
    var h = { apikey: C.SUPABASE_KEY };
    if (/^eyJ/.test(C.SUPABASE_KEY)) h.Authorization = "Bearer " + C.SUPABASE_KEY;
    for (var k in extra) h[k] = extra[k];
    return h;
  }
  function basis() { return C.SUPABASE_URL.replace(/\/+$/, "") + "/rest/v1/antworten"; }

  function laden() {
    if (DEMO) {
      var roh = [];
      try { roh = JSON.parse(localStorage.getItem(DEMO_KEY) || "[]"); } catch (e) { roh = []; }
      return Promise.resolve(roh.map(normalisiere));
    }
    return fetch(basis() + "?select=*&order=aktualisiert.desc&limit=500", { headers: kopf({}) }).then(function (r) {
      if (!r.ok) throw new Error("Laden fehlgeschlagen (" + r.status + ")");
      return r.json();
    }).then(function (rows) { return rows.map(normalisiere); });
  }

  function speichern(row) {
    if (DEMO) {
      return laden().then(function (rows) {
        var key = row.name.trim().toLowerCase();
        rows = rows.filter(function (r) { return r.name.trim().toLowerCase() !== key; });
        rows.push(row);
        localStorage.setItem(DEMO_KEY, JSON.stringify(rows));
      });
    }
    return fetch(basis() + "?on_conflict=name_key", {
      method: "POST",
      headers: kopf({ "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" }),
      body: JSON.stringify(row)
    }).then(function (r) {
      if (!r.ok) throw new Error("Speichern fehlgeschlagen (" + r.status + ")");
    });
  }

  function loeschen(name) {
    var key = name.trim().toLowerCase();
    if (DEMO) {
      return laden().then(function (rows) {
        localStorage.setItem(DEMO_KEY, JSON.stringify(rows.filter(function (r) { return r.name.trim().toLowerCase() !== key; })));
      });
    }
    return fetch(basis() + "?name_key=eq." + encodeURIComponent(key), {
      method: "DELETE",
      headers: kopf({ Prefer: "return=representation" })
    }).then(function (r) {
      if (!r.ok) throw new Error("Löschen fehlgeschlagen (" + r.status + ")");
      return r.json();
    }).then(function (geloescht) {
      if (!geloescht.length) throw new Error("Eintrag nicht gefunden oder nicht löschbar");
    });
  }

  /* ---------- Kalender ---------- */
  function monateAnzahl() { return window.innerWidth >= 760 ? 2 : 1; }

  var druckModus = false;

  function baueKalender(host, opt) {
    var heute = heuteIso();
    var erster = monatsStart(parse(VON));
    var letzter = monatsStart(parse(BIS));
    var gesamt = (letzter.getFullYear() - erster.getFullYear()) * 12 + letzter.getMonth() - erster.getMonth() + 1;
    var druck = druckModus && opt.modus === "ergebnis";
    var anzahl = druck ? gesamt : monateAnzahl();
    var m0 = druck ? erster : opt.getMonat();
    if (m0 < erster) m0 = erster;
    if (m0 > letzter) m0 = letzter;
    if (!druck) opt.setMonat(m0);

    host.className = "kalender" + (anzahl === 2 ? " zwei" : anzahl >= 3 ? " alle" : "");
    host.innerHTML = "";

    for (var k = 0; k < anzahl; k++) {
      var m = addMonate(m0, k);
      var box = document.createElement("div");
      var kopfZeile = document.createElement("div");
      kopfZeile.className = "monat-kopf";
      kopfZeile.innerHTML = "<strong>" + MONATSNAMEN[m.getMonth()] + " " + m.getFullYear() + "</strong>";
      var nav = document.createElement("div");
      nav.className = "nav";
      if (k === 0 || k === anzahl - 1) {
        if (k === 0) nav.appendChild(navKnopf("‹", "Vorheriger Monat", m0 <= erster, -1));
        if (k === anzahl - 1) nav.appendChild(navKnopf("›", "Nächster Monat", addMonate(m0, anzahl - 1) >= letzter, 1));
      }
      kopfZeile.appendChild(nav);
      box.appendChild(kopfZeile);

      var raster = document.createElement("div");
      raster.className = "raster";
      raster.appendChild(zelle("div", "wt", ""));
      WOCHENTAGE.forEach(function (w) { raster.appendChild(zelle("div", "wt", w)); });

      var erstTag = new Date(m.getFullYear(), m.getMonth(), 1);
      var offset = (erstTag.getDay() + 6) % 7;
      var tageImMonat = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
      var zellen = offset + tageImMonat;
      var zeilen = Math.ceil(zellen / 7);
      for (var z = 0; z < zeilen; z++) {
        var montag = addDays(erstTag, z * 7 - offset);
        var kwZahl = kw(addDays(montag, 3));
        if (opt.modus === "eingabe") {
          var b = zelle("button", "kw", "KW" + kwZahl);
          b.type = "button";
          b.title = "Ganze Woche an- oder abwählen";
          b.setAttribute("aria-label", "Kalenderwoche " + kwZahl + " an- oder abwählen");
          b.dataset.woche = iso(montag);
          raster.appendChild(b);
        } else {
          raster.appendChild(zelle("div", "kw", "KW" + kwZahl));
        }
        for (var t = 0; t < 7; t++) {
          var idx = z * 7 + t - offset;
          if (idx < 0 || idx >= tageImMonat) {
            raster.appendChild(zelle("div", "tag leer", ""));
            continue;
          }
          var d = new Date(m.getFullYear(), m.getMonth(), idx + 1);
          var s = iso(d);
          var btn = zelle("button", "tag", String(d.getDate()));
          btn.type = "button";
          btn.dataset.iso = s;
          if (s < heute || s < VON || s > BIS) { btn.className += " vergangen"; btn.disabled = true; }
          if (s === heute) btn.className += " heute";
          opt.faerbe(btn, s);
          raster.appendChild(btn);
        }
      }
      box.appendChild(raster);
      host.appendChild(box);
    }

    function navKnopf(text, label, aus, richtung) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "nav-knopf";
      b.textContent = text;
      b.setAttribute("aria-label", label);
      b.disabled = aus;
      b.addEventListener("click", function () {
        opt.setMonat(addMonate(opt.getMonat(), richtung));
        baueKalender(host, opt);
      });
      return b;
    }
    function zelle(tag, klasse, text) {
      var e = document.createElement(tag);
      e.className = klasse;
      e.textContent = text;
      return e;
    }
  }

  /* --- Eingabe-Kalender --- */
  var ziehModus = null; // "an" | "aus" | null
  var letzterZeiger = null;
  // Wochenend-Block, zu dem ein Tag gehört (nach dem längsten gewählten Zeitraum), sonst null
  function blockFuer(s) {
    if (state.einzeln) return null;
    var gewaehlt = MUSTER.filter(function (m) { return state.form.dauer.has(m.name); });
    if (!gewaehlt.length) return null;
    var m = gewaehlt.reduce(function (a, b) { return b.tage > a.tage ? b : a; });
    var d = parse(s);
    var wd = d.getDay();
    var seitStart = wd === 0 ? 7 - m.start : wd - m.start;
    if (seitStart < 0) return null;
    var start = addDays(d, -seitStart);
    var tage = [];
    for (var i = 0; i < m.tage; i++) tage.push(iso(addDays(start, i)));
    var heute = heuteIso();
    for (var j = 0; j < tage.length; j++) {
      if (tage[j] < heute || tage[j] < VON || tage[j] > BIS) return null;
    }
    return { start: tage[0], tage: tage };
  }

  function toggleBlock(b) {
    var info = blockFuer(b.dataset.iso);
    if (!info) return;
    var alle = info.tage.every(function (t) { return state.form.tage.has(t); });
    info.tage.forEach(function (t) { setzeTag(t, !alle); });
    aktualisiereTageAnzahl();
  }

  function aktualisiereHinweis() {
    var hat = state.form.dauer.size > 0;
    $("kal-hinweis").textContent = !hat
      ? "Wähle oben zuerst deinen Zeitraum. Dann sind die passenden Wochenenden im Kalender vorgeschlagen. Du kannst auch direkt einzelne Tage antippen."
      : state.einzeln
        ? "Tippe auf die Tage, an denen du Zeit hättest. Mit der Maus kannst du ziehen, ein Tipp auf KW markiert die ganze Woche."
        : "Die Wochenenden sind vorgeschlagen (orange umrandet). Tippe auf eins, um es zu bestätigen. Tippe nochmal, um es zu entfernen.";
    $("einzeln-label").hidden = !hat;
  }

  function eingabeOpt() {
    return {
      modus: "eingabe",
      getMonat: function () { return state.monatEingabe; },
      setMonat: function (m) { state.monatEingabe = m; },
      faerbe: function (btn, s) {
        var info = blockFuer(s);
        if (info) {
          btn.className += " block";
          if (s === info.tage[0]) btn.className += " bs";
          if (s === info.tage[info.tage.length - 1]) btn.className += " be";
          btn.dataset.block = info.start;
          btn.title = "Wochenende " + mitWt(info.tage[0]) + " bis " + mitWt(info.tage[info.tage.length - 1]);
        }
        if (state.form.tage.has(s)) {
          btn.className += " gewaehlt";
          btn.setAttribute("aria-pressed", "true");
        } else {
          btn.setAttribute("aria-pressed", "false");
        }
        btn.setAttribute("aria-label", lang(s));
      }
    };
  }
  function zeichneEingabe() { aktualisiereHinweis(); baueKalender($("kal-eingabe"), eingabeOpt()); aktualisiereTageAnzahl(); }

  function setzeTag(s, an) {
    if (s < heuteIso() || s < VON || s > BIS) return;
    if (an) state.form.tage.add(s); else state.form.tage.delete(s);
    var b = $("kal-eingabe").querySelector('[data-iso="' + s + '"]');
    if (b) {
      b.classList.toggle("gewaehlt", an);
      b.setAttribute("aria-pressed", an ? "true" : "false");
    }
  }
  function aktualisiereTageAnzahl() {
    var n = state.form.tage.size;
    $("tage-anzahl").textContent = n === 0 ? "Noch kein Tag gewählt" : n + (n === 1 ? " Tag gewählt" : " Tage gewählt");
    $("tage-leeren").hidden = n === 0;
    if (n > 0) $("err-tage").hidden = true;
  }

  function initEingabeKalender() {
    var host = $("kal-eingabe");
    host.addEventListener("pointerdown", function (e) {
      letzterZeiger = e.pointerType;
      var b = e.target.closest("[data-iso]");
      if (!b || b.disabled) return;
      if (e.pointerType === "mouse") {
        e.preventDefault();
        if (b.dataset.block) { toggleBlock(b); return; }
        ziehModus = state.form.tage.has(b.dataset.iso) ? "aus" : "an";
        setzeTag(b.dataset.iso, ziehModus === "an");
        aktualisiereTageAnzahl();
      }
    });
    host.addEventListener("pointerover", function (e) {
      if (!ziehModus) return;
      var b = e.target.closest("[data-iso]");
      if (b && !b.disabled) { setzeTag(b.dataset.iso, ziehModus === "an"); aktualisiereTageAnzahl(); }
    });
    document.addEventListener("pointerup", function () { ziehModus = null; });
    host.addEventListener("click", function (e) {
      var w = e.target.closest("[data-woche]");
      if (w) {
        var start = parse(w.dataset.woche);
        var tage = [];
        for (var i = 0; i < 7; i++) {
          var s = iso(addDays(start, i));
          var el = host.querySelector('[data-iso="' + s + '"]');
          if (el && !el.disabled) tage.push(s);
        }
        var alle = tage.length && tage.every(function (s) { return state.form.tage.has(s); });
        tage.forEach(function (s) { setzeTag(s, !alle); });
        aktualisiereTageAnzahl();
        return;
      }
      var b = e.target.closest("[data-iso]");
      if (!b || b.disabled) return;
      // Die Maus wird schon bei pointerdown behandelt; Touch und Tastatur schalten hier um.
      if (e.detail === 0 || letzterZeiger !== "mouse") {
        if (b.dataset.block) { toggleBlock(b); return; }
        setzeTag(b.dataset.iso, !state.form.tage.has(b.dataset.iso));
        aktualisiereTageAnzahl();
      }
    });
    $("tage-leeren").addEventListener("click", function () {
      state.form.tage.clear();
      zeichneEingabe();
    });
  }

  /* --- Ergebnis-Kalender --- */
  function ergebnisOpt(bester) {
    var n = state.rows.length;
    return {
      modus: "ergebnis",
      getMonat: function () { return state.monatErgebnis; },
      setMonat: function (m) { state.monatErgebnis = m; },
      faerbe: function (btn, s) {
        var c = 0;
        state.rows.forEach(function (r) { if (r.tage.indexOf(s) >= 0) c++; });
        if (c > 0) {
          var p = Math.round((c / n) * 100);
          btn.className += " heat" + (p >= 55 ? " hoch" : "");
          btn.style.setProperty("--p", Math.max(18, p) + "%");
        }
        if (bester && bester.has(s)) btn.className += " bester";
        if (state.fokusTag === s) btn.className += " fokus";
        btn.setAttribute("aria-label", lang(s) + ": " + c + " von " + n + " haben Zeit");
        btn.title = c + " von " + n;
      }
    };
  }

  /* ---------- Beste Zeiträume ---------- */
  function besteFenster(rows, muster) {
    var n = rows.length;
    if (!n) return [];
    var sets = rows.map(function (r) { return new Set(r.tage); });
    var heute = tagesStart(new Date());
    var von = parse(VON);
    var ab = heute > von ? heute : von;
    var bis = parse(BIS);
    var res = [];
    for (var d0 = ab; d0 <= bis; d0 = addDays(d0, 1)) {
      if (d0.getDay() !== muster.start) continue;
      var tage = [];
      for (var k = 0; k < muster.tage; k++) tage.push(iso(addDays(d0, k)));
      if (tage[tage.length - 1] > BIS) continue;
      var ok = [], fehlt = [];
      for (var j = 0; j < n; j++) {
        var alle = true;
        for (var q = 0; q < tage.length; q++) { if (!sets[j].has(tage[q])) { alle = false; break; } }
        (alle ? ok : fehlt).push(rows[j].name);
      }
      if (ok.length >= Math.min(2, n)) res.push({ start: tage[0], ende: tage[tage.length - 1], ok: ok, fehlt: fehlt });
    }
    res.sort(function (a, b) { return b.ok.length - a.ok.length || a.start.localeCompare(b.start); });
    var out = [];
    for (var w = 0; w < res.length && out.length < 5; w++) {
      var x = res[w];
      if (out.every(function (o) { return x.ende < o.start || x.start > o.ende; })) out.push(x);
    }
    return out;
  }

  /* ---------- Auswertung zeichnen ---------- */
  function zeichneErgebnis() {
    var rows = state.rows;
    var n = rows.length;
    $("zaehler").textContent = n === 1 ? "1 Eintrag" : n + " Einträge";
    $("leer").hidden = n > 0;
    $("auswertung").hidden = n === 0;
    if (!n) return;

    // Längenwahl
    var cl = $("chips-laenge");
    cl.innerHTML = "";
    MUSTER.forEach(function (m, idx) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.textContent = m.name;
      b.setAttribute("aria-pressed", String(idx === state.muster));
      b.addEventListener("click", function () { state.muster = idx; zeichneErgebnis(); });
      cl.appendChild(b);
    });

    // Fenster
    var muster = MUSTER[state.muster];
    var fenster = besteFenster(rows, muster);
    if (!state.ergebnisMonatGesetzt) {
      var startTag = fenster.length ? fenster[0].start : null;
      if (!startTag) {
        var alleTage = [];
        rows.forEach(function (r) { r.tage.forEach(function (t) { if (t >= heuteIso()) alleTage.push(t); }); });
        alleTage.sort();
        startTag = alleTage[0] || null;
      }
      if (startTag) { state.monatErgebnis = monatsStart(parse(startTag)); state.ergebnisMonatGesetzt = true; }
    }
    var bester = new Set();
    var fh = $("fenster");
    fh.innerHTML = "";
    if (!fenster.length) {
      fh.innerHTML = '<p class="hilfe">Für ' + muster.name + ' gibt es noch keinen Termin, an dem mindestens zwei Leute können. Probiere einen anderen Zeitraum.</p>';
    }
    fenster.forEach(function (w, i) {
      if (i === 0) {
        var d = parse(w.start);
        for (var k = 0; k < muster.tage; k++) bester.add(iso(addDays(d, k)));
      }
      var b = document.createElement("button");
      b.type = "button";
      b.className = "fenster-karte" + (i === 0 ? " top" : "");
      var fehlt = w.fehlt.length ? "Es fehlen: " + w.fehlt.map(esc).join(", ") : "Alle können";
      b.innerHTML = '<span class="fenster-zahl">' + w.ok.length + "/" + n + '</span><span class="fenster-text"><b>' +
        mitWt(w.start) + " bis " + mitWt(w.ende) + "</b><span>" + fehlt + "</span></span>";
      b.addEventListener("click", function () {
        state.monatErgebnis = monatsStart(parse(w.start));
        state.fokusTag = w.start;
        zeichneKalenderErgebnis(bester);
        zeigeTagDetail(w.start);
        $("kal-ergebnis").scrollIntoView({ behavior: "smooth", block: "center" });
      });
      fh.appendChild(b);
    });

    $("druck-fenster").innerHTML = MUSTER.map(function (m) {
      var liste = besteFenster(rows, m).slice(0, 3);
      return '<p class="druck-zeile"><b>' + m.name + ":</b> " + (liste.length ? liste.map(function (w) {
        return mitWt(w.start) + " bis " + mitWt(w.ende) + " (" + w.ok.length + "/" + n + (w.fehlt.length ? ", es fehlen " + w.fehlt.map(esc).join(", ") : ", alle") + ")";
      }).join("; ") : "noch kein Termin mit mindestens 2 Leuten") + "</p>";
    }).join("");

    zeichneKalenderErgebnis(bester);
    if (state.fokusTag) zeigeTagDetail(state.fokusTag); else $("tag-detail").innerHTML = "";

    // Kennzahlen
    var budgets = rows.map(function (r) { return r.budget; }).filter(function (v) { return v != null; });
    var kz = [];
    if (budgets.length) {
      kz.push(kennzahl("Budget, Median", euro(median(budgets)), "von " + euro(Math.min.apply(null, budgets)) + " bis " + euro(Math.max.apply(null, budgets))));
    }
    kz.push(kennzahl("Einträge", String(n), "Wer fehlt noch?"));
    $("kennzahlen").innerHTML = kz.join("");

    // Rankings
    $("ranking-vibes").innerHTML = ranking(zaehle(rows, "vibes"), n);
    $("ranking-dauer").innerHTML = ranking(zaehle(rows, "dauer"), n);

    // Orte
    var orte = rows.filter(function (r) { return r.orte.trim(); });
    $("orte-liste").innerHTML = orte.length
      ? orte.map(function (r) { return '<div class="ort"><b>' + esc(r.name) + ":</b>" + esc(r.orte) + "</div>"; }).join("")
      : '<p class="hilfe">Noch keine Wunschorte eingetragen.</p>';

    // Teilnehmer
    var ich = (function () { try { return localStorage.getItem(MEIN_NAME_KEY) || ""; } catch (e) { return ""; } })().trim().toLowerCase();
    $("teilnehmer").innerHTML = rows.slice().sort(function (a, b) { return a.name.localeCompare(b.name, "de"); }).map(function (r) {
      var istIch = ich && r.name.trim().toLowerCase() === ich;
      var chips = function (arr) { return arr.length ? '<span class="mini-chips">' + arr.map(function (v) { return '<span class="mini">' + esc(v) + "</span>"; }).join("") + "</span>" : "–"; };
      var zeitraum = r.tage.length ? r.tage.length + (r.tage.length === 1 ? " Tag" : " Tage") + " im Kalender" : "Keine Tage gewählt";
      return '<article class="person' + (istIch ? " ich" : "") + '">' +
        '<div class="person-kopf"><span class="avatar" style="background:' + avatarFarbe(r.name) + '">' + esc(r.name.charAt(0).toUpperCase()) + "</span>" +
        "<div><h4>" + esc(r.name) + (istIch ? " (du)" : "") + '</h4><div class="meta">' + zeitraum + "</div></div></div>" +
        "<dl><dt>Budget</dt><dd>" + (r.budget == null ? "–" : euro(r.budget)) + "</dd>" +
        "<dt>Dauer</dt><dd>" + chips(r.dauer) + "</dd>" +
        "<dt>Lust auf</dt><dd>" + chips(r.vibes) + "</dd>" +
        "<dt>Wunschort</dt><dd>" + (r.orte ? esc(r.orte) : "–") + "</dd></dl>" +
        (r.notiz ? '<div class="notiz">' + esc(r.notiz) + "</div>" : "") +
        (OFFEN ? '<div class="person-aktionen"><button type="button" class="link" data-bearbeite="' + esc(r.name) + '">Eintrag bearbeiten</button>' +
        (istIch ? '<button type="button" class="link gefahr" data-loesche="' + esc(r.name) + '">Löschen</button>' : "") + "</div>" : "") + "</article>";
    }).join("");
  }

  function kennzahl(k, w, z) {
    return '<div class="kennzahl"><div class="k">' + esc(k) + '</div><div class="w">' + esc(w) + '</div><div class="z">' + esc(z) + "</div></div>";
  }
  function ranking(liste, n) {
    if (!liste.length) return '<p class="hilfe">Noch keine Angaben.</p>';
    return liste.map(function (e) {
      return '<div class="balken"><span>' + esc(e[0]) + '</span><span class="spur"><span class="fuell" style="display:block;width:' + Math.round(e[1] / n * 100) + '%"></span></span><span class="n">' + e[1] + "</span></div>";
    }).join("");
  }
  function zeichneKalenderErgebnis(bester) {
    state.letzterBester = bester || state.letzterBester || new Set();
    baueKalender($("kal-ergebnis"), ergebnisOpt(state.letzterBester));
  }
  function zeigeTagDetail(s) {
    var ja = [], nein = [];
    state.rows.forEach(function (r) { (r.tage.indexOf(s) >= 0 ? ja : nein).push(esc(r.name)); });
    $("tag-detail").innerHTML = '<div class="box"><b>' + lang(s) + "</b><br>Können: " + (ja.length ? ja.join(", ") : "niemand") +
      (nein.length ? "<br>Können nicht: " + nein.join(", ") : "") + "</div>";
  }

  /* ---------- Export ---------- */
  function tageAlsBereiche(tage) {
    var s = tage.slice().sort();
    var out = [];
    var i = 0;
    while (i < s.length) {
      var j = i;
      while (j + 1 < s.length && iso(addDays(parse(s[j]), 1)) === s[j + 1]) j++;
      out.push(i === j ? kurz(s[i]) : kurz(s[i]) + "–" + kurz(s[j]));
      i = j + 1;
    }
    return out.join(", ");
  }
  function csvZelle(v) {
    var s = String(v == null ? "" : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function dateiDatum() { return heuteIso(); }

  function exportCsv() {
    if (!state.rows.length) { toast("Noch keine Einträge zum Exportieren"); return; }
    var kopfZeile = ["Name", "Budget (EUR)", "Zeiträume", "Lust auf", "Wunschort", "Sonstiges", "Anzahl Tage", "Tage"];
    var zeilen = [kopfZeile].concat(state.rows.slice().sort(function (a, b) { return a.name.localeCompare(b.name, "de"); }).map(function (r) {
      return [
        r.name,
        r.budget == null ? "" : r.budget,
        r.dauer.join(", "),
        r.vibes.join(", "),
        r.orte,
        r.notiz,
        r.tage.length,
        tageAlsBereiche(r.tage)
      ];
    }));
    var csv = "﻿" + zeilen.map(function (z) { return z.map(csvZelle).join(";"); }).join("\r\n");
    dateiSpeichern(csv, "text/csv;charset=utf-8", "cobras-treffen-2027-" + dateiDatum() + ".csv");
    toast("Tabelle heruntergeladen");
  }

  function zusammenfassung() {
    var rows = state.rows;
    var n = rows.length;
    var z = [];
    z.push((C.TITEL || "Umfrage") + (C.TITEL_ZUSATZ ? ". " + C.TITEL_ZUSATZ : "") + " (Stand " + kurz(heuteIso()) + new Date().getFullYear() + ")");
    z.push(n + (n === 1 ? " Eintrag" : " Einträge") + ": " + rows.map(function (r) { return r.name; }).sort().join(", "));
    z.push("");
    z.push("Beste Termine:");
    MUSTER.forEach(function (m) {
      var f = besteFenster(rows, m)[0];
      z.push("- " + m.name + ": " + (f ? mitWt(f.start) + " bis " + mitWt(f.ende) + ", " + f.ok.length + "/" + n + (f.fehlt.length ? " (es fehlen: " + f.fehlt.join(", ") + ")" : " (alle)") : "noch kein Termin mit mindestens 2 Leuten"));
    });
    var budgets = rows.map(function (r) { return r.budget; }).filter(function (v) { return v != null; });
    if (budgets.length) z.push("", "Budget: Median " + euro(median(budgets)) + " (" + euro(Math.min.apply(null, budgets)) + " bis " + euro(Math.max.apply(null, budgets)) + ")");
    var vibes = zaehle(rows, "vibes").slice(0, 4).map(function (e) { return e[0] + " (" + e[1] + ")"; });
    if (vibes.length) z.push("Lust auf: " + vibes.join(", "));
    var orte = rows.filter(function (r) { return r.orte.trim(); }).map(function (r) { return r.name + ": " + r.orte; });
    if (orte.length) z.push("Wunschorte: " + orte.join("; "));
    var dauerRanking = zaehle(rows, "dauer").map(function (e) { return e[0] + " (" + e[1] + ")"; });
    if (dauerRanking.length) z.push("Zeiträume: " + dauerRanking.join(", "));
    z.push("", "Alle Einträge:");
    rows.slice().sort(function (a, b) { return a.name.localeCompare(b.name, "de"); }).forEach(function (r) {
      z.push("- " + r.name + ": " +
        "Budget " + (r.budget == null ? "–" : euro(r.budget)) +
        ", Zeiträume " + (r.dauer.join("/") || "–") +
        ", Lust auf " + (r.vibes.join("/") || "–") +
        (r.orte ? ", Wunschort " + r.orte : "") +
        (r.notiz ? ", Anmerkung: " + r.notiz : "") +
        "\n    Kann an: " + (r.tage.length ? tageAlsBereiche(r.tage) : "–"));
    });
    return z.join("\n");
  }

  function loescheEintrag(name) {
    if (!name || !OFFEN) return;
    if (!window.confirm('Deinen Eintrag "' + name + '" wirklich löschen? Das kann nicht rückgängig gemacht werden.')) return;
    loeschen(name).then(function () {
      try { localStorage.removeItem(MEIN_NAME_KEY); } catch (e) { /* egal */ }
      var warBearbeitet = state.bearbeiteName && state.bearbeiteName.trim().toLowerCase() === name.trim().toLowerCase();
      if (warBearbeitet || $("name").value.trim().toLowerCase() === name.trim().toLowerCase()) formLeeren(name);
      zeigeFehler("");
      return neuLaden();
    }).then(function () {
      toast("Eintrag gelöscht. Du kannst neu starten.");
      $("eintrag").scrollIntoView({ behavior: "smooth", block: "start" });
    }).catch(function (err) {
      zeigeFehler("Das hat nicht geklappt: " + err.message + ". Versuch es gleich nochmal.");
    });
  }

  function dateiSpeichern(inhalt, typ, name) {
    var blob = new Blob([inhalt], { type: typ });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function exportJson() {
    if (!state.rows.length) { toast("Noch keine Einträge zum Exportieren"); return; }
    var daten = {
      exportiert: new Date().toISOString(),
      titel: (C.TITEL || "") + (C.TITEL_ZUSATZ ? ". " + C.TITEL_ZUSATZ : ""),
      zeitraum: { von: VON, bis: BIS },
      eintraege: state.rows
    };
    dateiSpeichern(JSON.stringify(daten, null, 2), "application/json", "cobras-treffen-2027-backup-" + dateiDatum() + ".json");
    toast("Backup heruntergeladen");
  }

  function drucken() {
    if (!state.rows.length) { toast("Noch keine Einträge zum Drucken"); return; }
    window.print();
  }

  function kopiere(text) {
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      return ok;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast("Zusammenfassung kopiert"); }, function () {
        toast(fallback() ? "Zusammenfassung kopiert" : "Kopieren hat nicht geklappt");
      });
    } else {
      toast(fallback() ? "Zusammenfassung kopiert" : "Kopieren hat nicht geklappt");
    }
  }

  /* ---------- Formular ---------- */
  function baueChips(hostId, optionen, set, onChange) {
    var host = $(hostId);
    host.innerHTML = "";
    optionen.forEach(function (o) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.textContent = o;
      b.setAttribute("aria-pressed", String(set.has(o)));
      b.addEventListener("click", function () {
        if (set.has(o)) set.delete(o); else set.add(o);
        b.setAttribute("aria-pressed", String(set.has(o)));
        if (onChange) onChange();
      });
      host.appendChild(b);
    });
  }

  function formLeeren(name) {
    state.form.tage = new Set();
    state.form.vibes = new Set();
    state.form.dauer = new Set();
    state.bearbeiteName = null;
    $("name").value = name || "";
    $("budget").value = 250;
    $("orte").value = "";
    $("notiz").value = "";
    $("loeschen").hidden = true;
    $("speichern").textContent = "Eintragen";
    reglerAnzeige();
    baueChips("chips-vibes", VIBES, state.form.vibes);
    baueChips("chips-dauer", DAUER, state.form.dauer, zeichneEingabe);
    state.einzeln = false;
    $("einzeln").checked = false;
    zeichneEingabe();
  }

  function formLaden(row) {
    state.form.tage = new Set(row.tage);
    state.form.vibes = new Set(row.vibes);
    state.form.dauer = new Set(row.dauer);
    state.bearbeiteName = row.name;
    $("name").value = row.name;
    $("budget").value = row.budget == null ? 250 : Math.min(500, row.budget);
    $("orte").value = row.orte;
    $("notiz").value = row.notiz;
    $("loeschen").hidden = false;
    $("speichern").textContent = "Änderungen speichern";
    reglerAnzeige();
    baueChips("chips-vibes", VIBES, state.form.vibes);
    baueChips("chips-dauer", DAUER, state.form.dauer, zeichneEingabe);
    state.einzeln = false;
    $("einzeln").checked = false;
    var erste = row.tage.slice().sort()[0];
    if (erste) state.monatEingabe = monatsStart(parse(erste));
    zeichneEingabe();
  }

  function reglerAnzeige() {
    $("budget-out").textContent = euro(+$("budget").value);
  }

  function absenden(e) {
    e.preventDefault();
    if (!OFFEN) return;
    var name = $("name").value.trim();
    var ok = true;
    $("err-name").hidden = true;
    $("name").classList.remove("input-fehler");
    $("err-tage").hidden = true;
    if (!name) {
      $("err-name").textContent = "Trag deinen Namen ein.";
      $("err-name").hidden = false;
      $("name").classList.add("input-fehler");
      $("name").focus();
      ok = false;
    }
    if (state.form.tage.size === 0) {
      $("err-tage").textContent = "Wähle mindestens einen Tag im Kalender.";
      $("err-tage").hidden = false;
      if (ok) $("kal-eingabe").scrollIntoView({ behavior: "smooth", block: "center" });
      ok = false;
    }
    if (!ok) return;

    var key = name.toLowerCase();
    var existiert = state.rows.some(function (r) { return r.name.trim().toLowerCase() === key; });
    var meinKey = "";
    try { meinKey = (localStorage.getItem(MEIN_NAME_KEY) || "").trim().toLowerCase(); } catch (er) { /* egal */ }
    var gleichBearbeitet = state.bearbeiteName && state.bearbeiteName.trim().toLowerCase() === key;
    if (existiert && !gleichBearbeitet && meinKey !== key) {
      if (!window.confirm('Es gibt schon einen Eintrag von "' + name + '". Überschreiben?')) return;
    }

    var row = {
      name: name,
      tage: Array.from(state.form.tage).sort(),
      budget: +$("budget").value,
      vibes: Array.from(state.form.vibes),
      dauer: Array.from(state.form.dauer),
      orte: $("orte").value.trim(),
      notiz: $("notiz").value.trim(),
      aktualisiert: new Date().toISOString()
    };

    var knopf = $("speichern");
    knopf.disabled = true;
    knopf.textContent = "Speichert…";
    speichern(row).then(function () {
      try { localStorage.setItem(MEIN_NAME_KEY, name); } catch (er) { /* egal */ }
      zeigeFehler("");
      return neuLaden();
    }).then(function () {
      toast("Gespeichert, danke " + name);
      state.bearbeiteName = name;
      $("loeschen").hidden = false;
      $("ergebnis").scrollIntoView({ behavior: "smooth", block: "start" });
    }).catch(function (err) {
      zeigeFehler("Das hat nicht geklappt: " + err.message + ". Versuch es gleich nochmal.");
    }).then(function () {
      knopf.disabled = false;
      knopf.textContent = state.bearbeiteName ? "Änderungen speichern" : "Eintragen";
    });
  }

  /* ---------- Ablauf ---------- */
  function neuLaden() {
    return laden().then(function (rows) {
      state.rows = rows;
      zeichneErgebnis();
      zeigeFehler("");
    });
  }

  function seedDemo() {
    var h = parse(VON);
    function tage(vonOffset, n) {
      var a = [];
      for (var i = 0; i < n; i++) a.push(iso(addDays(h, vonOffset + i)));
      return a;
    }
    var daten = [
      { name: "Anna", tage: tage(20, 14), budget: 450, vibes: ["Wandern", "Hütte"], dauer: ["Do–So", "Fr–So"], orte: "Lüneburg Altstadt", notiz: "" },
      { name: "Ben", tage: tage(25, 10), budget: 400, vibes: ["Wandern", "See"], dauer: ["Fr–So"], orte: "Lüneburger Heide, Schneverdingen", notiz: "" },
      { name: "Chris", tage: tage(18, 12).concat(tage(50, 6)), budget: 500, vibes: ["Party", "Stadt"], dauer: ["Do–So"], orte: "Lüneburg", notiz: "Hauptsache nicht zu früh aufstehen." },
      { name: "Dennis", tage: tage(27, 8), budget: 250, vibes: ["Hütte", "Nix tun"], dauer: ["Fr–So"], orte: "", notiz: "" }
    ].map(function (r) { r.aktualisiert = new Date().toISOString(); return r; });
    localStorage.setItem(DEMO_KEY, JSON.stringify(daten));
    return neuLaden();
  }

  function init() {
    $("titel").textContent = C.TITEL || "Umfrage";
    document.title = (C.TITEL || "Umfrage") + (C.TITEL_ZUSATZ ? ". " + C.TITEL_ZUSATZ : "");
    $("titel-zusatz").textContent = C.TITEL_ZUSATZ || "";
    $("untertitel").textContent = C.UNTERTITEL || "";
    if (C.FRIST) { $("frist").textContent = "Eintragen bis " + C.FRIST; $("frist").hidden = false; }
    if (DEMO) $("demo-banner").hidden = false;

    if (!OFFEN) {
      $("eintrag").hidden = true;
      $("zu-banner").hidden = false;
      $("frist").hidden = true;
      $("kicker").textContent = "Abstimmung beendet";
      $("untertitel").textContent = C.ERGEBNIS_TEXT || "Hier ist die komplette Auswertung.";
      var hb = $("hero-eintragen");
      if (C.ERGEBNIS_SEITE) {
        hb.textContent = "Zur Ergebnis-Präsentation";
        hb.setAttribute("href", C.ERGEBNIS_SEITE);
        $("zu-link").setAttribute("href", C.ERGEBNIS_SEITE);
      } else {
        hb.style.display = "none";
        $("zu-link").style.display = "none";
      }
    }

    var gemerkt = "";
    try { gemerkt = localStorage.getItem(MEIN_NAME_KEY) || ""; } catch (e) { /* egal */ }
    formLeeren(gemerkt);
    initEingabeKalender();

    $("einzeln").addEventListener("change", function () { state.einzeln = $("einzeln").checked; zeichneEingabe(); });
    $("budget").addEventListener("input", reglerAnzeige);
    $("form").addEventListener("submit", absenden);
    $("neu").addEventListener("click", function () {
      var hatte = state.bearbeiteName;
      formLeeren(hatte || $("name").value.trim());
      toast("Formular geleert. Dein gespeicherter Eintrag bleibt, bis du neu speicherst.");
      $("name").focus();
    });
    $("loeschen").addEventListener("click", function () { loescheEintrag(state.bearbeiteName); });

    // Bei bekanntem Namen den eigenen Eintrag laden, sobald die Daten da sind
    $("name").addEventListener("change", function () {
      var key = $("name").value.trim().toLowerCase();
      if (!key || state.form.tage.size > 0) return;
      var r = state.rows.filter(function (x) { return x.name.trim().toLowerCase() === key; })[0];
      if (r) { formLaden(r); toast("Dein bisheriger Eintrag ist geladen"); }
    });

    $("teilnehmer").addEventListener("click", function (e) {
      var l = e.target.closest("[data-loesche]");
      if (l) { loescheEintrag(l.getAttribute("data-loesche")); return; }
      var b = e.target.closest("[data-bearbeite]");
      if (!b) return;
      var name = b.getAttribute("data-bearbeite");
      var r = state.rows.filter(function (x) { return x.name === name; })[0];
      if (!r) return;
      formLaden(r);
      $("eintrag").scrollIntoView({ behavior: "smooth", block: "start" });
    });

    $("tag-detail").addEventListener("click", function () { /* nur Anzeige */ });
    $("kal-ergebnis").addEventListener("click", function (e) {
      var b = e.target.closest("[data-iso]");
      if (!b || b.disabled) return;
      state.fokusTag = b.dataset.iso;
      zeichneKalenderErgebnis();
      zeigeTagDetail(state.fokusTag);
    });

    $("export-csv").addEventListener("click", exportCsv);
    $("export-text").addEventListener("click", function () { if (state.rows.length) kopiere(zusammenfassung()); });
    $("export-json").addEventListener("click", exportJson);
    $("export-druck").addEventListener("click", drucken);
    window.addEventListener("beforeprint", function () {
      druckModus = true;
      if (state.rows.length) zeichneKalenderErgebnis();
    });
    window.addEventListener("afterprint", function () {
      druckModus = false;
      if (state.rows.length) zeichneKalenderErgebnis();
    });

    $("demo-seed").addEventListener("click", function () { seedDemo(); });
    $("demo-reset").addEventListener("click", function () {
      localStorage.removeItem(DEMO_KEY);
      neuLaden();
    });

    var breite = monateAnzahl();
    window.addEventListener("resize", function () {
      var neu = monateAnzahl();
      if (neu !== breite) { breite = neu; zeichneEingabe(); if (state.rows.length) zeichneKalenderErgebnis(); }
    });

    neuLaden().then(function () {
      // Eigenen Eintrag vorbefüllen, wenn der Name bekannt ist
      var key = gemerkt.trim().toLowerCase();
      if (!key) return;
      var r = state.rows.filter(function (x) { return x.name.trim().toLowerCase() === key; })[0];
      if (r) formLaden(r);
    }).catch(function (err) {
      zeigeFehler("Die Einträge konnten nicht geladen werden: " + err.message);
    });

    // Alle 30 Sekunden und beim Zurückkehren auf den Tab aktualisieren
    setInterval(function () { if (!document.hidden) neuLaden().catch(function () { /* still */ }); }, 30000);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) neuLaden().catch(function () { /* still */ });
    });
  }

  init();
})();
