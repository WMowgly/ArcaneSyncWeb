// campement.js
// ---------------------------------------------------------------------------
// V2.8 — Le campement du groupe : confiance, améliorations, repos courts.
// Confiance et améliorations de classe : livre des règles, « Groupe & Campement ».
// Les cinq postes et leurs niveaux : texte de Lucas (2027-01-01, 23 h 52), qui
// remplace dans l'appli les améliorations communes du livre.
//
// Module PUR : la persistance est faite par session.js (champ `campement`).
//   { confiance, choix: { 2: 'vigilance' }, postes: { atelier: 0…3, … }, classes: [], reposCourts }
// Lucas (2027-01-01) : pas de base séparée. Un seul lieu, le campement.
// Lucas (2027-01-02) : « Les améliorations de classe sont pas dans le campement ».
// Retirées sans supprimer ni code, ni images, ni achats notés : passer
// CLASSES_AU_CAMP à true les remet partout (télé, page du MJ, réveil).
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
// `court` : l'effet en deux mots, et quand il joue (ligne du bas de la télé).
// Un niveau : [description, effet, prix en PO, reste]. Sans prix, il ne s'achète
// pas : le MJ le débloque. `cumul` : chaque niveau garde les effets d'avant.
const AU_CAMP = 'lors de l\'apprentissage de compétences, ou de compréhension en lecture/étude au camp';
const POSTES = Object.freeze([
  { id: 'atelier', nom: 'Atelier de fabrication', cumul: 'Permet à qui en a la compétence', niveaux: [
    ['Quelques vieux outils, rien de bien utilisable.'],
    ['Petit atelier de réparation', 'de réparer de 2 une armure endommagée gratuitement', 10, { court: ['Armure +2', 'avec la compétence'] }],
    ['Petit atelier d\'alchimie', 'de préparer des potions basiques', 20, { court: ['Armure +2, potions', 'avec la compétence'] }],
    ['Petit atelier d\'ingénierie', 'de réparer ou préparer des objets techniques', null, { court: ['Atelier complet', 'armure +2, potions, objets'] }]] },
  { id: 'repos', nom: 'Zone de repos', niveaux: [
    ['De vieux sacs de couchage, remplis de trous et quelque peu humides.'],
    ['Des sacs de couchage neufs, et un large drap faisant office de tente commune.', '+2 PV bonus au réveil', 10, { vie: 2, reveil: '+2 PV bonus', court: ['+2 PV', 'au réveil'] }],
    ['Chacun a une tente, et de quoi s\'occuper dans celle-ci avant le sommeil.', '+4 PV bonus au réveil', 15, { vie: 4, reveil: '+4 PV bonus', court: ['+4 PV', 'au réveil'] }],
    ['Un épais tissu de grande qualité et très facilement transportable, se plaçant sous le sac de couchage et faisant office de matelas de fortune.', '+7 PV bonus au réveil', null, { vie: 7, reveil: '+7 PV bonus', court: ['+7 PV', 'au réveil'] }]] },
  { id: 'feu', nom: 'Feu de camp et cuisine', niveaux: [
    ['Un feu de camp improvisé.'],
    ['Quelques pierres permettant de conserver le feu de manière plus durable, et deux pics en bois permettant d\'y accrocher une grille pour faire cuire de la nourriture.', '+1 CONST pendant la journée (si nourriture consommée)', 10, { reveil: '+1 CONST si nourriture consommée', court: ['+1 CONST', 'après un repas'] }],
    ['Un allume-feu, de l\'alcool gélifié, et une marmite pour y préparer de délicieux ragoûts.', '+2 CONST pendant la journée (si nourriture consommée)', 15, { reveil: '+2 CONST si nourriture consommée', court: ['+2 CONST', 'après un repas'] }],
    ['Un livre de cuisine, avec divers ustensiles elfiques, permettant de préparer de délicieux plats très nutritifs, avec peu.', '+3 CONST pendant la journée (si nourriture consommée), nécessite deux fois moins de rations', null, { reveil: '+3 CONST si nourriture consommée', court: ['+3 CONST', 'et moitié moins de rations'] }]] },
  { id: 'securite', nom: 'Sécurité', niveaux: [
    ['Rien que la vigilance de l\'un d\'entre nous.'],
    ['Des pièges sonores composés de fils et de clochettes permettant, avec un peu de chance, de détecter un ennemi en approche.', '+1 Initiative en cas d\'attaque du camp', 5, { court: ['+1 Initiative', 'si le camp est attaqué'] }],
    ['Des filets adaptés, permettant de camoufler en partie le campement.', '+2 Initiative en cas d\'attaque du camp', 10, { court: ['+2 Initiative', 'si le camp est attaqué'] }],
    ['De petits dispositifs sonores, assourdissant tout adversaire marchant dessus : tous se déclenchent si un seul d\'eux est activé.', 'Le groupe prend l\'initiative en cas d\'attaque du camp', null, { court: ['Initiative gagnée', 'si le camp est attaqué'] }]] },
  { id: 'detente', nom: 'Coin détente et lecture', niveaux: [
    ['Rien de bien accueillant.'],
    ['Un sac avec quelques livres, ainsi que des manuels sur divers sujets communs.', `+5 ${AU_CAMP}`, 10, { court: ['+5 en étude', 'lecture, apprentissage'] }],
    ['Des chaises facilement transportables, accompagnées de petits coussins confortables.', `+10 ${AU_CAMP}`, 20, { court: ['+10 en étude', 'lecture, apprentissage'] }],
    ['', `Réussite critique à 10 max ${AU_CAMP}`, null, { court: ['Critique à 10 max', 'en étude au camp'] }]] }
].map(p => Object.freeze({ ...p, niveaux: p.niveaux.map(([texte, effet = '', prix = null, reste = {}], niveau) => ({ niveau, texte, effet: effet && p.cumul ? `${p.cumul} ${effet}` : effet, apport: effet, prix, ...reste })) })));
// Achats d'avant les postes (V2.8 du 2027-01-01) : le niveau qui leur ressemble le plus.
const ANCIENS_ACHATS = { tentes: ['repos', 2], piege: ['securite', 1], cantine: ['feu', 2], atelier: ['atelier', 2] };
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
const CLASSES_AU_CAMP = false;
const REPOS_COURTS_MAX = 2;

