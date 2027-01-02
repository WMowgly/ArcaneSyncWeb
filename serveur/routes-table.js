// serveur/routes-table.js
// ---------------------------------------------------------------------------
// V2.8 — Ce que la table regarde : la télé (joueurs, campement, rideau), le
// campement, l'usure des armures, les créatures en réserve et la fin du
// combat. Rien ici ne dépend de l'ordre d'initiative, qui reste facultatif.
// ---------------------------------------------------------------------------
const express = require('express');
const session = require('../session');
const armures = require('../website/armures');
const { getJoueurs, getJoueurById, sauvegardeData } = require('../joueur');
const { refuserSiPasMj, sansDonneesPrivees } = require('./acces');
const { emitMapState } = require('./diffusion-carte');

const app = express.Router();
let io = null;
const JOUEURS_TELE = 4;

/** Ce que la télé montre d'un personnage : rien de sa fiche privée. */
function pourTele(joueur) {
  const etat = session.avecMaximumsEnJeu(session.getSessionPlayerById(joueur.id) || session.ensureSessionPlayer(joueur));
  const { id, nom, classe, niveau, hp, mana, armure, bonus_vie, intox, stats } = etat;
  return { id, nom, classe, niveau, hp, mana, armure, bonus_vie, intox, stats };
}

/**
 * Télé : tout en une lecture. Rien sur les adversaires ; la note du MJ attend
 * la fin du combat.
 */
app.get('/api/tele', (req, res) => {
  const absents = session.getAbsents();
  const presents = getJoueurs().filter(joueur => !absents.includes(joueur.id));
  const combat = Object.values(session.getSessionMobs()).some(mob => mob.statut !== 'mort' && !mob.cache && !mob.pnj);
  const notes = [...session.getPublicNotes()].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  res.json({
    ...session.getTele(),
    joueurs: presents.slice(0, JOUEURS_TELE).map(pourTele),
    stress: session.getStress(),
    campement: session.decrireCampement(),
    base: session.decrireBase(),
    note: notes.length && !combat ? { titre: notes[0].title, texte: notes[0].content } : null
  });
});

app.put('/api/tele', (req, res) => {
  if (refuserSiPasMj(req, res)) return;
  const partiel = {};
  ['vue', 'zone', 'theme', 'message'].forEach(cle => { if (req.body?.[cle] !== undefined) partiel[cle] = req.body[cle]; });
  const resultat = session.setTele(partiel);
  if (!resultat.success) return res.status(resultat.invalide ? 400 : 500).json({ message: resultat.message });
  io.emit('teleUpdated', session.getTele());
  res.json(session.getTele());
});

/** Un niveau gagné : la télé s'en approche puis revient d'elle-même à la vue d'ensemble. */
function rendreLaVueDEnsemble(avant, apres) {
  if (session.getTele().zone && Object.keys(apres).some(id => apres[id] > avant[id]) && session.setTele({ zone: null }).success) io.emit('teleUpdated');
}

// ------------------------------------------------------------------
// Campement : lu par tous, tenu par le MJ.
// ------------------------------------------------------------------
app.get('/api/campement', (req, res) => res.json(session.decrireCampement()));

app.put('/api/campement', (req, res) => {
  if (refuserSiPasMj(req, res)) return;
  const partiel = {};
  ['confiance', 'choix', 'postes', 'classes', 'reposCourts'].forEach(cle => {
    if (req.body?.[cle] !== undefined) partiel[cle] = req.body[cle];
  });
  const avant = session.getCampement().postes;
  const resultat = session.setCampement(partiel);
  if (!resultat.success) return res.status(500).json({ message: resultat.message });
  io.emit('campementUpdated');
  rendreLaVueDEnsemble(avant, session.getCampement().postes);
  res.json(session.decrireCampement());
});

// ------------------------------------------------------------------
// Base principale : même principe, une pièce à la fois.
// ------------------------------------------------------------------
app.get('/api/base', (req, res) => res.json(session.decrireBase()));

app.put('/api/base', (req, res) => {
  if (refuserSiPasMj(req, res)) return;
  const avant = session.getBase().pieces;
  const resultat = session.setBase({ pieces: req.body?.pieces });
  if (!resultat.success) return res.status(500).json({ message: resultat.message });
  io.emit('baseUpdated');
  rendreLaVueDEnsemble(avant, session.getBase().pieces);
  res.json(session.decrireBase());
});

