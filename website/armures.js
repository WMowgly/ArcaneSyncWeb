// armures.js
// ---------------------------------------------------------------------------
// V2.8 — État d'une armure : une seule règle, lue par les pages et par le
// serveur (serveur/routes-table.js).
//
// La durabilité garde son sens d'avant : trois tiers, un par stade (12 points
// pour une armure moyenne, 21 pour une lourde). Le premier dommage arrive donc
// tout seul au 4e coup (moyenne) ou au 7e (lourde). Ensuite les coups ne
// comptent plus : le MJ passe au stade suivant à la main. Une armure légère ne
// s'use pas.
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

  /** 'legere', 'moyenne', 'lourde', 'autre' (type libre) ou 'aucune'. */
  function categorie(armure) {
    const type = String(armure?.type || '').trim();
    if (/l[ée]g[eè]re/i.test(type)) return 'legere';
    if (/lourde/i.test(type)) return 'lourde';
    if (/moyenne/i.test(type)) return 'moyenne';
    return type || nombre(armure?.durabilite?.max) ? 'autre' : 'aucune';
  }

  /**
   * { categorie, usure, stade, nom, effet, ton, coups, seuil } ; `seuil` : le
   * coup qui cause le premier dommage, `usure` : false si elle ne s'use pas.
   */
  function etat(armure) {
    const cat = categorie(armure);
    if (cat === 'aucune') return { categorie: cat, usure: false, stade: 3, nom: 'Sans armure', effet: '', ton: 'neutre', coups: 0, seuil: 0 };
    if (cat === 'legere') return { categorie: cat, usure: false, stade: 0, ...STADES[0], effet: 'Ne s\'use pas', coups: 0, seuil: 0 };
    const inscrit = nombre(armure?.durabilite?.max);
    const max = inscrit || DURABILITE[cat] || 0;
    const actuel = inscrit ? Math.min(max, nombre(armure?.durabilite?.current)) : max;
    const stade = !max ? 0 : actuel === 0 ? 3 : actuel >= max * 2 / 3 + 1 || actuel === max ? 0 : actuel >= max / 3 + 1 ? 1 : 2;
    return { categorie: cat, usure: max > 0, stade, ...STADES[stade], coups: stade === 0 ? max - actuel : 0, seuil: Math.max(1, Math.floor(max / 3)) };
  }

  /** Durabilité après 'coup', 'suivant' ou 'precedent' ; null : sans effet. */
  function appliquer(armure, action) {
    const avant = etat(armure);
    if (!avant.usure) return null;
    const max = nombre(armure?.durabilite?.max) || DURABILITE[avant.categorie];
    const valeurs = [max, Math.ceil(max * 2 / 3), Math.ceil(max / 3), 0];
    if (action === 'coup') {
      if (avant.stade !== 0) return null;
      return { max, current: avant.coups + 1 >= avant.seuil ? valeurs[1] : max - avant.coups - 1 };
    }
    if (action === 'suivant') return avant.stade < 3 ? { max, current: valeurs[avant.stade + 1] } : null;
    if (action === 'precedent') {
      if (avant.stade > 0) return { max, current: valeurs[avant.stade - 1] };
      return avant.coups > 0 ? { max, current: max - avant.coups + 1 } : null;
    }
    return null;
  }

  /** Ce que l'armure absorbe à son stade : « 1d4 + 1 » devient « 1d4 », puis « 1d4, divisé par 2 ». */
  function protection(armure) {
    const { stade, categorie: cat } = etat(armure);
    if (cat === 'aucune' || stade === 3) return '';
    const des = String(armure?.resistance || '').trim();
    if (/\d\s*d\s*\d/i.test(des)) return stade === 0 ? des : des.replace(/\s*[+-]\s*\d+\s*$/, '');
    return des;
  }

  const LIBELLES = { legere: 'légère', moyenne: 'moyenne', lourde: 'lourde' };
  function libelle(armure) {
    const cat = categorie(armure);
    return LIBELLES[cat] || (cat === 'aucune' ? 'aucune' : String(armure?.type || 'portée').replace(/^armure\s+/i, ''));
  }

  /** Esquive : la moitié de la Dextérité, plus ou moins 10 selon le poids. */
  function esquive(dexterite, armure, malus = 0) {
    return Math.max(0, Math.floor(nombre(dexterite) / 2) + (ESQUIVE[categorie(armure)] || 0) - malus);
  }

  // --- Dessin : pièces posées autour d'une silhouette ; jamais de casque. Le
  // chiffre est le stade auquel la pièce tombe (9 : elle tient jusqu'au bout).
  const PIECES = [
    ['M38 44 Q60 52 82 44 L86 74 Q82 96 78 100 L42 100 Q38 96 34 74 Z', 3], ['M36 42 Q20 42 16 62 Q26 68 35 62 Z', 2],
    ['M84 42 Q100 42 104 62 Q94 68 85 62 Z', 3], ['M15 72 L28 74 L26 98 L14 96 Z', 3], ['M105 72 L92 74 L94 98 L106 96 Z', 1],
    ['M13 100 L26 102 L24 118 L12 116 Z', 2], ['M107 100 L94 102 L96 118 L108 116 Z', 2], ['M42 104 L78 104 L81 116 L39 116 Z', 3],
    ['M40 144 L56 144 L55 162 L42 162 Z', 2], ['M80 144 L64 144 L65 162 L78 162 Z', 3], ['M42 172 L55 172 L55 200 L34 200 Z', 3],
    ['M78 172 L65 172 L65 200 L86 200 Z', 3]
  ];
  const FISSURES = ['M58 50 L64 64 L55 74 L62 92', 'M94 46 L90 54 L97 62', 'M70 148 L74 158', 'M44 62 L52 70 L46 82', 'M70 176 L72 190', 'M20 76 L22 90'];

  /** SVG de l'armure (couleurs : armures.css). */
  function dessin(armure) {
    const { stade, nom, categorie: cat, ton } = etat(armure);
    const pieces = cat === 'aucune' ? '' : PIECES.map(([trace, tombe]) =>
      `<path class="${stade >= tombe ? 'armure-tombee' : 'armure-piece'}" d="${trace}"/>`).join('');
    const fissures = stade === 1 || stade === 2
      ? `<g class="armure-fissures" stroke-width="${stade + 1.5}">${FISSURES.slice(0, stade * 3).map(trace => `<path d="${trace}"/>`).join('')}</g>` : '';
    return `<svg class="armure-dessin ton-${ton}" role="img" aria-label="Armure : ${nom.toLowerCase()}" viewBox="2 0 116 204">
      <g class="armure-corps"><circle cx="60" cy="20" r="14"/><path d="M36 42 L84 42 Q100 44 104 64 L108 118 L94 118 L86 74 L80 112 L82 200 L64 200 L60 126 L56 200 L38 200 L40 112 L34 74 L26 118 L12 118 L16 64 Q20 44 36 42 Z"/></g>${pieces}${fissures}</svg>`;
  }

  return Object.freeze({ STADES, categorie, etat, appliquer, protection, libelle, esquive, dessin });
});