const entier = (valeur, min, max, defaut) => {
  const n = Number(valeur);
  return Number.isInteger(n) && n >= min && n <= max ? n : defaut;
};
const connus = (liste, catalogue) => catalogue.map(a => a.id).filter(id => Array.isArray(liste) && liste.includes(id));

function niveauxDesPostes(e) {
  const anciens = Object.fromEntries((!e.postes && Array.isArray(e.communes) ? e.communes : []).map(id => ANCIENS_ACHATS[id]).filter(Boolean));
  return Object.fromEntries(POSTES.map(({ id }) => [id, entier((e.postes || anciens)[id], 0, 3, 0)]));
}

/** État relu depuis le fichier ou reçu d'une page : tout ce qui est inconnu est écarté. */
function normaliser(etat) {
  const e = etat && typeof etat === 'object' ? etat : {};
  const choix = {};
  CONFIANCE.forEach(({ niveau, choix: possibles }) => {
    if (possibles.some(([id]) => id === e.choix?.[niveau])) choix[niveau] = e.choix[niveau];
  });
  return {
    confiance: entier(e.confiance, 1, 5, 1),
    choix,
    postes: niveauxDesPostes(e),
    classes: connus(e.classes, CLASSES),
    reposCourts: entier(e.reposCourts, 0, REPOS_COURTS_MAX, 0)
  };
}

const memeClasse = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const classesAuCamp = classesDuGroupe => !CLASSES_AU_CAMP ? [] : CLASSES.filter(a => classesDuGroupe.some(c => memeClasse(c, a.classe)));
/** Ce qui agit cette nuit. */
function actives(etat, classesDuGroupe) {
  const e = normaliser(etat);
  return [
    ...POSTES.map(p => ({ nom: p.nom, ...p.niveaux[e.postes[p.id]] })),
    ...classesAuCamp(classesDuGroupe).filter(a => e.classes.includes(a.id))
  ];
}

/** Points de vie bonus au réveil (repos long). */
function vieBonusAuReveil(etat, classesDuGroupe = []) {
  return actives(etat, classesDuGroupe).reduce((total, a) => total + (a.vie || 0), 0);
}

/** Ce qu'un poste apporte à un niveau : le sien, ou la somme pour l'atelier. */
function effetDuPoste(p, niveau) {
  if (!p.cumul || niveau < 2) return p.niveaux[niveau].effet;
  const apports = p.niveaux.slice(1, niveau + 1).map(n => n.apport);
  return `${p.cumul} ${apports.slice(0, -1).join(', ')} et ${apports.at(-1)}`;
}
const decrirePoste = (p, niveau) => ({
  id: p.id, nom: p.nom, niveau, texte: p.niveaux[niveau].texte, effet: effetDuPoste(p, niveau), court: p.niveaux[niveau].court || null,
  niveaux: p.niveaux.map(({ niveau: n, texte, effet, prix }) => ({ niveau: n, texte, effet, prix, achetable: prix !== null })),
  suivant: niveau < 3 ? niveau + 1 : null
});

/** Tout ce que les pages affichent. */
function decrire(etat, classesDuGroupe = []) {
  const e = normaliser(etat);
  return {
    ...e,
    reposCourtsMax: REPOS_COURTS_MAX,
    niveaux: CONFIANCE.map(n => ({
      ...n, atteint: n.niveau <= e.confiance, actuel: n.niveau === e.confiance,
      choix: n.choix.map(([id, nom, effet]) => ({ id, nom, effet, pris: e.choix[n.niveau] === id }))
    })),
    niveauxPostes: e.postes,
    postes: POSTES.map(p => decrirePoste(p, e.postes[p.id])),
    ameliorations: {
      classes: classesAuCamp(classesDuGroupe).map(a => ({ ...a, enPlace: e.classes.includes(a.id) }))
    },
    reveil: [
      { texte: 'Tous les PV et le mana', source: 'Repos long' },
      ...actives(e, classesDuGroupe).filter(a => a.reveil).map(a => ({ texte: a.reveil, source: a.nom })),
      { texte: 'Intoxication à 0', source: 'Repos long' }
    ]
  };
}

module.exports = { CONFIANCE, POSTES, CLASSES, CLASSES_AU_CAMP, REPOS_COURTS_MAX, normaliser, decrire, vieBonusAuReveil };
