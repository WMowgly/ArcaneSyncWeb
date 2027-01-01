// serveur/routes-jets.js
// ---------------------------------------------------------------------------
// V2.8 — Jets de dés (caractéristiques, attaques, sorts, dégâts, agonie),
// jetons d'avantage / de désavantage et stress du groupe.
//
// Les jets sont visibles de toute la table. Un jet caché (MJ) n'est transmis
// qu'au MJ, et les autres pages ne sont même pas prévenues qu'il a eu lieu.
// Les dégâts ne sont jamais retirés d'office : le MJ les applique.
// ---------------------------------------------------------------------------
const express = require('express');
const des = require('../des');
const { lireReference, sortsMetamorphose } = require('../sorts');
const { getJoueurById } = require('../joueur');
const { normaliserMob } = require('../mob');
const session = require('../session');
const { roleDepuisRequete, playerIdDepuisRequete, refuserSiPasMj, sansDonneesPrivees } = require('./acces');
const { emitMapState } = require('./diffusion-carte');
const { appliquerVariations } = require('../etat-personnage');

const app = express.Router();
let io = null;

const TYPES = ['caracteristique', 'attaque', 'sort', 'degats', 'agonie'];
const MAX_MANA = 999;

const texte = (valeur, taille) => (typeof valeur === 'string' ? valeur.replace(/\s+/g, ' ').trim().slice(0, taille) : '');
const memeNom = (a, b) => texte(a, 200).toLowerCase() === texte(b, 200).toLowerCase();
const entierEntre = (valeur, min, max) => Number.isInteger(valeur) && valeur >= min && valeur <= max;

/** Erreur à renvoyer telle quelle au client. */
class Refus extends Error {
  constructor(statut, message) { super(message); this.statut = statut; }
}

function prevenirJets(cache) {
  (cache ? io.to('private-mj') : io).emit('jetsUpdated');
}

/** Mêmes avis qu'un changement de PV ou de mana fait depuis une page. */
function prevenirPersonnage(id, source) {
  const etat = sansDonneesPrivees(session.getSessionPlayerById(id));
  io.emit('sessionPlayerUpdate', { type: 'update', player: etat?.nom, playerId: id, session: etat, source });
  io.emit('sessionUpdated', { type: 'playerUpdate', playerId: id });
  io.emit('gmPlayerUpdated', { type: 'fullPlayerUpdate', playerId: id, session: etat });
}

/** Qui lance : un personnage, une créature (MJ) ou le MJ lui-même. */
function lireAuteur(req, mj) {
  const playerId = playerIdDepuisRequete(req);
  if (playerId) {
    const joueur = getJoueurById(playerId);
    if (!joueur) throw new Refus(404, 'Personnage introuvable.');
    const etat = session.ensureSessionPlayer(joueur);
    return { auteur: { kind: 'player', id: playerId, nom: etat.nom || joueur.nom || 'Personnage' }, etat };
  }
  if (!mj) throw new Refus(400, 'Personnage manquant.');
  const mobId = req.body.mobId;
  if (mobId) {
    const mob = session.getSessionMobById(mobId);
    if (!mob) throw new Refus(404, 'Créature introuvable dans la partie active.');
    return { auteur: { kind: 'mob', id: mob.id, nom: mob.nom }, etat: mob };
  }
  return { auteur: { kind: 'mj', id: 'mj', nom: texte(req.body.nom, 60) || 'MJ' }, etat: null };
}

/** Un jet caché est réservé au MJ ; celui d'une créature cachée l'est toujours. */
function estCache(req, mj, auteur) {
  if (!mj) return false;
  if (req.body.cache === true) return true;
  return auteur.kind === 'mob'
    && session.getSceneState('mj').tokens[`mob:${auteur.id}`]?.visibleToPlayers === false;
}

/** Sort du personnage, complété par les Données de jeu (niveau, dégâts). */
function trouverSort(etat, demande) {
  const mineur = demande?.genre === 'mineur';
  const liste = (mineur ? etat?.sorts_mineurs : etat?.spells) || [];
  const entree = (demande?.refId && liste.find(s => s?.refId === demande.refId))
    || liste.find(s => s && texte(s.nom, 200) && memeNom(s.nom, demande?.nom));
  if (!entree) throw new Refus(404, 'Ce sort n\'est pas sur la fiche du personnage.');
  let sorts = [];
  try { const ref = lireReference(); sorts = [...ref.sorts, ...sortsMetamorphose(ref)]; } catch (_) { /* Données de jeu illisibles : la fiche suffit */ }
  const reference = (entree.refId && sorts.find(s => s.id === entree.refId)) || sorts.find(s => memeNom(s.nom, entree.nom)) || null;
  return {
    nom: (entree.refId && reference?.nom) || entree.nom,
    cout: mineur ? 0 : des.coutSort(reference ? reference.niveau : entree.niveau, reference?.cout_mana),
    formule: entree.degats || reference?.degats || ''
  };
}

