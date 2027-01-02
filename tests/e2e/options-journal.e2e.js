// V2.7 : thèmes (⚙️ Options, thème de l'Écran choisi par le MJ), page MJ
// plus courte, journal de partie, Interface de Jeu sans « Sauvegarder »,
// « Supprimer » rangé dans ⋯, création vérifiée, statuts à durée.
module.exports = {
  nom: 'Thèmes, page MJ, journal, Interface de Jeu, création, statuts à durée',
  async executer({ page, verifier, api, definirCodeMj, lireJson, joueur }) {
    const mj = await definirCodeMj();
    const mapId = (await api('GET', '/api/map/active', null, mj)).donnees.activeMapId;

    // --- Thèmes ---------------------------------------------------------------------------------
    // Le menu reste dans l'écran et ses quatre thèmes sont cliquables (accueil, page MJ avec
    // son sommaire collant), sur PC comme sur téléphone.
    const menuLisible = `(() => {
      document.querySelector('.options-bouton').click();
      const p = document.querySelector('.options-panneau').getBoundingClientRect();
      return [...document.querySelectorAll('[data-theme-choix]')].every(b => {
        const r = b.getBoundingClientRect();
        const dessus = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return r.left >= p.left && r.right <= p.right && r.right <= innerWidth && b.contains(dessus);
      });
    })()`;
    for (const largeur of [1500, 390]) {
      await page.largeur(largeur);
      for (const url of ['index.html', 'mj.html']) {
        await page.ouvrir(url);
        await page.attendre("!!document.querySelector('.options-bouton')", 20);
        verifier(await page.evaluer(menuLisible), `Options (${url}, ${largeur} px) : les quatre thèmes tiennent dans le menu et sont cliquables`);
      }
    }
    await page.largeur(1500);
    await page.ouvrir('map.html');
    await page.attendre('!!window.ArcaneRendu?.state.map', 30);
    await page.cliquer('#js-options .options-bouton');
    verifier(await page.attendre("!document.querySelector('.options-panneau').hidden", 10), 'Options : le menu ⚙️ s\'ouvre depuis la barre de navigation');
    await page.evaluer("document.querySelector('[data-theme-choix=\"nuit\"]').click()");
    verifier(await page.evaluer("document.documentElement.dataset.theme === 'nuit' && localStorage.getItem('arcanesync-theme') === 'nuit'"),
      'Options : le thème Nuit s\'applique et est mémorisé');
    const fondNuit = await page.evaluer('getComputedStyle(document.body).backgroundColor');
    verifier(fondNuit === 'rgb(23, 19, 15)', `Nuit : fond de page sombre (${fondNuit})`);
    await page.capture('theme-nuit-carte.png');
    await page.evaluer("document.querySelector('[data-theme-ecran]').value = 'divin'; document.querySelector('[data-theme-ecran]').dispatchEvent(new Event('change'))");
    await page.attendre('false', 4);
    verifier((await api('GET', '/api/ecran')).donnees.theme === 'divin', 'Options (MJ) : thème de l\'Écran choisi depuis la carte');
    await page.ouvrir('mj.html');
    verifier(await page.attendre("document.documentElement.dataset.theme === 'nuit'", 10), 'Options : le thème de l\'appareil suit sur les autres pages');
    await page.ouvrir('ecran.html');
    verifier(await page.attendre("document.documentElement.dataset.theme === 'divin'", 20),
      'Écran : thème choisi par le MJ (Divin), quel que soit celui de l\'appareil (Nuit)');
    await api('POST', '/api/ecran', { theme: 'parchemin' }, mj);
    verifier(await page.attendre('!document.documentElement.dataset.theme', 20), 'Écran : retour au thème Parchemin en direct');
    await page.evaluer("localStorage.setItem('arcanesync-theme', 'parchemin')");

    // --- Page MJ : sommaire et sections repliables ----------------------------------------------
    await page.ouvrir('mj.html');
    verifier(await page.attendre("document.querySelectorAll('.mj-sommaire a').length === 9", 20), 'page MJ : neuf onglets');
    await page.largeur(390);
    const enBas = s => page.evaluer(`(() => { const r = document.querySelector('${s}').getBoundingClientRect(); return r.width > 0 && r.height >= 44 && r.bottom <= innerHeight && r.top > innerHeight - 140; })()`);
    verifier(await enBas('.mj-sommaire a[href="#combat-management"]') && await enBas('#mj-plus') && !await enBas('.mj-sommaire a[href="#journal-management"]')
      && await page.evaluer('document.documentElement.scrollWidth <= innerWidth'), 'page MJ, téléphone : pages en bas de l\'écran');
    await page.evaluer("document.getElementById('mj-plus').click()");
    verifier(await enBas('.mj-sommaire a[href="#journal-management"]') && await enBas('.mj-sommaire a[href="#session-management"]'), 'page MJ, téléphone : « Plus » ouvre Journal, Notes et Partie');
    await page.evaluer("document.querySelector('.mj-sommaire a[href=\"#session-management\"]').click()");
    verifier(await page.evaluer("!document.getElementById('session-management').hidden && document.getElementById('mj-plus').classList.contains('actif')") && !await enBas('.mj-sommaire a[href="#journal-management"]'),
      'page MJ, téléphone : la page choisie s\'ouvre et le menu se referme');
    await page.evaluer("document.querySelector('.mj-sommaire a[href=\"#combat-management\"]').click()");
    await page.largeur(1500);
    const visibles = "[...document.querySelectorAll('.mj-page > section.card')].filter(s => s.offsetParent).map(s => s.id).join()";
    verifier(await page.evaluer(visibles) === 'combat-management', 'page MJ : ouverte sur le combat, une section à la fois');
    await page.evaluer("document.querySelector('.mj-sommaire a[href=\"#players-management\"]').click()");
    verifier(await page.attendre(`${visibles} === 'players-management'`, 10), 'page MJ : un onglet montre sa section');
    await page.evaluer("document.querySelector('.mj-sommaire a[href=\"#journal-management\"]').click()");

    // --- Journal de partie et annulation ----------------------------------------------------------
    const ogre = (await api('POST', '/api/mobs', { nom: 'Ogre du journal', hp: { max: 30, current: 30 } }, mj)).donnees.mob;
    await api('PUT', `/api/mobs/${ogre.id}`, { hp: { current: 12 } }, mj);
    const ligne = "[...document.querySelectorAll('#journal-liste li')].find(li => li.textContent.includes('Ogre du journal : PV 30 → 12'))";
    verifier(await page.attendre(`!!${ligne}`, 20), 'journal : la perte de PV apparaît en direct sur la page MJ');
    await page.capture('journal-mj.png', '#journal-management');
    await page.evaluer(`${ligne}.querySelector('[data-annuler]').click()`);
    verifier(await page.attendre(`${ligne}?.classList.contains('annulee')`, 20)
      && (await api('GET', '/api/mobs', null, mj)).donnees.find(m => m.id === ogre.id).hp.current === 30,
    'journal : « Annuler » rend les PV et barre la ligne');

    // --- Statuts à durée (fenêtre PV / PM de la carte) --------------------------------------------
    const loup = (await api('POST', `/api/maps/${encodeURIComponent(mapId)}/spawn-mob`, { mob: { nom: 'Loup', hp: { max: 8, current: 8 } }, x: 40, y: 5 }, mj)).donnees.mob;
    await page.ouvrir('map.html');
    await page.attendre(`!!document.querySelector('#entity-list [data-act="stats"][data-id="mob:${loup.id}"]')`, 30);
    await page.evaluer(`document.querySelector('#entity-list [data-act="stats"][data-id="mob:${loup.id}"]').click()`);
    await page.attendre("!!document.getElementById('mod-duree')", 10);
    await page.evaluer("document.getElementById('mod-duree').value = '2'; document.querySelector('[data-statut=\"poison\"]').click()");
    await page.attendre('false', 6);
    const poison = (await api('GET', '/api/mobs', null, mj)).donnees.find(m => m.id === loup.id).statuts.find(s => s.id === 'poison');
    verifier(poison?.tours === 2, `carte MJ : statut appliqué pour 2 rounds (${JSON.stringify(poison)})`);
    verifier(await page.attendre(`[...document.querySelectorAll('#entity-list .entity-item[data-id="mob:${loup.id}"] .etat-statut')].some(b => b.textContent.trim() === 'Poison (2)')`, 20),
      'carte MJ : la fiche affiche « Poison (2) »');

    // --- Interface de Jeu ------------------------------------------------------------------------
    await page.ouvrir(`interface_jeu.html?PlayerId=${encodeURIComponent(joueur.id)}`);
    await page.attendre("/\\d/.test(document.querySelector('.ressource-texte').textContent)", 30);
    verifier(await page.evaluer("!document.getElementById('save-btn') && !document.getElementById('personal-notes-save')"),
      'jeu : plus de boutons « Sauvegarder » (enregistrement automatique)');
    await page.evaluer("(() => { const c = document.getElementById('personal-notes-input'); c.focus(); c.value = 'Note auto V2.7'; c.dispatchEvent(new Event('input')); })()");
    await page.attendre("document.getElementById('personal-notes-status').textContent.includes('Enregistré')", 20);
    const notes = (await api('GET', `/api/session/player/${encodeURIComponent(joueur.id)}/personal-notes?role=player&playerId=${encodeURIComponent(joueur.id)}`)).donnees;
    verifier(notes?.content === 'Note auto V2.7', `jeu : notes enregistrées toutes seules (${notes?.content})`);
    await page.largeur(390);
    await page.evaluer("document.querySelector('[data-aller=\"personnage\"]').click(); scrollTo(0, document.body.scrollHeight)");
    await page.attendre('false', 2);
    verifier(await page.evaluer("(() => { const r = document.querySelector('.jeu-rapide').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight / 3; })()"),
      'jeu (téléphone) : PV et mana restent en haut, même en bas de page');
    await page.capture('jeu-barre-ressources.png');
    await page.largeur(1500);

    // --- Choix du personnage : « Supprimer » rangé dans ⋯ -----------------------------------------
    await page.ouvrir('selecte_player.html');
    await page.attendre("!!document.querySelector('.menu-carte')", 20);
    verifier(await page.evaluer("!document.querySelector('.menu-carte .delete-btn').checkVisibility()"), 'choix : « Supprimer » caché dans le menu ⋯');
    await page.evaluer("document.querySelector('.menu-carte > summary').click()");
    verifier(await page.evaluer("document.querySelector('.menu-carte .delete-btn').checkVisibility()"), 'choix : ⋯ montre « Supprimer le personnage »');

    // --- Création : vérification avant l'enregistrement --------------------------------------------
    const avant = lireJson('data.json').length;
    await page.ouvrir('create_player.html');
    await page.attendre("document.getElementById('player_class').options.length > 0");
    verifier(await page.evaluer("document.getElementById('stat_force').value === '0' && document.getElementById('def_intox').value === '0'"),
      'création : statistiques à 0 par défaut');
    await page.evaluer("document.getElementById('save_player_creation').click()");
    verifier(await page.attendre("!document.getElementById('creation-erreurs').hidden", 10)
      && await page.evaluer("document.getElementById('creation-erreurs').textContent.includes('nom') && document.getElementById('creation-erreurs').textContent.includes('vie maximale')"),
    'création : ce qui manque est listé (nom, vie maximale)');
    verifier(await page.evaluer("document.getElementById('player_name').classList.contains('error') && document.activeElement === document.getElementById('player_name')"),
      'création : le premier champ à compléter est souligné et reçoit le curseur');
    await page.attendre('false', 3);
    verifier(lireJson('data.json').length === avant && await page.evaluer("location.pathname.endsWith('create_player.html')"),
      'création : rien n\'est enregistré tant qu\'il manque quelque chose');
    await page.capture('creation-erreurs.png', '#creation-erreurs');
  }
};
