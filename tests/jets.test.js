// Bac a sable de donnees : DOIT rester le tout premier require.
require('./_donnees');
const path = require('path');
const { spawn } = require('child_process');
const des = require('../des');
const stress = require('../stress');

// ---------------------------------------------------------------------------
// V2.8 — Jets de dés, coût en mana, jetons d'avantage / de désavantage,
// dé d'agonie, dégâts validés par le MJ et stress du groupe.
// ---------------------------------------------------------------------------
function verifier(condition, message) {
  if (!condition) throw new Error(message);
}
const egal = (a, b, message) => verifier(JSON.stringify(a) === JSON.stringify(b), `${message} (obtenu ${JSON.stringify(a)}, attendu ${JSON.stringify(b)})`);

// --- Modèle ---------------------------------------------------------------------------
egal([des.issueDuJet(60, 60), des.issueDuJet(61, 60)], ['reussite', 'echec'], 'Un jet égal à la caractéristique réussit, un de plus échoue.');
egal([des.issueDuJet(5, 0), des.issueDuJet(6, 3), des.issueDuJet(95, 100), des.issueDuJet(96, 100)],
  ['reussite-critique', 'echec', 'reussite', 'echec-critique'], 'Critiques : 1 à 5 et 96 à 100, quel que soit le seuil.');
egal([des.modeDuJet(true, false), des.modeDuJet(false, true), des.modeDuJet(true, true), des.modeDuJet(false, false)],
  ['avantage', 'desavantage', 'normale', 'normale'], 'Avantage et désavantage s\'annulent.');
egal([des.garder([70, 20], 'avantage'), des.garder([70, 20], 'desavantage')], [20, 70], 'Avantage : le plus bas ; désavantage : le plus haut.');
verifier(des.tirerD100('avantage', [12]).erreur && des.tirerD100('normale', [0]).erreur && des.tirerD100('normale', [101]).erreur
  && des.tirerD100('normale', ['12']).erreur && des.tirerD100('normale', [12.5]).erreur, 'Un dé saisi invalide est refusé.');
egal(des.tirerD100('normale', [100]), { tirages: [100], saisi: true }, 'Un vrai dé saisi est gardé tel quel.');
for (let i = 0; i < 500; i++) {
  const [t] = des.tirerD100('normale').tirages;
  verifier(Number.isInteger(t) && t >= 1 && t <= 100, `Tirage hors de 1-100 : ${t}`);
}
egal([des.calculerSeuil(60, 0, 5), des.calculerSeuil(10, -20, 5)], [55, 0], 'Le stress retire des points, le seuil ne descend pas sous 0.');

const total = (f, o) => des.lancerFormule(f, o)?.total ?? null;
egal(['1d12+8', '2d20 + 10', '4 PV', '+10', '1D8 + 2 tranchants', 'd6', '1d6-9'].map(f => total(f, { alea: () => 1 })), [9, 12, 4, 10, 3, 1, 0], 'Formules lues.');
egal(['feu', '', null, '99d6', '1d1', '1d99999', '0d6'].map(f => total(f)), [null, null, null, null, null, null, null], 'Formules refusées.');
egal([total('2d10 + 6', { maximum: true }), total('2d6-1d4', { maximum: true })], [26, 11], 'Critique : dégâts maximum.');
egal([des.coutSort(0), des.coutSort(1), des.coutSort('3'), des.coutSort(null), des.coutSort(undefined), des.coutSort('')], [0, 10, 30, 0, 0, 0], 'Coût : 10 par niveau, rien sans niveau.');
egal([des.manaDepense(10, true), des.manaDepense(10, false), des.manaDepense(15, false)], [10, 5, 7], 'Sort raté : la moitié du mana.');

const vide = { reussi: [false, false, false], echec: [false, false, false] };
const etape = (r, s = vide) => des.appliquerAgonie(r, s);
egal([etape(50).survie.reussi, etape(51).survie.echec, etape(5).survie.reussi, etape(96).survie.echec],
  [[true, false, false], [true, false, false], [true, true, false], [true, true, false]], 'Dé d\'agonie : 50 réussit, 51 échoue, un critique compte double.');
verifier(etape(20, { ...vide, reussi: [true, true, false] }).etat === 'stabilise' && etape(99, { ...vide, echec: [true, false, true] }).etat === 'mort', 'Trois réussites stabilisent, trois échecs tuent.');

