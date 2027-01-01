// Combat (V2.6) : « Suivant » / « Précédent » depuis la carte MJ, et
// « À vous de jouer » sur l'Interface de Jeu du joueur dont c'est le tour.
module.exports = {
  nom: 'Combat : barre de la carte MJ (l\'ordre du tour reste chez le MJ)',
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

    // --- Interface de Jeu : l'ordre du tour reste chez le MJ -----------------------------------
    await page.ouvrir(`interface_jeu.html?PlayerId=${encodeURIComponent(second.id)}`);
    await page.attendre(`document.getElementById('jeu-nom').textContent === ${JSON.stringify(second.nom)}`, 30);
    await api('POST', '/api/initiative/suivant', {}, mj);
    await api('POST', '/api/initiative/suivant', {}, mj);
    await page.attendre('false', 3);
    verifier(await page.evaluer("!/à vous de jouer|round/i.test(document.body.innerText)"), 'joueur : aucune trace de l\'ordre du tour');
    await api('POST', '/api/initiative/terminer', {}, mj);
  }
};
