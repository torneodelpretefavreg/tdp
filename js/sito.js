/* Futsal Fabbrico — collegamento del sito pubblico a Firebase (senza librerie: API REST di Firestore).
   - leggiStagione(): legge i dati aggiornati dall'area riservata
   - contaVisita(pagina): conta la visita (solo contatori, niente cookie né dati personali) */
(function () {
  "use strict";
  var cfg = window.FUTSAL_FIREBASE;
  function base() { return (cfg.emulatore ? "http://localhost:8080" : "https://firestore.googleapis.com") + "/v1/projects/" + cfg.projectId + "/databases/(default)/documents"; }

  window.leggiStagione = function () {
    if (!cfg || !window.fetch) return Promise.resolve(null);
    return fetch(base() + "/sito/stagione?key=" + cfg.apiKey, { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (doc) {
        var j = doc && doc.fields && doc.fields.json && doc.fields.json.stringValue;
        return j ? JSON.parse(j) : null;
      })
      .catch(function () { return null; });
  };

  function giorno() { return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(new Date()); }
  function provenienza() {
    var app = window.navigator.standalone === true || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
    if (app) return "f_app";
    var r = document.referrer || "";
    if (!r) return "f_diretto";
    var h = ""; try { h = new URL(r).hostname; } catch (e) { return "f_altro"; }
    if (h === location.hostname) return null;
    if (/google\./.test(h)) return "f_google";
    if (/instagram\./.test(h)) return "f_instagram";
    if (/facebook\.|fb\./.test(h)) return "f_facebook";
    if (/youtube\./.test(h)) return "f_youtube";
    if (/whatsapp\./.test(h)) return "f_whatsapp";
    return "f_altro";
  }

  window.contaVisita = function (pagina) {
    if (!cfg || !window.fetch) return;
    if (/[?&]nocount\b/.test(location.search)) return;
    try { if (localStorage.getItem("futsal_staff") === "1") return; } catch (e) {}
    var day = giorno();
    var campi = ["pv", "p_" + pagina, /Mobi|Android|iPhone/.test(navigator.userAgent) ? "d_mobile" : "d_desktop"];
    var f = provenienza(); if (f) campi.push(f);
    try {
      if (localStorage.getItem("futsal_visto") !== day) { campi.push("uv"); localStorage.setItem("futsal_visto", day); }
    } catch (e) {}
    var name = "projects/" + cfg.projectId + "/databases/(default)/documents/visite/" + day;
    var body = { writes: [{ update: { name: name, fields: {} }, updateMask: { fieldPaths: [] },
      updateTransforms: campi.map(function (c) { return { fieldPath: c, increment: { integerValue: "1" } }; }) }] };
    fetch(base().replace(/\/documents$/, "/documents:commit") + "?key=" + cfg.apiKey,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true })
      .catch(function () {});
  };
})();
