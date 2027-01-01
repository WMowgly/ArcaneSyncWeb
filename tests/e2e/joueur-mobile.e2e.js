// Joueur sur téléphone : grands boutons PV / mana enregistrés aussitôt, sorts
// d'un coup d'œil, notification quand le MJ (ou un repos) modifie le
// personnage ; repos côté MJ ; accueil avec l'adresse et le QR code.
module.exports = {
  nom: 'Joueur sur téléphone, notifications, repos, rejoindre',
  async executer({ page, verifier, api, definirCodeMj, joueur, session }) {
    const mj = await definirCodeMj();
    const PLAYER = joueur.id;
    await api('GET', `/api/session/player/${PLAYER}`);
    const max = session(PLAYER).hp.max;
    const lirePv = async () => (await api('GET', `/api/session/player/${PLAYER}`)).donnees.hp.current;
    await api('POST', '/api/session/player', { id: PLAYER, nouvellesDonnees: { hp: { current: max - 5 } } }, mj);

    // --- Interface de jeu à 390 px --------------------------------------------------------
    await page.largeur(390);
    await page.ouvrir(`interface_jeu.html?PlayerId=${PLAYER}`);
    await page.attendre(`document.querySelector('[data-ressource="hp"] .ressource-texte').textContent === '${max - 5}/${max}'`, 40);
    verifier(await page.evaluer('document.documentElement.scrollWidth <= window.innerWidth'), 'téléphone : aucun défilement horizontal');
    verifier(await page.evaluer(`document.querySelector('[data-ressource="hp"] .ressource-texte').textContent === '${max - 5}/${max}'`),
      'téléphone : jauge PV à jour');

    // Pavé : le nombre, puis perdre ou gagner.
    const pave = async (touches, fin) => {
      await page.cliquer('.ressource[data-ressource="hp"]');
      for (const t of touches) await page.cliquer(`#clavier [data-touche="${t}"]`);
      if (fin) await page.cliquer(`#clavier [data-sens="${fin}"]`);
    };
    await page.cliquer('.ressource[data-ressource="hp"]');
    const hauteurTouche = await page.evaluer(`document.querySelector('#clavier [data-touche="1"]').getBoundingClientRect().height`);
    verifier(hauteurTouche >= 44, `téléphone : touches assez grandes pour le doigt (${Math.round(hauteurTouche)} px)`);
    await page.capture('joueur-mobile-pave.png');
    await page.evaluer("document.getElementById('clavier').close()");
    await pave(['1'], '-1');
    verifier(await page.attendre("document.getElementById('etat-enregistrement').textContent.includes('Enregistré')", 30),
      'téléphone : enregistrement immédiat confirmé');
    verifier(await lirePv() === max - 6, 'téléphone : 1 PV perdu, enregistré dans la partie');
    await pave(['max'], '1');
    await page.attendre('false', 5);
    verifier(await lirePv() === max, 'téléphone : « Max » puis « Gagner » remet les PV au maximum');
    verifier(await page.evaluer("document.getElementById('notification-jeu').hidden"),
      'notification : aucune pour un changement fait par le joueur lui-même');

    // Sorts : autant de cartes que d'entrées nommées sur le personnage.
    const attendus = ['spells', 'sorts_mineurs', 'attaques_speciales']
      .reduce((n, cle) => n + (session(PLAYER)[cle] || []).filter(e => e && String(e.nom || '').trim()).length, 0);
    const cartes = await page.evaluer("document.querySelectorAll('#sorts-contenu .jeu-groupe:not([data-groupe=armes]) .sort').length");
    verifier(cartes === attendus, `sorts : ${cartes} sorts et attaques affichés (attendu ${attendus})`);
    await page.capture('joueur-mobile-haut.png');
    await page.capture('joueur-mobile-sorts.png', '#sorts-panel');

    // Un onglet à la fois sur téléphone, trois colonnes sur PC.
    const colonnes = "[...document.querySelectorAll('.jeu-onglet')].filter(o => o.offsetParent).map(o => o.dataset.onglet).join()";
    verifier(await page.evaluer(colonnes) === 'jouer', 'téléphone : un seul onglet affiché');
    await page.cliquer('[data-aller="personnage"]');
    verifier(await page.evaluer(colonnes) === 'personnage' && await page.evaluer("document.querySelectorAll('#player-stats .stat-chip').length") === 8,
      'téléphone : les huit caractéristiques dans l\'onglet Personnage');
    const constitution = Number(session(PLAYER).stats?.constitution) || 0;
    verifier((await page.evaluer("document.getElementById('player_intox_max').textContent")).trim() === (constitution > 0 ? `/ ${constitution}` : ''),
      `jeu : intoxication affichée « x / Constitution » (${constitution})`);
    await page.cliquer('[data-aller="jouer"]');
    await page.largeur(1500);
    await page.evaluer('window.scrollTo(0, 0)');
    verifier(await page.evaluer(`(() => { const o = [...document.querySelectorAll('.jeu-onglet')].map(x => x.getBoundingClientRect());
        return o.every((r, i) => r.width > 0 && (!i || r.left >= o[i - 1].right)); })()`), 'PC : trois colonnes côte à côte');
    verifier(await page.evaluer('document.documentElement.scrollWidth <= window.innerWidth'), 'PC : aucun défilement horizontal');
    await page.capture('joueur-pc.png');
    await page.largeur(390);

    // --- Fiche et choix du personnage à 390 px --------------------------------------------------
    await page.ouvrir(`fiche_perso.html?PlayerId=${PLAYER}`);
    await page.attendre("document.getElementById('player_name').value !== '' && document.querySelectorAll('.competences-table tbody tr').length > 0", 40);
    verifier(await page.evaluer('document.documentElement.scrollWidth <= window.innerWidth'), 'fiche : aucun défilement horizontal');
    verifier(await page.evaluer(`[...document.querySelectorAll('.section > h2')].every(h2 => {
        const suivant = h2.nextElementSibling;
        return !suivant || h2.getBoundingClientRect().bottom <= suivant.getBoundingClientRect().top + 1;
      })`), 'fiche : les titres de section ne recouvrent plus le contenu');
    verifier(await page.evaluer(`[...document.querySelectorAll('.competences-table .comp_effet')].every(z => z.scrollHeight <= z.clientHeight + 2)`),
      'fiche : effet des compétences affiché en entier');
    verifier(await page.evaluer(`getComputedStyle(document.getElementById('stat_force').closest('.grid')).gridTemplateColumns.split(' ').length === 2`),
      'fiche : caractéristiques sur deux colonnes');
    verifier(await page.evaluer(`getComputedStyle(document.getElementById('save-data-btn')).position === 'fixed'`),
      'fiche : « Sauvegarder » toujours à portée de pouce');
    // Filtre « Type » des sorts : les autres écoles sont retirées de la liste
    // (la liste native des téléphones montre les groupes seulement masqués).
    await page.evaluer("document.getElementById('add-sort-btn').click()");
    await page.attendre("document.querySelectorAll('#sorts-container .sort-row').length > 0 && document.querySelector('.filtre-type[data-conteneur=sorts-container]').options.length > 1", 30);
    const filtreFiche = await page.evaluer(`(() => {
      const f = document.querySelector('.filtre-type[data-conteneur=sorts-container]');
      f.value = f.options[f.options.length - 1].value;
      f.dispatchEvent(new Event('change'));
      const lignes = [...document.querySelectorAll('#sorts-container .sort-row select')];
      const nouvelle = lignes[lignes.length - 1];
      return { type: f.value, groupes: [...nouvelle.querySelectorAll('optgroup')].map(g => g.label) };
    })()`);
    verifier(filtreFiche.groupes.length === 1 && filtreFiche.groupes[0] === filtreFiche.type,
      `fiche : le filtre « Type » ne laisse que « ${filtreFiche.type} » dans la liste d'un nouveau sort`);
    await page.capture('fiche-mobile.png');
    await page.capture('fiche-mobile-competences.png', '#competences-container');

    // Téléphone d'un joueur : aucun code MJ mémorisé.
    await page.evaluer(`localStorage.removeItem('arcanesync-code-mj')`);
    await page.ouvrir('selecte_player.html');
    await page.attendre("document.querySelectorAll('#joueurs-list .card').length > 0", 30);
    verifier(await page.evaluer("!document.querySelector('.delete-btn') && document.querySelector('.carte-perso').getAttribute('href').startsWith('interface_jeu.html?PlayerId=')"),
      'choix du personnage : carte = lien vers le jeu, pas de « Supprimer » chez un joueur');
    verifier(await page.evaluer('document.documentElement.scrollWidth <= window.innerWidth'), 'choix du personnage : aucun défilement horizontal');
    await page.capture('selection-mobile.png');
    await page.evaluer(`localStorage.setItem('arcanesync-code-mj', ${JSON.stringify(mj.code)})`);
    await page.ouvrir(`interface_jeu.html?PlayerId=${PLAYER}`);
    await page.attendre(`/\\d/.test(document.querySelector('[data-ressource="hp"] .ressource-texte').textContent)`, 40);

    // --- Notification : le MJ modifie les PV ------------------------------------------------
    await page.evaluer('window.scrollTo(0, 0)');
    await api('POST', '/api/session/player', { id: PLAYER, nouvellesDonnees: { hp: { current: max - 4 } } }, mj);
    verifier(await page.attendre("!document.getElementById('notification-jeu').hidden", 20), 'notification : affichée quand le MJ modifie les PV');
    const texte = await page.evaluer("document.getElementById('notification-jeu').textContent");
    verifier(texte.includes('Le MJ') && texte.includes(`PV : ${max} → ${max - 4} (−4)`), `notification : détail du changement (${texte.replace(/\s+/g, ' ').trim()})`);
    verifier(await page.evaluer("document.getElementById('notification-jeu').classList.contains('perte')"), 'notification : marquée comme une perte de PV');
    await page.capture('joueur-mobile-notification.png');
    await page.evaluer("document.getElementById('notification-jeu').click()");
    verifier(await page.evaluer("document.getElementById('notification-jeu').hidden"), 'notification : se ferme d\'un appui');

    // --- Repos long lancé par le MJ : notifié aussi ----------------------------------------------
    await api('POST', '/api/session/repos/long', {}, mj);
    verifier(await page.attendre("document.getElementById('notification-jeu').textContent.includes('Repos long')", 20),
      'notification : repos long signalé au joueur');
    verifier(await page.attendre(`document.querySelector('[data-ressource="hp"] .ressource-texte').textContent === '${max}/${max}'`, 20), 'repos : PV remis au maximum en direct');

    // --- Repos court depuis l'interface MJ ----------------------------------------------------------
    await api('POST', '/api/session/player', { id: PLAYER, nouvellesDonnees: { hp: { current: 1 } } }, mj);
    await page.largeur(1500);
    await page.ouvrir('mj.html');
    await page.onglet('campement-management');
    await page.attendre("!!document.querySelector('[data-repos=\"court\"]')", 30);
    await page.evaluer("document.querySelector('[data-repos=\"court\"]').click()");
    verifier(await page.attendre("document.querySelectorAll('#repos-regles tr').length === 2 && document.querySelectorAll('#repos-joueurs input').length > 0", 30),
      'MJ : panneau du repos court (règles et personnages)');
    // Règle choisie : +2 PV, rien d'autre ; seul le personnage testé est coché.
    await page.evaluer(`(() => {
      const ligne = r => document.querySelector('#repos-regles tr[data-ressource="' + r + '"]');
      const choisir = (r, mode) => {
        const liste = ligne(r).querySelector('[data-a="mode"]');
        liste.value = mode;
        liste.dispatchEvent(new Event('change'));
      };
      choisir('hp', 'valeur');
      ligne('hp').querySelector('[data-a="valeur"]').value = 2;
      choisir('mana', 'aucun');
      document.querySelectorAll('#repos-joueurs input').forEach(c => { c.checked = c.value === ${JSON.stringify(PLAYER)}; });
    })()`);
    await page.capture('repos-mj.png', '#campement-management');
    await page.evaluer("document.getElementById('repos-appliquer').click()");
    verifier(await page.attendre("document.getElementById('repos-resultat').textContent.includes('PV 1 → 3')", 20), 'MJ : résultat du repos affiché');
    verifier(await lirePv() === 3, 'MJ : repos court appliqué selon la règle choisie');
    const regles = (await api('GET', '/api/session/repos', null, mj)).donnees.regles;
    verifier(regles.court.hp.mode === 'valeur' && regles.court.hp.valeur === 2, 'MJ : règle du repos court enregistrée pour la prochaine fois');
    await page.capture('repos-mj-resultat.png', '#campement-management');

    // --- Très petit et grand téléphone, avec un nom et des valeurs longs -------------------------------
    const avant = session(PLAYER);
    const garde = { nom: avant.nom, hp: avant.hp, bonus_vie: avant.bonus_vie || 0 };
    await api('POST', '/api/session/player', { id: PLAYER, nouvellesDonnees: { nom: 'Andéol Skjaldborg de Hautemarche', hp: { current: 121, max: 142 }, bonus_vie: 12 } }, mj);
    for (const largeur of [320, 412]) {
      await page.largeur(largeur);
      await page.ouvrir(`interface_jeu.html?PlayerId=${PLAYER}`);
      await page.attendre("document.querySelector('.ressource-texte').textContent === '121 +12/142'", 30);
      verifier(await page.evaluer(`(() => {
        const nom = document.getElementById('jeu-nom'), nombre = document.querySelector('.ressource-texte').getBoundingClientRect();
        const libre = [...document.querySelectorAll('[data-ressource="hp"] button[data-pas]')].map(b => b.getBoundingClientRect())
          .every(b => b.top >= nombre.bottom || b.right + 4 <= nombre.left || b.left >= nombre.right + 4);
        return document.documentElement.scrollWidth <= innerWidth && nom.scrollWidth <= nom.clientWidth + 1 && libre;
      })()`), `téléphone de ${largeur} px : nom entier, PV dégagés des boutons, rien ne dépasse`);
    }
    await page.ouvrir(`fiche_perso.html?PlayerId=${PLAYER}`);
    await page.attendre("document.querySelectorAll('#inventory-body tr').length > 0", 15);
    verifier(await page.evaluer("document.getElementById('inventory-editor').scrollWidth <= document.getElementById('inventory-editor').clientWidth + 1"),
      'fiche sur téléphone : inventaire en entier, sans glisser de côté');
    await api('POST', '/api/session/player', { id: PLAYER, nouvellesDonnees: garde }, mj);

    // --- Une arme dans l'inventaire ou le sac, sans sort ni attaque : elle s'affiche et sert à attaquer -----
    const p = session(PLAYER);
    const contenu = { armes: p.armes || [], spells: p.spells || [], sorts_mineurs: p.sorts_mineurs || [], attaques_speciales: p.attaques_speciales || [], inventaire: p.inventaire || [] };
    await api('POST', '/api/session/player', { id: PLAYER, nouvellesDonnees: { armes: [], spells: [], sorts_mineurs: [], attaques_speciales: [],
      inventaire: [{ nom: 'Brise-crâne', type: 'Arme', description: 'Un maillet, 1d8 + 1.' }, { nom: 'Épée courte' }, { nom: 'Arcane du vent' }, { nom: 'Corde' }] } }, mj);
    await page.ouvrir(`interface_jeu.html?PlayerId=${PLAYER}`);
    verifier(await page.attendre("[...document.querySelectorAll('[data-groupe=armes] .sort b')].map(b => b.textContent).join() === 'Brise-crâne,Épée courte'", 30)
      && await page.evaluer("/1d8 \\+ 1/.test(document.querySelector('[data-groupe=armes] .ligne-droite').textContent) && !/ou moins/.test(document.getElementById('sorts-contenu').textContent)"),
      'armes : celles de l\'inventaire et du sac s\'affichent, prêtes à attaquer');
    await page.evaluer("document.querySelector('[data-groupe=armes] .sort').click()");
    verifier(await page.evaluer("document.getElementById('feuille-sort').open && /1d8/.test(document.querySelector('.sort-degats').textContent) && !/ou moins/.test(document.getElementById('sort-contenu').textContent)"), 'armes : description et dégâts au toucher, sans score à faire');
    await page.evaluer("document.getElementById('feuille-sort').close()");
    // Sorts mineurs avant les sorts ; un sort montre le texte du livre, sans pouvoir le changer. Armure : trois états, sans total.
    await api('POST', '/api/session/player', { id: PLAYER, nouvellesDonnees: { spells: [{ nom: 'Trait de feu', niveau: 1 }], sorts_mineurs: [{ nom: 'Alarme magique' }], armure: { type: 'Armure moyenne', durabilite: { max: 12, current: 7 } } } }, mj);
    verifier(await page.attendre("[...document.querySelectorAll('#sorts-contenu .jeu-groupe')].map(g => g.dataset.groupe).join() === 'armes,mineurs,sorts'", 30), 'sorts : les mineurs au-dessus des autres');
    await page.evaluer("document.querySelector('[data-groupe=mineurs] .sort').click()");
    verifier(await page.evaluer("/fil magique/.test(document.querySelector('.sort-description').textContent) && !document.querySelector('#sort-contenu textarea')"), 'sorts : description du livre, non modifiable');
    await page.evaluer("document.getElementById('feuille-sort').close()");
    verifier(await page.evaluer("[...document.querySelectorAll('#jeu-armure li b')].map(b => b.textContent).join() === '0/4,3/4,4/4' && /^Moyennement/.test(document.querySelector('#jeu-armure li.actuel').textContent)"), 'armure : durabilité de chaque état, celui en cours en avant');
    await api('POST', '/api/session/player', { id: PLAYER, nouvellesDonnees: { ...contenu, armure: p.armure } }, mj);

    // --- Mise à jour du site pendant que la page est ouverte ---------------------------------------------
    await page.evaluer("sessionStorage.setItem('arcanesync.version', 'ancienne')");
    await page.ouvrir(`interface_jeu.html?PlayerId=${PLAYER}`);
    verifier(await page.attendre("performance.getEntriesByType('navigation')[0].type === 'reload' && sessionStorage.getItem('arcanesync.version') !== 'ancienne'", 30),
      'mise à jour : une page restée ouverte se recharge toute seule');

    // --- Accueil : adresse et QR code ---------------------------------------------------------------------
    await page.largeur(390);
    await page.ouvrir('index.html');
    verifier(await page.attendre("!document.getElementById('rejoindre').hidden && !!document.querySelector('#rejoindre-qr svg')", 30),
      'accueil : encart « Rejoindre la partie » avec QR code');
    const lien = await page.evaluer("document.getElementById('rejoindre-lien').href");
    verifier(/^http:\/\/\d+\.\d+\.\d+\.\d+:\d+\/selecte_player\.html$/.test(lien) && lien.includes(`:${new URL(page.BASE).port}/`),
      `accueil : adresse réseau du serveur (${lien})`);
    verifier(await page.evaluer("document.getElementById('rejoindre-qr').dataset.url === document.getElementById('rejoindre-lien').href"),
      'accueil : le QR code porte la même adresse');
    verifier(await page.evaluer("/^\\d+\\.\\d+\\.\\d+\\.\\d+:\\d+$/.test(document.getElementById('rejoindre-lien').textContent)"),
      'accueil : adresse courte affichée, facile à taper');
    verifier(await page.evaluer('document.documentElement.scrollWidth <= window.innerWidth'), 'accueil : aucun défilement horizontal sur téléphone');
    await page.capture('accueil-rejoindre.png', '#rejoindre');
    await page.largeur(1500);
  }
};
