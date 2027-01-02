// V2.8 — Une séance à la table, avec l'application telle que livrée (ni carte, ni
// jets) : télé, téléphone du joueur et combat du MJ, sans ordre du tour.
module.exports = {
  nom: 'À la table : télé, téléphone, combat du MJ, campement',
  sansCarte: true,
  async executer({ page, verifier, api, definirCodeMj, joueur, session }) {
    const mj = await definirCodeMj();
    const ID = joueur.id;
    await api('PUT', '/api/stress', { niveau: 0 }, mj);
    await api('POST', '/api/combat/terminer', {}, mj);
    await api('POST', '/api/session/player', { id: ID, nouvellesDonnees: {
      stats: { ...joueur.stats, magie: 60 }, hp: { max: 30, current: 30 }, mana: { max: 50, current: 50 },
      spells: [{ nom: 'Boule de feu', degats: '', niveau: '2' }],
      armure: { type: 'Armure moyenne', resistance: '1d2 + 1', durabilite: { max: 12, current: 12 } }
    } }, mj);
    const ogre = (await api('POST', '/api/mobs', { nom: 'Ogre secret', hp: { max: 47, current: 47 } }, mj)).donnees.mob;
    await api('POST', '/api/mobs', { nom: 'Loup gris', hp: { max: 10, current: 10 } }, mj);
    const clic = selecteur => page.evaluer(`document.querySelector(${JSON.stringify(selecteur)}).click()`);
    const colonne = `.tele-joueur[data-id="${ID}"]`;

    // --- Télé ------------------------------------------------------------------------------------
    await page.largeur(1920);
    await page.ouvrir('tele.html');
    await page.attendre(`!!document.querySelector('${colonne}')`, 30);
    const visible = await page.evaluer('document.body.innerText');
    verifier(!/Ogre secret|Loup gris|adversaire|\b47\b/i.test(visible), 'télé : rien sur les adversaires');
    verifier(!JSON.stringify((await api('GET', '/api/tele')).donnees).includes('Ogre secret'), 'télé : le serveur ne les envoie pas non plus');
    verifier(!/round|ordre du tour/i.test(visible), 'télé : pas d\'ordre du tour');
    await api('POST', '/api/session/player', { id: ID, nouvellesDonnees: { hp: { current: 5 }, bonus_vie: 4 } });
    verifier(await page.attendre(`document.querySelector('${colonne} .tele-pv').textContent.replace(/\\s/g, '') === '5+4/30PV' && document.querySelector('${colonne} .tele-etat').textContent === 'Mal en point'`, 20),
      'télé : PV, vie bonus et état de santé en direct');
    verifier(await page.evaluer(`!!document.querySelector('${colonne} .jauge.hp .jauge-bonus')`), 'télé : la vie bonus au bout de la barre');
    await page.capture('table-tele.png');

    // --- Téléphone : un sort, réussi ou raté avec de vrais dés -----------------------------------
    await page.largeur(390);
    await page.ouvrir(`interface_jeu.html?PlayerId=${encodeURIComponent(ID)}`);
    await page.attendre("!!document.querySelector('[data-groupe=\"sorts\"] .sort')", 30);
    verifier(await page.evaluer("document.getElementById('jets-panel').offsetParent === null && !document.querySelector('[data-action]')"), 'téléphone : aucun jet dans l\'application');
    await clic('.ressource[data-ressource="hp"]');
    await clic('#clavier [data-touche="6"]');
    await clic('#clavier [data-sens="-1"]');
    verifier(await page.attendre("document.querySelector('.ressource-texte').textContent === '3/30'", 20) && session(ID).hp.current === 3 && session(ID).bonus_vie === 0,
      'téléphone : 6 dégâts, 4 de vie bonus puis 2 PV');
    await clic('[data-groupe="sorts"] .sort');
    const cout = await page.evaluer("Number(document.querySelector('[data-issue=\"1\"]').textContent.match(/\\d+/)[0])");
    await page.capture('table-sort.png');
    await clic('[data-issue="0"]');
    await page.attendre("!document.getElementById('feuille-sort').open", 20);
    verifier(session(ID).mana.current === 50 - Math.floor(cout / 2), `téléphone : sort raté, la moitié du mana (${cout})`);
    await clic('[data-groupe="sorts"] .sort');
    await clic('[data-issue="1"]');
    await page.attendre("!document.getElementById('feuille-sort').open", 20);
    verifier(session(ID).mana.current === 50 - Math.floor(cout / 2) - cout, 'téléphone : sort réussi, tout le mana');
    await api('POST', '/api/session/player', { id: ID, nouvellesDonnees: { hp: { current: 0 } } }, mj);
    verifier(await page.attendre("!document.getElementById('jeu-survie').hidden", 20), 'téléphone : à 0 PV, les cases d\'agonie apparaissent');

    // --- MJ : le combat se mène sans jamais toucher à l'ordre du tour ------------------------------
    await page.largeur(1500);
    await page.ouvrir('mj.html');
    const rang = `.rang[data-cle="mob:${ogre.id}"]`;
    verifier(await page.attendre(`!!document.querySelector('${rang}')`, 30), 'MJ : les adversaires sont dans le combat');
    verifier(await page.evaluer("!document.getElementById('combat-ordre').checked && document.getElementById('initiative-management').hidden && document.getElementById('combat-suivant').hidden"),
      'MJ : ordre du tour éteint par défaut, rien ne le réclame');
    const pvOgre = async () => (await api('GET', '/api/mobs', null, mj)).donnees.find(m => m.id === ogre.id)?.hp.current;
    await page.evaluer(`(() => { const c = document.querySelector('${rang} [data-champ="current"]'); c.focus(); c.value = '-12'; c.blur(); })()`);
    await page.attendre('false', 4);
    verifier(await pvOgre() === 35, 'MJ : 12 dégâts retirés');
    const monRang = `.rang[data-cle="player:${ID}"]`;
    const palier = attendu => page.attendre(`document.querySelector('${monRang} .palier[aria-pressed="true"]')?.dataset.palier === '${attendu}'`, 20);
    for (let i = 0; i < 4; i++) { await clic(`${monRang} [data-armure-pas="-1"]`); await page.attendre('false', 3); }
    verifier(await palier(1) && session(ID).armure.durabilite.current === 8, 'MJ : au 4e coup, l\'armure moyenne passe à « moyennement endommagée »');
    await clic(`${monRang} [data-palier="2"]`);
    verifier(await palier(2) && session(ID).armure.durabilite.current === 4, 'MJ : un autre état de l\'armure se choisit d\'un clic');
    await page.capture('table-mj.png');

    await clic(`${rang} [data-reserve="1"]`);
    verifier(await page.attendre(`!document.querySelector('${rang}')`, 20), 'MJ : une créature en réserve quitte le combat');

    // --- Campement et rideau, choisis par le MJ ------------------------------------------------------
    await page.ouvrir('mj.html');
    await page.attendre("!!document.querySelector('#tele-vues [data-vue=\"campement\"]')", 20);
    await clic('#tele-vues [data-vue="campement"]');
    await page.attendre('false', 4);
    await page.ouvrir('tele.html');
    verifier(await page.attendre("document.getElementById('tele-corps').classList.contains('tele-campement')", 20), 'télé : vue Campement');
    const camp = await page.evaluer("document.getElementById('tele-corps').textContent");
    verifier(/Confiance [IV]+/.test(camp) && /Coin détente et lecture/.test(camp) && !/prochain réveil/i.test(camp),
      'télé : une étiquette par poste, la confiance résumée, plus de « prochain réveil »');
    await page.capture('table-campement.png');
    // L'image du campement suit les achats en direct.
    const enPlace = async () => page.evaluer("lieux.campement.scene.then(s => s ? s.etat().couches.sort().join() : 'sans image')");
    const attendu = async liste => { for (let i = 0; i < 40; i++) { const vu = await enPlace(); if (vu === liste) return true; await page.attendre('false', 3); } return false; };
    await api('PUT', '/api/campement', { confiance: 2, postes: { atelier: 0, repos: 0, feu: 0, securite: 0, detente: 0 }, classes: [] }, mj);
    verifier(await attendu('atelier0,detente0,feu0,repos0,securite0'), 'télé : au départ, chaque poste montre son niveau 0');
    await api('PUT', '/api/tele', { zone: 'feu' }, mj);
    verifier(await page.attendre("lieux.campement.scene.then(s => s.etat().zone === 'feu')", 20), 'télé : gros plan choisi par le MJ');
    await api('PUT', '/api/campement', { postes: { repos: 2 } }, mj);
    verifier(await page.attendre("lieux.campement.scene.then(s => s.etat().zone === 'repos' && s.etat().chantier)", 60), 'télé : un niveau gagné se construit en gros plan');
    verifier(await page.attendre("!document.getElementById('camp-annonce').hidden && document.getElementById('camp-annonce').textContent.includes('Niveau 2 atteint')", 80)
      && await attendu('atelier0,detente0,feu0,repos2,securite0'), 'télé : un niveau gagné est annoncé et apparaît dans l\'image');
    const fiche = "document.querySelector('#camp-fiche')?.textContent || ''";
    verifier(await page.attendre(`(t => t.includes('Chacun a une tente') && t.includes('+4 PV bonus') && t.includes('Prochain stade') && t.includes('+7 PV bonus'))(${fiche})`, 20), 'télé : la vue s\'approche de la zone, avec son bonus et le prochain stade');
    verifier(await page.evaluer("lieux.campement.scene.then(s => s.etat().zone)") === 'repos' && await page.attendre("lieux.campement.scene.then(s => !s.etat().zone && !document.querySelector('#camp-fiche'))", 60), 'télé : trois secondes après la construction, retour à tout le campement');
    verifier((await api('GET', '/api/tele', undefined, mj)).donnees?.zone === null, 'télé : le MJ ne garde pas un gros plan qui n\'est plus affiché');
    await api('PUT', '/api/tele', { zone: 'feu' }, mj);
    verifier(await page.attendre(`(t => t.includes('Feu de camp') && t.includes('10 PO'))(${fiche})`, 20) && await page.evaluer("lieux.campement.scene.then(s => s.etat().zone)") === 'feu', 'télé : le MJ montre une zone, avec le prix du prochain stade');
    await clic('[data-ensemble]');
    verifier(await page.attendre("document.querySelectorAll('.camp-etiquette').length === 5 && document.getElementById('camp-bilan').textContent.includes('+4 PV')", 20), 'télé : retour à tout le campement, bonus résumés en bas');
    await api('PUT', '/api/tele', { zone: 'confiance' }, mj);
    verifier(await page.attendre("/relancer le jet de perception/.test(document.getElementById('camp-confiance')?.textContent)", 20), 'télé : le MJ montre la confiance et ses avantages');

    // --- Base principale : une vieille maison, pièce par pièce ------------------------------------------
    await api('PUT', '/api/tele', { vue: 'base', zone: null }, mj);
    verifier(await page.attendre("lieux.base.scene && lieux.base.scene.then(s => s && !document.getElementById('base-scene').hidden && document.getElementById('camp-scene').hidden)", 60)
      && await page.evaluer("[...document.querySelectorAll('.camp-etiquette strong')].map(x => x.textContent).join()") === 'Salle commune,Chambre,Stockage,Cuisine,Atelier', 'télé : la base principale montre ses cinq pièces');
    await page.attendre('false', 8);
    await page.capture('table-base.png');
    await clic('[data-voir="cuisine"]');
    verifier(await page.attendre(`(t => t.includes('Cuisine') && t.includes('Niveau 0') && t.includes('Prochain stade à venir'))(${fiche})`, 20) && await page.evaluer("lieux.base.scene.then(s => s.etat().zone)") === 'cuisine', 'télé : gros plan sur une pièce, prochain stade à venir');
    await page.ouvrir('mj.html#base-management');
    verifier(await page.attendre("document.querySelectorAll('#base-contenu .camp-poste').length === 5 && document.querySelector('#tele-vues [data-vue=\"base\"]').getAttribute('aria-pressed') === 'true'", 30)
      && await page.evaluer("[...document.querySelectorAll('#base-contenu [data-rang]')].every(b => b.disabled === (b.dataset.rang !== '0'))"), 'MJ : cinq pièces, niveaux pas encore écrits grisés');
    await clic('#base-contenu [data-montrer="base:atelier"]');
    verifier(await page.attendre("document.querySelector('[data-montrer=\"base:atelier\"]').getAttribute('aria-pressed') === 'true' && document.querySelector('[data-montrer=\"campement:atelier\"]').getAttribute('aria-pressed') === 'false'", 20)
      && (await api('GET', '/api/tele', undefined, mj)).donnees.zone === 'atelier', 'MJ : l\'atelier de la base, pas celui du campement, part sur la télé');
    await page.ouvrir('tele.html');

    await api('PUT', '/api/tele', { vue: 'rideau', message: 'On reprend dans dix minutes' }, mj);
    verifier(await page.attendre("!document.getElementById('tele-rideau').hidden && document.getElementById('tele-message').textContent.includes('dix minutes')", 20), 'télé : rideau et message');

    // --- Fin du combat ---------------------------------------------------------------------------------
    await api('PUT', '/api/tele', { vue: 'joueurs' }, mj);
    await page.ouvrir('mj.html');
    await page.attendre("document.querySelectorAll('.rang').length > 0", 30);
    await clic('#combat-terminer');
    await page.attendre('false', 4);
    verifier((await api('GET', '/api/mobs', null, mj)).donnees.every(m => m.cache), 'MJ : « Terminer le combat » vide la liste des adversaires');
    verifier(await pvOgre() === 35, 'MJ : les créatures vivantes restent en réserve');
  }
};