/** Jet de caractéristique, d'attaque ou de sort : un d100 sous un seuil. */
function jetSousSeuil(req, { auteur, etat, mj, cache }) {
  const corps = req.body;
  const joueur = auteur.kind === 'player';
  const stat = Object.hasOwn(des.STATS, corps.stat) ? corps.stat : null;
  if (!stat && (joueur || corps.seuil === undefined)) throw new Refus(400, 'Caractéristique inconnue.');
  const valeur = stat && etat ? Math.round(Number(etat.stats?.[stat]) || 0) : corps.seuil;
  if (!entierEntre(valeur, 0, 200)) throw new Refus(400, 'Seuil : un nombre entier entre 0 et 200.');
  const modificateur = corps.modificateur ?? 0;
  if (!entierEntre(modificateur, -100, 100)) throw new Refus(400, 'Modificateur : un nombre entier entre -100 et 100.');
  const situation = corps.situation ?? 'normale';
  if (!des.SITUATIONS.includes(situation)) throw new Refus(400, 'Situation inconnue.');

  // Un jet caché n'utilise ni ne donne aucun jeton : le joueur, qui voit les
  // siens, devinerait qu'il a eu lieu.
  const jeton = joueur && !cache ? session.getJeton(auteur.id) : null;
  const utilise = Boolean(jeton) && corps.utiliserAvantage === true;
  if (utilise && !jeton.avantage) throw new Refus(409, 'Ce personnage n\'a pas d\'avantage à utiliser.');
  const impose = Boolean(jeton?.impose);
  const mode = des.modeDuJet(situation === 'avantage' || utilise, situation === 'desavantage' || impose);

  // Le stress est celui du groupe : il ne pèse pas sur les créatures.
  const stress = joueur ? session.getStress().malus : 0;
  const seuil = des.calculerSeuil(valeur, modificateur, stress);
  const lance = des.tirerD100(mode, corps.valeurs);
  if (lance.erreur) throw new Refus(400, lance.erreur);
  const resultat = des.garder(lance.tirages, mode);
  const issue = des.issueDuJet(resultat, seuil);

  // Jetons : ceux utilisés sont dépensés, puis un critique en donne un.
  let nouveauJeton = null;
  if (jeton) {
    nouveauJeton = { ...jeton };
    if (utilise) nouveauJeton.avantage = false;
    if (impose) { nouveauJeton.desavantage = false; nouveauJeton.impose = false; }
    if (issue === 'reussite-critique') nouveauJeton.avantage = true;
    if (issue === 'echec-critique') nouveauJeton.desavantage = true;
  }
  return {
    jet: {
      ...(stat ? { stat } : {}), valeur, modificateur, stress, seuil, mode,
      tirages: lance.tirages, resultat, issue, saisi: lance.saisi
    },
    jeton: nouveauJeton
  };
}

function jetSort(req, contexte) {
  const { auteur, etat } = contexte;
  if (auteur.kind !== 'player') throw new Refus(400, 'Seul un personnage peut lancer un sort de sa fiche.');
  const sort = trouverSort(etat, req.body.sort);
  const cout = req.body.cout ?? sort.cout;
  if (!entierEntre(cout, 0, MAX_MANA)) throw new Refus(400, `Coût en mana : un nombre entier entre 0 et ${MAX_MANA}.`);
  const mana = Number(etat.mana?.current) || 0;
  if (mana < cout) throw new Refus(409, `Mana insuffisant : ${sort.nom} coûte ${cout}, il reste ${mana}.`);

  // Certains sorts touchent sans jet : ils réussissent et coûtent tout.
  const resultat = req.body.sansJet === true
    ? { jet: { issue: 'reussite', sansJet: true }, jeton: null }
    : jetSousSeuil(req, contexte);
  const depense = des.manaDepense(cout, des.estReussite(resultat.jet.issue));
  if (depense && !session.sauvegarderEtatSession(auteur.id, { mana: { current: mana - depense } }, contexte.mj ? 'mj' : 'joueur')) {
    throw new Refus(500, 'Impossible d\'enregistrer la dépense de mana.');
  }
  return {
    jet: { ...resultat.jet, libelle: sort.nom, formule: sort.formule, mana: { cout, depense } },
    jeton: resultat.jeton,
    personnage: depense > 0
  };
}

