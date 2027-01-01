// fonctions.js
// ---------------------------------------------------------------------------
// Fonctions de l'application qu'on peut retirer de l'interface sans supprimer
// leur code ni leurs données.
//
// V2.8 — La carte, le tableau blanc et l'Écran partagé (qui n'affiche que ces
// deux-là) sont retirés pour le moment. Pour les remettre : passer
// CARTE_ET_TABLEAU à true, puis relancer le serveur.
//
// Dans les pages, `class="avec-carte"` marque ce qui disparaît avec eux.
//
// V2.8 — Les dés sont physiques et se lancent à table : ni jet, ni résultat
// dans l'application, qui ne garde que le mana et le stress. Pour remettre les
// jets à l'écran : JETS_DE_DES à true (`class="avec-jets"` dans les pages).
// ---------------------------------------------------------------------------
const CARTE_ET_TABLEAU = false;
const JETS_DE_DES = false;

const PAGES_CARTE = ['/map.html', '/tableau.html', '/ecran.html'];

/** ARCANESYNC_CARTE=1 les remet le temps d'un lancement (tests de la carte). */
function carteEtTableau() {
  return CARTE_ET_TABLEAU || process.env.ARCANESYNC_CARTE === '1';
}

/** ARCANESYNC_JETS=1 les remet le temps d'un lancement (tests des jets). */
function jetsDeDes() {
  return JETS_DE_DES || process.env.ARCANESYNC_JETS === '1';
}

/** À brancher avant les fichiers statiques. */
function brancher(app) {
  // Lu par les pages avant leur affichage.
  app.get('/fonctions.js', (req, res) => {
    const actif = carteEtTableau();
    const jets = jetsDeDes();
    res.type('js').set('Cache-Control', 'no-store').send(
      `window.ArcaneFonctions = { carteEtTableau: ${actif}, jets: ${jets} };\n`
      + `document.documentElement.classList.toggle('sans-carte', ${!actif});\n`
      + `document.documentElement.classList.toggle('sans-jets', ${!jets});\n`);
  });
  // Un favori ou un onglet resté ouvert ramène à l'accueil.
  app.use((req, res, next) => {
    if (carteEtTableau() || !PAGES_CARTE.includes(req.path.toLowerCase())) return next();
    res.set('Cache-Control', 'no-store').redirect(302, '/index.html');
  });
}

module.exports = { carteEtTableau, jetsDeDes, brancher, PAGES_CARTE };
