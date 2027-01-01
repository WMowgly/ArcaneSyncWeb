// campement.js
// ---------------------------------------------------------------------------
// V2.8 — Le campement du groupe : confiance, améliorations, repos courts.
// Textes et prix : livre des règles, « Groupe & Campement ».
//
// Module PUR : la persistance est faite par session.js (champ `campement`).
//   { principal, confiance, choix: { 2: 'vigilance' }, communes: [], classes: [], reposCourts }
// Le livre distingue deux lieux :
//   le campement (bivouac) : améliorations communes, transportables ;
//   la base des aventuriers (« camp principal ») : améliorations de classe, ni
//   déplaçables ni actives ailleurs, sauf avec « Base mobile » (confiance III).
// `principal` : le groupe est à la base. Une partie commence au campement.
// ---------------------------------------------------------------------------
const CONFIANCE = Object.freeze([
  { niveau: 1, chiffre: 'I', nom: 'Compagnon d\'infortune', effet: 'Les améliorations de groupe ne sont pas encore utilisables.', choix: [] },
  { niveau: 2, chiffre: 'II', nom: 'Collaboration', choix: [
    ['vigilance', 'Vigilance croisée', 'Une fois par session, relancer le jet de perception raté d\'un allié.'],
    ['prestance', 'Prestance du groupe', 'Une fois par session, relancer le jet de charisme raté d\'un allié.']] },
  { niveau: 3, chiffre: 'III', nom: 'Esprit de groupe', choix: [
    ['combat', 'Collaboration en combat', 'Un joueur donne son action principale en soutien : l\'allié aidé a un avantage à son prochain jet.'],
    ['base', 'Base mobile', 'Le campement vaut la base des aventuriers. Il faut au moins un cheval pour le transporter.']] },
  { niveau: 4, chiffre: 'IV', nom: 'Confiance totale', choix: [
    ['aveugle', 'Confiance aveugle', 'Une fois par session, raisonner un allié charmé ou manipulé : jet de charisme avec avantage.'],
    ['relais', 'Relais du camp', 'À l\'installation du camp, deux membres reçoivent une action de repos bonus.']] },
  { niveau: 5, chiffre: 'V', nom: 'Symbiose', choix: [
    ['heroique', 'Action héroïque', 'Une fois par session, un joueur a un avantage amélioré sur une action.'],
    ['repli', 'Repli sous protection', 'Une fois par combat de boss, un joueur gagne une action bonus et ne peut être ciblé pendant un tour.']] }
]);

// `vie` : points de vie bonus donnés au réveil ; `reveil` : ligne affichée.
const COMMUNES = Object.freeze([
  { id: 'tentes', nom: 'Tentes et sacs de couchage', effet: '+4 PV bonus au réveil', prix: 20, vie: 4, reveil: '+4 PV bonus' },
  { id: 'piege', nom: 'Piège sonore', effet: 'Aucun malus si le camp est attaqué', prix: 15 },
  { id: 'cantine', nom: 'Cantine et ustensiles', effet: '+5 CONST pour la journée', prix: 20, reveil: '+5 en CONST' },
  { id: 'atelier', nom: 'Petit atelier alchimique', effet: 'Deux essais de potions', prix: 25 }
]);
const CLASSES = Object.freeze([
  { id: 'gemme', classe: 'Mage', nom: 'Gemme de concentration', effet: '+10 mana max pendant 4 jours', prix: 100, reveil: '+10 mana max' },
  { id: 'commerce', classe: 'Marchand', nom: 'Commerce de proximité', effet: 'Un commerce tenu au camp', prix: 100 },
  { id: 'recueil', classe: 'Clerc', nom: 'Lieu de recueil', effet: '6 PV bonus par jour pendant 4 jours', prix: 100, vie: 6, reveil: '+6 PV bonus' },
  { id: 'autel', classe: 'Paladin', nom: 'Autel de la lumière', effet: '3 charges de critiques sur une arme', prix: 100 },
  { id: 'effigie', classe: 'Sorceleur', nom: 'Effigie', effet: 'Première potion à 50 % d\'intoxication', prix: 100 },
  { id: 'ecuries', classe: 'Aventurier', nom: 'Écuries', effet: '4 montures à appeler en sifflant', prix: 100 },
  { id: 'forge', classe: 'Guerrier', nom: 'Forge', effet: '+2 durabilité au premier niveau d\'armure', prix: 100 },
  { id: 'preparation', classe: 'Ranger', nom: 'Atelier de préparation', effet: 'Supprime un désavantage au réveil', prix: 100, reveil: 'Un désavantage en moins' },
  { id: 'nature', classe: 'Druide', nom: 'Effigie de la nature', effet: '+5 en PER, soins en nature +2', prix: 100, reveil: '+5 en PER' }
]);
const REPOS_COURTS_MAX = 2;