function jetDegats(req) {
  const { formule, maximum, total } = req.body;
  if (total !== undefined) {
    if (!entierEntre(total, 0, 9999)) throw new Refus(400, 'Total saisi : un nombre entier entre 0 et 9999.');
    return { jet: { formule: texte(formule, 80), des: [], total, saisi: true } };
  }
  const lance = des.lancerFormule(formule, { maximum: maximum === true });
  if (!lance) throw new Refus(400, 'Formule de dés non reconnue. Exemple : 2d6 + 3.');
  return { jet: { ...lance, ...(maximum === true ? { maximum: true } : {}), saisi: false } };
}

function jetAgonie(req, { auteur, etat, mj }) {
  if (auteur.kind !== 'player') throw new Refus(400, 'Le dé d\'agonie est réservé aux personnages.');
  if ((Number(etat.hp?.current) || 0) > 0) throw new Refus(409, 'Ce personnage n\'est pas en agonie.');
  const deja = des.etatSurvie(etat.survie);
  if (deja !== 'agonie') throw new Refus(409, deja === 'mort' ? 'Ce personnage est mort.' : 'Ce personnage est déjà stabilisé.');
  const lance = des.tirerD100('normale', req.body.valeurs);
  if (lance.erreur) throw new Refus(400, lance.erreur);
  const resultat = lance.tirages[0];
  const agonie = des.appliquerAgonie(resultat, etat.survie);
  if (!session.sauvegarderEtatSession(auteur.id, { survie: agonie.survie }, mj ? 'mj' : 'joueur')) {
    throw new Refus(500, 'Impossible d\'enregistrer le jet de survie.');
  }
  return {
    jet: { libelle: 'Dé d\'agonie', seuil: 50, mode: 'normale', tirages: lance.tirages, resultat, issue: agonie.issue, etat: agonie.etat, saisi: lance.saisi },
    personnage: true
  };
}

// ------------------------------------------------------------------
// Jets
// ------------------------------------------------------------------
app.get('/api/jets', (req, res) => {
  const mj = roleDepuisRequete(req) === 'mj';
  const jets = session.getJets();
  res.json({
    jets: mj ? jets : jets.map(des.jetPourJoueurs).filter(Boolean),
    jetons: session.getJetons()
  });
});

app.post('/api/jets', (req, res) => {
  try {
    const corps = req.body || {};
    if (!TYPES.includes(corps.type)) throw new Refus(400, 'Type de jet inconnu.');
    const mj = roleDepuisRequete(req) === 'mj';
    const { auteur, etat } = lireAuteur(req, mj);
    const cache = estCache(req, mj, auteur);
    const contexte = { auteur, etat, mj, cache };

    const calcul = corps.type === 'sort' ? jetSort(req, contexte)
      : corps.type === 'degats' ? jetDegats(req)
      : corps.type === 'agonie' ? jetAgonie(req, contexte)
      : jetSousSeuil(req, contexte);
    const jet = session.enregistrerJet({
      type: corps.type, auteur, libelle: texte(corps.libelle, 80),
      ...(corps.type === 'attaque' ? { formule: texte(corps.formule, 80) } : {}),
      ...calcul.jet,
      ...(cache ? { cache: true } : {})
    }, calcul.jeton);
    if (!jet) throw new Refus(500, 'Impossible d\'enregistrer le jet.');

    prevenirJets(cache);
    if (calcul.personnage) {
      prevenirPersonnage(auteur.id, mj ? 'mj' : 'joueur');
      emitMapState();
    }
    res.status(201).json({ jet: mj ? jet : des.jetPourJoueurs(jet), jetons: session.getJetons() });
  } catch (erreur) {
    if (!(erreur instanceof Refus)) console.error('Erreur pendant un jet de dés :', erreur);
    res.status(erreur.statut || 500).json({ message: erreur instanceof Refus ? erreur.message : 'Impossible de lancer les dés.' });
  }
});

/** Le MJ vide la liste des jets. */
app.delete('/api/jets', (req, res) => {
  if (refuserSiPasMj(req, res)) return;
  if (!session.viderJets()) return res.status(500).json({ message: 'Impossible de vider la liste des jets.' });
  prevenirJets(false);
  res.json({ message: 'Liste des jets vidée.' });
});

/**
 * Le MJ applique un jet de dégâts (ou de soins) à une cible. Le montant est
 * le sien : il a pu tenir compte de l'armure, d'une résistance...
 */
