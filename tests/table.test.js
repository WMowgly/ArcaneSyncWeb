// Bac a sable de donnees : DOIT rester le tout premier require.
require('./_donnees');
const path = require('path');
const { spawn } = require('child_process');
const armures = require('../website/armures');
const campement = require('../campement');
const base = require('../base-principale');

// ---------------------------------------------------------------------------
// V2.8 — Télé, campement, usure des armures, sorts lancés avec de vrais dés,
// créatures en réserve : tout fonctionne sans ordre d'initiative.
// ---------------------------------------------------------------------------
function verifier(condition, message) {
  if (!condition) throw new Error(message);
}

// --- Armures ----------------------------------------------------------------------
{
  const user = (armure, actions) => actions.reduce((a, action) => ({ ...a, durabilite: armures.appliquer(a, action) || a.durabilite }), armure);
  const moyenne = { type: 'Armure moyenne', resistance: '1d4 + 1', durabilite: { max: 12, current: 12 } };
  const lourde = { type: 'Armure lourde', durabilite: { max: 21, current: 21 } };
  const coups = n => Array(n).fill('coup');
  verifier(armures.etat(user(moyenne, coups(3))).stade === 0 && armures.etat(user(moyenne, coups(3))).reste === 1, 'Moyenne : 3 coups, encore en parfait état, 1 point sur 4.');
  verifier(armures.etat(user(moyenne, coups(4))).stade === 1, 'Moyenne : premier dommage au 4e coup.');
  verifier(armures.etat(user(lourde, coups(6))).stade === 0 && armures.etat(user(lourde, coups(7))).stade === 1, 'Lourde : premier dommage au 7e coup.');
  const abimee = user(moyenne, coups(4));
  verifier(armures.appliquer(abimee, 'coup') === null, 'Après le premier dommage, les coups ne comptent plus.');
  verifier(armures.etat(user(abimee, ['suivant'])).stade === 2 && armures.etat(user(abimee, ['suivant', 'suivant'])).stade === 3, 'Le MJ passe les stades à la main.');
  verifier(armures.etat(user(abimee, ['suivant', 'precedent', 'precedent'])).stade === 0, 'Le MJ peut revenir en arrière.');
  verifier(armures.appliquer({ type: 'Armure légère', durabilite: { max: 12, current: 5 } }, 'coup') === null
    && armures.etat({ type: 'Armure légère', durabilite: { max: 12, current: 5 } }).stade === 0, 'Une armure légère ne s\'use pas.');
  verifier(armures.appliquer({ type: 'Armure lourde', durabilite: { max: 0, current: 0 } }, 'coup').max === 21, 'Durabilité non remplie : celle du livre.');
  const lu = a => armures.listeEtats(a).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  verifier(lu(abimee) === 'Parfait état 0/4 Moyennement endommagée 4/4 Gravement endommagée 4/4' && /actuel[^>]*><span>Moy/.test(armures.listeEtats(abimee)) && lu({ type: 'Armure légère' }) === 'Ne s\'use pas', 'Affichage : la durabilité de chaque état, sans total ; rien à compter pour une légère.');
  verifier(armures.esquive(50, moyenne) === 25 && armures.esquive(50, lourde, 10) === 5, 'Esquive : moitié de la Dextérité, poids et stress.');
  verifier(armures.etat({}).categorie === 'aucune', 'Sans armure.');
  const tailles = a => armures.etat(a).paliers.map(p => `${p.reste}/${p.taille}`).join(' ');
  verifier(tailles(moyenne) === '4/4 4/4 4/4' && tailles(lourde) === '7/7 7/7 7/7', 'Une durabilité par palier, selon le poids.');
  const forgee = { ...lourde, ...armures.avecBonus(lourde, [2, 0, 1]) };
  verifier(tailles(forgee) === '9/9 7/7 8/8' && forgee.durabilite.max === 24, 'Un bonus par palier (la forge : +2 sur le premier).');
  const entamee = { ...abimee, ...armures.avecBonus(abimee, [3, 2, 0]) };
  verifier(tailles(entamee) === '0/7 6/6 4/4' && tailles({ ...entamee, ...armures.avecBonus(entamee, [0, 0, 0]) }) === '0/4 4/4 4/4', 'Le bonus suit le palier en cours, et se retire.');
  const fragile = { ...lourde, ...armures.avecBonus(lourde, [-4, 0, 0]) };
  verifier(tailles(fragile) === '3/3 7/7 7/7' && fragile.durabilite.max === 17, 'La fiche peut aussi descendre sous la durabilité de base.');
  verifier(tailles({ ...moyenne, durabilite: armures.appliquer(moyenne, { points: 6 }) }) === '0/4 2/4 4/4' && armures.appliquer(moyenne, { points: 99 }) === null, 'Le MJ règle le nombre du palier.');
}
console.log('PASS: armures — coups comptés jusqu\'au premier dommage, puis stades à la main');

