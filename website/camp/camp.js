// camp/camp.js
// ---------------------------------------------------------------------------
// V2.8 — Le campement sur la télé. Les décors sont des images calculées à
// l'avance (rendu photoréaliste, voir LISEZMOI.txt) : la page ne fait que les
// poser les unes sur les autres, donc une télé peu puissante suffit.
//
//   const camp = await ouvrir(conteneur, { marges, surVue, fixe });
//       `dossier` : où sont les images ('camp', ou 'base' pour la base principale).
//       `marges(zone)` : ce qui cache l'image de près ; `surVue()` : la vue a changé.
//   camp.mettreAJour({ postes: { atelier: 1, repos: 2, … }, enPlace: ['forge'], classes: ['gemme', 'forge'] });
//       `postes` : niveau de chaque poste ; `enPlace` : améliorations de classe
//       achetées ; `classes` : les possibles, dans un ordre stable (leur place).
//       Avec { batir: 'repos' } en second, ce poste se construit sous les yeux :
//       l'ancien s'efface, les nouveaux objets se posent un par un. La promesse
//       rendue se termine avec l'animation.
//   camp.voir('repos')     la vue s'approche de cette zone ; null : vue d'ensemble
//   camp.sous(x, y)        la zone sous un point de l'écran
//   camp.cadrer(anime)     après un changement de taille ou de panneaux
//   camp.animer(oui)       arrêt quand la vue n'est pas affichée
//
// images.json : taille de l'image, cadre de chaque couche, boucles, lueurs.
// ---------------------------------------------------------------------------
const ICI = new URL('.', import.meta.url).href;
// Un niveau peut n'avoir que des effets, sans image à lui (`image: false`) : le décor de base le montre déjà.
const TAU = Math.PI * 2;

export const attendre = adresse => new Promise((bien, mal) => {
  const i = new Image();
  i.onload = () => bien(i);
  i.onerror = () => mal(new Error(`Image du campement absente : ${adresse}`));
  i.src = adresse;
});

/** Petite tache de lumière, dessinée une fois puis réutilisée. */
function halo(couleur) {
  const c = document.createElement('canvas'), d = c.getContext('2d');
  c.width = c.height = 64;
  const g = d.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, `rgb(${couleur})`);
  g.addColorStop(.25, `rgba(${couleur},.45)`);
  g.addColorStop(1, `rgba(${couleur},0)`);
  d.fillStyle = g;
  d.fillRect(0, 0, 64, 64);
  return c;
}

