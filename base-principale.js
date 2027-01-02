// base-principale.js
// ---------------------------------------------------------------------------
// V2.8 — La base principale : un vieux logement en bois, cinq pièces.
// Lucas (2027-01-02, 14 h 26) : mêmes principes que le campement, niveaux 0 à 3,
// de nuit. « Chaque amélioration améliorera l'état de la pièce, pour le moment
// j'ai juste les pièces, pas encore les upgrades ».
// Puis (15 h 29) : « Plus grande chambre, et on vois pas l'extérieur, ca put etre une mlaison, un
// appartement, en ville ou en campagne. Ils sont 4 ». Aucun texte ne doit donc dire où il est.
//
// Ajouter une amélioration : une ligne de plus dans `niveaux`, comme dans
// campement.js (POSTES) : [description, effet, prix en PO, { court: [effet, quand] }].
// Sans prix, elle ne s'achète pas : le MJ la débloque. Les boutons du MJ et la
// fiche de la télé suivent. Son image : website/base/LISEZMOI.txt.
//
// Module PUR : la persistance est faite par session.js (champ `base`).
//   { pieces: { commune: 0…3, … } }
// ---------------------------------------------------------------------------
const NIVEAU_MAX = 3;
const PIECES = Object.freeze([
  { id: 'commune', nom: 'Salle commune', niveaux: [['Une poutre tombée, un plancher troué, et une cheminée qui tient encore debout.']] },
  { id: 'chambre', nom: 'Chambre', niveaux: [['Quatre lits grinçants, des matelas usés et des courants d\'air.']] },
  { id: 'stockage', nom: 'Stockage', niveaux: [['Une étagère affaissée, quelques caisses et de vieux tonneaux.']] },
  { id: 'cuisine', nom: 'Cuisine', niveaux: [['Un âtre noirci, des dalles descellées et de la vaisselle cassée.']] },
  { id: 'atelier', nom: 'Atelier', niveaux: [['Un établi abandonné et des outils rouillés.']] }
].map(p => Object.freeze({ ...p, niveaux: p.niveaux.map(([texte, effet = '', prix = null, reste = {}], niveau) => ({ niveau, texte, effet, prix, ...reste })) })));

/** État relu depuis le fichier ou reçu d'une page : tout ce qui est inconnu, ou pas encore écrit, est écarté. */
function normaliser(etat) {
  return { pieces: Object.fromEntries(PIECES.map(({ id, niveaux }) => {
    const n = Number(etat?.pieces?.[id]);
    return [id, Number.isInteger(n) && n >= 0 && n < niveaux.length ? n : 0];
  })) };
}

/** Tout ce que les pages affichent ; même forme que les postes du campement. */
function decrire(etat) {
  const { pieces } = normaliser(etat);
  return {
    pieces,
    niveauMax: NIVEAU_MAX,
    postes: PIECES.map(({ id, nom, niveaux }) => {
      const niveau = pieces[id], { texte, effet, court = null } = niveaux[niveau];
      return {
        id, nom, niveau, texte, effet, court,
        niveaux: niveaux.map(({ niveau: n, texte: t, effet: f, prix }) => ({ niveau: n, texte: t, effet: f, prix, achetable: prix !== null })),
        suivant: niveau + 1 < niveaux.length ? niveau + 1 : null,
        aVenir: niveau + 1 >= niveaux.length && niveau < NIVEAU_MAX      // le prochain stade n'est pas encore écrit
      };
    })
  };
}

module.exports = { PIECES, NIVEAU_MAX, normaliser, decrire };