// ------------------------------------------------------------------
// Personnages présents à la séance (télé et liste de combat).
// ------------------------------------------------------------------
app.get('/api/presents', (req, res) => {
  const absents = session.getAbsents();
  res.json({ presents: getJoueurs().map(j => j.id).filter(id => !absents.includes(id)), maximum: JOUEURS_TELE });
});

app.put('/api/presents/:id', (req, res) => {
  if (refuserSiPasMj(req, res)) return;
  if (!getJoueurById(req.params.id)) return res.status(404).json({ message: 'Personnage introuvable.' });
  if (typeof req.body?.present !== 'boolean') return res.status(400).json({ message: 'Présence : vrai ou faux.' });
  const resultat = session.setPresence(req.params.id, req.body.present);
  if (!resultat.success) return res.status(500).json({ message: resultat.message });
  io.emit('presentsUpdated');
  res.json({ present: req.body.present });
});

// ------------------------------------------------------------------
// Armure d'un personnage : coup reçu, stade suivant, stade précédent, ou
// { points } : durabilité totale qui reste (armures.js).
// ------------------------------------------------------------------
app.post('/api/session/player/:id/armure', (req, res) => {
  if (refuserSiPasMj(req, res)) return;
  const joueur = getJoueurById(req.params.id);
  if (!joueur) return res.status(404).json({ message: 'Personnage introuvable.' });
  const etat = session.ensureSessionPlayer(joueur);
  const durabilite = armures.appliquer(etat.armure, req.body?.points !== undefined ? { points: req.body.points } : req.body?.action);
  if (!durabilite) return res.status(409).json({ message: 'Cette armure ne peut pas changer de stade ainsi.' });

  // Durabilité jamais remplie sur la fiche : celle du livre pour ce poids d'armure.
  if (!(Number(etat.armure?.durabilite?.max) > 0)) {
    if (!sauvegardeData({ id: joueur.id }, { armure: { durabilite: { max: durabilite.max, current: durabilite.max } } })
      || !session.synchroniserSessionDepuisPersonnage(getJoueurById(joueur.id))) {
      return res.status(500).json({ message: 'Impossible d\'enregistrer l\'armure.' });
    }
  }
  if (!session.sauvegarderEtatSession(joueur.id, { armure: { durabilite: { current: durabilite.current } } }, 'mj')) {
    return res.status(500).json({ message: 'Impossible d\'enregistrer l\'armure.' });
  }
  const apres = session.getSessionPlayerById(joueur.id);
  const avantStade = armures.etat(etat.armure).stade;
  const stade = armures.etat(apres.armure);
  if (stade.stade !== avantStade) session.noterJournal({ type: 'armure', texte: `Armure de ${apres.nom} : ${stade.nom.toLowerCase()}` });

  const publique = sansDonneesPrivees(apres);
  io.emit('sessionPlayerUpdate', { type: 'update', player: apres.nom, playerId: joueur.id, session: publique, source: 'mj' });
  io.emit('sessionUpdated', { type: 'playerUpdate', playerId: joueur.id });
  io.emit('gmPlayerUpdated', { type: 'fullPlayerUpdate', playerId: joueur.id, session: publique });
  emitMapState();
  res.json({ armure: apres.armure, etat: stade });
});

// ------------------------------------------------------------------
// Créatures : en réserve (hors du combat) ou dans le combat.
// ------------------------------------------------------------------
app.put('/api/mobs/:id/reserve', (req, res) => {
  if (refuserSiPasMj(req, res)) return;
  const mob = session.getSessionMobById(req.params.id);
  if (!mob) return res.status(404).json({ message: 'Créature introuvable dans la partie.' });
  if (typeof req.body?.reserve !== 'boolean') return res.status(400).json({ message: 'Réserve : vrai ou faux.' });
  if (!session.sauvegarderMobSession({ ...mob, cache: req.body.reserve })) {
    return res.status(500).json({ message: 'Impossible d\'enregistrer la créature.' });
  }
  io.emit('mobUpdated', { type: 'updated', mobId: mob.id });
  io.emit('initiativeUpdated');
  res.json({ reserve: req.body.reserve });
});

app.post('/api/combat/terminer', (req, res) => {
  if (refuserSiPasMj(req, res)) return;
  const resultat = session.terminerCombat();
  if (!resultat.success) return res.status(500).json({ message: resultat.message });
  io.emit('mobUpdated', { type: 'combat' });
  io.emit('initiativeUpdated');
  io.emit('sceneUpdated');
  emitMapState();
  res.json({ mortes: resultat.mortes, reserve: resultat.reserve });
});

module.exports = instanceIo => {
  io = instanceIo;
  return app;
};