// --- Campement ------------------------------------------------------------------------
{
  const e = campement.normaliser({ confiance: 9, choix: { 2: 'vigilance', 3: 'inconnu' }, postes: { repos: 2, feu: 9, piscine: 1 }, classes: ['recueil'], reposCourts: 7 });
  verifier(e.confiance === 1 && e.choix[2] === 'vigilance' && !e.choix[3] && JSON.stringify(e.postes) === '{"atelier":0,"repos":2,"feu":0,"securite":0,"detente":0}' && e.reposCourts === 0, 'Valeurs inconnues écartées.');
  verifier(campement.vieBonusAuReveil(e, ['Clerc']) === 4, 'Au réveil, seule la zone de repos donne des PV bonus.');
  verifier(!campement.CLASSES_AU_CAMP && !campement.decrire(e, ['Druide', 'Clerc']).ameliorations.classes.length && e.classes.join() === 'recueil', 'Les améliorations de classe ne sont plus au campement, mais les achats notés sont gardés.');
  const vie = [0, 1, 2, 3].map(repos => campement.vieBonusAuReveil({ postes: { repos } })).join();
  const prix = campement.POSTES.map(p => p.niveaux.slice(1).map(n => n.prix).join('/')).join(' ');
  verifier(vie === '0,2,4,7' && prix === '10/20/ 10/15/ 10/15/ 5/10/ 10/20/', `Réveil et prix des postes (${vie} ; ${prix}).`);
  const ancien = campement.normaliser({ communes: ['tentes', 'piege', 'cantine', 'atelier'] }).postes;
  verifier(Object.values(ancien).join() === '2,2,2,1,0' && campement.normaliser({ postes: { repos: 0 }, communes: ['tentes'] }).postes.repos === 0, 'Les achats d\'avant les postes sont repris, une seule fois.');
  const atelier = campement.decrire({ postes: { atelier: 3 } }).postes[0];
  verifier(/réparer de 2 .*, de préparer des potions basiques et de réparer ou préparer/.test(atelier.effet) && !atelier.niveaux[3].achetable && atelier.suivant === null, 'L\'atelier garde les effets de ses niveaux ; le dernier ne s\'achète pas.');
}
console.log('PASS: campement — confiance, cinq postes, améliorations, réveil');

// --- Base principale : cinq pièces, niveaux 0 à 3, améliorations encore à écrire --------------
{
  const noms = base.PIECES.map(p => p.nom).join();
  verifier(noms === 'Salle commune,Chambre,Stockage,Cuisine,Atelier', `Pièces de la base : ${noms}`);
  const e = base.normaliser({ pieces: { commune: 9, cuisine: -1, chambre: 'deux', piscine: 1 } });
  verifier(JSON.stringify(e.pieces) === '{"commune":0,"chambre":0,"stockage":0,"cuisine":0,"atelier":0}', 'Base : niveaux inconnus ou pas encore écrits écartés.');
  base.decrire(e).postes.forEach((p, i) => {
    const ecrits = base.PIECES[i].niveaux.length;
    verifier(p.niveau === 0 && p.texte && ecrits <= base.NIVEAU_MAX + 1 && p.aVenir === (ecrits === 1) && p.suivant === (ecrits > 1 ? 1 : null), `Base : ${p.nom}, prochain stade.`);
  });
}
console.log('PASS: base principale — cinq pièces, niveaux non écrits refusés');

