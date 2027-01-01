// des.js
// ---------------------------------------------------------------------------
// V2.8 — Jets de dés : tirages, formules de dégâts et issue d'un jet.
//
// RÈGLES (livre de règles, précisées pour le site)
// ------------------------------------------------
//   - jet de caractéristique : 1d100, réussi si le résultat est INFÉRIEUR OU
//     ÉGAL à la caractéristique, après modificateur et malus de stress ;
//   - 1 à 5 : réussite critique ; 96 à 100 : échec critique, quel que soit
//     le seuil ;
//   - avantage : deux tirages, le meilleur (le plus bas) est gardé ;
//     désavantage : deux tirages, le pire ; les deux ensemble s'annulent ;
//   - dé d'agonie : jet neutre (ni modificateur ni stress), 1 à 50 réussite,
//     51 à 100 échec ; un critique compte double. Trois réussites :
//     stabilisé ; trois échecs : mort.
//
// Les dés sont lancés par le serveur, ou saisis par le joueur qui lance de
// vrais dés.
//
// Module PUR : aucune lecture ni écriture de fichier. `alea(faces)` est
// remplaçable pour les tests.
// ---------------------------------------------------------------------------
const crypto = require('crypto');

const STATS = Object.freeze({
  force: 'Force', dexterite: 'Dextérité', magie: 'Magie', constitution: 'Constitution',
  charisme: 'Charisme', perception: 'Perception', chance: 'Chance', intelligence: 'Intelligence'
});
const SITUATIONS = ['normale', 'avantage', 'desavantage'];
const MAX_DES = 50;
const MAX_FACES = 1000;
const MAX_BONUS = 9999;

const aleaSysteme = faces => crypto.randomInt(1, faces + 1);
const estD100 = n => Number.isInteger(n) && n >= 1 && n <= 100;

/**
 * Formule de dégâts -> [{ signe, nombre, faces }] (faces null : valeur fixe).
 * Le texte autour est ignoré (« 1d8 + 2 tranchants », « 4 PV »). null si le
 * texte ne contient aucune formule utilisable.
 */
function lireFormule(texte) {
  const source = String(texte ?? '').slice(0, 200);
  const terme = '(?:\\d*\\s*d\\s*\\d+|\\d+)';
  const trouve = source.match(new RegExp(`[+-]?\\s*\\d*\\s*d\\s*\\d+(?:\\s*[+-]\\s*${terme})*`, 'i'))
    || source.match(new RegExp(`^\\s*[+-]?\\s*${terme}(?:\\s*[+-]\\s*${terme})*`, 'i'));
  if (!trouve) return null;

  const termes = [];
  for (const [, signe, corps] of trouve[0].replace(/\s+/g, '').matchAll(/([+-]?)(\d*d\d+|\d+)/gi)) {
    const moins = signe === '-' ? -1 : 1;
    const de = corps.match(/^(\d*)d(\d+)$/i);
    if (de) termes.push({ signe: moins, nombre: de[1] === '' ? 1 : Number(de[1]), faces: Number(de[2]) });
    else termes.push({ signe: moins, nombre: Number(corps), faces: null });
  }
  const des = termes.filter(t => t.faces !== null);
  if (des.some(t => t.nombre < 1 || t.faces < 2 || t.faces > MAX_FACES)) return null;
  if (des.reduce((total, t) => total + t.nombre, 0) > MAX_DES) return null;
  if (termes.some(t => t.faces === null && t.nombre > MAX_BONUS)) return null;
  return termes;
}

/** Écriture normalisée : « 2d20 + 10 ». */
function ecrireFormule(termes) {
  return termes.map((t, i) => {
    const signe = t.signe < 0 ? (i ? ' - ' : '-') : (i ? ' + ' : '');
    return `${signe}${t.nombre}${t.faces === null ? '' : `d${t.faces}`}`;
  }).join('');
}

/**
 * Lance une formule. `maximum` : tous les dés à leur valeur la plus haute
 * (réussite critique d'une attaque). Le total n'est jamais négatif.
 * Résultat : { formule, des: [{ faces, valeurs }], total } ou null.
 */
function lancerFormule(texte, { maximum = false, alea = aleaSysteme } = {}) {
  const termes = lireFormule(texte);
  if (!termes) return null;
  const des = [];
  let total = 0;
  for (const { signe, nombre, faces } of termes) {
    if (faces === null) { total += signe * nombre; continue; }
    const valeurs = Array.from({ length: nombre }, () => (maximum ? (signe < 0 ? 1 : faces) : alea(faces)));
    des.push({ faces, valeurs });
    total += signe * valeurs.reduce((somme, v) => somme + v, 0);
  }
  return { formule: ecrireFormule(termes), des, total: Math.max(0, total) };
}

/** 'normale', 'avantage' ou 'desavantage' une fois les deux mis en balance. */
function modeDuJet(avantage, desavantage) {
  if (Boolean(avantage) === Boolean(desavantage)) return 'normale';
  return avantage ? 'avantage' : 'desavantage';
}

const nombreDeTirages = mode => (mode === 'normale' ? 1 : 2);

/**
 * Tirages d'un d100 : ceux du serveur, ou ceux saisis par le joueur (vrais
 * dés), qui doivent être en nombre attendu et entre 1 et 100.
 * Résultat : { tirages, saisi } ou { erreur }.
 */
