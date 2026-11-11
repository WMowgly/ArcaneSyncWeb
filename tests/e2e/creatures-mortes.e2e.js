// Créatures mortes rangées à part (V2.6) : sous-liste « 💀 Mortes » repliée
// par défaut sur la carte MJ, le tableau blanc et la page MJ ; « Retirer
// toutes » ; boutons des blocs de rencontre de la page MJ.
module.exports = {
  nom: 'Créatures mortes rangées à part, blocs de rencontre de la page MJ',
  async executer({ page, verifier, api, definirCodeMj, lireJson }) {
    const mj = await definirCodeMj();
    const mapId = (await api('GET', '/api/map/active', null, mj)).donnees.activeMapId;
    verifier(mapId, 'préparation : une carte active');

    // Une créature isolée morte, une vivante, et une rencontre de trois dont une tombe.
    const poser = async (nom, x, y, hp) =>
      (await api('POST', `/api/maps/${encodeURIComponent(mapId)}/spawn-mob`, { mob: { nom, hp }, x, y }, mj)).donnees.mob;
    const isoleeMorte = await poser('Rat mort', 30, 3, { max: 4, current: 0 });
    const isoleeVivante = await poser('Rat vivant', 31, 3, { max: 4, current: 4 });
    const modele = (await api('POST', '/api/mob-templates', { nom: 'Orque', hp: { max: 12, current: 12 } }, mj)).donnees.template;
    const rencontre = (await api('POST', '/api/rencontres', { nom: 'Raid orque', groupes: [{ templateId: modele.id, quantite: 3 }] }, mj)).donnees.rencontre;
    const deploye = (await api('POST', `/api/maps/${encodeURIComponent(mapId)}/rencontres/${rencontre.id}/deployer`, { x: 34, y: 8 }, mj)).donnees.mobs;
    verifier(deploye?.length === 3, 'préparation : rencontre « Raid orque » déployée (3 orques)');
    const [orqueTombe, ...orquesVivants] = deploye;
    await api('PUT', `/api/mobs/${orqueTombe.id}`, { hp: { current: 0 } }, mj);
    const mobsPartie = (await api('GET', '/api/mobs', null, mj)).donnees;
    const deploiement = mobsPartie.find(m => m.id === orqueTombe.id).rencontre.deploiement;
    // Les données de test contiennent déjà des créatures mortes : on les compte toutes.
    const mortesPartie = mobsPartie.filter(m => m.statut === 'mort');
    const jetons = lireJson('maps.json').maps[mapId].tokens;
    const mortesSurCarte = mortesPartie.filter(m => jetons[`mob:${m.id}`]);
    verifier([isoleeMorte, orqueTombe].every(m => mortesSurCarte.some(x => x.id === m.id)), 'préparation : deux nouvelles mortes sur la carte');

    // --- Carte MJ : « Sur la carte » ---------------------------------------------------------------
    await page.ouvrir('map.html');
    await page.attendre('!!window.ArcaneRendu?.state.map', 30);
    const ids = sel => `[...document.querySelectorAll('${sel} .entity-item')].map(f => f.dataset.id).sort().join()`;
    const attendus = liste => liste.map(m => `mob:${m.id}`).sort().join();
    const mortesCarte = '#entity-list details[data-groupe="MOB"] details[data-groupe="mortes"]';
    verifier(await page.attendre(`!!document.querySelector('${mortesCarte}')`, 30)
      && await page.evaluer(`${ids(mortesCarte)} === '${attendus(mortesSurCarte)}'`),
    `carte MJ : les mortes de la carte (isolées et de la rencontre) sont dans « 💀 Mortes » (${mortesSurCarte.length})`);
    verifier(await page.evaluer(`document.querySelector('${mortesCarte}').open === false`), 'carte MJ : « 💀 Mortes » repliée par défaut');
    const renc = `#entity-list details[data-groupe="rencontre:${deploiement}"]`;
    verifier(await page.evaluer(`${ids(renc)} === '${attendus(orquesVivants)}'`), 'carte MJ : la rencontre ne garde que ses vivantes');
    verifier(await page.evaluer(`document.querySelector('${renc} [data-groupe-act="supprimer"]').dataset.nombre === '3'`),
      'carte MJ : « ✖ Supprimer » de la rencontre compte aussi sa morte (3)');
    verifier(await page.evaluer(`document.querySelector('${mortesCarte} .entity-item[data-id="mob:${orqueTombe.id}"] .etat-rencontre')?.textContent.trim() === '⚔️ Raid orque'`),
      'carte MJ : une morte rappelle sa rencontre (⚔️ Raid orque)');
    verifier(await page.evaluer(`!!document.querySelector('#entity-list details[data-groupe="MOB"] > .entity-groupe-corps > .entity-item[data-id="mob:${isoleeVivante.id}"]')`),
      'carte MJ : une vivante isolée reste directement dans MOB');
    // Ouverte par le MJ, elle le reste après un rechargement.
    await page.evaluer(`document.querySelector('${mortesCarte} > summary').click()`);
    await page.ouvrir('map.html');
    await page.attendre('!!window.ArcaneRendu?.state.map', 30);
    verifier(await page.attendre(`document.querySelector('${mortesCarte}')?.open === true`, 30), 'carte MJ : « 💀 Mortes » ouverte, mémorisée');
    await page.capture('mortes-carte.png', mortesCarte);

    // --- Carte MJ : onglet « En jeu » -----------------------------------------------------------------
    await page.cliquer('.onglet[data-onglet="jeu"]');
    const rubriques = `[...document.querySelectorAll('#session-mob-list details.entity-groupe')].map(d => d.querySelector('.groupe-nom').textContent + '=' + d.querySelectorAll('.best-item').length).join('|')`;
    verifier(await page.attendre(`${rubriques} === '⚔️ Raid orque=2|💀 Mortes=${mortesPartie.length}'`, 20),
      `carte MJ, « En jeu » : une rubrique par rencontre, puis les mortes (${await page.evaluer(rubriques)})`);
    verifier(await page.evaluer("document.querySelector('#session-mob-list details[data-groupe=\"jeu:mortes\"]').open === false"),
      'carte MJ, « En jeu » : « 💀 Mortes » repliée par défaut');

    // --- Tableau blanc ---------------------------------------------------------------------------------
    await page.ouvrir('tableau.html?role=mj');
    const mortesTableau = '#scene-token-list details[data-groupe="MOB"] details[data-groupe="mortes"]';
    verifier(await page.attendre(`!!document.querySelector('${mortesTableau}')`, 30)
      && await page.evaluer(`${ids(mortesTableau)} === '${attendus(mortesPartie)}' && document.querySelector('${mortesTableau}').open === false`),
    `tableau blanc : « 💀 Mortes » (repliée par défaut) avec toutes les mortes (${mortesPartie.length})`);
    verifier(await page.evaluer(`${ids(`#scene-token-list details[data-groupe="rencontre:${deploiement}"]`)} === '${attendus(orquesVivants)}'`),
      'tableau blanc : la rencontre ne garde que ses vivantes');

    // --- Page MJ : blocs ------------------------------------------------------------------------------
    await page.ouvrir('mj.html');
    const blocMortes = '#active-mobs-list details.mobs-mortes';
    const cartes = sel => `[...document.querySelectorAll('${sel} .active-mob-card')].map(c => c.dataset.id).sort().join()`;
    const attendusMj = liste => liste.map(m => m.id).sort().join();
    verifier(await page.attendre(`!!document.querySelector('${blocMortes}')`, 30)
      && await page.evaluer(`${cartes(blocMortes)} === '${attendusMj(mortesPartie)}' && document.querySelector('${blocMortes}').open === false`),
    `page MJ : bloc « 💀 Mortes » replié par défaut, avec toutes les mortes (${mortesPartie.length})`);
    const blocRenc = `#active-mobs-list details.mobs-rencontre[data-deploiement="${deploiement}"]`;
    verifier(await page.evaluer(`${cartes(blocRenc)} === '${attendusMj(orquesVivants)}'`), 'page MJ : le bloc de la rencontre ne garde que ses vivantes');
    verifier(await page.evaluer(`document.querySelector('${blocRenc} .mobs-rencontre-compte').textContent.includes('1 morte')`),
      'page MJ : le bloc indique sa créature tombée');
    verifier(await page.evaluer(`document.querySelector('${blocMortes} .active-mob-card[data-id="${orqueTombe.id}"] .active-mob-origine')?.textContent.trim() === '⚔️ Raid orque'`),
      'page MJ : une morte rappelle sa rencontre');

    // Cacher / Montrer la rencontre : carte active ET tableau blanc.
    const boutonVisibilite = `document.querySelector('${blocRenc} [data-rencontre-act="visibilite"]')`;
    const etatsVisibilite = () => orquesVivants.map(m =>
      `${lireJson('maps.json').maps[mapId].tokens[`mob:${m.id}`]?.visibleToPlayers}/${lireJson('session.json').scene.tokens[`mob:${m.id}`]?.visibleToPlayers}`).join(' ');
    verifier(await page.attendre(`${boutonVisibilite}?.textContent.includes('Cacher')`, 20), 'page MJ : bouton « 🙈 Cacher » sur le bloc de rencontre');
    await page.evaluer(`${boutonVisibilite}.click()`);
    verifier(await page.attendre(`${boutonVisibilite}?.textContent.includes('Montrer')`, 20) && etatsVisibilite() === 'false/false false/false',
      `page MJ : « Cacher » cache la rencontre sur la carte et le tableau (${etatsVisibilite()})`);
    verifier(await page.evaluer(`document.querySelector('${blocRenc}').open === true`), 'page MJ : un bouton de l\'en-tête ne replie pas le bloc');
    await page.evaluer(`${boutonVisibilite}.click()`);
    verifier(await page.attendre(`${boutonVisibilite}?.textContent.includes('Cacher')`, 20) && etatsVisibilite() === 'true/true true/true',
      `page MJ : « Montrer » la montre de nouveau partout (${etatsVisibilite()})`);
    await page.capture('mortes-mj.png', '#active-mobs-list');

    // « ✖ Retirer toutes » les mortes, après confirmation.
    const nbDialogues = page.dialogues.length;
    await page.evaluer(`setTimeout(() => document.querySelector('${blocMortes} [data-rencontre-act="retirer-mortes"]').click(), 0)`);
    verifier(await page.attendre(`!document.querySelector('${blocMortes}')`, 20)
      && !(await api('GET', '/api/mobs', null, mj)).donnees.some(m => m.statut === 'mort'),
    'page MJ : « Retirer toutes » retire les mortes de la partie');
    verifier(String(page.dialogues[nbDialogues] || '').includes(`les ${mortesPartie.length} créature(s) morte(s)`), `page MJ : confirmation demandée (${page.dialogues[nbDialogues]})`);

    // « ✖ Supprimer » la rencontre depuis la page MJ.
    await page.evaluer(`setTimeout(() => document.querySelector('${blocRenc} [data-rencontre-act="supprimer"]').click(), 0)`);
    verifier(await page.attendre(`!document.querySelector('${blocRenc}')`, 20)
      && !(await api('GET', '/api/mobs', null, mj)).donnees.some(m => orquesVivants.some(o => o.id === m.id)),
    'page MJ : « ✖ Supprimer » retire la rencontre de la partie');
    verifier(String(page.dialogues[nbDialogues + 1] || '').includes('« Raid orque »'), 'page MJ : confirmation nommant la rencontre');
    verifier(await page.evaluer(`!!document.querySelector('#active-mobs-list .active-mob-card[data-id="${isoleeVivante.id}"]')`),
      'page MJ : la créature isolée vivante est toujours là');
  }
};
