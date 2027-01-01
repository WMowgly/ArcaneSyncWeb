// V2.8 — Jets de dés, coût en mana, dégâts validés par le MJ et stress du
// groupe : Interface de Jeu du joueur, puis page MJ.
module.exports = {
  nom: 'Jets de dés, mana et stress',
  async executer({ page, verifier, api, definirCodeMj, joueur, session }) {
    const mj = await definirCodeMj();
    const ID = joueur.id;
    const maj = nouvellesDonnees => api('POST', '/api/session/player', { id: ID, nouvellesDonnees }, mj);
    await maj({
      stats: { ...joueur.stats, force: 60, magie: 60 }, hp: { max: 30, current: 30 }, mana: { max: 50, current: 50 },
      spells: [{ nom: 'Boule de feu', degats: '', niveau: '2' }], armes: [{ type: 'Hache', degats: '1d8+2' }]
    });
    const ogre = (await api('POST', '/api/mobs', { nom: 'Ogre des dés', hp: { max: 40, current: 40 }, stats: { force: 70 } }, mj)).donnees.mob;
    const fenetre = '.jet-fenetre';
    const poser = (nom, valeur) => page.evaluer(`(() => { const c = document.querySelector('${fenetre} [data-j="${nom}"]'); c.value = '${valeur}'; c.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    const clic = selecteur => page.evaluer(`document.querySelector(${JSON.stringify(selecteur)}).click()`);
    const texte = selecteur => page.evaluer(`(document.querySelector(${JSON.stringify(selecteur)})?.textContent || '').replace(/\\s+/g, ' ')`);
    const contient = (selecteur, attendu) => page.attendre(`(document.querySelector(${JSON.stringify(selecteur)})?.textContent || '').replace(/\\s+/g, ' ').includes(${JSON.stringify(attendu)})`, 25);

    // --- Joueur : jet de caractéristique, vrai dé ------------------------------------------------
    await page.largeur(1500);
    await page.ouvrir(`interface_jeu.html?PlayerId=${encodeURIComponent(ID)}`);
    await page.attendre("document.querySelector('[data-jet-stat=\"force\"] strong')?.textContent === '60'", 30);
    await clic('[data-jet-stat="force"]');
    verifier(await contient(`${fenetre} .jet-seuil`, '60 ou moins'), 'joueur : un clic sur Force ouvre le jet, seuil 60');
    await page.capture('jet-fenetre.png');
    await poser('de1', 60);
    await clic(`${fenetre} [data-j="valider"]`);
    verifier(await contient(`${fenetre} .jet-bilan`, 'Réussite') && await contient('#jets-liste', 'Force'), 'joueur : un vrai dé à 60 réussit, et le jet apparaît dans la liste');
    await clic(`${fenetre} [data-j="fermer"]`);

    // --- Attaque critique puis dégâts maximum -------------------------------------------------------
    await clic('#sorts-contenu [data-action="attaque"]');
    await poser('de1', 2);
    await clic(`${fenetre} [data-j="valider"]`);
    verifier(await contient(`${fenetre} .jet-bilan`, 'Vous gagnez un avantage'), 'joueur : un critique donne un avantage');
    await page.capture('jet-critique.png');
    await clic(`${fenetre} [data-j="suite"]`);
    verifier(await page.evaluer(`document.querySelector('${fenetre} [data-j="maximum"]').checked && document.querySelector('${fenetre} [data-j="formule"]').value === '1d8+2'`),
      'joueur : après un critique, les dégâts de l\'arme sont proposés au maximum');
    await clic(`${fenetre} [data-j="lancer"]`);
    verifier(await contient(`${fenetre} .jet-nombre`, '10'), 'joueur : 1d8 + 2 au maximum fait 10');
    await clic(`${fenetre} [data-j="fermer"]`);
    verifier(await contient('#etat-table', '1 avantage à utiliser'), 'joueur : l\'avantage est affiché');

    // --- Sort raté : la moitié du mana ------------------------------------------------------------------
    const cout = await page.evaluer("Number((document.querySelector('#sorts-contenu [data-action=\"sort\"]').textContent.match(/\\d+/) || [0])[0])");
    verifier(cout > 0, `joueur : le bouton du sort annonce son coût (${cout} mana)`);
    await page.evaluer("document.querySelector('#sorts-contenu details.sort').open = true");
    await page.capture('jet-sorts.png', '#sorts-panel');
    await clic('#sorts-contenu [data-action="sort"]');
    await page.evaluer(`(() => { const c = document.querySelector('${fenetre} [data-j="utiliser"]'); c.checked = true; c.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    verifier(await page.evaluer(`!document.querySelector('${fenetre} [data-j="de2"]').hidden`), 'joueur : avec un avantage, deux dés à saisir');
    await poser('de1', 95); await poser('de2', 80);
    await page.capture('jet-sort-fenetre.png');
    await clic(`${fenetre} [data-j="valider"]`);
    verifier(await contient(`${fenetre} .jet-bilan`, 'Échec') && await page.attendre(`document.getElementById('player_mana_current').value === '${50 - cout / 2}'`, 20),
      'joueur : sort raté, la moitié du mana est dépensée');
    await clic(`${fenetre} [data-j="fermer"]`);

    // --- Stress (réglé par le MJ), en direct ------------------------------------------------------------------
    await api('PUT', '/api/stress', { niveau: 3 }, mj);
    verifier(await contient('#etat-table', 'Pression') && await page.attendre("document.getElementById('player_hp').value === '27' && document.getElementById('player_hp_current').value === '27'", 20),
      'joueur : en Pression, 27 PV au plus, en direct');
    await clic('[data-jet-stat="force"]');
    verifier(await contient(`${fenetre} .jet-seuil`, '45 ou moins'), 'joueur : le stress retire 15 au seuil');
    await clic(`${fenetre} [data-j="fermer"]`);
    await page.capture('jeu-stress.png');

    // --- Agonie ----------------------------------------------------------------------------------------------
    verifier(await page.evaluer("document.getElementById('bouton-agonie').hidden"), 'joueur : pas de dé d\'agonie avec des PV');
    await maj({ hp: { current: 0 } });
    verifier(await page.attendre("!document.getElementById('bouton-agonie').hidden", 20), 'joueur : le dé d\'agonie apparaît à 0 PV');
    await clic('#bouton-agonie');
    await poser('de1', 97);
    await clic(`${fenetre} [data-j="valider"]`);
    await contient(`${fenetre} .jet-bilan`, 'Échec critique');
    verifier(await page.attendre("document.querySelectorAll('input[value=\"echec\"]:checked').length === 2", 20), 'joueur : un échec critique coche deux cases');
    await clic(`${fenetre} [data-j="fermer"]`);
    await maj({ hp: { current: 20 } });
    verifier(await page.attendre("document.querySelectorAll('input[name^=\"survie\"]:checked').length === 0", 20), 'joueur : relevé, les cases de survie sont vidées');

    // --- Téléphone ----------------------------------------------------------------------------------------------
    await page.largeur(390);
    verifier(await page.evaluer('document.documentElement.scrollWidth <= window.innerWidth'), 'téléphone : aucun défilement horizontal');
    await clic('[data-jet-stat="magie"]');
    await page.capture('jet-telephone.png');
    await page.evaluer("document.documentElement.dataset.theme = 'nuit'");
    await page.capture('jet-telephone-nuit.png');
    verifier(await page.evaluer(`(() => { const b = document.querySelector('${fenetre}').getBoundingClientRect(); return b.left >= 0 && b.right <= window.innerWidth; })()`), 'téléphone : la fenêtre de jet tient dans l\'écran');
    await page.largeur(1500);

    // --- Page MJ ---------------------------------------------------------------------------------------------------
    await page.ouvrir('mj.html');
    verifier(await page.attendre("document.querySelector('#stress-niveaux [aria-pressed=\"true\"]')?.textContent.includes('Pression')", 30), 'MJ : niveau de stress affiché');
    verifier(await contient('#joueurs-list', '20 / 27'), 'MJ : les PV max baissés par le stress sont affichés');
    await clic('#stress-niveaux [data-niveau="1"]');
    verifier(await contient('#stress-effet', '−5') && await contient('#joueurs-list', '20 / 30'), 'MJ : stress changé d\'un clic, maximums rétablis');

    await page.evaluer(`(() => { const s = document.getElementById('jet-qui'); s.value = 'mob:${ogre.id}'; s.dispatchEvent(new Event('change')); document.getElementById('jet-cache').checked = true; })()`);
    verifier(await page.evaluer("document.getElementById('jet-seuil').value === '70'"), 'MJ : le seuil vient de la créature');
    await page.evaluer("document.getElementById('jet-vrais').value = '70'");
    await clic('#jet-lancer');
    verifier(await contient('#jets-liste .jet-cache', 'Ogre des dés'), 'MJ : jet caché, signalé dans sa liste');
    verifier(!JSON.stringify((await api('GET', '/api/jets')).donnees).includes('Ogre'), 'table : le jet caché n\'est pas transmis');

    await clic('#jets-liste [data-appliquer]');
    await page.evaluer(`(() => { const s = document.querySelector('[data-a-cible]'); s.value = 'mob:${ogre.id}'; s.dispatchEvent(new Event('input', { bubbles: true })); const m = document.querySelector('[data-a-montant]'); m.value = '7'; m.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await api('POST', '/api/jets', { type: 'caracteristique', playerId: ID, stat: 'force' });
    await page.attendre('false', 4);
    verifier(await page.evaluer("document.querySelector('[data-a-montant]')?.value === '7'"), 'MJ : un jet qui arrive n\'efface pas la saisie en cours');
    await page.capture('jets-mj.png', '#jets-management');
    await clic('[data-sens="degats"]');
    verifier(await contient('#jets-liste', 'Ogre des dés −7')
      && (await api('GET', '/api/mobs', null, mj)).donnees.find(m => m.id === ogre.id).hp.current === 33, 'MJ : les dégâts validés sont retirés à la créature');

    await page.evaluer(`(() => { const c = document.querySelector('[data-joueur="${ID}"][data-jeton="desavantage"]'); if (!c.checked) c.click(); })()`);
    await page.attendre(`!document.querySelector('[data-joueur="${ID}"][data-jeton="impose"]').disabled`, 20);
    await clic(`[data-joueur="${ID}"][data-jeton="impose"]`);
    await page.attendre('false', 3);
    verifier((await api('GET', '/api/jets')).donnees.jetons[ID].impose === true, 'MJ : désavantage imposé au prochain jet');
    await page.largeur(390);
    verifier(await page.evaluer('document.documentElement.scrollWidth <= window.innerWidth'), 'MJ sur téléphone : aucun défilement horizontal');
    await page.evaluer("document.documentElement.dataset.theme = 'nuit'");
    await page.capture('jets-mj-telephone-nuit.png', '#jets-management');
    await page.largeur(1500);
    verifier(session(ID).hp.max === 30, 'le maximum de la fiche n\'a jamais été modifié par le stress');
  }
};
