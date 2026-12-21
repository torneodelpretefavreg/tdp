// Copia i dati della stagione da Firebase (sito/stagione) in js/stagione.js, la copia di riserva del sito.
// La usa GitHub ogni 30 minuti; si può lanciare anche a mano: node scripts/sincronizza.mjs
import fs from "node:fs";
const cfgTxt = fs.readFileSync("js/firebase-config.js", "utf8");
const m = cfgTxt.match(/window\.FUTSAL_FIREBASE\s*=\s*(\{[\s\S]*?\});/);
if (!m) { console.log("Firebase non ancora configurato: niente da fare."); process.exit(0); }
const cfg = JSON.parse(m[1]);
const url = `${process.env.FIRESTORE_BASE || "https://firestore.googleapis.com"}/v1/projects/${cfg.projectId}/databases/(default)/documents/sito/stagione?key=${cfg.apiKey}`;
const r = await fetch(url);
if (r.status === 404) { console.log("Nessun dato ancora salvato in Firebase."); process.exit(0); }
if (!r.ok) { console.error("Lettura non riuscita:", r.status, await r.text()); process.exit(1); }
const doc = await r.json();
const json = doc?.fields?.json?.stringValue;
if (!json) { console.log("Documento senza dati."); process.exit(0); }
const D = JSON.parse(json);
const file = "js/stagione.js";
const old = fs.readFileSync(file, "utf8");
const vecchio = (old.match(/"aggiornato":\s*"([^"]+)"/) || [])[1] || "";
if ((D.aggiornato || "") <= vecchio) { console.log("La copia è già aggiornata (" + vecchio + ")."); process.exit(0); }
const head = old.slice(0, old.indexOf("window.FUTSAL_DATI"));
fs.writeFileSync(file, head + "window.FUTSAL_DATI = " + JSON.stringify(D, null, 1) + ";\n");
console.log("Copia aggiornata ai dati del " + D.aggiornato);
