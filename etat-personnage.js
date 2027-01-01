// etat-personnage.js
// ---------------------------------------------------------------------------
// Valeurs numériques d'un personnage : une seule définition, partagée par la
// fiche (joueur.js) et la partie (session.js).
//
// POURQUOI
// --------
// Le serveur recopiait ces champs tels qu'il les recevait. L'intoxication
// était ainsi enregistrée tantôt en texte ("20", pages joueur), tantôt en
// nombre (éditeur MJ), et un PV maximum non numérique restait tel quel.
//
// RÈGLES
// ------
//   - ressources {current, max} (PV, mana, durabilité, protection) : nombres,
//     0 <= current <= max ;
//   - vie bonus : nombre >= 0 ;
//   - intoxication : nombre >= 0, au plus la Constitution du personnage
//     (« Intox : x / Constitution ») ; une Constitution de 0 ne borne pas ;
//   - statistiques et niveau : nombres.
// Les anciennes valeurs en texte ("20") sont converties à l'enregistrement.
//
// Module PUR : aucune lecture ni écriture de fichier.
// ---------------------------------------------------------------------------

const { bonusPaliers } = require('./website/armures');

/** Nombre fini, ou `defaut` si la valeur n'en est pas un. */
function nombre(valeur, defaut = 0) {
  if (valeur === null || valeur === undefined || valeur === '') return defaut;
  const n = Number(valeur);
  return Number.isFinite(n) ? n : defaut;
}

/**
 * Ressource {current, max} : nombres, la valeur actuelle ne descend pas sous
 * 0 et ne dépasse jamais le maximum. Les champs absents sont laissés absents.
 */
function bornerRessource(ressource) {
  const borne = { ...ressource };
  if (borne.max !== undefined) borne.max = Math.max(0, nombre(borne.max));
  if (borne.current !== undefined) {
    const actuel = Math.max(0, nombre(borne.current));
    borne.current = borne.max !== undefined ? Math.min(actuel, borne.max) : actuel;
  }
  return borne;
}

/**
 * V2.8 — Dégâts, soins et dépenses : { hp: { variation: -7 } } devient les
 * nouvelles valeurs, d'après `etat` (personnage ou créature). Les dégâts
 * retirent TOUJOURS la vie bonus avant les vrais PV ; un soin ne rend que de
 * vrais PV. Une valeur absolue ({ hp: { current } }) reste une correction : elle
 * ne touche pas à la vie bonus. Les maximums sont appliqués par l'appelant.
 */
function appliquerVariations(etat, donnees) {
  const resultat = { ...donnees };
  for (const cle of ['hp', 'mana']) {
    if (donnees?.[cle]?.variation === undefined) continue;
    const { variation, ...ressource } = donnees[cle];
    let reste = nombre(variation);
    if (cle === 'hp' && reste < 0) {
      const bonus = Math.max(0, nombre(donnees.bonus_vie ?? etat?.bonus_vie));
      const absorbe = Math.min(bonus, -reste);
      if (absorbe) resultat.bonus_vie = bonus - absorbe;
      reste += absorbe;
    }
    resultat[cle] = { ...ressource, current: Math.max(0, nombre(ressource.current ?? etat?.[cle]?.current) + reste) };
  }
  return resultat;
}

/** Une variation reçue d'une page : absente, ou un nombre entier raisonnable. */
const variationValide = ressource => ressource?.variation === undefined
  || (Number.isInteger(ressource.variation) && Math.abs(ressource.variation) <= 9999);

/** Intoxication : nombre >= 0, bornée par la Constitution quand elle est positive. */
function bornerIntox(intox, constitution) {
  const valeur = Math.max(0, nombre(intox));
  const plafond = nombre(constitution);
  return plafond > 0 ? Math.min(valeur, plafond) : valeur;
}

function normaliserStats(stats) {
  if (!stats || typeof stats !== 'object' || Array.isArray(stats)) return stats;
  return Object.fromEntries(Object.entries(stats).map(([cle, valeur]) => [cle, nombre(valeur)]));
}

/**
 * Applique les règles ci-dessus aux champs PRÉSENTS d'un personnage (fiche
 * ou état de partie). Renvoie une copie ; les autres champs sont inchangés.
 */
