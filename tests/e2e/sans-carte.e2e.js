// V2.8 — L'application telle que livrée : carte, tableau blanc et Écran retirés.
module.exports = {
  nom: 'Sans carte ni tableau blanc — rien n\'y mène plus',
  sansCarte: true,
  async executer({ page, BASE, api, lireJson, joueur, verifier, definirCodeMj }) {
    const mj = await definirCodeMj();
    const visibles = `[...document.querySelectorAll('a, button, label, h1, h2, h3, h4, p, span, th, strong')]
      .filter(e => e.getClientRects().length)`;
    const mots = `${visibles}.filter(e => !e.children.length || e.matches('a, p')).map(e => (e.innerText + ' ' + e.title).trim())
      .filter(t => /(tableau blanc|écran|\\bcarte\\b)/i.test(t))`;
    const liens = `${visibles}.filter(e => /(map|tableau|ecran)\\.html/.test(e.getAttribute('href') || '')).length`;

    await api('POST', '/api/mobs', { nom: 'Loup', hp: { max: 10, current: 10 } }, mj);
    const id = encodeURIComponent(joueur.id);
    for (const adresse of ['index.html', 'selecte_player.html', 'create_player.html', `interface_jeu.html?PlayerId=${id}`,
      `fiche_perso.html?PlayerId=${id}`, 'mj.html', 'modification.html']) {
      await page.ouvrir(adresse);
      await page.attendre('false', 5);
      const reste = await page.evaluer(mots);
      verifier(await page.evaluer(liens) === 0 && !reste.length, `${adresse.split('?')[0]} : ni lien ni mention (${JSON.stringify(reste)})`);
    }

    await page.ouvrir('index.html');
    await page.capture('sans-carte-accueil.png');
    await page.ouvrir('modification.html#rencontres');
    await page.attendre("document.querySelector('#onglets .actif')", 20);
    await page.attendre('false', 3);
    verifier(await page.evaluer("document.querySelector('#onglets .actif').dataset.onglet !== 'rencontres'"), 'Données de jeu : les rencontres ne s\'ouvrent plus');

    for (const nom of ['map.html', 'tableau.html?role=mj', 'ecran.html']) {
      const reponse = await fetch(`${BASE}/${nom}`, { redirect: 'manual' });
      verifier(reponse.status === 302 && reponse.headers.get('location') === '/index.html', `${nom} : ramène à l'accueil`);
    }

    // Le combat se mène toujours depuis la page MJ.
    await page.ouvrir('mj.html');
    await page.attendre("document.querySelectorAll('#initiative-preparation-liste tr[data-kind]').length > 0", 20);
    await page.evaluer("document.getElementById('initiative-demarrer').click()");
    verifier(await page.attendre("!document.getElementById('initiative-combat').hidden", 20), 'page MJ : le combat se lance sans la carte');
    await page.evaluer('scrollTo(0, 0)');
    await page.capture('sans-carte-mj.png');
    verifier(Object.keys(lireJson('maps.json')).length > 0, 'les cartes enregistrées sont conservées');
  }
};