app.post('/api/jets/:id/appliquer', (req, res) => {
  if (refuserSiPasMj(req, res)) return;
  const jet = session.getJets().find(j => j.id === req.params.id);
  if (!jet || jet.type !== 'degats') return res.status(404).json({ message: 'Jet de dégâts introuvable.' });
  const { kind, cibleId, montant, sens } = req.body || {};
  if (!entierEntre(montant, 0, 9999)) return res.status(400).json({ message: 'Montant : un nombre entier entre 0 et 9999.' });
  if (!['degats', 'soin'].includes(sens)) return res.status(400).json({ message: 'Dégâts ou soin : choix manquant.' });
  const cible = kind === 'mob' ? session.getSessionMobById(cibleId) : kind === 'player' ? session.getSessionPlayerById(cibleId) : null;
  if (!cible) return res.status(404).json({ message: 'Cible introuvable dans la partie.' });

  const variation = { hp: { variation: sens === 'soin' ? montant : -montant } };   // la vie bonus part en premier
  const mobTouche = kind === 'mob' ? appliquerVariations(cible, variation) : null;
  const fait = kind === 'mob'
    ? session.sauvegarderMobSession(normaliserMob({ ...cible, ...mobTouche, hp: { ...cible.hp, ...mobTouche.hp } }, { id: cible.id }))
    : session.sauvegarderEtatSession(cibleId, variation, 'mj');
  if (!fait) return res.status(500).json({ message: 'Impossible de modifier les PV.' });
  session.noterApplicationJet(jet.id, { nom: cible.nom, montant, sens });

  if (kind === 'mob') io.emit('mobUpdated', { type: 'updated', mobId: cibleId });
  else prevenirPersonnage(cibleId, 'mj');
  io.emit('sceneUpdated');
  io.to('private-mj').emit('jetsUpdated');
  emitMapState();
  res.json({ message: `${cible.nom} : ${sens === 'soin' ? '+' : '−'}${montant} PV.` });
});

/** Jetons d'un joueur : le MJ donne, retire, ou impose le désavantage au prochain jet. */
app.put('/api/jetons/:playerId', (req, res) => {
  if (refuserSiPasMj(req, res)) return;
  const partiel = {};
  for (const cle of ['avantage', 'desavantage', 'impose']) {
    if (req.body?.[cle] === undefined) continue;
    if (typeof req.body[cle] !== 'boolean') return res.status(400).json({ message: `Jeton « ${cle} » invalide.` });
    partiel[cle] = req.body[cle];
  }
  const resultat = session.setJeton(req.params.playerId, partiel);
  if (!resultat.success) return res.status(resultat.introuvable ? 404 : 500).json({ message: resultat.message });
  prevenirJets(false);
  res.json({ jeton: resultat.jeton });
});

// ------------------------------------------------------------------
// V2.8 — Sort lancé avec de vrais dés : le joueur dit seulement s'il a réussi.
// Aucun jet n'est enregistré ; l'application retire le mana (la moitié si le
// sort est raté).
// ------------------------------------------------------------------
app.post('/api/sorts/lancer', (req, res) => {
  try {
    const mj = roleDepuisRequete(req) === 'mj';
    const { auteur, etat } = lireAuteur(req, mj);
    if (auteur.kind !== 'player') throw new Refus(400, 'Personnage manquant.');
    if (typeof req.body.reussi !== 'boolean') throw new Refus(400, 'Sort réussi ou raté : choix manquant.');
    const sort = trouverSort(etat, req.body.sort);
    const mana = Number(etat.mana?.current) || 0;
    if (mana < sort.cout) throw new Refus(409, `Il manque ${sort.cout - mana} points de mana pour ${sort.nom}.`);
    const depense = des.manaDepense(sort.cout, req.body.reussi);
    if (depense && !session.sauvegarderEtatSession(auteur.id, { mana: { current: mana - depense } }, mj ? 'mj' : 'joueur')) {
      throw new Refus(500, 'Impossible d\'enregistrer la dépense de mana.');
    }
    session.noterJournal({ type: 'sort', texte: `${auteur.nom} ${req.body.reussi ? 'réussit' : 'rate'} ${sort.nom}` });
    prevenirPersonnage(auteur.id, 'joueur');
    res.json({ nom: sort.nom, depense, mana: mana - depense });
  } catch (erreur) {
    if (!(erreur instanceof Refus)) console.error('Erreur sort :', erreur);
    res.status(erreur.statut || 500).json({ message: erreur instanceof Refus ? erreur.message : 'Impossible de lancer ce sort.' });
  }
});

// ------------------------------------------------------------------
// Stress du groupe : lu par tous, réglé par le MJ.
// ------------------------------------------------------------------
app.get('/api/stress', (req, res) => {
  res.json(session.getStress());
});

app.put('/api/stress', (req, res) => {
  if (refuserSiPasMj(req, res)) return;
  const resultat = session.setStress(req.body?.niveau);
  if (!resultat.success) return res.status(400).json({ message: resultat.message });
  io.emit('stressUpdated', resultat.stress);
  resultat.modifies.forEach(id => prevenirPersonnage(id, 'stress'));
  if (resultat.modifies.length) emitMapState();
  res.json(resultat.stress);
});

module.exports = instanceIo => {
  io = instanceIo;
  return app;
};
