# Futsal Fabbrico · sito

- Sito: <https://torneodelpretefavreg.github.io/tdp/>
- Area riservata: <https://torneodelpretefavreg.github.io/tdp/area.html> (si entra con email e password create in Firebase)

## Come funziona

I dati della stagione (calendario, risultati, marcatori, classifica, rosa) stanno nel **Firebase del Futsal** (progetto `futsal-fabbrico`), documento `sito/stagione`.

- Dall'**area riservata** si inseriscono risultati e classifica: appena salvati, il sito li mostra.
- Ogni 30 minuti GitHub copia i dati in `js/stagione.js` (`scripts/sincronizza.mjs`): è la copia di riserva che il sito usa se Firebase non risponde.
- **Presenze, assist e cartellini** stanno in `privato/presenze` e li vede solo lo staff, insieme alle **statistiche**.
- **Visite**: il sito conta le visite in `visite/AAAA-MM-GG` (un documento al giorno, solo contatori, senza cookie né dati personali).

## Regole di Firebase

Le regole sono in `firebase/regole.rules`: vanno incollate in Console Firebase → *futsal-fabbrico* → Firestore Database → Regole → Pubblica.
Per far entrare una persona nuova: crearla in Authentication → Users e aggiungere la sua email nell'elenco in cima alle regole.

## File

| File | A cosa serve |
|---|---|
| `index.html`, `archivio.html` | pagine pubbliche |
| `area.html`, `js/area.js` | area riservata |
| `js/stagione.js` | copia di riserva dei dati (riscritta da GitHub) |
| `js/sito.js` | lettura dei dati e conteggio visite per le pagine pubbliche |
| `js/firebase-config.js` | configurazione del progetto Firebase |
| `css/tema.css`, `fonts/` | grafica e caratteri (licenza OFL) |
| `tdp_early.html`, `risultati.html` | Torneo del Prete |
