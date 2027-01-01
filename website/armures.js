// armures.js
// ---------------------------------------------------------------------------
// V2.8 — État d'une armure : une seule règle, lue par les pages et par le
// serveur (serveur/routes-table.js).
//
// Une armure a trois paliers (parfait état, moyennement puis gravement
// endommagée), chacun avec sa durabilité : 4 points pour une armure moyenne, 7
// pour une lourde, plus ou moins un écart propre au palier (`armure.paliers`, par
// exemple [2, 0, 0] avec la forge du camp). Le premier dommage arrive donc tout
// seul au 4e coup (moyenne) ou au 7e (lourde). Ensuite les coups ne comptent
// plus : le MJ règle le palier à la main. Une armure légère ne s'use pas.
//
// `durabilite` porte le total : `max` = les trois paliers, bonus compris ;
// `current` = ce qui reste, le palier en cours puis les suivants.
// ---------------------------------------------------------------------------
(function (racine, fabrique) {
  if (typeof module === 'object' && module.exports) module.exports = fabrique();
  else racine.ArcaneArmures = fabrique();
})(typeof self !== 'undefined' ? self : this, function () {
  const STADES = [
    { nom: 'Parfait état', effet: 'Protection entière', ton: 'bon' },
    { nom: 'Moyennement endommagée', effet: 'Bonus fixe supprimé', ton: 'moyen' },
    { nom: 'Gravement endommagée', effet: 'Résultat divisé par 2', ton: 'grave' },
    { nom: 'Détruite', effet: 'Plus aucune protection', ton: 'grave' }
  ];
  const DURABILITE = { moyenne: 12, lourde: 21 };
  const ESQUIVE = { legere: 10, moyenne: 0, lourde: -10, aucune: 0 };
  const nombre = valeur => Math.max(0, Number(valeur) || 0);
  const somme = liste => liste.reduce((total, n) => total + n, 0);
  /** Écart de chaque palier avec la durabilité de base, en plus ou en moins (nombre écrit sur la fiche). */
  const bonusPaliers = armure => [0, 1, 2].map(i => Math.max(-99, Math.min(99, Math.trunc(Number(armure?.paliers?.[i]) || 0))));
  /** Durabilité totale : celle de la fiche, sinon celle du livre plus les bonus. */
  function total(armure, cat) {
    const inscrit = nombre(armure?.durabilite?.max);
    return inscrit || (DURABILITE[cat] ? DURABILITE[cat] + somme(bonusPaliers(armure)) : 0);
  }
  /** Taille de chaque palier : un tiers de la base, plus son écart. */
  function tailles(max, bonus) {
    const base = Math.max(0, max - somme(bonus));
    const deux = Math.ceil(base * 2 / 3), un = Math.ceil(base / 3);
    return [base - deux, deux - un, un].map((n, i) => Math.max(0, n + bonus[i]));
  }

  /** 'legere', 'moyenne', 'lourde', 'autre' (type libre) ou 'aucune'. */
  function categorie(armure) {
    const type = String(armure?.type || '').trim();
    if (/l[ée]g[eè]re/i.test(type)) return 'legere';
    if (/lourde/i.test(type)) return 'lourde';
    if (/moyenne/i.test(type)) return 'moyenne';
    return type || nombre(armure?.durabilite?.max) ? 'autre' : 'aucune';
  }

  /**
   * { categorie, usure, stade, nom, effet, ton, reste, taille, paliers } ;
   * `usure` : false si elle ne s'use pas ; `reste` sur `taille` : durabilité du
   * palier en cours ; `paliers` : les trois, avec leur base et leur bonus.
   */
  function etat(armure) {
    const cat = categorie(armure);
    const rien = { usure: false, reste: 0, taille: 0, paliers: [] };
    if (cat === 'aucune') return { categorie: cat, stade: 3, nom: 'Sans armure', effet: '', ton: 'neutre', ...rien };
    if (cat === 'legere') return { categorie: cat, stade: 0, ...STADES[0], effet: 'Ne s\'use pas', ...rien };
    const max = total(armure, cat), bonus = bonusPaliers(armure);
    if (!max) return { categorie: cat, stade: 0, ...STADES[0], ...rien };
    const taille = tailles(max, bonus);
    const actuel = nombre(armure?.durabilite?.max) ? Math.min(max, nombre(armure?.durabilite?.current)) : max;
    const apres = [taille[1] + taille[2], taille[2], 0];   // ce que gardent les paliers suivants
    const trouve = actuel === max ? 0 : apres.findIndex(seuil => actuel > seuil);
    const stade = trouve === -1 ? 3 : trouve;
    const paliers = taille.map((n, i) => ({
      stade: i, nom: STADES[i].nom, effet: STADES[i].effet, base: n - bonus[i], bonus: bonus[i], taille: n,
      reste: i < stade ? 0 : i > stade ? n : actuel - apres[i]
    }));
    return { categorie: cat, usure: true, stade, ...STADES[stade], reste: paliers[stade]?.reste ?? 0, taille: paliers[stade]?.taille ?? 0, paliers };
  }

  /**
   * Durabilité après 'coup', 'suivant', 'precedent', ou { points } (total
   * restant choisi par le MJ) ; null : sans effet.
   */
  function appliquer(armure, action) {
    const avant = etat(armure);
    if (!avant.usure) return null;
    const max = total(armure, avant.categorie);
    const taille = avant.paliers.map(p => p.taille);
    const debut = [max, taille[1] + taille[2], taille[2], 0];   // palier entier, puis les suivants
    const reste = somme(avant.paliers.map(p => p.reste));
    if (action && typeof action === 'object') {
      const points = Number(action.points);
      return Number.isInteger(points) && points >= 0 && points <= max ? { max, current: points } : null;
    }
    if (action === 'coup') return avant.stade === 0 ? { max, current: reste - 1 } : null;
    if (action === 'suivant') return avant.stade < 3 ? { max, current: debut[avant.stade + 1] } : null;
    if (action === 'precedent') {
      if (avant.stade > 0) return { max, current: debut[avant.stade - 1] };
      return reste < max ? { max, current: reste + 1 } : null;
    }
    return null;
  }

  /**
   * Nouveaux bonus de paliers : { paliers, durabilite }. Les points déjà perdus
   * le restent ; le palier en cours et les suivants gagnent leur bonus.
   */
  function avecBonus(armure, bonus) {
    const avant = etat(armure);
    const paliers = bonusPaliers({ paliers: bonus });
    if (!avant.usure) return { paliers, durabilite: { ...(armure?.durabilite || {}) } };
    const base = total(armure, avant.categorie) - somme(avant.paliers.map(p => p.bonus));
    const reste = avant.paliers.map((p, i) => (i < avant.stade ? 0 : Math.max(i === avant.stade ? 1 : 0, p.reste + paliers[i] - p.bonus)));
    return { paliers, durabilite: { max: base + somme(paliers), current: somme(reste) } };
  }

  const LIBELLES = { legere: 'légère', moyenne: 'moyenne', lourde: 'lourde' };
  function libelle(armure) {
    const cat = categorie(armure);
    return LIBELLES[cat] || (cat === 'aucune' ? 'aucune' : String(armure?.type || 'portée').replace(/^armure\s+/i, ''));
  }

  /** Durabilité de chacun des trois états, celui en cours mis en avant ; jamais de total. */
  function listeEtats(armure) {
    const { categorie: cat, usure, stade, paliers } = etat(armure);
    if (!usure) return cat === 'legere' ? '<p class="armure-note">Ne s\'use pas</p>' : '';
    if (stade === 3) return `<p class="armure-note ton-grave">${STADES[3].nom}</p>`;
    return `<ol class="armure-etats">${paliers.map(p => `<li class="${p.stade === stade ? `actuel ton-${STADES[stade].ton}` : p.stade < stade ? 'passe' : ''}"${p.stade === stade ? ' aria-current="true"' : ''}><span>${p.nom}</span> <b>${p.reste}/${p.taille}</b></li>`).join('')}</ol>`;
  }

  /** Esquive : la moitié de la Dextérité, plus ou moins 10 selon le poids. */
  function esquive(dexterite, armure, malus = 0) {
    return Math.max(0, Math.floor(nombre(dexterite) / 2) + (ESQUIVE[categorie(armure)] || 0) - malus);
  }

  // --- Dessin : un ensemble d'un seul tenant par état (intact, moyennement puis
  // gravement endommagé) ; détruite : plus que la silhouette. Jamais de casque.
  const CORPS = 'M36 42 L84 42 Q100 44 104 64 L108 118 L94 118 L86 74 L80 112 L82 200 L64 200 L60 126 L56 200 L38 200 L40 112 L34 74 L26 118 L12 118 L16 64 Q20 44 36 42 Z';
  const ENSEMBLE = 'M46 42 L38 39 L24 40 L13 48 L8 60 L9 70 L23 73 L21 88 L9 91 L8 112 L23 115 L28 94 L34 78 L40 98 L31 124 L38 130 L40 148 L34 153 L36 164 L41 168 L38 190 L30 200 L56 200 L56 166 L59 134 L61 134 L64 166 L64 200 L90 200 L82 190 L79 168 L84 164 L86 153 L80 148 L82 130 L89 124 L80 98 L86 78 L92 94 L97 115 L112 112 L111 91 L99 88 L97 73 L111 70 L112 60 L107 48 L96 40 L82 39 L74 42 Q60 54 46 42 Z';
  const LIGNES = 'M39 102 Q60 110 81 102 M36 108 Q60 117 84 108 M60 53 L60 103 M35 78 Q32 62 41 48 M85 78 Q88 62 79 48';
  const DOMMAGES = [
    null,
    { fissures: 'M47 58 L55 68 L48 80 L54 92 M100 50 L94 60 L101 68 M15 94 L21 102 L16 110 M44 118 L51 130 L46 142 M78 170 L71 180 L77 192' },
    { fissures: 'M44 56 L50 64 M70 58 L64 70 L74 82 M19 46 L26 56 L18 64 M100 92 L106 102 L99 110 M71 116 L78 128 L72 140 M43 170 L51 180 L46 194 M46 112 L50 122',
      breches: 'M50 62 L60 68 L56 78 L64 84 L53 94 L44 84 L48 76 Z M92 46 L103 50 L100 58 L107 64 L95 68 L90 58 Z M11 94 L20 98 L17 110 L10 106 Z M40 120 L53 124 L48 134 L53 144 L43 146 Z M67 168 L79 172 L74 182 L80 192 L68 194 Z' }
  ];

  /** SVG de l'armure (couleurs : armures.css), ou de l'un de ses stades. */
  function dessin(armure, voulu = null) {
    const { stade, nom, ton } = voulu === null ? etat(armure) : { stade: voulu, ...STADES[voulu] };
    const dommages = DOMMAGES[stade];
    return `<svg class="armure-dessin ton-${ton}" role="img" aria-label="Armure : ${nom.toLowerCase()}" viewBox="2 0 116 204">
      <g class="armure-corps"><circle cx="60" cy="20" r="14"/><path d="${CORPS}"/></g>${stade < DOMMAGES.length
    ? `<path class="armure-ensemble" d="${ENSEMBLE}"/><path class="armure-lignes" d="${LIGNES}"/>` : ''}${dommages
    ? `<path class="armure-fissures" d="${dommages.fissures}"/>${dommages.breches ? `<path class="armure-breches" d="${dommages.breches}"/>` : ''}` : ''}</svg>`;
  }

  return Object.freeze({ STADES, DURABILITE, categorie, etat, appliquer, avecBonus, bonusPaliers, listeEtats, libelle, esquive, dessin });
});