function normaliserValeursPersonnage(personnage) {
  if (!personnage || typeof personnage !== 'object') return personnage;
  const resultat = { ...personnage };

  if (resultat.stats !== undefined) resultat.stats = normaliserStats(resultat.stats);
  if (resultat.niveau !== undefined) resultat.niveau = nombre(resultat.niveau, 1);
  if (resultat.hp && typeof resultat.hp === 'object') resultat.hp = bornerRessource(resultat.hp);
  if (resultat.mana && typeof resultat.mana === 'object') resultat.mana = bornerRessource(resultat.mana);
  if (resultat.armure && typeof resultat.armure === 'object') {
    resultat.armure = { ...resultat.armure };
    // V2.8 : bonus de durabilité des trois paliers de l'armure (website/armures.js).
    if (resultat.armure.paliers !== undefined) resultat.armure.paliers = bonusPaliers(resultat.armure);
    ['durabilite', 'protection'].forEach(cle => {
      if (resultat.armure[cle] && typeof resultat.armure[cle] === 'object') {
        resultat.armure[cle] = bornerRessource(resultat.armure[cle]);
      }
    });
  }
  if (resultat.bonus_vie !== undefined) resultat.bonus_vie = Math.max(0, nombre(resultat.bonus_vie));
  if (resultat.intox !== undefined) resultat.intox = bornerIntox(resultat.intox, resultat.stats?.constitution);

  return resultat;
}

// ---------------------------------------------------------------------------
// DÉFINITION ou ÉTAT DE JEU (V2.3)
//
// Règle : la fiche (data.json) porte la DÉFINITION du personnage ; la partie
// (session.json) porte l'ÉTAT DE JEU. Un même envoi peut mêler les deux
// (éditeur du MJ) : cette fonction le sépare, pour que chaque valeur aille
// dans le bon fichier.
//
//   État de jeu : PV et mana actuels (ou leur variation), durabilité et protection actuelles,
//                 vie bonus, intoxication, jets de survie.
//   Définition  : tout le reste (nom, statistiques, maximums, armure,
//                 sorts, équipement, textes...).
// ---------------------------------------------------------------------------
const CHAMPS_ETAT = ['bonus_vie', 'intox', 'survie'];
const RESSOURCES = ['hp', 'mana'];
const RESSOURCES_ARMURE = ['durabilite', 'protection'];

const estObjet = valeur => valeur !== null && typeof valeur === 'object' && !Array.isArray(valeur);

/** Sépare une ressource {current, variation, max, ...} : current et variation -> état, le reste -> définition. */
function separerRessource(ressource) {
  const { current, variation, ...reste } = ressource;
  const etat = { ...(current !== undefined ? { current } : {}), ...(variation !== undefined ? { variation } : {}) };
  return {
    etat: Object.keys(etat).length ? etat : null,
    definition: Object.keys(reste).length ? reste : null
  };
}

/**
 * { definition, etat } : deux objets partiels, éventuellement vides.
 * Les valeurs mal formées (une ressource qui n'est pas un objet...) restent
 * dans la définition, où les contrôles habituels les refusent.
 */
function separerDefinitionEtEtat(donnees) {
  const definition = {};
  const etat = {};
  if (!estObjet(donnees)) return { definition, etat };

  Object.entries(donnees).forEach(([cle, valeur]) => {
    if (CHAMPS_ETAT.includes(cle)) {
      etat[cle] = valeur;
    } else if (RESSOURCES.includes(cle) && estObjet(valeur)) {
      const parts = separerRessource(valeur);
      if (parts.etat) etat[cle] = parts.etat;
      if (parts.definition) definition[cle] = parts.definition;
    } else if (cle === 'armure' && estObjet(valeur)) {
      const armureDefinition = {};
      const armureEtat = {};
      Object.entries(valeur).forEach(([sousCle, sousValeur]) => {
        if (RESSOURCES_ARMURE.includes(sousCle) && estObjet(sousValeur)) {
          const parts = separerRessource(sousValeur);
          if (parts.etat) armureEtat[sousCle] = parts.etat;
          if (parts.definition) armureDefinition[sousCle] = parts.definition;
        } else {
          armureDefinition[sousCle] = sousValeur;
        }
      });
      if (Object.keys(armureEtat).length) etat.armure = armureEtat;
      if (Object.keys(armureDefinition).length) definition.armure = armureDefinition;
    } else {
      definition[cle] = valeur;
    }
  });

  return { definition, etat };
}

module.exports = { nombre, bornerRessource, bornerIntox, appliquerVariations, variationValide, normaliserValeursPersonnage, separerDefinitionEtEtat };
