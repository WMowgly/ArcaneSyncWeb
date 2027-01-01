// Interface de Jeu (V2.3) : armes, objets équipés et compétences
// consultables en jeu, en lecture seule (onglets Personnage et Sac).
module.exports = {
  nom: 'Interface de Jeu : équipement et compétences',
  async executer({ page, verifier, api, definirCodeMj, joueur, session }) {
    const mj = await definirCodeMj();
    const PLAYER = joueur.id;
    const r = await api('POST', '/api/session/player', { id: PLAYER, nouvellesDonnees: {
      armes: [{ type: 'Épée courte', degats: '1d6+1' }, { type: '', degats: '' }],
      inventaire: [
        { nom: 'Bouclier rond', type: 'Équipement', quantite: 1, emplacement: 'Bras gauche', equipe: true, description: 'Bloque une attaque par tour.' },
        { nom: 'Torche', type: 'Objet', quantite: 3, equipe: false }
      ],
      competences: [{ nom: 'Vigilance', effet: 'Avantage aux jets de perception.', niveau: 2, type: 'racial' }],
      skills_speciales: 'Parle aux corbeaux.'
    } }, mj);
    verifier(r.statut === 200, `préparation : équipement enregistré par le MJ (${r.statut})`);

    await page.largeur(1500);
    await page.ouvrir(`interface_jeu.html?PlayerId=${PLAYER}`);
    await page.attendre("document.querySelectorAll('#equipement-contenu .objet').length > 0", 40);
    const texte = () => page.evaluer("document.getElementById('equipement-contenu').textContent.replace(/\\s+/g, ' ')");
    const contenu = await texte();
    // V2.8 : les armes sont dans « Attaques et sorts », avec leurs boutons de jet.
    const armes = await page.evaluer("document.getElementById('sorts-contenu').textContent");
    verifier(armes.includes('Épée courte') && armes.includes('1d6+1') && !contenu.includes('Épée courte'), 'armes : nom et dégâts, avec les attaques');
    verifier(contenu.includes('Bouclier rond') && contenu.includes('Bras gauche') && contenu.indexOf('Dans le sac') > contenu.indexOf('Bouclier rond')
      && contenu.indexOf('Torche') > contenu.indexOf('Dans le sac') && contenu.includes('× 3'),
      'objets : équipés d\'abord, puis le reste du sac');
    const competences = await page.evaluer("document.getElementById('competences-contenu').textContent");
    verifier(competences.includes('Vigilance') && competences.includes('niv. 2') && competences.includes('Race'), 'compétences : nom, niveau, origine');
    verifier(competences.includes('Parle aux corbeaux.'), 'compétences spéciales affichées');
    // Le joueur ajoute un élément en texte libre, puis le retire.
    const sac = () => session(joueur.id).inventaire.map(o => o.nom);
    await page.evaluer("document.getElementById('sac-texte').value = 'Une fiole bleue'; document.getElementById('sac-ajout').requestSubmit()");
    verifier(await page.attendre("document.getElementById('equipement-panel').textContent.includes('Une fiole bleue')", 20) && sac().includes('Une fiole bleue'), 'sac : élément ajouté en texte libre');
    verifier(await page.evaluer("!document.querySelector('.objet .picto:not([data-retirer-objet] .picto), .sort .picto')"), 'logos : aucun sur chaque objet ou sort');
    await page.evaluer("[...document.querySelectorAll('.objet')].find(o => o.textContent.includes('Une fiole bleue')).querySelector('[data-modifier-objet]').click(); document.getElementById('objet-nom').value = 'Une fiole rouge'; document.getElementById('objet-quantite').value = 2; document.getElementById('objet-form').requestSubmit()");
    verifier(await page.attendre("document.getElementById('equipement-panel').textContent.includes('Une fiole rouge')", 20) && !(await texte()).includes('fiole bleue')
      && session(PLAYER).inventaire.find(o => o.nom === 'Une fiole rouge')?.quantite === 2 && !(await page.evaluer("document.getElementById('feuille-objet').open")), 'sac : élément modifié (nom et quantité)');
    await page.evaluer("[...document.querySelectorAll('.objet')].find(o => o.textContent.includes('Une fiole rouge')).querySelector('[data-retirer-objet]').click()");
    verifier(await page.attendre("!document.getElementById('equipement-panel').textContent.includes('Une fiole rouge')", 20) && !sac().includes('Une fiole rouge'), 'sac : élément retiré');

    // Description écrite par le joueur ; un autre joueur ne peut pas y toucher.
    const decrire = playerId => api('PUT', `/api/session/player/${PLAYER}/description`, { role: 'player', playerId, genre: 'arme', nom: 'Épée courte', texte: 'Lame gravée.' });
    verifier((await decrire('un-autre')).statut !== 200 && !session(PLAYER).armes[0].description, 'description : refusée à un autre joueur');
    await decrire(PLAYER);
    verifier(await page.attendre("document.querySelector('[data-groupe=\"armes\"]').textContent.includes('Lame gravée.')", 20) && session(PLAYER).armes[0].degats === '1d6+1', 'description : écrite par le joueur, affichée sous l\'arme');

    // Un sort garde la description du livre des règles : rien à modifier, ni à l'écran ni par l'API.
    verifier((await api('PUT', `/api/session/player/${PLAYER}/description`, { role: 'player', playerId: PLAYER, genre: 'sort', nom: 'Trait de feu', texte: 'Autre chose.' })).statut === 400, 'description : celle d\'un sort est refusée');

    // L'onglet ouvert est mémorisé (téléphone) : retour sur le sac après un rechargement.
    await page.largeur(390);
    await page.evaluer("document.querySelector('[data-aller=\"sac\"]').click()");
    await page.ouvrir(`interface_jeu.html?PlayerId=${PLAYER}`);
    await page.attendre("document.querySelectorAll('#equipement-contenu .objet').length > 0", 40);
    verifier(await page.evaluer("document.getElementById('onglet-sac').offsetParent !== null && document.getElementById('onglet-jouer').offsetParent === null"), 'téléphone : l\'onglet Sac reste ouvert au retour');
    await page.evaluer("document.querySelector('[data-aller=\"jouer\"]').click()");
    verifier(await page.evaluer("[...document.querySelectorAll('.sort .ligne-description, #competences-contenu .ligne-description')].every(d => !d.checkVisibility()) && document.querySelectorAll('.sort .ligne-description').length > 0"), 'téléphone : descriptions cachées dans la liste');
    await page.evaluer("document.querySelector('[data-groupe=\"armes\"] .sort').click()");
    verifier(await page.evaluer("document.getElementById('feuille-sort').open && document.querySelector('.sort-description').textContent.includes('Lame gravée.')"), 'téléphone : la description s\'ouvre au toucher');
    await page.evaluer("document.getElementById('feuille-sort').close()");
    await page.largeur(1500);
    await page.capture('equipement-pc.png', '#equipement-panel');

    // La fiche change (MJ) : le bloc suit en direct.
    await api('POST', '/api/session/player', { id: PLAYER, nouvellesDonnees: { armes: [{ type: 'Hache', degats: '1d8' }] } }, mj);
    verifier(await page.attendre("document.getElementById('sorts-contenu').textContent.includes('Hache')", 20),
      'mise à jour en direct quand la fiche change');

    await page.largeur(390);
    await page.ouvrir(`interface_jeu.html?PlayerId=${PLAYER}`);
    await page.attendre("document.querySelectorAll('#equipement-contenu .objet').length > 0", 40);
    verifier(await page.evaluer('document.documentElement.scrollWidth <= window.innerWidth'), 'téléphone : aucun défilement horizontal');
    await page.capture('equipement-mobile.png', '#equipement-panel');
    await page.largeur(1500);
  }
};