function tirerD100(mode, saisie, alea = aleaSysteme) {
  const attendus = nombreDeTirages(mode);
  if (saisie === undefined || saisie === null) {
    return { tirages: Array.from({ length: attendus }, () => alea(100)), saisi: false };
  }
  if (!Array.isArray(saisie) || saisie.length !== attendus || !saisie.every(estD100)) {
    return {
      erreur: attendus === 1
        ? 'Dé saisi : un nombre entier entre 1 et 100.'
        : 'Avantage ou désavantage : saisissez les deux dés, entre 1 et 100.'
    };
  }
  return { tirages: [...saisie], saisi: true };
}

/** Résultat gardé parmi les tirages : le plus bas est toujours le meilleur. */
function garder(tirages, mode) {
  return mode === 'desavantage' ? Math.max(...tirages) : Math.min(...tirages);
}

/** 'reussite-critique', 'reussite', 'echec' ou 'echec-critique'. */
function issueDuJet(resultat, seuil) {
  if (resultat <= 5) return 'reussite-critique';
  if (resultat >= 96) return 'echec-critique';
  return resultat <= seuil ? 'reussite' : 'echec';
}

const estReussite = issue => issue === 'reussite' || issue === 'reussite-critique';

/** Seuil à ne pas dépasser. `malus` : stress du groupe, positif ou nul. */
function calculerSeuil(valeur, modificateur = 0, malus = 0) {
  return Math.max(0, (Number(valeur) || 0) + (Number(modificateur) || 0) - (Number(malus) || 0));
}

/**
 * Dé d'agonie : ajoute le résultat aux cases de survie ({ reussi, echec },
 * trois cases chacune). Résultat : { issue, survie, etat } où `etat` vaut
 * 'agonie', 'stabilise' ou 'mort'.
 */
function appliquerAgonie(resultat, survie) {
  const issue = issueDuJet(resultat, 50);
  const cases = { reussi: [0, 1, 2].map(i => survie?.reussi?.[i] === true), echec: [0, 1, 2].map(i => survie?.echec?.[i] === true) };
  const ligne = estReussite(issue) ? cases.reussi : cases.echec;
  let reste = issue.endsWith('critique') ? 2 : 1;
  ligne.forEach((cochee, i) => { if (!cochee && reste > 0) { ligne[i] = true; reste -= 1; } });
  return { issue, survie: cases, etat: etatSurvie(cases) };
}

function etatSurvie(survie) {
  const pleine = liste => Array.isArray(liste) && liste.length === 3 && liste.every(c => c === true);
  if (pleine(survie?.echec)) return 'mort';
  return pleine(survie?.reussi) ? 'stabilise' : 'agonie';
}

// ---------------------------------------------------------------------------
// Coût en mana : 10 par niveau de sort ; les sorts mineurs (niveau 0) sont
// gratuits ; un coût propre (runes draconiques, métamorphoses) l'emporte ;
// un sort sans niveau (impositions des mains) se paie en charges.
// ---------------------------------------------------------------------------
const MANA_PAR_NIVEAU = 10;

function coutSort(niveau, coutMana) {
  if (Number.isInteger(coutMana)) return Math.max(0, coutMana);
  const n = Number(niveau);
  return niveau === null || niveau === undefined || niveau === '' || !Number.isFinite(n) ? 0 : Math.max(0, Math.round(n)) * MANA_PAR_NIVEAU;
}

/** Mana réellement dépensé : tout si le sort réussit, la moitié s'il rate. */
function manaDepense(cout, reussi) {
  return reussi ? cout : Math.floor(cout / 2);
}

// ---------------------------------------------------------------------------
// Jets enregistrés dans la partie (visibles de toute la table, sauf les jets
// cachés du MJ) et jetons d'avantage / de désavantage de chaque joueur.
// ---------------------------------------------------------------------------
const MAX_JETS = 100;

function normaliserJets(jets) {
  return Array.isArray(jets)
    ? jets.filter(j => j && typeof j === 'object' && typeof j.id === 'string' && typeof j.type === 'string' && j.auteur && typeof j.auteur === 'object').slice(-MAX_JETS)
    : [];
}

/** Un avantage et un désavantage au plus par joueur ; `impose` : le MJ l'utilise au prochain jet. */
function normaliserJeton(jeton) {
  const desavantage = jeton?.desavantage === true;
  return { avantage: jeton?.avantage === true, desavantage, impose: desavantage && jeton?.impose === true };
}

function normaliserJetons(jetons) {
  if (!jetons || typeof jetons !== 'object' || Array.isArray(jetons)) return {};
  return Object.fromEntries(Object.entries(jetons).map(([id, jeton]) => [id, normaliserJeton(jeton)]));
}

/**
 * Jet tel que les joueurs le voient : rien pour un jet caché ; pour une
 * créature, ni caractéristique ni seuil ; jamais le détail des dégâts
 * appliqués par le MJ.
 */
function jetPourJoueurs(jet) {
  if (jet.cache) return null;
  const { applications, cache, ...visible } = jet;
  if (jet.auteur.kind !== 'player') ['valeur', 'modificateur', 'stress', 'seuil'].forEach(cle => { delete visible[cle]; });
  return visible;
}

module.exports = {
  STATS, SITUATIONS, MAX_JETS,
  lireFormule, lancerFormule,
  modeDuJet, tirerD100, garder, issueDuJet, estReussite, calculerSeuil,
  appliquerAgonie, etatSurvie,
  coutSort, manaDepense,
  normaliserJets, normaliserJeton, normaliserJetons, jetPourJoueurs
};