export async function ouvrir(conteneur, { marges = () => ({}), surVue = () => {}, fixe = false, dossier = 'camp' } = {}) {
  const LA = new URL(`../${dossier}/`, ICI).href;
  const plan = await (await fetch(`${LA}images.json`)).json(), [L, H] = plan.taille, E = plan.echelle, K = plan.toile || E;      // pixels par point : E pour les images, K pour les toiles
  const photos = new Map();
  const photo = nom => { if (!photos.has(nom)) photos.set(nom, attendre(`${LA}images/${nom}.webp`)); return photos.get(nom); };
  const lieu = document.createElement('div');
  lieu.className = 'camp-plan';
  lieu.style.width = `${L}px`;
  lieu.style.height = `${H}px`;
  const papier = (l, h) => { const c = document.createElement('canvas'); c.width = l; c.height = h; return c; };
  const toile = () => { const c = papier(Math.round(L * K), Math.round(H * K)), d = c.getContext('2d'); d.scale(K, K); lieu.append(c); return d; };
  const fond = toile(), vif = toile();
  const [clairiere, flammes] = await Promise.all([photo('base'), plan.flammes ? photo('flammes') : null]);
  fond.drawImage(clairiere, 0, 0, L, H);
  conteneur.prepend(lieu);

  const teintes = { or: halo('255,176,84'), braise: halo('255,120,40'), bleu: halo('90,150,255'), vert: halo('110,255,160'), violet: halo('190,120,255'), blanc: halo('205,220,255') };
  const fumees = halo('128,134,150');
  let etat = { postes: {}, enPlace: [], classes: [] }, boucles = [], caches = [], effets = [], couches = [], chantier = null, zone = null, premier = true, file = Promise.resolve();

  // --- Ce qui est en place -------------------------------------------------------------------
  const nomDe = (poste, niveau) => `${poste}${niveau}`;
  // Un niveau écrit avant d'être dessiné garde l'image du précédent.
  const dessinDe = (p, n) => { while (n >= 0 && !plan.couches[nomDe(p, n)]) n--; return n >= 0 && nomDe(p, n); };
  const placeDe = id => plan.places[Math.max(0, etat.classes.indexOf(id)) % plan.places.length];
  /** Les images à poser, du fond vers l'avant. */
  function liste() {
    const classes = etat.enPlace.filter(id => plan.classes[id]).map(id => {
      const c = plan.classes[id], [x, y] = id === 'cheval' ? plan.charrette : placeDe(id);
      return { nom: id, cadre: [x - c.pied[0], y - c.pied[1], c.taille[0], c.taille[1]], fond: y, boucles: c.boucles || [], effets: c.effets || [] };
    });
    // Un poste peut avoir un second morceau ailleurs dans le camp (« securiteb » : l'autre côté).
    const postes = Object.keys(etat.postes).flatMap(id => [id, `${id}b`].map(p => dessinDe(p, etat.postes[id] || 0))).filter(Boolean).map(nom => ({ boucles: [], effets: [], ...plan.couches[nom], nom }));
    return [...postes, ...classes].sort((a, b) => a.fond - b.fond);
  }
  async function composer(voulues = liste(), eclat = true) {
    const images = await Promise.all(voulues.map(c => c.image === false ? null : photo(c.nom)));
    const tous = (await Promise.all(voulues.flatMap(c => c.boucles.map(async b => ({ ...b, x: c.cadre[0] + b.x, y: c.cadre[1] + b.y, image: await photo(b.nom), fond: c.fond }))))).sort((a, b) => a.fond - b.fond);
    // `devant` : la grille ou la marmite, reposée par-dessus les flammes.
    const boucs = tous.filter(b => !b.devant);
    const avant = new Set(couches);
    const nouvelles = voulues.filter(c => !avant.has(c.nom));
    fond.drawImage(clairiere, 0, 0, L, H);
    voulues.forEach((c, i) => { if (images[i]) fond.drawImage(images[i], ...c.cadre); });
    boucs.forEach((b, i) => {          // le décor sous chaque boucle, gardé à part
      b.lp = Math.round(b.l * E); b.hp = Math.round(b.h * E); b.retard = i * 1.37;
      b.relais = papier(b.lp, b.hp);
      const sx = Math.floor(b.x * K), sy = Math.floor(b.y * K), sl = Math.ceil((b.x + b.l) * K) - sx, sh = Math.ceil((b.y + b.h) * K) - sy;      // pixels entiers : le décor reste net
      b.socle = papier(sl, sh); b.sol = [sx / K, sy / K, sl / K, sh / K];
      b.socle.getContext('2d').drawImage(fond.canvas, -sx, -sy);
    });
    boucs.forEach(b => fond.drawImage(b.image, 0, 0, b.lp, b.hp, b.x, b.y, b.l, b.h));
    couches = voulues.map(c => c.nom);
    boucles = boucs;
    caches = tous.filter(b => b.devant).map(b => { const lp = Math.round(b.l * E), hp = Math.round(b.h * E); return { ...b, lp, hp, retard: boucs.find(x => x.nom === b.devant)?.retard || 0, relais: papier(lp, hp) }; });
    effets = voulues.flatMap(c => c.effets.map(f => ({ ...f, x: c.cadre[0] + f.x, y: c.cadre[1] + f.y })));
    vif.clearRect(0, 0, L, H);
    if (eclat && !premier && !fixe) nouvelles.forEach(c => { eclats.push({ x: c.cadre[0] + c.cadre[2] / 2, y: c.cadre[1] + c.cadre[3] * .55, l: c.cadre[2], h: c.cadre[3], t: null }); });
    premier = false;
    dessiner(performance.now() / 1000);
  }

  // --- Un niveau gagné : le poste se construit -------------------------------------------------
  const CHUTE = .55, EFFACE = .6, FONDU = .5;      // secondes
  const pause = s => new Promise(fini => setTimeout(fini, s * 1000));
  const zero = (b, d, x, y) => d.drawImage(b.image, 0, 0, Math.round(b.l * E), Math.round(b.h * E), (x + b.x) * E, (y + b.y) * E, b.l * E, b.h * E);
  /** Les objets qu'apporte un niveau, découpés dans son image. */
  async function decouper(nom) {
    const c = plan.couches[nom], [x, y, l, h] = c.cadre, tout = papier(Math.round(l * E), Math.round(h * E)), d = tout.getContext('2d');
    const [image, plans, ...bs] = await Promise.all([photo(nom), photo(c.pieces.nom), ...c.boucles.filter(b => !b.devant).map(async b => ({ ...b, image: await photo(b.nom) }))]);
    d.drawImage(image, 0, 0, tout.width, tout.height);
    bs.forEach(b => zero(b, d, 0, 0));
    const m = papier(plans.width, plans.height), md = m.getContext('2d', { willReadFrequently: true });
    md.drawImage(plans, 0, 0);
    const { data } = md.getImageData(0, 0, m.width, m.height), P = tout.width / m.width, pieces = [];
    for (let k = 1; k <= c.pieces.n; k++) {
      let a = m.width, b = m.height, e = -1, f = -1;
      const trace = md.createImageData(m.width, m.height);
      for (let i = 0; i < m.width * m.height; i++) if (Math.round(data[i * 4] / 20) === k) {
        const u = i % m.width, v = Math.floor(i / m.width);
        trace.data[i * 4 + 3] = 255; a = Math.min(a, u); b = Math.min(b, v); e = Math.max(e, u); f = Math.max(f, v);
      }
      if (e < 0) continue;
      const petit = papier(m.width, m.height); petit.getContext('2d').putImageData(trace, 0, 0);
      const bord = 1, X0 = (a - bord) * P, Y0 = (b - bord) * P, lp = Math.ceil((e - a + 1 + 2 * bord) * P), hp = Math.ceil((f - b + 1 + 2 * bord) * P), piece = papier(lp, hp), q = piece.getContext('2d');
      q.drawImage(petit, -X0, -Y0, tout.width, tout.height);
      q.globalCompositeOperation = 'source-in';
      q.drawImage(tout, -X0, -Y0);
      pieces.push({ image: piece, x: x + X0 / E, y: y + Y0 / E, l: lp / E, h: hp / E });
    }
    return pieces;
  }
  async function batir(id) {
    const nom = nomDe(id, etat.postes[id]), neuf = plan.couches[nom], ici = [id, `${id}b`];
    const pieces = await decouper(nom), precedent = plan.couches[nomDe(id, etat.postes[id] - 1)];
    // Le chantier : tout le camp, avec ce que le poste garde de son niveau d'avant.
    const autres = liste().filter(c => !ici.some(p => c.nom === nomDe(p, etat.postes[id])));
    const garde = neuf.pieces.ajout && precedent ? [{ boucles: [], ...precedent, nom: nomDe(id, etat.postes[id] - 1), effets: [] }] : [];
    const vieux = papier(fond.canvas.width, fond.canvas.height);
    vieux.getContext('2d').drawImage(fond.canvas, 0, 0);
    await composer([...autres, ...garde].sort((a, b) => a.fond - b.fond), false);
    const pas = Math.min(.3, 2 / pieces.length), duree = EFFACE + pas * (pieces.length - 1) + CHUTE;
    chantier = { vieux, pieces, pas, t: null };
    await pause(duree + .25);
    // Posé : le vrai niveau reprend sa place, avec ses ombres, ses mouvements et ses lumières.
    const fini = papier(fond.canvas.width, fond.canvas.height), d = fini.getContext('2d');
    d.drawImage(fond.canvas, 0, 0); d.scale(K, K);
    pieces.forEach(p => d.drawImage(p.image, p.x, p.y, p.l, p.h));
    await Promise.all(neuf.boucles.map(b => photo(b.nom)));
    await composer(liste(), false);
    chantier = { vieux: fini, pieces: [], pas: 0, t: null, fin: true };
    eclats.push({ x: neuf.cadre[0] + neuf.cadre[2] / 2, y: neuf.cadre[1] + neuf.cadre[3] * .55, l: neuf.cadre[2], h: neuf.cadre[3], t: null });
    await pause(FONDU + .05);
    chantier = null;
    vif.clearRect(0, 0, L, H);
  }
  /** Ce qu'on voit du chantier : l'ancien s'efface, chaque objet tombe, rebondit, soulève un peu de terre. */
  function dessinerChantier(t) {
    const c = chantier;
    c.t ??= t;
    const s = t - c.t, reste = 1 - s / (c.fin ? FONDU : EFFACE);
    if (reste > 0) { vif.globalAlpha = Math.min(1, reste); vif.drawImage(c.vieux, 0, 0, L, H); zoneDe(0, 0, L, H); }
    c.pieces.forEach((p, i) => {
      const k = Math.min(1, (s - EFFACE - i * c.pas) / CHUTE);
      if (k <= 0) return;
      const haut = k < .6 ? 150 * (1 - (k / .6) ** 2) : 11 * Math.sin((k - .6) / .4 * Math.PI);
      vif.globalAlpha = Math.min(1, k * 4);
      vif.drawImage(p.image, p.x, p.y - haut, p.l, p.h);
      zoneDe(p.x, p.y - 155, p.l, p.h + 160);
      const z = (s - EFFACE - i * c.pas - CHUTE * .6) / .8;      // poussière et étincelles d'or à l'impact
      if (z <= 0 || z >= 1) return;
      const x = p.x + p.l / 2, y = p.y + p.h - Math.min(18, p.h * .15), r = Math.min(150, p.l * .5);
      for (let n = 0; n < 9; n++) {
        const a = n * .7 + i, e = r * (.5 + .7 * z), g = 26 + 34 * z;
        poser(fumees, x + Math.cos(a) * e, y + Math.sin(a) * e * .4 - 14 * z, g, g, .3 * (1 - z));
        poser(teintes.or, x + Math.cos(a * 1.7) * e * .9, y - Math.sin(z * Math.PI) * (30 + n * 7), 8, 8, .9 * (1 - z));
      }
      zoneDe(x - r * 1.3 - 40, y - r * .6 - 110, r * 2.6 + 80, r * 1.2 + 160);
    });
  }

  // --- Ce qui bouge --------------------------------------------------------------------------
  // Tout se pose en transparence, jamais en « lighter » : la couche animée est opaque par
  // endroits, et une lueur ajoutée y serait plus claire qu'à côté.
  const eclats = [];                     // poussière d'or à l'arrivée d'une nouveauté
  const salis = [];                      // rectangles à effacer à l'image suivante
  const poser = (image, x, y, l, h, force) => { if (force <= .004) return; vif.globalAlpha = Math.min(1, force); vif.drawImage(image, x - l / 2, y - h / 2, l, h); };
  const zoneDe = (x, y, l, h) => salis.push([Math.floor(x) - 2, Math.floor(y) - 2, Math.ceil(l) + 4, Math.ceil(h) + 4]);
  const vent = t => .6 * Math.sin(t * 7.3) + .3 * Math.sin(t * 12.7 + 1) + .25 * Math.sin(t * 23.1 + 2);
  /** Les flammes, boucle calculée à l'avance. */
  function bruler(f, t) {
    const [l, h] = plan.flammes.taille, g = (f.h || 1) * .62, i = Math.floor(t * 24) % plan.flammes.images, L2 = l * g * (f.l || 1), H2 = h * g;
    vif.globalAlpha = 1;
    vif.drawImage(flammes, (i % 8) * l, Math.floor(i / 8) * h, l, h, f.x - L2 / 2, f.y - H2 * plan.flammes.pied, L2, H2);
    zoneDe(f.x - L2 / 2, f.y - H2, L2, H2 * 1.1);
  }
  const EFFETS = {
    /** Le feu : la lumière qu'il donne, et ses étincelles. Les flammes : voir bruler(). */
    feu(f, t) {
      const g = (f.h || 1) * .62, H2 = plan.flammes.taille[1] * g;
      const q = f.halo || 1;      // dans un âtre, la lueur porte moins loin
      poser(teintes.braise, f.x, f.y - 10, 980 * q, 600 * q, .15 + .05 * vent(t * .8));      // la clairière s'éclaire et s'assombrit
      poser(teintes.braise, f.x, f.y - 20 * q, 300 * q, 190 * q, .2 + .05 * vent(t));
      for (let n = 0; n < 12 * q; n++) {
        const p = (t * .32 + n * .618) % 1, a = n * 2.4;
        poser(teintes.or, f.x + Math.sin(a + p * 7) * (8 + 34 * p) * q, f.y - 40 * q - p * 210 * g, 9 - 5 * p, 9 - 5 * p, (1 - p) * .9);
      }
      zoneDe(f.x - 490, f.y - 310, 980, 600);
      zoneDe(f.x - 170, f.y - H2 - 130, 340, H2 + 130);
    },
    fumee(f, t) {
      const h = f.h || 190, n = f.n || 6;
      for (let i = 0; i < n; i++) {
        const p = (t * (f.v || .09) + i / n) % 1, r = (f.r || 26) * (.5 + 2.2 * p);
        poser(fumees, f.x + Math.sin(t * .5 + i * 2) * 9 * p + 46 * p * p, f.y - h * p, r * 2, r * 2, (f.force || .16) * Math.sin(p * Math.PI) * (1 - .4 * p));
      }
      zoneDe(f.x - 90, f.y - h - 80, 230, h + 130);
    },
    /** Lanterne, bougie, gemme : la lueur respire. */
    lueur(f, t) {
      const r = f.r || 60, v = f.calme ? .5 + .5 * Math.sin(t * 1.7 + f.x) : .6 + .4 * vent(t * .6 + f.x);
      poser(teintes[f.c || 'or'], f.x, f.y, r * 2, r * 2, (f.force || .3) * (.72 + .28 * v));
      zoneDe(f.x - r, f.y - r, r * 2, r * 2);
    },
    bulles(f, t) {
      for (let i = 0; i < 6; i++) { const p = (t * .5 + i / 6) % 1; poser(teintes[f.c || 'vert'], f.x + Math.sin(i * 7 + t * 2) * 5, f.y - p * (f.h || 46), 6 + 5 * p, 6 + 5 * p, Math.sin(p * Math.PI) * .9); }
      zoneDe(f.x - 20, f.y - 70, 40, 90);
    },
    /** Poussière dans un rayon de lune : elle tombe sans se presser. */
    poussiere(f, t) {
      const nb = f.n || 22;
      for (let i = 0; i < nb; i++) {
        const p = (t * .035 + i * .618) % 1, a = i * 2.4, k = 1 - p;      // k : 1 en haut du rayon, 0 au sol
        const x = f.x + f.dx * k + Math.cos(a) * f.r * .8 + Math.sin(t * .4 + i) * 9, y = f.y + f.dy * k + Math.sin(a) * f.r * .45;
        poser(teintes.blanc, x, y, 5 + i % 3, 5 + i % 3, Math.sin(p * Math.PI) * (.35 + .35 * Math.sin(t * .9 + i * 5)));
      }
      const x = Math.min(f.x, f.x + f.dx) - f.r - 16, y = Math.min(f.y, f.y + f.dy) - f.r;
      zoneDe(x, y, Math.abs(f.dx) + 2 * f.r + 32, Math.abs(f.dy) + 2 * f.r);
    },
    goutte(f, t) {
      const p = (t % 2.6) / 2.6;
      if (p < .2) poser(teintes.blanc, f.x, f.y - 90 * (1 - (p / .2) ** 2), 5, 9, .8);
      else if (p < .7) { const k = (p - .2) / .5; vif.globalAlpha = .5 * (1 - k); vif.strokeStyle = '#bcd0ff'; vif.lineWidth = 1.5; vif.beginPath(); vif.ellipse(f.x, f.y, 4 + 26 * k, 2.4 + 15 * k, 0, 0, TAU); vif.stroke(); }
      zoneDe(f.x - 34, f.y - 100, 68, 122);
    },
    /** Dispositifs sonores : tous sonnent en même temps. */
    onde(f, t) {
      const p = (t % 4) / 1.5;
      if (p < 1) for (const q of [0, .22]) { const k = p - q; if (k <= 0) continue; vif.globalAlpha = .55 * (1 - p); vif.strokeStyle = '#7fb0ff'; vif.lineWidth = 2; vif.beginPath(); vif.ellipse(f.x, f.y, 110 * k, 63 * k, 0, 0, TAU); vif.stroke(); }
      poser(teintes.bleu, f.x, f.y - 12, 60, 60, p < 1 ? .9 * (1 - p) + .15 : .15);
      zoneDe(f.x - 114, f.y - 70, 228, 140);
    }
  };
  // Lucioles : toujours là, à la lisière.
  const lucioles = [...Array(16)].map((_, i) => ({ x: (i * 977) % L, y: H * (.12 + .8 * ((i * .618) % 1)), d: i * 1.7 }));
  function dessinerLucioles(t) {
    if (plan.lucioles === false) return;
    lucioles.forEach(({ x, y, d }) => {
      const a = x + Math.sin(t * .23 + d) * 70 + Math.sin(t * .61 + d * 3) * 18, b = y + Math.cos(t * .31 + d * 2) * 34, f = Math.max(0, Math.sin(t * .9 + d * 5)) ** 2;
      poser(teintes.vert, a, b, 15, 15, .8 * f);
      if (f) zoneDe(a - 8, b - 8, 16, 16);
    });
  }
  // De près, ce qui est hors de l'écran ne se calcule pas (une fois l'approche finie).
  let vue = null, minuterieVue = null;
  const dansLaVue = ({ x, y, l, h }) => !vue || (x < vue[2] && x + l > vue[0] && y < vue[3] && y + h > vue[1]);
  /** Une boucle à l'instant t : deux images voisines fondues. */
  function jouer(b, t) {
    const k = (((t + b.retard) / b.duree) % 1) * b.n, i = Math.floor(k), reste = k - i;
    const d = b.relais.getContext('2d'), image = (j, force, mode) => { d.globalCompositeOperation = mode; d.globalAlpha = force; d.drawImage(b.image, (j % b.col) * b.lp, Math.floor(j / b.col) * b.hp, b.lp, b.hp, 0, 0, b.lp, b.hp); };
    d.globalCompositeOperation = 'source-over';
    d.clearRect(0, 0, b.lp, b.hp);
    image(i, 1 - reste, 'source-over');
    image((i + 1) % b.n, reste, 'lighter');
    vif.globalAlpha = 1;
    vif.drawImage(b.relais, b.x, b.y, b.l, b.h);
  }
  function dessiner(t) {
    vif.globalAlpha = 1;
    salis.splice(0).forEach(r => vif.clearRect(...r));
    // Une boucle : son décor d'abord (sans la chose qui bouge), puis deux images voisines
    // fondues. Seize images suffisent à un mouvement lent.
    const visibles = boucles.filter(dansLaVue);
    visibles.forEach(b => { vif.drawImage(b.socle, ...b.sol); zoneDe(...b.sol); });
    visibles.forEach(b => jouer(b, t));
    // Les flammes, puis ce qui est suspendu devant, puis les lueurs, la fumée, les étincelles.
    const proches = effets.filter(f => dansLaVue({ x: f.x - 120, y: f.y - 300, l: 240, h: 360 }));
    proches.filter(f => f.e === 'feu').forEach(f => bruler(f, t));
    caches.filter(dansLaVue).forEach(b => { jouer(b, t); zoneDe(b.x, b.y, b.l, b.h); });
    proches.forEach(f => EFFETS[f.e]?.(f, t));
    if (chantier) dessinerChantier(t);
    dessinerLucioles(t);
    for (let i = eclats.length - 1; i >= 0; i--) {
      const q = eclats[i]; q.t ??= t;
      const p = (t - q.t) / 2.4;
      if (p >= 1) { eclats.splice(i, 1); continue; }
      poser(teintes.or, q.x, q.y, q.l * 1.1, q.h * 1.1, .55 * (1 - p) ** 2);
      for (let n = 0; n < 40; n++) { const a = n * 2.399, r = Math.sqrt(n / 40); poser(teintes.or, q.x + Math.cos(a) * r * q.l * .5, q.y + Math.sin(a) * r * q.h * .42 - 90 * p, 13, 13, Math.sin(Math.min(1, p * 1.2 + (n % 5) * .05) * Math.PI) * .9); }
      zoneDe(q.x - q.l * .6, q.y - q.h * .6 - 100, q.l * 1.2, q.h * 1.2 + 110);
    }
    vif.globalAlpha = 1;
  }

  // --- La vue : d'ensemble, ou approchée d'une zone ------------------------------------------------
  function cadreDe(id) {
    if (plan.zones[id]) return plan.zones[id];
    const c = plan.classes[id];
    if (!c || !etat.classes.includes(id)) return null;
    const [x, y] = placeDe(id);
    return [x - 260, y - 300, 520, 400];
  }
  let pose = [0, 0, 1];
  function cadrer(anime = true) {
    const l = Math.max(1, conteneur.clientWidth), h = Math.max(1, conteneur.clientHeight), cadre = zone && cadreDe(zone);
    const { gauche = 0, droite = 0, haut = 0, bas = 0 } = cadre ? marges(zone) : {};      // ce que cachent l'en-tête et la fiche
    let e, x, y;
    if (cadre) {
      const [cx, cy, cl, ch] = cadre;
      e = Math.max(l / L, h / H, Math.min((l - gauche - droite) / cl, (h - haut - bas) / ch));
      x = cx + cl / 2 - (gauche - droite) / 2 / e; y = cy + ch / 2 - (haut - bas) / 2 / e;
    } else { e = Math.max(l / L, h / H); x = L / 2; y = H / 2; }
    // Jamais de bord visible.
    const dx = Math.min(0, Math.max(l - L * e, l / 2 - x * e)), dy = Math.min(0, Math.max(h - H * e, h / 2 - y * e));
    pose = [dx, dy, e];
    surVue();
    lieu.style.transition = anime && !fixe ? '' : 'none';
    vue = null;
    clearTimeout(minuterieVue);
    if (cadre) minuterieVue = setTimeout(() => { vue = [-dx / e, -dy / e, (l - dx) / e, (h - dy) / e]; }, 1700);
    lieu.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${e.toFixed(4)})`;
  }

  let actif = true, image = 0, dernier = 0;
  const tourner = ms => {
    image = actif && !fixe ? requestAnimationFrame(tourner) : 0;
    if (ms - dernier < 30) return;                         // trente images par seconde, pas plus
    dernier = ms;
    dessiner(ms / 1000);
  };
  const observateur = new ResizeObserver(() => cadrer(false));
  observateur.observe(conteneur);
  await composer();
  cadrer(false);
  image = fixe ? 0 : requestAnimationFrame(tourner);

  return {
    mettreAJour(nouvel, { batir: id } = {}) {
      file = file.then(async () => {
        const suivant = { postes: { ...nouvel.postes }, enPlace: [...nouvel.enPlace], classes: [...nouvel.classes] };
        if (JSON.stringify(suivant) === JSON.stringify(etat)) return;
        etat = suivant;
        if (id && !fixe && plan.couches[nomDe(id, etat.postes[id])]?.pieces) await batir(id);
        else await composer();
        if (zone) cadrer();
      }).catch(erreur => { console.error('Campement :', erreur); chantier = null; return composer().catch(() => {}); });
      return file;
    },
    voir(id) { zone = id || null; cadrer(); },
    cadrer,
    /** Point que désigne l'étiquette d'une zone, en pixels dans le conteneur, une fois la vue posée. */
    point(id) {
      const q = plan.etiquettes[id] || (plan.classes[id] && etat.classes.includes(id) ? placeDe(id).map((v, i) => v - (i ? 200 : 0)) : null);
      return q && [pose[0] + q[0] * pose[2], pose[1] + q[1] * pose[2]];
    },
    /** Côté de l'image où se trouve une zone : la fiche se met de l'autre. */
    aGauche(id) { const c = cadreDe(id); return !c || c[0] + c[2] / 2 < L / 2; },
    /** Zone dont le centre est le plus proche d'un point de l'écran. */
    sous(px, py) {
      const r = lieu.getBoundingClientRect(), x = (px - r.left) * L / r.width, y = (py - r.top) * H / r.height;
      return [...Object.keys(plan.zones), ...etat.enPlace.filter(id => plan.classes[id] && id !== 'cheval')].map(id => {
        const [a, b, l, h] = plan.zones[id] || placeDe(id).map((v, i) => v - (i ? 180 : 100)).concat(200, 220);
        return [id, Math.hypot((x - a - l / 2) / l, (y - b - h / 2) / h)];
      }).filter(([, d]) => d < .62).sort((a, b) => a[1] - b[1])[0]?.[0] || null;
    },
    animer(oui) { if (oui === actif) return; actif = oui; if (oui && !image && !fixe) image = requestAnimationFrame(tourner); },
    etat: () => ({ couches: [...couches], boucles: boucles.map(b => b.nom), zone, fixe, chantier: !!chantier })
  };
}
