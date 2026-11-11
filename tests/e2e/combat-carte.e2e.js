// Combat (V2.6) : « Suivant » / « Précédent » depuis la carte MJ, et
// « À vous de jouer » sur l'Interface de Jeu du joueur dont c'est le tour.
module.exports = {
  nom: 'Combat : barre de la carte MJ et « À vous de jouer »',
  async executer({ page, verifier, api, definirCodeMj, lireJson }) {
    const mj = await definirCodeMj();
    const [premier, second] = lireJson('data.json');
    const creature = (await api('POST', '/api/mobs', { nom: 'Ogre', hp: { max: 30, current: 30 } }, mj)).donnees.mob;
    const tapi = (await api('POST', '/api/mobs', { nom: 'Ombre tapie', hp: { max: 5, current: 5 } }, mj)).donnees.mob;

    // --- Carte MJ : barre de combat -------------------------------------------------------------
    await page.ouvrir('map.html');
    await page.attendre('!!window.ArcaneRendu?.state.map', 30);
    verifier(await page.evaluer("document.getElementById('combat-barre').hidden"), 'carte MJ : pas de barre de combat hors combat');
    await api('POST', '/api/initiative/demarrer', { entrees: [
      { kind: 'player', entityId: premier.id, nom: premier.nom, valeur: 20 },
      { kind: 'mob', entityId: creature.id, nom: creature.nom, valeur: 15 },
      { kind: 'player', entityId: second.id, nom: second.nom, valeur: 10 }
    ] }, mj);
    const actif = "document.getElementById('combat-actif').textContent";
    verifier(await page.attendre(`!document.getElementById('combat-barre').hidden && ${actif}.includes(${JSON.stringify(premier.nom)})`, 20)
      && await page.evaluer("document.getElementById('combat-round').textContent === '1'"),
    `carte MJ : barre de combat (round 1, ${premier.nom} joue)`);
    await page.capture('combat-carte.png', '.map-header');
    const tour = async () => (await api('GET', '/api/initiative', null, mj)).donnees.tour;
    await page.cliquer('#combat-suivant');
    verifier(await page.attendre(`${actif}.includes('Ogre')`, 20) && await tour() === 1, 'carte MJ : « Suivant ▶ » passe au combattant suivant');
    verifier(await page.evaluer(`window.ArcaneRendu.state.actifId === 'mob:${creature.id}'`), 'carte MJ : l\'anneau doré suit');
    await page.cliquer('#combat-precedent');
    verifier(await page.attendre(`${actif}.includes(${JSON.stringify(premier.nom)})`, 20) && await tour() === 0, 'carte MJ : « ◀ » revient au précédent');
    if (await page.evaluer(`!!window.ArcaneRendu.state.map.tokens['player:${premier.id}']`)) {
      await page.cliquer('#combat-actif');
      verifier(await page.attendre(`window.ArcaneRendu.state.selectedId === 'player:${premier.id}'`, 10), 'carte MJ : un clic sur le nom sélectionne son pion');
    }

    // --- Interface de Jeu : « À vous de jouer » ------------------------------------------------
    await page.ouvrir(`interface_jeu.html?PlayerId=${encodeURIComponent(second.id)}`);
    await page.attendre("document.getElementById('player_name')?.value !== ''", 30);
    await page.evaluer('window.__vibrations = []; navigator.vibrate = motif => { window.__vibrations.push(motif); return true; }');
    const bandeau = "document.getElementById('votre-tour')";
    verifier(await page.attendre(`${bandeau}.hidden === true`, 10), 'joueur : pas de bandeau quand ce n\'est pas son tour');
    await api('POST', '/api/initiative/suivant', {}, mj);   // l'Ogre
    await page.attendre('false', 3);
    verifier(await page.evaluer(`${bandeau}.hidden === true && window.__vibrations.length === 0`), 'joueur : rien pendant le tour d\'une créature');
    await api('POST', '/api/initiative/suivant', {}, mj);   // son tour
    verifier(await page.attendre(`${bandeau}.hidden === false`, 20)
      && await page.evaluer(`${bandeau}.textContent.includes('À vous de jouer') && document.getElementById('votre-tour-round').textContent === 'Round 1'`),
    'joueur : bandeau « ⚔️ À vous de jouer ! » (Round 1) quand son tour commence');
    verifier(await page.evaluer('window.__vibrations.length === 1 && document.title.startsWith("⚔️ À vous !")'), 'joueur : une vibration, et le titre de l\'onglet le signale');
    await page.capture('votre-tour.png');
    // Une mise à jour de l'initiative pendant son tour ne revibre pas.
    await api('POST', '/api/initiative/cacher', { id: `mob:${creature.id}` }, mj);
    await page.attendre('false', 3);
    verifier(await page.evaluer(`${bandeau}.hidden === false && window.__vibrations.length === 1`), 'joueur : pas de nouvelle vibration pendant son tour');
    await api('POST', '/api/initiative/suivant', {}, mj);   // round 2 : le premier
    verifier(await page.attendre(`${bandeau}.hidden === true`, 20) && await page.evaluer('!document.title.startsWith("⚔️")'),
      'joueur : le bandeau disparaît quand son tour se termine');

    // Une créature cachée qui joue ne révèle rien au joueur.
    await api('POST', '/api/initiative/demarrer', { entrees: [
      { kind: 'mob', entityId: tapi.id, nom: tapi.nom, valeur: 30, cache: true },
      { kind: 'player', entityId: second.id, nom: second.nom, valeur: 10 }
    ] }, mj);
    await page.attendre('false', 3);
    verifier(await page.evaluer(`${bandeau}.hidden === true && !document.body.innerHTML.includes('Ombre tapie')`), 'joueur : une créature cachée qui joue ne révèle rien');
    await api('POST', '/api/initiative/suivant', {}, mj);
    verifier(await page.attendre(`${bandeau}.hidden === false`, 20), 'joueur : son tour après la créature cachée est bien signalé');
    await api('POST', '/api/initiative/terminer', {}, mj);
    verifier(await page.attendre(`${bandeau}.hidden === true`, 20), 'joueur : fin du combat, plus de bandeau');
  }
};