// --- Images du campement et de la base : chaque niveau a la sienne, et rien ne vient d'Internet --
const fs = require('fs'), site = path.join(__dirname, '..', 'website'), code = fs.readFileSync(path.join(site, 'camp', 'camp.js'), 'utf8');
function verifierImages(nomDossier, postes) {
  const dossier = path.join(site, nomDossier), plan = JSON.parse(fs.readFileSync(path.join(dossier, 'images.json'), 'utf8'));
  const tout = [...Object.entries(plan.couches), ...Object.entries(plan.classes)];
  postes.forEach(p => {
    verifier(plan.zones[p.id]?.length === 4, `${nomDossier} : pas de gros plan pour ${p.nom}.`);
    p.niveaux.forEach(({ niveau }) => verifier(plan.couches[`${p.id}${niveau}`], `${nomDossier} : ${p.nom}, niveau ${niveau}, n'a pas d'image.`));
    // Chaque niveau gagné se construit objet par objet.
    p.niveaux.slice(1).forEach(({ niveau: n }) => verifier(plan.couches[`${p.id}${n}`].pieces?.n > 0, `${nomDossier} : ${p.nom}, niveau ${n}, ne se construit pas.`));
  });
  tout.forEach(([nom, c]) => verifier(c.boucles.length + c.effets.length, `${nomDossier} : ${nom} ne bouge pas.`));
  const connus = [...code.matchAll(/^ {4}(\w+)\(f, t\) \{/gm)].map(m => m[1]);
  const inconnus = tout.flatMap(([, c]) => c.effets.map(f => f.e)).filter(e => !connus.includes(e));
  verifier(connus.length > 5 && !inconnus.length, `Effets inconnus : ${inconnus}`);
  const utiles = new Set(['base', 'flammes', 'fond', ...tout.flatMap(([nom, c]) => [...(c.image === false ? [] : [nom]), ...c.boucles.map(b => b.nom), ...(c.pieces ? [c.pieces.nom] : [])])].map(n => `${n}.webp`));
  const presents = fs.readdirSync(path.join(dossier, 'images'));
  verifier([...utiles].every(f => presents.includes(f)), `Images absentes : ${[...utiles].filter(f => !presents.includes(f))}`);
  verifier(presents.every(f => utiles.has(f)), `Images inutilisées : ${presents.filter(f => !utiles.has(f))}`);
  return plan;
}
{
  const plan = verifierImages('camp', campement.POSTES);
  campement.CLASSES.forEach(a => verifier(plan.classes[a.id], `Campement : « ${a.nom} » n'a pas d'image.`));
  // Rien de ce qui pend au-dessus du feu ne passe derrière les flammes.
  [1, 2, 3].forEach(n => verifier(plan.couches[`feu${n}`].boucles.some(b => b.devant), `Feu, niveau ${n} : les flammes cachent la marmite.`));
  verifierImages('base', base.PIECES);
  verifier(!/https?:\/\//.test(code), 'Le campement et la base ne doivent rien chercher sur Internet.');
}
console.log('PASS: images du campement et de la base — une par niveau, toutes animées');

// --- Routes (serveur réel) -----------------------------------------------------------------
const PORT = 3710 + Math.floor(Math.random() * 50);
const MJ = { 'X-ArcaneSync-Role': 'mj', 'X-ArcaneSync-MJ': 'licorne' };
async function appel(methode, route, corps, entetes = {}) {
  const reponse = await fetch(`http://127.0.0.1:${PORT}${route}`, {
    method: methode, headers: { 'Content-Type': 'application/json', ...entetes }, body: corps === undefined ? undefined : JSON.stringify(corps)
  });
  return { statut: reponse.status, donnees: await reponse.json().catch(() => null) };
}

(async () => {
  const serveur = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')],
    { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(PORT), ARCANESYNC_MJ_CODE: 'licorne' }, stdio: ['ignore', 'ignore', 'pipe'] });
  let erreurs = '';
  serveur.stderr.on('data', d => { erreurs += d; });
  try {
    for (let i = 0; i < 80; i++) {
      try { if ((await fetch(`http://127.0.0.1:${PORT}/api/mj/statut`)).ok) break; } catch (_) { /* pas encore prêt */ }
      await new Promise(r => setTimeout(r, 150));
    }
    const tele = async () => (await appel('GET', '/api/tele')).donnees;
    const joueurs = (await appel('GET', '/api/session/players')).donnees;
    const [premier, second] = joueurs;

    for (const [methode, route, corps] of [['PUT', '/api/tele', { vue: 'campement' }], ['PUT', '/api/campement', { confiance: 3 }], ['PUT', `/api/presents/${premier.id}`, { present: false }],
      ['POST', `/api/session/player/${premier.id}/armure`, { action: 'coup' }], ['POST', '/api/combat/terminer', {}]]) {
      verifier((await appel(methode, route, corps)).statut === 403, `${route} : réservé au MJ.`);
    }

    // Combat sans initiative : la télé ne dit rien des adversaires.
    await appel('POST', '/api/combat/terminer', {}, MJ);
    const loup = (await appel('POST', '/api/mobs', { nom: 'Loup furtif', hp: { max: 10, current: 10 } }, MJ)).donnees.mob;
    const ours = (await appel('POST', '/api/mobs', { nom: 'Ours', hp: { max: 30, current: 30 }, bonus_vie: 5 }, MJ)).donnees.mob;
    let vue = await tele();
    verifier(!('adversaires' in vue) && !/Loup|Ours/.test(JSON.stringify(vue)), 'La télé ne reçoit rien sur les adversaires.');
    await appel('PUT', `/api/mobs/${loup.id}/reserve`, { reserve: true }, MJ);
    await appel('PUT', `/api/mobs/${loup.id}`, { hp: { current: 8 } }, MJ);
    const mob = async id => (await appel('GET', '/api/mobs', undefined, MJ)).donnees.find(m => m.id === id);
    verifier((await mob(loup.id)).cache === true, 'Blessée, une créature reste en réserve.');

    // Vie bonus : toujours retirée avant les vrais PV (créature, puis personnage).
    await appel('PUT', `/api/mobs/${ours.id}`, { hp: { variation: -8 } }, MJ);
    let etatOurs = await mob(ours.id);
    verifier(etatOurs.bonus_vie === 0 && etatOurs.hp.current === 27 && !('variation' in etatOurs.hp), 'Créature : 8 dégâts, 5 de vie bonus puis 3 PV.');
    await appel('PUT', `/api/mobs/${ours.id}`, { hp: { variation: 99 } }, MJ);
    etatOurs = await mob(ours.id);
    verifier(etatOurs.hp.current === 30 && etatOurs.bonus_vie === 0, 'Créature : un soin s\'arrête au maximum.');
    const pv = async (donnees, entetes) => {
      const r = await appel('POST', '/api/session/player', { id: second.id, nouvellesDonnees: donnees }, entetes);
      const j = (await appel('GET', `/api/session/player/${second.id}`)).donnees;
      return `${r.statut} ${j.hp.current} +${j.bonus_vie}`;
    };
    verifier(await pv({ hp: { max: 30, current: 20 }, bonus_vie: 6 }, MJ) === '200 20 +6', 'Préparation des PV.');
    verifier(await pv({ hp: { variation: -4 } }) === '200 20 +2', 'Dégâts du joueur : la vie bonus seule.');
    verifier(await pv({ hp: { variation: -5 } }, MJ) === '200 17 +0', 'Dégâts du MJ : la fin de la vie bonus, puis les PV.');
    const derniere = (await appel('GET', '/api/journal', undefined, MJ)).donnees;
    const ligne = (derniere.journal || derniere).filter(l => l.type === 'ressource').pop();
    verifier(/PV 20 \+2 → 17 \(−5\)/.test(ligne.texte), `Journal : ${ligne.texte}`);
    await appel('POST', `/api/journal/${ligne.id}/annuler`, {}, MJ);
    verifier(await pv({ hp: { variation: 50 } }, MJ) === '200 30 +2', 'Annuler rend la vie bonus ; un soin s\'arrête au maximum sans y toucher.');
    verifier(await pv({ hp: { variation: -99 } }, MJ) === '200 0 +0', 'Jamais sous zéro.');
    verifier(await pv({ hp: { variation: 'beaucoup' } }, MJ) === '400 0 +0', 'Variation invalide refusée.');
    await appel('PUT', `/api/mobs/${ours.id}`, { hp: { current: 0 } }, MJ);
    const fin = (await appel('POST', '/api/combat/terminer', {}, MJ)).donnees;
    const restants = (await appel('GET', '/api/mobs', undefined, MJ)).donnees;
    verifier(fin.mortes >= 1 && !restants.some(m => m.id === ours.id) && restants.every(m => m.cache), 'Fin du combat : mortes retirées, autres en réserve.');

    // Télé : joueurs présents, quatre au plus, sans données privées.
    verifier(vue.joueurs.length === Math.min(4, joueurs.length) && !('personalNotes' in vue.joueurs[0]) && !('inventaire' in vue.joueurs[0]), 'Télé : le nécessaire, pas plus.');
    await appel('PUT', `/api/presents/${premier.id}`, { present: false }, MJ);
    verifier(!(await tele()).joueurs.some(j => j.id === premier.id), 'Un absent quitte la télé.');
    await appel('PUT', `/api/presents/${premier.id}`, { present: true }, MJ);
    verifier((await appel('PUT', '/api/tele', { vue: 'cinema' }, MJ)).statut === 400, 'Vue inconnue refusée.');
    verifier((await appel('PUT', '/api/tele', { zone: 'forge' }, MJ)).statut === 400, 'Zone inconnue refusée.');
    verifier((await appel('PUT', '/api/tele', { zone: 'repos' }, MJ)).donnees.zone === 'repos' && (await appel('PUT', '/api/tele', { zone: null }, MJ)).donnees.zone === null, 'Le MJ montre une zone du campement, puis tout le campement.');
    const surBase = await appel('PUT', '/api/tele', { vue: 'base', zone: 'cuisine' }, MJ);
    verifier(surBase.donnees.vue === 'base' && surBase.donnees.zone === 'cuisine' && (await tele()).base.postes.length === 5, 'Le MJ montre une pièce de la base.');
    verifier((await appel('PUT', '/api/tele', { zone: 'feu' }, MJ)).statut === 400, 'Le feu de camp n\'est pas une pièce de la base.');
    verifier((await appel('PUT', '/api/base', { pieces: { cuisine: 0 } })).statut === 403, 'Seul le MJ change la base.');
    verifier((await appel('PUT', '/api/base', { pieces: { cuisine: 1 } }, MJ)).donnees.pieces.cuisine === (base.PIECES[3].niveaux.length > 1 ? 1 : 0), 'Un niveau pas encore écrit ne se débloque pas.');
    await appel('PUT', '/api/tele', { vue: 'rideau', message: 'On mange' }, MJ);
    vue = await tele();
    verifier(vue.vue === 'rideau' && vue.message === 'On mange', 'La vue et le message sont enregistrés.');

    // Armure
    await appel('POST', '/api/session/player', { id: second.id, nouvellesDonnees: { armure: { type: 'Armure moyenne', durabilite: { max: 0, current: 0 } } } }, MJ);
    for (let i = 0; i < 4; i++) await appel('POST', `/api/session/player/${second.id}/armure`, { action: 'coup' }, MJ);
    let etat = (await appel('GET', `/api/session/player/${second.id}`)).donnees;
    verifier(etat.armure.durabilite.max === 12 && armures.etat(etat.armure).stade === 1, 'Quatre coups : moyennement endommagée, durabilité du livre.');
    verifier((await appel('POST', `/api/session/player/${second.id}/armure`, { action: 'coup' }, MJ)).statut === 409, 'Cinquième coup : sans effet.');

    // Campement et repos
    await appel('PUT', '/api/campement', { confiance: 3, postes: { repos: 2 }, choix: { 2: 'vigilance' } }, MJ);
    await appel('POST', '/api/session/player', { id: second.id, nouvellesDonnees: { intox: 5, hp: { current: 3 }, bonus_vie: 0 } }, MJ);
    await appel('POST', '/api/session/repos/court', {}, MJ);
    verifier((await tele()).campement.reposCourts === 1, 'Repos court compté.');
    await appel('POST', '/api/session/repos/long', {}, MJ);
    etat = (await appel('GET', `/api/session/player/${second.id}`)).donnees;
    verifier(etat.intox === 0 && etat.bonus_vie === 4 && etat.hp.current === etat.hp.max && (await tele()).campement.reposCourts === 0,
      `Repos long : intoxication à 0, +4 PV bonus de la zone de repos (${etat.intox}, ${etat.bonus_vie}).`);

    // Sort lancé avec de vrais dés
    await appel('POST', '/api/session/player', { id: second.id, nouvellesDonnees: { mana: { max: 50, current: 50 }, spells: [{ nom: 'Essai', niveau: '2' }] } }, MJ);
    const lancer = reussi => appel('POST', '/api/sorts/lancer', { playerId: second.id, sort: { genre: 'sort', nom: 'Essai' }, reussi });
    verifier((await lancer(false)).donnees.mana === 40 && (await lancer(true)).donnees.mana === 20 && (await lancer(true)).donnees.mana === 0, 'Raté : la moitié ; réussi : tout le coût.');
    const refus = await lancer(true);
    verifier(refus.statut === 409 && /Il manque 20/.test(refus.donnees.message), 'Mana insuffisant : ce qu\'il manque est dit.');
    verifier((await appel('GET', '/api/jets')).donnees.jets.every(j => j.libelle !== 'Essai'), 'Aucun jet n\'est enregistré.');
    console.log('PASS: table — télé, réserve, armures, campement et sorts, sans ordre d\'initiative');
  } catch (erreur) {
    if (erreurs) console.error(erreurs);
    console.error(erreur);
    process.exitCode = 1;
  } finally {
    serveur.kill();
  }
})();