egal(stress.NIVEAUX.map(n => n.malus), [0, 5, 10, 15, 20, 20], 'Malus de stress par niveau.');
egal([stress.maximumEnJeu('hp', 30, 2), stress.maximumEnJeu('hp', 30, 3), stress.maximumEnJeu('mana', 50, 5), stress.maximumEnJeu('hp', 2, 4), stress.maximumEnJeu('mana', 3, 4), stress.maximumEnJeu('hp', 0, 4)],
  [30, 27, 45, 1, 0, 0], 'Pression : −3 PV max et −5 mana max, sans tuer personne.');
console.log('PASS: jets — modèle : seuil, critiques, avantage, formules, mana, agonie, stress');

// --- Routes (serveur réel) ---------------------------------------------------------------
const PORT = 3700 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const MJ = { 'X-ArcaneSync-Role': 'mj', 'X-ArcaneSync-MJ': 'licorne' };
async function appel(methode, route, corps, entetes = {}) {
  const reponse = await fetch(`${BASE}${route}`, {
    method: methode, headers: { 'Content-Type': 'application/json', ...entetes },
    body: corps === undefined ? undefined : JSON.stringify(corps)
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
      try { if ((await fetch(`${BASE}/api/mj/statut`)).ok) break; } catch (_) { /* pas encore prêt */ }
      await new Promise(r => setTimeout(r, 150));
    }
    const jet = (corps, entetes) => appel('POST', '/api/jets', corps, entetes);
    const joueurs = (await appel('GET', '/api/session/players')).donnees;
    const jayce = joueurs.find(j => (j.spells || []).some(s => s.nom === 'Boule de feu'));
    verifier(jayce, 'Le bac à sable doit contenir un lanceur de Boule de feu.');
    const id = jayce.id;
    const etat = async () => (await appel('GET', `/api/session/player/${id}`)).donnees;
    const jetonDe = async () => (await appel('GET', '/api/jets')).donnees.jetons[id] || {};

    // --- Fiche de test : 60 en Force et Magie, 50 de mana, 30 PV.
    let r = await appel('POST', '/api/session/player', { id, nouvellesDonnees: {
      stats: { ...jayce.stats, force: 60, magie: 60 }, hp: { max: 30, current: 30 }, mana: { max: 50, current: 50 } } }, MJ);
    verifier(r.statut === 200, `Préparation du personnage refusée (${JSON.stringify(r.donnees)}).`);

    // --- Caractéristique ----------------------------------------------------------------
    r = await jet({ type: 'caracteristique', playerId: id, stat: 'force', valeurs: [60] });
    verifier(r.statut === 201 && r.donnees.jet.issue === 'reussite' && r.donnees.jet.seuil === 60 && r.donnees.jet.saisi, `60 pour 60 doit réussir (${JSON.stringify(r)}).`);
    r = await jet({ type: 'caracteristique', playerId: id, stat: 'force', valeurs: [61] });
    verifier(r.donnees.jet.issue === 'echec', '61 pour 60 doit échouer.');
    r = await jet({ type: 'caracteristique', playerId: id, stat: 'force' });
    verifier(r.statut === 201 && !r.donnees.jet.saisi && r.donnees.jet.tirages.length === 1, 'Le serveur lance le dé.');
    for (const corps of [{ stat: 'bravoure' }, { stat: 'constructor' }, { stat: 'force', valeurs: [0] }, { stat: 'force', modificateur: 500 }, { stat: 'force', situation: 'chanceux' }]) {
      verifier((await jet({ type: 'caracteristique', playerId: id, ...corps })).statut === 400, `Demande invalide acceptée : ${JSON.stringify(corps)}`);
    }
    verifier((await jet({ type: 'caracteristique', playerId: 'inconnu', stat: 'force' })).statut === 404, 'Personnage inconnu accepté.');
    verifier((await jet({ type: 'caracteristique', stat: 'force', seuil: 50 })).statut === 400, 'Un joueur sans personnage ne lance pas de jet.');

    // --- Jetons -------------------------------------------------------------------------
    await appel('PUT', `/api/jetons/${id}`, { avantage: false, desavantage: false }, MJ);
    verifier((await jet({ type: 'caracteristique', playerId: id, stat: 'force', utiliserAvantage: true })).statut === 409, 'Avantage utilisé sans en avoir.');
    await jet({ type: 'caracteristique', playerId: id, stat: 'force', valeurs: [3] });
    egal(await jetonDe(), { avantage: true, desavantage: false, impose: false }, 'Une réussite critique donne un avantage.');
    r = await jet({ type: 'caracteristique', playerId: id, stat: 'force', utiliserAvantage: true, valeurs: [90, 40] });
    verifier(r.donnees.jet.resultat === 40 && r.donnees.jet.mode === 'avantage' && !(await jetonDe()).avantage, 'L\'avantage garde le meilleur dé, puis il est dépensé.');
    await jet({ type: 'caracteristique', playerId: id, stat: 'force', valeurs: [96] });
    verifier((await jetonDe()).desavantage === true, 'Un échec critique donne un désavantage.');
    r = await jet({ type: 'caracteristique', playerId: id, stat: 'force', valeurs: [40] });
    verifier(r.donnees.jet.mode === 'normale' && (await jetonDe()).desavantage, 'Le désavantage attend que le MJ l\'utilise.');
    verifier((await appel('PUT', `/api/jetons/${id}`, { impose: true })).statut === 403, 'Les jetons sont réservés au MJ.');
    await appel('PUT', `/api/jetons/${id}`, { impose: true, avantage: true }, MJ);
    r = await jet({ type: 'caracteristique', playerId: id, stat: 'force', utiliserAvantage: true, valeurs: [40] });
    verifier(r.donnees.jet.mode === 'normale', 'Un avantage contre le désavantage imposé.');
    egal(await jetonDe(), { avantage: false, desavantage: false, impose: false }, 'Les deux jetons sont dépensés.');

    // --- Jets cachés et créatures -----------------------------------------------------------
    const ogre = (await appel('POST', '/api/mobs', { nom: 'Ogre aux dés', stats: { force: 77 }, hp: { max: 40, current: 40 } }, MJ)).donnees.mob;
    verifier((await jet({ type: 'attaque', mobId: ogre.id, stat: 'force' })).statut === 400, 'Un joueur ne lance pas pour une créature.');
    r = await jet({ type: 'attaque', mobId: ogre.id, stat: 'force', valeurs: [50] }, MJ);
    verifier(r.statut === 201 && r.donnees.jet.seuil === 77, 'Le MJ lance pour une créature.');
    await jet({ type: 'caracteristique', nom: 'Piège secret', seuil: 42, cache: true }, MJ);
    await jet({ type: 'caracteristique', playerId: id, stat: 'perception', libelle: 'Guet discret', cache: true }, MJ);
    const table = (await appel('GET', '/api/jets')).donnees;
    const vuMj = (await appel('GET', '/api/jets', undefined, MJ)).donnees;
    verifier(vuMj.jets.some(j => j.auteur.nom === 'Piège secret') && vuMj.jets.some(j => j.libelle === 'Guet discret'), 'Le MJ voit ses jets cachés.');
    verifier(!/Piège secret|Guet discret|cache/.test(JSON.stringify(table)), 'Les joueurs ne reçoivent rien des jets cachés.');
    const ogreTable = table.jets.find(j => j.auteur.id === ogre.id);
    verifier(ogreTable?.issue === 'reussite' && !('seuil' in ogreTable) && !('valeur' in ogreTable) && !JSON.stringify(ogreTable).includes('77'),
      `Les caractéristiques d'une créature restent secrètes (${JSON.stringify(ogreTable)}).`);
    r = await jet({ type: 'caracteristique', playerId: id, stat: 'force', cache: true, libelle: 'Triche' });
    verifier(r.donnees.jet && (await appel('GET', '/api/jets')).donnees.jets.some(j => j.libelle === 'Triche'), 'Un joueur ne peut pas cacher son jet.');
    await appel('POST', `/api/session/scene/mob/${ogre.id}/toggle-visibility`, {}, MJ);
    r = await jet({ type: 'attaque', mobId: ogre.id, stat: 'force', libelle: 'Embuscade' }, MJ);
    verifier(r.donnees.jet.cache === true, 'Le jet d\'une créature cachée est toujours caché.');

    // --- Sorts et mana ----------------------------------------------------------------------
    await appel('PUT', `/api/jetons/${id}`, { avantage: false, desavantage: false }, MJ);
    const sort = { genre: 'sort', nom: 'boule de FEU' };
    r = await jet({ type: 'sort', playerId: id, stat: 'magie', sort, valeurs: [30] });
    verifier(r.statut === 201, `Sort refusé (${JSON.stringify(r.donnees)}).`);
    const cout = r.donnees.jet.mana.cout;
    verifier(cout > 0 && cout % 10 === 0 && (await etat()).mana.current === 50 - cout && r.donnees.jet.formule, `Sort réussi : tout le mana (coût ${cout}).`);
    r = await jet({ type: 'sort', playerId: id, stat: 'magie', sort, valeurs: [80], cout: 20 });
    verifier(r.donnees.jet.mana.depense === 10 && (await etat()).mana.current === 40 - cout, 'Sort raté : la moitié du mana.');
    r = await jet({ type: 'sort', playerId: id, stat: 'magie', sort, cout: 45 });
    verifier(r.statut === 409 && (await etat()).mana.current === 40 - cout, 'Mana insuffisant : refusé, rien n\'est dépensé.');
    r = await jet({ type: 'sort', playerId: id, sort, sansJet: true, cout: 10 });
    verifier(r.statut === 201 && r.donnees.jet.mana.depense === 10 && r.donnees.jet.tirages === undefined, 'Sort sans jet : tout le mana, aucun dé.');
    r = await jet({ type: 'sort', playerId: id, stat: 'magie', sort: { genre: 'mineur', nom: 'Étincelle' }, valeurs: [30] });
    verifier(r.statut === 201 && r.donnees.jet.mana.cout === 0, 'Un sort mineur est gratuit.');
    verifier((await jet({ type: 'sort', playerId: id, stat: 'magie', sort: { genre: 'sort', nom: 'Souhait' } })).statut === 404, 'Un sort absent de la fiche est refusé.');
    const journal = (await appel('GET', '/api/journal', undefined, MJ)).donnees;
    const ligne = journal.filter(e => e.ressource === 'mana' && e.cible?.id === id).pop();
    const avant = (await etat()).mana.current;
    await appel('POST', `/api/journal/${ligne.id}/annuler`, {}, MJ);
    verifier((await etat()).mana.current === avant + 10, 'Le MJ peut annuler une dépense de mana depuis le journal.');

    // --- Dégâts : lancés par le joueur, appliqués par le MJ ------------------------------------
    const pvOgre = async () => (await appel('GET', '/api/mobs', undefined, MJ)).donnees.find(m => m.id === ogre.id).hp.current;
    r = await jet({ type: 'degats', playerId: id, libelle: 'Hache', formule: '1d12 + 8', maximum: true });
    verifier(r.donnees.jet.total === 20 && await pvOgre() === 40, 'Dégâts critiques : 20, et rien n\'est retiré d\'office.');
    const degats = r.donnees.jet.id;
    verifier((await jet({ type: 'degats', playerId: id, formule: 'au pif' })).statut === 400, 'Formule inconnue refusée.');
    verifier((await jet({ type: 'degats', playerId: id, total: 14 })).donnees.jet.total === 14, 'Total de vrais dés accepté.');
    const appliquer = (corps, entetes) => appel('POST', `/api/jets/${degats}/appliquer`, corps, entetes);
    verifier((await appliquer({ kind: 'mob', cibleId: ogre.id, montant: 15, sens: 'degats' })).statut === 403, 'Un joueur ne peut pas appliquer les dégâts.');
    verifier((await appliquer({ kind: 'mob', cibleId: ogre.id, montant: -5, sens: 'degats' }, MJ)).statut === 400, 'Montant négatif refusé.');
    verifier((await appliquer({ kind: 'mob', cibleId: ogre.id, montant: 15, sens: 'degats' }, MJ)).statut === 200 && await pvOgre() === 25, 'Le MJ applique 15 dégâts.');
    await appliquer({ kind: 'mob', cibleId: ogre.id, montant: 999, sens: 'soin' }, MJ);
    verifier(await pvOgre() === 40, 'Un soin ne dépasse pas le maximum.');
    verifier((await appel('GET', '/api/jets', undefined, MJ)).donnees.jets.find(j => j.id === degats).applications.length === 2
      && !JSON.stringify((await appel('GET', '/api/jets')).donnees).includes('applications'), 'Le détail des dégâts appliqués reste au MJ.');

    // --- Stress ---------------------------------------------------------------------------------
    await appel('POST', '/api/session/player', { id, nouvellesDonnees: { hp: { current: 30 }, mana: { current: 50 } } }, MJ);
    verifier((await appel('PUT', '/api/stress', { niveau: 1 })).statut === 403, 'Le stress est réservé au MJ.');
    verifier((await appel('PUT', '/api/stress', { niveau: 6 }, MJ)).statut === 400 && (await appel('PUT', '/api/stress', { niveau: '2' }, MJ)).statut === 400, 'Niveau de stress invalide refusé.');
    verifier((await appel('PUT', '/api/stress', { niveau: 1 }, MJ)).donnees.nom === 'Fatigue', 'Niveau 1 : Fatigue.');
    const avecStress = async v => (await jet({ type: 'caracteristique', playerId: id, stat: 'force', valeurs: [v] })).donnees.jet;
    egal([(await avecStress(55)).issue, (await avecStress(56)).issue], ['reussite', 'echec'], 'Fatigue : 60 devient 55.');
    r = await jet({ type: 'attaque', mobId: ogre.id, stat: 'force', valeurs: [77] }, MJ);
    verifier(r.donnees.jet.issue === 'reussite', 'Le stress du groupe ne pèse pas sur les créatures.');
    await appel('PUT', '/api/stress', { niveau: 3 }, MJ);
    let e = await etat();
    egal([e.hp, e.mana], [{ max: 30, current: 27 }, { max: 50, current: 45 }], 'Pression : 27 PV et 45 mana au plus, maximums de la fiche intacts.');
    await appel('POST', '/api/session/player', { id, nouvellesDonnees: { hp: { current: 30 } } });
    await appel('POST', '/api/session/repos/long', { joueurs: [id] }, MJ);
    verifier((await etat()).hp.current === 27, 'Pression : ni une saisie ni un repos ne dépassent le maximum abaissé.');
    await appel('PUT', '/api/stress', { niveau: 0 }, MJ);
    await appel('POST', '/api/session/player', { id, nouvellesDonnees: { hp: { current: 30 } } });
    verifier((await etat()).hp.current === 30, 'Stress retombé : le maximum revient.');

    // --- Agonie ---------------------------------------------------------------------------------
    verifier((await jet({ type: 'agonie', playerId: id })).statut === 409, 'Pas de dé d\'agonie avec des PV.');
    await appel('PUT', '/api/stress', { niveau: 5 }, MJ);
    await appel('POST', '/api/session/player', { id, nouvellesDonnees: { hp: { current: 0 }, survie: vide } }, MJ);
    r = await jet({ type: 'agonie', playerId: id, valeurs: [50] });
    verifier(r.donnees.jet.issue === 'reussite', 'Dé d\'agonie : jet neutre, sans malus de stress.');
    egal((await etat()).survie.reussi, [true, false, false], 'La case de survie est cochée.');
    r = await jet({ type: 'agonie', playerId: id, valeurs: [2] });
    verifier(r.donnees.jet.etat === 'stabilise' && (await jet({ type: 'agonie', playerId: id })).statut === 409, 'Trois réussites : stabilisé, plus de jet.');
    await appel('POST', '/api/session/player', { id, nouvellesDonnees: { hp: { current: 4 } } }, MJ);
    egal((await etat()).survie, vide, 'Relevé : les jets de survie sont remis à zéro.');
    await appel('PUT', '/api/stress', { niveau: 0 }, MJ);

    // --- Signal des jets cachés, export / import ------------------------------------------------
    // Socket de joueur, en simple interrogation HTTP (pas de client installé).
    const adresse = `${BASE}/socket.io/?EIO=4&transport=polling&role=player&playerId=${encodeURIComponent(id)}`;
    const sid = JSON.parse((await (await fetch(adresse)).text()).slice(1)).sid;
    await fetch(`${adresse}&sid=${sid}`, { method: 'POST', body: '40' });
    const recevoir = async () => (await fetch(`${adresse}&sid=${sid}`)).text();
    await recevoir();
    await jet({ type: 'caracteristique', nom: 'Piège', seuil: 42, cache: true }, MJ);
    await jet({ type: 'caracteristique', playerId: id, stat: 'force' });
    let recu = '';
    while (!recu.includes('jetsUpdated')) recu += await recevoir();
    verifier(recu.split('jetsUpdated').length === 2, 'Un jet visible prévient la table, un jet caché non.');

    await appel('PUT', '/api/stress', { niveau: 2 }, MJ);
    const exporte = (await appel('GET', '/api/session/export', undefined, MJ)).donnees;
    verifier((await appel('DELETE', '/api/jets')).statut === 403 && (await appel('DELETE', '/api/jets', undefined, MJ)).statut === 200
      && !(await appel('GET', '/api/jets', undefined, MJ)).donnees.jets.length, 'Le MJ vide la liste des jets.');
    await appel('PUT', '/api/stress', { niveau: 0 }, MJ);
    verifier((await appel('POST', '/api/session/import', exporte, MJ)).statut === 200, 'Import de la partie refusé.');
    verifier((await appel('GET', '/api/stress')).donnees.niveau === 2 && (await appel('GET', '/api/jets', undefined, MJ)).donnees.jets.length > 5,
      'Jets et stress suivent la partie exportée.');

    verifier(!erreurs.trim(), `Erreurs du serveur : ${erreurs}`);
    console.log('PASS: jets — caractéristiques, jetons, jets cachés, créatures');
    console.log('PASS: jets — sorts et mana, dégâts validés par le MJ, stress, agonie, export / import');
  } finally {
    serveur.kill();
  }
})().catch(erreur => { console.error('FAIL:', erreur.message); process.exit(1); });
