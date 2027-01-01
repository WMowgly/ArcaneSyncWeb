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
// ---------------------------------------------------------------------------
const CARTE_ET_TABLEAU = false;

const PAGES_CARTE = ['/map.html', '/tableau.html', '/ecran.html'];

/** ARCANESYNC_CARTE=1 les remet le temps d'un lancement (tests de la carte). */
function carteEtTableau() {
  return CARTE_ET_TABLEAU || process.env.ARCANESYNC_CARTE === '1';
}

/** À brancher avant les fichiers statiques. */
function brancher(app) {
  // Lu par les pages avant leur affichage.
  app.get('/fonctions.js', (req, res) => {
    const actif = carteEtTableau();
    res.type('js').set('Cache-Control', 'no-store').send(
      `window.ArcaneFonctions = { carteEtTableau: ${actif} };\n`
      + `document.documentElement.classList.toggle('sans-carte', ${!actif});\n`);
  });
  // Un favori ou un onglet resté ouvert ramène à l'accueil.
  app.use((req, res, next) => {
    if (carteEtTableau() || !PAGES_CARTE.includes(req.path.toLowerCase())) return next();
    res.set('Cache-Control', 'no-store').redirect(302, '/index.html');
  });
}

module.exports = { carteEtTableau, brancher, PAGES_CARTE };