const entier = (valeur, min, max, defaut) => {
  const n = Number(valeur);
  return Number.isInteger(n) && n >= min && n <= max ? n : defaut;
};
const connus = (liste, catalogue) => catalogue.map(a => a.id).filter(id => Array.isArray(liste) && liste.includes(id));

/** État relu depuis le fichier ou reçu d'une page : tout ce qui est inconnu est écarté. */
function normaliser(etat) {
  const e = etat && typeof etat === 'object' ? etat : {};
  const choix = {};
  CONFIANCE.forEach(({ niveau, choix: possibles }) => {
    if (possibles.some(([id]) => id === e.choix?.[niveau])) choix[niveau] = e.choix[niveau];
  });
  return {
    principal: e.principal === true,
    confiance: entier(e.confiance, 1, 5, 1),
    choix,
    communes: connus(e.communes, COMMUNES),
    classes: connus(e.classes, CLASSES),
    reposCourts: entier(e.reposCourts, 0, REPOS_COURTS_MAX, 0)
  };
}

const memeClasse = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
/** « Base mobile » choisie : le campement a toutes les caractéristiques de la base. */
const baseMobile = e => e.confiance >= 3 && e.choix[3] === 'base';

/** Améliorations actives cette nuit, pour les classes présentes dans le groupe. */
function actives(etat, classesDuGroupe) {
  const e = normaliser(etat);
  return [
    ...COMMUNES.filter(a => e.communes.includes(a.id)),
    ...(e.principal || baseMobile(e) ? CLASSES.filter(a => e.classes.includes(a.id) && classesDuGroupe.some(c => memeClasse(c, a.classe))) : [])
  ];
}

/** Points de vie bonus au réveil (repos long). */
function vieBonusAuReveil(etat, classesDuGroupe = []) {
  return actives(etat, classesDuGroupe).reduce((total, a) => total + (a.vie || 0), 0);
}

/** Tout ce que les pages affichent. */
function decrire(etat, classesDuGroupe = []) {
  const e = normaliser(etat);
  return {
    ...e,
    lieu: e.principal ? 'base' : 'campement',
    baseMobile: baseMobile(e),
    reposCourtsMax: REPOS_COURTS_MAX,
    niveaux: CONFIANCE.map(n => ({
      ...n, atteint: n.niveau <= e.confiance, actuel: n.niveau === e.confiance,
      choix: n.choix.map(([id, nom, effet]) => ({ id, nom, effet, pris: e.choix[n.niveau] === id }))
    })),
    ameliorations: {
      communes: COMMUNES.map(a => ({ ...a, enPlace: e.communes.includes(a.id) })),
      classes: CLASSES.filter(a => classesDuGroupe.some(c => memeClasse(c, a.classe))).map(a => ({ ...a, enPlace: e.classes.includes(a.id) }))
    },
    reveil: [
      { texte: 'Tous les PV et le mana', source: 'Repos long' },
      ...actives(e, classesDuGroupe).filter(a => a.reveil).map(a => ({ texte: a.reveil, source: a.nom })),
      { texte: 'Intoxication à 0', source: 'Repos long' }
    ]
  };
}

module.exports = { CONFIANCE, COMMUNES, CLASSES, REPOS_COURTS_MAX, normaliser, decrire, vieBonusAuReveil };
