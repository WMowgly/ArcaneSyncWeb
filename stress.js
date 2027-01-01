// stress.js
// ---------------------------------------------------------------------------
// V2.8 — Stress du groupe : un niveau de 0 à 5, réglé par le MJ.
//
//   - chaque niveau retire des POINTS au seuil de tous les jets de
//     caractéristique des joueurs (-5, -10, -15, -20, -20) ;
//   - à partir de « Pression » (3), les PV max baissent de 3 et la mana max
//     de 5, tant que le groupe y reste.
//
// Les maximums du personnage ne sont jamais réécrits : la baisse est calculée
// à la lecture, et disparaît donc toute seule quand le stress retombe.
//
// Module PUR : aucune lecture ni écriture de fichier.
// ---------------------------------------------------------------------------
const NIVEAUX = Object.freeze([
  { nom: 'Serein', malus: 0, effet: 'Aucun malus.' },
  { nom: 'Fatigue', malus: 5, effet: '−5 à tous les jets.' },
  { nom: 'Épuisement', malus: 10, effet: '−10 à tous les jets, risque de perte d\'initiative.' },
  { nom: 'Pression', malus: 15, effet: '−15 à tous les jets, risque de perte d\'initiative ; −3 PV max et −5 mana max.' },
  { nom: 'Panique', malus: 20, effet: '−20 à tous les jets, risque de perte d\'initiative, jet de stress occasionnel ; −3 PV max et −5 mana max.' },
  { nom: 'Fracture', malus: 20, effet: '−20 à tous les jets, risque de perte d\'initiative ; un joueur peut être empêché de parler ou d\'attaquer ; −3 PV max et −5 mana max.' }
]);
const PRESSION = 3;
const REDUCTIONS = Object.freeze({ hp: 3, mana: 5 });

function normaliserNiveau(niveau) {
  const n = Number(niveau);
  return Number.isInteger(n) && n >= 0 && n < NIVEAUX.length ? n : 0;
}

/** Tout ce que les pages affichent : niveau, nom, malus, effet, baisses de maximums. */
function decrire(niveau) {
  const n = normaliserNiveau(niveau);
  return { niveau: n, ...NIVEAUX[n], reductions: n >= PRESSION ? { ...REDUCTIONS } : { hp: 0, mana: 0 } };
}

/** Maximum en jeu : au moins 1 PV pour un personnage qui en a. */
function maximumEnJeu(ressource, max, niveau) {
  const base = Math.max(0, Number(max) || 0);
  const baisse = decrire(niveau).reductions[ressource] || 0;
  return Math.max(ressource === 'hp' ? Math.min(1, base) : 0, base - baisse);
}

/** Valeur actuelle ramenée au maximum en jeu ; le maximum lui-même est inchangé. */
function plafonner(cle, ressource, niveau) {
  if (!ressource || ressource.max === undefined || ressource.current === undefined) return ressource;
  return { ...ressource, current: Math.min(ressource.current, maximumEnJeu(cle, ressource.max, niveau)) };
}

module.exports = { NIVEAUX, PRESSION, normaliserNiveau, decrire, maximumEnJeu, plafonner };
