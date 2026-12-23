// Bac a sable de donnees : DOIT rester le tout premier require.
const bacDonnees = require('./_donnees');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

// ---------------------------------------------------------------------------
// V2.7 — Statuts à durée (décomptés à chaque nouveau round) et journal de
// partie (MJ seulement, avec annulation d'un changement de PV ou de mana).
// ---------------------------------------------------------------------------
function verifier(condition, message) {
  if (!condition) throw new Error(message);
}

const PORT = 3500 + Math.floor(Math.random() * 50);
const BASE = `http://127.0.0.1:${PORT}`;
const CODE = 'dragon';

async function appel(methode, route, corps, { mj = false } = {}) {
  const entetes = { 'Content-Type': 'application/json' };
  if (mj) { entetes['X-ArcaneSync-Role'] = 'mj'; entetes['X-ArcaneSync-MJ'] = CODE; }
  const reponse = await fetch(`${BASE}${route}`, { method: methode, headers: entetes, body: corps === undefined ? undefined : JSON.stringify(corps) });
  let donnees = null;
  try { donnees = await reponse.json(); } catch (_) {}
  return { statut: reponse.status, donnees };
}

async function main() {
  const env = { ...process.env, PORT: String(PORT) };
  delete env.ARCANESYNC_MJ_CODE;
  const serveur = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    cwd: path.join(__dirname, '..'), env, stdio: ['ignore', 'ignore', 'pipe']
  });
  let erreurs = '';
  serveur.stderr.on('data', d => { erreurs += d; });
  try {
    for (let i = 0; i < 80; i++) {
      try { if ((await fetch(`${BASE}/api/mj/statut`)).ok) break; } catch (_) { /* pas encore prêt */ }
      await new Promise(r => setTimeout(r, 150));
    }
    verifier((await appel('POST', '/api/mj/code', { nouveau: CODE })).statut === 200, 'Code MJ non défini.');
    const joueur = JSON.parse(fs.readFileSync(bacDonnees.chemin('data.json'), 'utf8'))[0];
    const troll = (await appel('POST', '/api/mobs', { nom: 'Troll', hp: { max: 20, current: 20 } }, { mj: true })).donnees.mob;
    const mobDe = async () => (await appel('GET', '/api/mobs', undefined, { mj: true })).donnees.find(m => m.id === troll.id);
    const journal = async () => (await appel('GET', '/api/journal', undefined, { mj: true })).donnees;

    // --- Statuts à durée -----------------------------------------------------------------
    const statut = corps => appel('POST', `/api/mobs/${troll.id}/statuses`, corps, { mj: true });
    verifier((await statut({ statutId: 'poison', tours: 0 })).statut === 400, 'Durée 0 refusée.');
    verifier((await statut({ statutId: 'poison', tours: 'x' })).statut === 400, 'Durée non numérique refusée.');
    verifier((await statut({ statutId: 'poison', tours: 150 })).statut === 400, 'Durée de plus de 99 rounds refusée.');
    verifier((await statut({ statutId: 'poison', tours: 2 })).statut === 200, 'Poison pour 2 rounds refusé.');
    verifier((await statut({ statutId: 'brulure' })).statut === 200, 'Brûlure sans fin refusée.');
    let statuts = (await mobDe()).statuts;
    verifier(statuts.find(s => s.id === 'poison')?.tours === 2 && statuts.find(s => s.id === 'brulure') && !statuts.find(s => s.id === 'brulure').tours,
      `Statuts enregistrés avec leur durée (${JSON.stringify(statuts)}).`);
    const scene = (await appel('GET', '/api/session/scene', undefined, { mj: true })).donnees;
    verifier(scene.entities.mobs.find(m => m.id === troll.id)?.statuts?.some(s => s.id === 'poison' && s.tours === 2),
      'Tableau blanc : les statuts (et leur durée) d\'une créature sont transmis.');

    await appel('POST', '/api/initiative/demarrer', { entrees: [
      { kind: 'player', entityId: joueur.id, nom: joueur.nom, valeur: 15 },
      { kind: 'mob', entityId: troll.id, nom: troll.nom, valeur: 10 }
    ] }, { mj: true });
    const suivant = () => appel('POST', '/api/initiative/suivant', {}, { mj: true });
    await suivant();   // le Troll, round 1
    verifier((await mobDe()).statuts.find(s => s.id === 'poison')?.tours === 2, 'Pas de décompte sans nouveau round.');
    await suivant();   // round 2
    statuts = (await mobDe()).statuts;
    verifier(statuts.find(s => s.id === 'poison')?.tours === 1 && statuts.some(s => s.id === 'brulure'),
      `Nouveau round : la durée baisse d'un, le statut sans fin reste (${JSON.stringify(statuts)}).`);
    await appel('POST', '/api/initiative/precedent', {}, { mj: true });
    verifier((await mobDe()).statuts.find(s => s.id === 'poison')?.tours === 1, '« Précédent » ne rend pas de round aux statuts.');
    await suivant();
    await suivant();
    await suivant();   // round 3
    statuts = (await mobDe()).statuts;
    verifier(!statuts.some(s => s.id === 'poison') && statuts.some(s => s.id === 'brulure'), `Durée écoulée : le statut est retiré (${JSON.stringify(statuts)}).`);
    console.log('PASS: statuts à durée — validés, décomptés à chaque nouveau round, retirés à 0');

    // --- Journal : contenu, réservé au MJ ----------------------------------------------------
    verifier((await appel('GET', '/api/journal')).statut === 403, 'Journal : réservé au MJ.');
    await appel('PUT', `/api/mobs/${troll.id}`, { hp: { current: 5 } }, { mj: true });
    await appel('PUT', `/api/mobs/${troll.id}`, { hp: { current: 0 } }, { mj: true });
    await appel('POST', '/api/session/player', { id: joueur.id, nouvellesDonnees: { hp: { current: 3 } } });
    let lignes = await journal();
    const textes = lignes.map(l => l.texte);
    const contient = morceau => textes.some(t => t.includes(morceau));
    verifier(contient('⚔️ Combat commencé (2 combattants)'), 'Journal : début du combat.');
    verifier(contient('Troll : Poison (2 rounds)') && contient('Troll : Brûlure') && contient('Troll : Poison terminé'),
      `Journal : statuts appliqués et expirés (${textes.join(' | ')}).`);
    const pvTroll = lignes.find(l => l.texte === 'Troll : PV 5 → 0 (−5)');
    verifier(lignes.some(l => l.texte === 'Troll : PV 20 → 5 (−15)' && l.source === 'mj') && pvTroll && contient('💀 Troll meurt'),
      'Journal : dégâts d\'une créature (origine MJ) et sa mort.');
    const pvJoueur = lignes.find(l => l.cible?.id === joueur.id && l.ressource === 'hp');
    verifier(pvJoueur && pvJoueur.source === 'joueur' && pvJoueur.apres === 3, 'Journal : PV changés par le joueur lui-même (origine joueur).');
    const pvAvantRepos = pvJoueur.apres;
    await appel('POST', '/api/session/repos/long', { joueurs: [joueur.id] }, { mj: true });
    lignes = await journal();
    verifier(lignes.some(l => l.cible?.id === joueur.id && l.source === 'repos' && l.avant === pvAvantRepos), 'Journal : repos (origine repos).');
    console.log('PASS: journal — PV, mana, morts, statuts, combats, origine (MJ, joueur, repos), réservé au MJ');

    // --- Journal : annulation ---------------------------------------------------------------
    verifier((await appel('POST', `/api/journal/${pvTroll.id}/annuler`, {})).statut === 403, 'Annuler : réservé au MJ.');
    verifier((await appel('POST', '/api/journal/inconnu/annuler', {}, { mj: true })).statut === 404, 'Annuler : événement inconnu, 404.');
    const ligneStatut = lignes.find(l => l.type === 'statut');
    verifier((await appel('POST', `/api/journal/${ligneStatut.id}/annuler`, {}, { mj: true })).statut === 400, 'Annuler : seuls PV et mana s\'annulent.');
    let r = await appel('POST', `/api/journal/${pvTroll.id}/annuler`, {}, { mj: true });
    const trollApres = await mobDe();
    verifier(r.statut === 200 && trollApres.hp.current === 5 && trollApres.statut === 'vivant',
      `Annuler : la créature retrouve 5 PV et revit (${r.statut} ${JSON.stringify(trollApres.hp)} ${trollApres.statut}).`);
    lignes = await journal();
    verifier(lignes.find(l => l.id === pvTroll.id)?.annulee === true && lignes.some(l => l.texte === 'Troll : PV 0 → 5 (+5)' && l.source === 'annulation'),
      'Annuler : la ligne est marquée annulée, l\'annulation est journalisée.');
    verifier((await appel('POST', `/api/journal/${pvTroll.id}/annuler`, {}, { mj: true })).statut === 400, 'Annuler deux fois : refusé.');
    r = await appel('POST', `/api/journal/${pvJoueur.id}/annuler`, {}, { mj: true });
    const etatJoueur = JSON.parse(fs.readFileSync(bacDonnees.chemin('session.json'), 'utf8')).players[joueur.id];
    verifier(r.statut === 200 && etatJoueur.hp.current === pvJoueur.avant, `Annuler : le personnage retrouve ses PV (${etatJoueur.hp.current}).`);
    await appel('POST', '/api/initiative/terminer', {}, { mj: true });
    verifier((await journal()).some(l => l.texte === '🏁 Combat terminé'), 'Journal : fin du combat.');
    verifier(Array.isArray(JSON.parse(fs.readFileSync(bacDonnees.chemin('session.json'), 'utf8')).journal), 'Journal enregistré dans la partie.');
    console.log('PASS: journal — annulation d\'un changement de PV (créature et personnage), réservée au MJ');
  } catch (erreur) {
    if (erreurs) console.error(erreurs);
    throw erreur;
  } finally {
    serveur.kill();
  }
}

main().catch(erreur => { console.error(erreur); process.exit(1); });
