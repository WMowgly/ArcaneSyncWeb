// Page MJ stable (V2.3) : les listes reconstruites à chaque mise à jour ne
// font plus perdre la quantité saisie, les notes ouvertes ni le champ actif.
module.exports = {
  nom: 'Page MJ stable pendant les mises à jour',
  async executer({ page, verifier, api, definirCodeMj, lireJson }) {
    const mj = await definirCodeMj();
    const [premier, second] = lireJson('data.json');
    const pvDe = id => lireJson('session.json').players[id].hp;
    const mob = (await api('POST', '/api/mobs', { nom: 'Gobelin stable', hp: { max: 30, current: 30 } }, mj)).donnees.mob;

    await page.ouvrir('mj.html');
    await page.onglet('players-management');
    const carte = `#joueurs-list .card[data-id="${premier.id}"]`;
    const carteMob = `#active-mobs-list [data-id="${mob.id}"]`;
    await page.attendre(`!!document.querySelector('${carte}') && !!document.querySelector('${carteMob}')`, 40);
    const valeur = selecteur => page.evaluer(`document.querySelector(${JSON.stringify(selecteur)}).value`);

    const pvJoueur = `${carte} [data-ressource="hp"] [data-champ="current"]`, pvMob = `${carteMob} [data-ressource="hp"] [data-champ="current"]`;
    const ecrire = (selecteur, texte) => page.evaluer(`(() => { const c = document.querySelector(${JSON.stringify(selecteur)}); c.focus(); c.value = '${texte}'; })()`);
    const quitter = () => page.evaluer('document.activeElement.blur()');

    // Le MJ tape « -7 » ; un JOUEUR modifie ses PV pendant ce temps.
    await page.evaluer(`document.querySelector('${carte} details').open = true`);
    await ecrire(pvJoueur, '-7');
    await api('POST', '/api/session/player', { id: second.id, nouvellesDonnees: { hp: { current: Math.max(0, pvDe(second.id).current - 1) } } });
    await page.attendre('false', 6);
    verifier(await valeur(pvJoueur) === '-7', 'joueurs : la saisie en cours reste après l\'action d\'un joueur');
    verifier(await page.evaluer(`document.querySelector('${carte} details').open`), 'joueurs : les notes ouvertes restent ouvertes');
    verifier(await page.evaluer(`document.activeElement === document.querySelector(${JSON.stringify(pvJoueur)})`),
      'joueurs : le champ en cours de saisie garde le curseur');

    // « -7 » retire 7 PV ; une valeur seule remplace les PV.
    const avant = pvDe(premier.id).current;
    await quitter();
    verifier(await page.attendre(`document.querySelector(${JSON.stringify(pvJoueur)}).value === '${Math.max(0, avant - 7)}'`, 20)
      && pvDe(premier.id).current === Math.max(0, avant - 7), `joueurs : « -7 » retire 7 PV (${avant} → ${pvDe(premier.id).current})`);
    await ecrire(pvJoueur, '3');
    await quitter();
    await page.attendre('false', 6);
    verifier(pvDe(premier.id).current === 3, 'joueurs : la valeur tapée remplace les PV');

    // Créatures : même compteur, avec les boutons.
    const pvServeur = async () => (await api('GET', '/api/mobs', null, mj)).donnees.find(m => m.id === mob.id).hp.current;
    for (let i = 0; i < 3; i++) await page.evaluer(`document.querySelector('${carteMob} [data-ressource="hp"] [data-pas="-1"]').click()`);
    verifier(await valeur(pvMob) === '27', 'créatures : les appuis se voient tout de suite');
    await page.attendre('false', 8);
    verifier(await pvServeur() === 27, 'créatures : trois appuis sur « − », trois PV de moins');
  }
};
