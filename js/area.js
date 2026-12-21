/* Futsal Fabbrico — area riservata
   Dati pubblici della stagione: Firestore sito/stagione (campo json) — li legge anche il sito.
   Dati privati (presenze, assist, cartellini): Firestore privato/presenze — solo staff.
   Visite: Firestore visite/AAAA-MM-GG — scritte dal sito, lette solo qui. */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var APP = $("#app");
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function toast(msg, bad) { var t = $("#toast"); t.textContent = msg; t.className = "toast show" + (bad ? " bad" : ""); clearTimeout(toast.h); toast.h = setTimeout(function () { t.className = "toast"; }, 2600); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  if (!window.FUTSAL_FIREBASE) {
    APP.innerHTML = '<div class="login"><div class="card"><h1 class="t">Area riservata</h1><p class="lead">L’area non è ancora collegata a Firebase: manca la configurazione in <code>js/firebase-config.js</code>.</p></div></div>';
    return;
  }
  if (!window.firebase) {
    APP.innerHTML = '<div class="login"><div class="card"><h1 class="t">Area riservata</h1><p class="lead">Non riesco a caricare Firebase: controlla la connessione e ricarica la pagina.</p></div></div>';
    return;
  }
  firebase.initializeApp(window.FUTSAL_FIREBASE);
  var auth = firebase.auth(), db = firebase.firestore();
  if (window.FUTSAL_FIREBASE.emulatore) { auth.useEmulator("http://localhost:9099"); db.useEmulator("localhost", 8080); } // solo per le prove

  var me = null, D = null, P = {}, tab = "statistiche", editG = null, presG = null;

  /* ───────── calcoli comuni ───────── */
  var MESI = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
  var GIORNI = ["Dom", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab"];
  function dt(s) { var a = String(s || "").split("-").map(Number); return new Date(a[0], (a[1] || 1) - 1, a[2] || 1); }
  function fData(s) { if (!s) return ""; var x = dt(s); return GIORNI[x.getDay()] + " " + x.getDate() + " " + MESI[x.getMonth()]; }
  function giocata(p) { return typeof p.noi === "number" && typeof p.loro === "number"; }
  function esito(p) { return p.noi > p.loro ? "win" : p.noi < p.loro ? "loss" : "draw"; }
  function chiave(r) { return r.corto || r.cognome; }
  function persona(k) { return D.rosa.filter(function (r) { return chiave(r) === k || r.cognome === k; })[0]; }
  function nome(k) { var r = persona(k); return r ? r.nome + " " + r.cognome : k; }
  function ordina() { D.partite.sort(function (a, b) { return a.g - b.g; }); }
  function giocate() { return D.partite.filter(function (p) { return !p.riposo && giocata(p); }); }
  function r1(n) { return (Math.round(n * 10) / 10).toString().replace(".", ","); }

  /* ───────── salvataggi ───────── */
  function salvaStagione(msg) {
    ordina();
    D.aggiornato = new Date().toISOString();
    return db.doc("sito/stagione").set({ json: JSON.stringify(D), aggiornato: D.aggiornato, da: me.email })
      .then(function () { toast(msg || "Salvato: il sito è aggiornato"); })
      .catch(function (e) { console.error(e); toast("Non salvato: " + (e.code === "permission-denied" ? "permesso negato" : "riprova"), true); throw e; });
  }
  function salvaPresenze() {
    return db.doc("privato/presenze").set({ partite: P, aggiornato: new Date().toISOString(), da: me.email })
      .then(function () { toast("Presenze salvate"); })
      .catch(function (e) { console.error(e); toast("Non salvato: riprova", true); throw e; });
  }

  /* ───────── accesso ───────── */
  function mostraLogin(err) {
    $("#esci").hidden = true; $("#chi").textContent = "";
    APP.innerHTML = '<div class="login"><form class="card" id="login">' +
      '<h1 class="t">Area riservata</h1><p class="lead">Entra con l’email e la password del tuo account.</p>' +
      '<label class="f" for="le">Email</label><input class="i" id="le" type="email" autocomplete="username" required>' +
      '<div style="height:12px"></div><label class="f" for="lp">Password</label><input class="i" id="lp" type="password" autocomplete="current-password" required>' +
      '<p class="err" id="lerr" role="alert">' + esc(err || "") + '</p><button class="btn" type="submit" style="width:100%">Entra</button></form></div>';
    $("#login").addEventListener("submit", function (e) {
      e.preventDefault();
      var b = $("#login button"); b.disabled = true; b.textContent = "Accesso…"; $("#lerr").textContent = "";
      auth.signInWithEmailAndPassword($("#le").value.trim(), $("#lp").value).catch(function (ex) {
        b.disabled = false; b.textContent = "Entra";
        var c = ex && ex.code || "";
        $("#lerr").textContent = c === "auth/network-request-failed" ? "Connessione assente: riprova quando sei online."
          : c === "auth/too-many-requests" ? "Troppi tentativi: aspetta qualche minuto." : "Email o password non validi.";
      });
    });
  }
  $("#esci").addEventListener("click", function () { auth.signOut(); });

  auth.onAuthStateChanged(function (user) {
    if (!user) { me = null; mostraLogin(); return; }
    me = user;
    APP.innerHTML = '<p class="muted">Carico i dati…</p>';
    Promise.all([db.doc("sito/stagione").get(), db.doc("privato/presenze").get()]).then(function (r) {
      var fs = r[0].exists && r[0].data().json ? JSON.parse(r[0].data().json) : null;
      var copia = window.FUTSAL_DATI;
      D = clone(fs && (fs.aggiornato || "") >= (copia.aggiornato || "") ? fs : copia);
      if (!D.classifica) D.classifica = { dopo: 0, nota: "", righe: [] };
      P = r[1].exists && r[1].data().partite ? r[1].data().partite : {};
      try { localStorage.setItem("futsal_staff", "1"); } catch (e) {}
      $("#esci").hidden = false; $("#chi").textContent = user.email;
      disegna();
    }).catch(function (e) {
      console.error(e);
      if (e && e.code === "permission-denied") { auth.signOut(); mostraLogin("Questo account non è autorizzato all’area del Futsal."); }
      else APP.innerHTML = '<div class="card"><p>Non riesco a leggere i dati. Controlla la connessione e ricarica.</p></div>';
    });
  });

  /* ───────── struttura ───────── */
  var TABS = [["statistiche", "📈 Statistiche"], ["risultati", "⚽ Risultati"], ["classifica", "📊 Classifica"], ["presenze", "📝 Presenze"], ["visite", "👀 Visite"]];
  function disegna() {
    APP.innerHTML = '<nav class="tabs">' + TABS.map(function (t) { return '<button data-tab="' + t[0] + '" class="' + (t[0] === tab ? "on" : "") + '">' + t[1] + '</button>'; }).join("") + '</nav><div id="pane"></div>';
    $$(".tabs button").forEach(function (b) { b.addEventListener("click", function () { tab = b.dataset.tab; editG = null; disegna(); window.scrollTo(0, 0); }); });
    ({ statistiche: vStatistiche, risultati: vRisultati, classifica: vClassifica, presenze: vPresenze, visite: vVisite })[tab]($("#pane"));
  }

  /* ───────── STATISTICHE ───────── */
  function vStatistiche(el) {
    var G = giocate(), n = G.length;
    if (!n) { el.innerHTML = '<h1 class="t">Statistiche</h1><p class="lead">Nessuna partita giocata.</p>'; return; }
    var V = 0, N = 0, Pz = 0, GF = 0, GS = 0;
    G.forEach(function (p) { GF += p.noi; GS += p.loro; var e = esito(p); if (e === "win") V++; else if (e === "loss") Pz++; else N++; });
    var larga = G.slice().sort(function (a, b) { return (b.noi - b.loro) - (a.noi - a.loro); })[0];
    var serie = 0, tipo = esito(G[n - 1]); for (var i = n - 1; i >= 0 && esito(G[i]) === tipo; i--) serie++;
    var NS = { win: ["vittoria", "vittorie"], loss: ["sconfitta", "sconfitte"], draw: ["pareggio", "pareggi"] }[tipo];
    var conPres = G.filter(function (p) { return P[p.g] && (P[p.g].presenti || []).length; }).length;

    function tile(v, l, s) { return '<div class="tile"><div class="n">' + v + '</div><div class="l">' + l + '</div>' + (s ? '<div class="s">' + s + '</div>' : "") + '</div>'; }
    function split(lbl, arr) {
      var v = arr.filter(function (p) { return esito(p) === "win"; }).length, d = arr.filter(function (p) { return esito(p) === "draw"; }).length, l = arr.length - v - d, t = arr.length || 1;
      var f = arr.reduce(function (s, p) { return s + p.noi; }, 0), s = arr.reduce(function (s, p) { return s + p.loro; }, 0);
      return '<div style="margin-bottom:12px"><b>' + lbl + '</b> <span class="muted">· ' + arr.length + ' partite</span><div class="split"><i style="width:' + v / t * 100 + '%;background:var(--win)"></i><i style="width:' + d / t * 100 + '%;background:var(--draw)"></i><i style="width:' + l / t * 100 + '%;background:var(--loss)"></i></div><div class="muted">' + v + ' V · ' + d + ' N · ' + l + ' P · gol ' + f + '–' + s + ' · ' + (v * 3 + d) + ' punti</div></div>';
    }
    var mx = Math.max.apply(null, G.map(function (p) { return Math.max(p.noi, p.loro); }).concat([1]));

    // giocatori: gol dai tabellini, il resto dalle presenze
    var T = {};
    D.rosa.forEach(function (r) { T[chiave(r)] = { pres: 0, gol: 0, segno: 0, ass: 0, gia: 0, ros: 0, mvp: 0 }; });
    G.forEach(function (p) {
      Object.keys(p.marcatori || {}).forEach(function (c) { if (c === "Autogol") return; var x = T[c] = T[c] || { pres: 0, gol: 0, segno: 0, ass: 0, gia: 0, ros: 0, mvp: 0 }; x.gol += p.marcatori[c]; x.segno++; });
      if (p.mvp && T[p.mvp]) T[p.mvp].mvp++;
      var q = P[p.g]; if (!q) return;
      (q.presenti || []).forEach(function (c) { if (T[c]) T[c].pres++; });
      Object.keys(q.assist || {}).forEach(function (c) { if (T[c]) T[c].ass += q.assist[c]; });
      (q.gialli || []).forEach(function (c) { if (T[c]) T[c].gia++; });
      (q.rossi || []).forEach(function (c) { if (T[c]) T[c].ros++; });
    });
    var righe = Object.keys(T).map(function (k) { return [k, T[k]]; }).sort(function (a, b) { return b[1].gol - a[1].gol || b[1].ass - a[1].ass || b[1].pres - a[1].pres || a[0].localeCompare(b[0]); });

    el.innerHTML = '<h1 class="t">Statistiche</h1><p class="lead">Stagione ' + esc(D.stagione || "") + ' · ' + n + ' partite giocate · visibili solo qui.</p>' +
      '<div class="tiles">' +
        tile(r1(GF / n), "Gol fatti a partita") + tile(r1(GS / n), "Gol subiti a partita") +
        tile(larga.noi + "–" + larga.loro, "Vittoria più larga", "G" + larga.g + " " + (larga.casa ? "vs" : "@") + " " + esc(larga.avv)) +
        tile(Math.round(V / n * 100) + "<small>%</small>", "Partite vinte", V + " su " + n) +
        tile(serie, "Serie in corso", serie + " " + NS[serie === 1 ? 0 : 1] + " di fila") +
        tile((GF - GS > 0 ? "+" : "") + (GF - GS), "Differenza reti", GF + " fatti · " + GS + " subiti") +
        tile(Object.keys(T).filter(function (k) { return T[k].gol; }).length, "Giocatori a segno") +
        tile(r1((GF + GS) / n), "Gol totali a partita") +
      '</div>' +
      '<div class="grid2" style="margin-top:14px">' +
        '<div class="card"><label class="f">Casa e trasferta</label>' + split("In casa", G.filter(function (p) { return p.casa; })) + split("Trasferta", G.filter(function (p) { return !p.casa; })) +
          '<label class="f" style="margin-top:14px">Forma · ultime 5</label><div class="form-dots">' + G.slice(-5).map(function (p) { var e = esito(p); return '<span title="G' + p.g + ' ' + esc(p.avv) + '" style="background:var(--' + e + ')">' + { win: "V", loss: "P", draw: "N" }[e] + '</span>'; }).join("") + '</div></div>' +
        '<div class="card"><label class="f">Gol partita per partita · <span style="color:var(--gray)">subiti</span> | <span style="color:var(--orange)">fatti</span></label>' +
          G.map(function (p) { return '<div class="trend-row"><span class="g" style="font-size:.9rem">G' + p.g + '</span><span class="a"><i style="width:' + p.loro / mx * 100 + '%;background:rgba(255,255,255,.35)"></i>' + p.loro + '</span><span class="b"><i style="width:' + p.noi / mx * 100 + '%;background:var(--orange)"></i>' + p.noi + '</span></div>'; }).join("") + '</div>' +
      '</div>' +
      '<h2 class="h">Giocatori</h2>' +
      (conPres < n ? '<p class="note">Presenze, assist e cartellini inseriti per ' + conPres + ' partite su ' + n + '. Completali dalla scheda <b>Presenze</b>.</p><div style="height:10px"></div>' : "") +
      '<div class="scroll"><table class="tb"><thead><tr><th class="l">Giocatore</th><th>Pres.</th><th>Gol</th><th>Assist</th><th>Gol+Ass</th><th>Gol/pres.</th><th>A segno</th><th>MVP</th><th>🟨</th><th>🟥</th></tr></thead><tbody>' +
        righe.map(function (r) { var x = r[1]; return '<tr><td class="l">' + esc(nome(r[0])) + '</td><td>' + x.pres + '</td><td style="color:var(--orange);font-weight:800">' + x.gol + '</td><td>' + x.ass + '</td><td>' + (x.gol + x.ass) + '</td><td>' + (x.pres ? r1(x.gol / x.pres) : "–") + '</td><td>' + x.segno + '</td><td>' + (x.mvp || "") + '</td><td>' + (x.gia || "") + '</td><td>' + (x.ros || "") + '</td></tr>'; }).join("") +
      '</tbody></table></div>';
  }

  /* ───────── RISULTATI ───────── */
  function vRisultati(el) {
    ordina();
    if (editG !== null) return formPartita(el);
    el.innerHTML = '<h1 class="t">Risultati</h1><p class="lead">Calendario, risultati e marcatori. Quando salvi, il sito pubblico si aggiorna subito.</p>' +
      '<div class="card list" style="padding:6px 6px">' + D.partite.map(function (p) {
        var r = p.riposo ? '<span class="muted">Riposo</span>' : giocata(p) ? '<span class="res ' + esito(p) + '">' + p.noi + '–' + p.loro + '</span>' : '<span class="muted">Da giocare</span>';
        return '<div class="it" role="button" tabindex="0" data-g="' + p.g + '"><span class="g">G' + p.g + '</span><div><b>' + esc(p.riposo ? "Turno di riposo" : p.avv) + '</b><div class="muted">' + fData(p.data) + (p.ora ? " · " + p.ora : "") + (p.riposo ? "" : " · " + (p.casa ? "Casa" : "Trasferta")) + '</div></div>' + r + '<span class="chev">›</span></div>';
      }).join("") + '</div>' +
      '<div class="row-actions"><button class="btn" id="nuova">+ Aggiungi giornata</button></div>';
    $$("[data-g]", el).forEach(function (b) { b.addEventListener("click", function () { editG = Number(b.dataset.g); disegna(); window.scrollTo(0, 0); }); });
    $("#nuova").addEventListener("click", function () {
      var g = D.partite.reduce(function (m, p) { return Math.max(m, p.g); }, 0) + 1;
      D.partite.push({ g: g, data: "", avv: "", casa: true, _nuova: true });
      editG = g; disegna();
    });
  }

  function formPartita(el) {
    var p = D.partite.filter(function (x) { return x.g === editG; })[0];
    var opz = D.rosa.map(function (r) { return [chiave(r), r.nome + " " + r.cognome]; }).concat([["Autogol", "Autogol (avversari)"]]);
    function selPlayer(v, cls) { return '<select class="i ' + cls + '"><option value="">—</option>' + opz.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === v ? " selected" : "") + '>' + esc(o[1]) + '</option>'; }).join("") + '</select>'; }
    function rigaMk(k, n) { return '<div class="mk">' + selPlayer(k, "mk-p") + '<input class="i mk-n" type="number" min="1" max="30" value="' + (n || 1) + '"><button class="iconbtn mk-x" type="button" aria-label="Togli">✕</button></div>'; }
    var mk = Object.keys(p.marcatori || {});
    el.innerHTML = '<button class="btn ghost small" id="indietro">← Tutte le giornate</button>' +
      '<h1 class="t" style="margin-top:14px">Giornata ' + p.g + '</h1><p class="lead">Il punteggio è sempre <b>noi – loro</b>.</p>' +
      '<div class="card"><div class="fields">' +
        '<div><label class="f">Giornata</label><input class="i" id="f-g" type="number" min="1" value="' + p.g + '"></div>' +
        '<div><label class="f">Data</label><input class="i" id="f-data" type="date" value="' + esc(p.data || "") + '"></div>' +
        '<div><label class="f">Ora</label><input class="i" id="f-ora" type="time" value="' + esc(p.ora || "") + '"></div>' +
        '<div style="display:flex;align-items:flex-end"><label class="check"><input type="checkbox" id="f-riposo"' + (p.riposo ? " checked" : "") + '> Turno di riposo</label></div>' +
        '<div class="w2 np"><label class="f">Avversario</label><input class="i" id="f-avv" list="squadre" value="' + esc(p.avv || "") + '"></div>' +
        '<div class="np"><label class="f">Dove</label><select class="i" id="f-casa"><option value="1"' + (p.casa ? " selected" : "") + '>In casa</option><option value="0"' + (!p.casa ? " selected" : "") + '>In trasferta</option></select></div>' +
        '<div class="np"><label class="f">Palestra</label><input class="i" id="f-luogo" list="palestre" placeholder="' + esc(D.campo_casa) + '" value="' + esc(p.luogo || "") + '"></div>' +
      '</div>' +
      '<datalist id="squadre">' + D.classifica.righe.filter(function (r) { return r.sq !== D.noi; }).map(function (r) { return '<option value="' + esc(r.sq) + '">'; }).join("") + '</datalist>' +
      '<datalist id="palestre">' + uniq(D.partite.map(function (x) { return x.luogo; }).concat([D.campo_casa])).map(function (l) { return '<option value="' + esc(l) + '">'; }).join("") + '</datalist>' +
      '</div>' +
      '<div class="card np" style="margin-top:14px"><label class="f">Risultato</label>' +
        '<div style="display:flex;align-items:center;gap:10px;max-width:320px"><input class="i" id="f-noi" type="number" min="0" placeholder="Noi" value="' + (giocata(p) ? p.noi : "") + '"><b>–</b><input class="i" id="f-loro" type="number" min="0" placeholder="Loro" value="' + (giocata(p) ? p.loro : "") + '"></div>' +
        '<p class="muted" style="margin:8px 0 0">Lascia vuoto finché la partita non è giocata.</p>' +
        '<label class="f" style="margin-top:18px">Marcatori</label><div id="mk">' + mk.map(function (k) { return rigaMk(k, p.marcatori[k]); }).join("") + '</div>' +
        '<button class="btn ghost small" id="mk-add" type="button">+ Marcatore</button> <span class="muted" id="mk-sum"></span>' +
        '<label class="f" style="margin-top:18px">MVP (facoltativo)</label><div style="max-width:320px">' + selPlayer(p.mvp || "", "") .replace('class="i "', 'class="i" id="f-mvp"') + '</div>' +
      '</div>' +
      '<div class="row-actions"><button class="btn" id="salva">Salva e pubblica</button><button class="btn ghost" id="annulla">Annulla</button><button class="btn danger" id="elimina" style="margin-left:auto">Elimina giornata</button></div>';

    function aggiornaRiposo() { $$(".np", el).forEach(function (n) { n.style.display = $("#f-riposo").checked ? "none" : ""; }); }
    function somma() {
      var s = $$(".mk-n", el).reduce(function (t, i) { return t + (Number(i.value) || 0); }, 0), noi = $("#f-noi").value;
      $("#mk-sum").textContent = noi === "" ? "" : (s === Number(noi) ? "✓ i marcatori tornano con il risultato" : "Marcatori: " + s + " gol su " + noi);
    }
    function legaMk() { $$(".mk-x", el).forEach(function (b) { b.onclick = function () { b.parentNode.remove(); somma(); }; }); $$(".mk-n", el).forEach(function (i) { i.oninput = somma; }); }
    $("#f-riposo").addEventListener("change", aggiornaRiposo); aggiornaRiposo();
    $("#mk-add").addEventListener("click", function () { $("#mk").insertAdjacentHTML("beforeend", rigaMk("", 1)); legaMk(); somma(); });
    $("#f-noi").addEventListener("input", somma); legaMk(); somma();
    $("#indietro").addEventListener("click", chiudi); $("#annulla").addEventListener("click", chiudi);
    function chiudi() { if (p._nuova) D.partite = D.partite.filter(function (x) { return x !== p; }); editG = null; disegna(); }

    $("#elimina").addEventListener("click", function () {
      if (!confirmaSemplice("Eliminare la giornata " + p.g + "?")) return;
      D.partite = D.partite.filter(function (x) { return x !== p; });
      salvaStagione("Giornata eliminata").then(function () { editG = null; disegna(); });
    });
    $("#salva").addEventListener("click", function () {
      var g = Number($("#f-g").value);
      if (!g || g < 1) return toast("Scrivi il numero della giornata", true);
      if (D.partite.some(function (x) { return x !== p && x.g === g; })) return toast("La giornata " + g + " esiste già", true);
      var data = $("#f-data").value;
      if (!data) return toast("Scegli la data", true);
      var n = { g: g, data: data };
      if ($("#f-riposo").checked) { n.riposo = true; }
      else {
        var avv = $("#f-avv").value.trim(); if (!avv) return toast("Scrivi l’avversario", true);
        n.avv = avv; n.casa = $("#f-casa").value === "1";
        if ($("#f-ora").value) n.ora = $("#f-ora").value;
        if ($("#f-luogo").value.trim()) n.luogo = $("#f-luogo").value.trim();
        var a = $("#f-noi").value, b = $("#f-loro").value;
        if ((a === "") !== (b === "")) return toast("Scrivi entrambi i punteggi, o nessuno", true);
        if (a !== "") {
          n.noi = Number(a); n.loro = Number(b);
          var m = {};
          $$(".mk", el).forEach(function (r) { var k = $(".mk-p", r).value, q = Number($(".mk-n", r).value) || 0; if (k && q > 0) m[k] = (m[k] || 0) + q; });
          if (Object.keys(m).length) n.marcatori = m;
          if ($("#f-mvp").value) n.mvp = $("#f-mvp").value;
        }
      }
      var vecchia = clone(p);
      Object.keys(p).forEach(function (k) { delete p[k]; }); Object.keys(n).forEach(function (k) { p[k] = n[k]; });
      if (vecchia.g !== g && P[vecchia.g]) { P[g] = P[vecchia.g]; delete P[vecchia.g]; salvaPresenze(); }
      salvaStagione().then(function () { editG = null; disegna(); }).catch(function () {
        Object.keys(p).forEach(function (k) { delete p[k]; }); Object.keys(vecchia).forEach(function (k) { p[k] = vecchia[k]; });
      });
    });
  }
  function uniq(a) { return a.filter(function (x, i) { return x && a.indexOf(x) === i; }); }
  function confirmaSemplice(msg) { return window.confirm(msg); }

  /* ───────── CLASSIFICA ───────── */
  function vClassifica(el) {
    var C = D.classifica;
    el.innerHTML = '<h1 class="t">Classifica</h1><p class="lead">Copiala da Tuttocampo nell’ordine ufficiale. Le frecce spostano le squadre.</p>' +
      '<div class="card" style="margin-bottom:14px"><div class="fields"><div><label class="f">Dopo la giornata</label><input class="i" id="c-dopo" type="number" min="0" value="' + (C.dopo || 0) + '"></div>' +
      '<div class="w3" style="grid-column:span 3"><label class="f">Nota (facoltativa)</label><input class="i" id="c-nota" value="' + esc(C.nota || "") + '" placeholder="Es. G9 inserita solo per noi"></div></div></div>' +
      '<div class="scroll"><table class="tb" id="c-tab"><thead><tr><th>#</th><th class="l">Squadra</th><th>G</th><th>V</th><th>N</th><th>P</th><th>DR</th><th>PT</th><th></th></tr></thead><tbody>' +
      C.righe.map(function (r, i) {
        return '<tr class="' + (r.sq === D.noi ? "us" : "") + '"><td>' + (i + 1) + '</td><td class="l"><input class="i name" data-k="sq" value="' + esc(r.sq) + '"></td>' +
          ["g", "v", "n", "p", "dr", "pt"].map(function (k) { return '<td><input class="i" type="number" data-k="' + k + '" value="' + r[k] + '"></td>'; }).join("") +
          '<td><button class="iconbtn su" title="Su">↑</button> <button class="iconbtn giu" title="Giù">↓</button> <button class="iconbtn via" title="Togli">✕</button></td></tr>';
      }).join("") + '</tbody></table></div>' +
      '<div class="row-actions"><button class="btn" id="c-salva">Salva e pubblica</button><button class="btn ghost" id="c-add">+ Squadra</button></div>';
    function leggi() {
      return $$("#c-tab tbody tr").map(function (tr) {
        var o = {}; $$("input", tr).forEach(function (i) { o[i.dataset.k] = i.dataset.k === "sq" ? i.value.trim() : Number(i.value) || 0; }); return o;
      });
    }
    function riscrivi(righe) { C.righe = righe; vClassifica(el); }
    $$("#c-tab tbody tr").forEach(function (tr, i) {
      $(".su", tr).onclick = function () { var r = leggi(); if (i > 0) { var t = r[i - 1]; r[i - 1] = r[i]; r[i] = t; } riscrivi(r); };
      $(".giu", tr).onclick = function () { var r = leggi(); if (i < r.length - 1) { var t = r[i + 1]; r[i + 1] = r[i]; r[i] = t; } riscrivi(r); };
      $(".via", tr).onclick = function () { var r = leggi(); r.splice(i, 1); riscrivi(r); };
    });
    $("#c-add").onclick = function () { var r = leggi(); r.push({ sq: "", g: 0, v: 0, n: 0, p: 0, dr: 0, pt: 0 }); riscrivi(r); };
    $("#c-salva").onclick = function () {
      var r = leggi().filter(function (x) { return x.sq; });
      C.righe = r; C.dopo = Number($("#c-dopo").value) || 0; C.nota = $("#c-nota").value.trim();
      salvaStagione().then(function () { vClassifica(el); });
    };
  }

  /* ───────── PRESENZE ───────── */
  function vPresenze(el) {
    var G = giocate();
    if (!G.length) { el.innerHTML = '<h1 class="t">Presenze</h1><p class="lead">Nessuna partita giocata.</p>'; return; }
    if (presG === null || !G.some(function (p) { return p.g === presG; })) presG = G[G.length - 1].g;
    var p = G.filter(function (x) { return x.g === presG; })[0];
    var q = P[presG] || { presenti: [], assist: {}, gialli: [], rossi: [] };
    var nuovo = !P[presG];
    el.innerHTML = '<h1 class="t">Presenze</h1><p class="lead">Chi c’era, assist e cartellini. Restano privati: li vedi solo qui.</p>' +
      '<div class="card" style="margin-bottom:14px"><label class="f">Partita</label><select class="i" id="p-g">' +
        G.map(function (x) { return '<option value="' + x.g + '"' + (x.g === presG ? " selected" : "") + '>G' + x.g + ' · ' + esc(x.avv) + ' ' + x.noi + '–' + x.loro + (P[x.g] ? " ✓" : "") + '</option>'; }).join("") +
      '</select>' + (p.marcatori ? '<p class="muted" style="margin:10px 0 0">⚽ ' + Object.keys(p.marcatori).map(function (k) { return esc(k) + (p.marcatori[k] > 1 ? " " + p.marcatori[k] : ""); }).join(" · ") + '</p>' : "") +
      (nuovo ? '<p class="note" style="margin-top:12px">Non ancora compilata: chi ha segnato è già segnato presente.</p>' : "") + '</div>' +
      '<div class="card" id="p-list">' + D.rosa.map(function (r) {
        var k = chiave(r);
        var pres = q.presenti.indexOf(k) !== -1 || (nuovo && p.marcatori && p.marcatori[k]);
        return '<div class="pres" data-k="' + esc(k) + '"><label class="check nm"><input type="checkbox" class="pp"' + (pres ? " checked" : "") + '><span><b>' + esc(r.nome + " " + r.cognome) + '</b><small>' + esc(r.ruolo) + '</small></span></label>' +
          '<div class="extra"><span class="stepper" title="Assist"><span class="muted">Assist</span><button type="button" class="meno">−</button><span class="ass">' + ((q.assist || {})[k] || 0) + '</span><button type="button" class="piu">+</button></span>' +
          '<label class="check" title="Ammonizione"><input type="checkbox" class="gg"' + ((q.gialli || []).indexOf(k) !== -1 ? " checked" : "") + '><span class="card-g" style="background:#FFC800"></span></label>' +
          '<label class="check" title="Espulsione"><input type="checkbox" class="rr"' + ((q.rossi || []).indexOf(k) !== -1 ? " checked" : "") + '><span class="card-g" style="background:#FF3C3C"></span></label></div></div>';
      }).join("") + '</div>' +
      '<div class="row-actions"><button class="btn" id="p-salva">Salva presenze</button><span class="muted" id="p-cnt" style="align-self:center"></span></div>';
    function conta() { $("#p-cnt").textContent = $$(".pp:checked", el).length + " presenti"; }
    $$(".pres", el).forEach(function (row) {
      var s = $(".ass", row);
      $(".piu", row).onclick = function () { s.textContent = Number(s.textContent) + 1; $(".pp", row).checked = true; conta(); };
      $(".meno", row).onclick = function () { s.textContent = Math.max(0, Number(s.textContent) - 1); };
      $(".pp", row).onchange = conta;
    });
    conta();
    $("#p-g").onchange = function () { presG = Number(this.value); vPresenze(el); };
    $("#p-salva").onclick = function () {
      var o = { presenti: [], assist: {}, gialli: [], rossi: [] };
      $$(".pres", el).forEach(function (row) {
        var k = row.dataset.k, a = Number($(".ass", row).textContent) || 0;
        if ($(".pp", row).checked) o.presenti.push(k);
        if (a) o.assist[k] = a;
        if ($(".gg", row).checked) o.gialli.push(k);
        if ($(".rr", row).checked) o.rossi.push(k);
      });
      P[presG] = o;
      salvaPresenze().then(function () { vPresenze(el); });
    };
  }

  /* ───────── VISITE ───────── */
  function giornoStr(d) { return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(d); }
  function vVisite(el) {
    el.innerHTML = '<h1 class="t">Visite</h1><p class="lead">Ultimi 30 giorni. Si contano solo numeri, senza cookie né dati personali; le tue visite da qui non contano.</p><p class="muted">Carico…</p>';
    var giorni = []; for (var i = 29; i >= 0; i--) giorni.push(giornoStr(new Date(Date.now() - i * 86400000)));
    db.collection("visite").where(firebase.firestore.FieldPath.documentId(), ">=", giorni[0]).get().then(function (s) {
      var M = {}; s.forEach(function (d) { M[d.id] = d.data(); });
      function somma(k, from) { return giorni.slice(from || 0).reduce(function (t, g) { return t + ((M[g] || {})[k] || 0); }, 0); }
      var tot = somma("pv"), max = Math.max.apply(null, giorni.map(function (g) { return (M[g] || {}).pv || 0; }).concat([1]));
      var mob = somma("d_mobile"), desk = somma("d_desktop"), dev = (mob + desk) || 1;
      var FONTI = [["f_diretto", "Link diretto / app di messaggi"], ["f_instagram", "Instagram"], ["f_facebook", "Facebook"], ["f_google", "Google"], ["f_youtube", "YouTube"], ["f_whatsapp", "WhatsApp"], ["f_app", "Icona sulla Home (web app)"], ["f_altro", "Altri siti"]];
      el.innerHTML = '<h1 class="t">Visite</h1><p class="lead">Ultimi 30 giorni. Si contano solo numeri, senza cookie né dati personali; le tue visite da qui non contano.</p>' +
        '<div class="tiles">' +
          '<div class="tile"><div class="n">' + ((M[giorni[29]] || {}).pv || 0) + '</div><div class="l">Oggi</div></div>' +
          '<div class="tile"><div class="n">' + somma("pv", 23) + '</div><div class="l">Ultimi 7 giorni</div></div>' +
          '<div class="tile"><div class="n">' + tot + '</div><div class="l">Ultimi 30 giorni</div></div>' +
          '<div class="tile"><div class="n">' + somma("uv") + '</div><div class="l">Visitatori diversi</div><div class="s">contati una volta al giorno</div></div>' +
        '</div>' +
        '<div class="card" style="margin-top:14px"><label class="f">Pagine viste al giorno</label><div class="bars">' +
          giorni.map(function (g) { var v = (M[g] || {}).pv || 0; return '<div class="' + (v ? "" : "zero") + '" style="height:' + Math.max(2, v / max * 100) + '%" title="' + g + ': ' + v + '"></div>'; }).join("") +
        '</div><div class="bars-x"><span>' + fData(giorni[0]) + '</span><span>oggi</span></div></div>' +
        '<div class="grid2" style="margin-top:14px">' +
          '<div class="card"><label class="f">Da dove arrivano</label>' + FONTI.map(function (f) { var v = somma(f[0]); return v ? '<div class="kv"><span>' + f[1] + '</span><b>' + v + '</b></div>' : ""; }).join("") + (tot ? "" : '<p class="muted">Ancora nessuna visita.</p>') + '</div>' +
          '<div class="card"><label class="f">Dispositivo</label><div class="split"><i style="width:' + mob / dev * 100 + '%;background:var(--orange)"></i><i style="width:' + desk / dev * 100 + '%;background:rgba(255,255,255,.4)"></i></div>' +
            '<div class="kv"><span>📱 Telefono</span><b>' + Math.round(mob / dev * 100) + '%</b></div><div class="kv"><span>💻 Computer</span><b>' + Math.round(desk / dev * 100) + '%</b></div>' +
            '<label class="f" style="margin-top:16px">Pagine</label><div class="kv"><span>Home</span><b>' + somma("p_home") + '</b></div><div class="kv"><span>Archivio</span><b>' + somma("p_archivio") + '</b></div></div>' +
        '</div>';
    }).catch(function (e) { console.error(e); el.innerHTML = '<h1 class="t">Visite</h1><div class="card"><p>Non riesco a leggere le visite.</p></div>'; });
  }
})();
