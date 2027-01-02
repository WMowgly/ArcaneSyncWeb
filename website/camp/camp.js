// camp/camp.js
// ---------------------------------------------------------------------------
// V2.8 — Le campement sur la télé. Les décors sont des images calculées à
// l'avance (rendu photoréaliste, voir LISEZMOI.txt) : la page ne fait que les
// poser les unes sur les autres, donc une télé peu puissante suffit.
//
//   const camp = await ouvrir(conteneur, { marges, surVue, fixe });
//       `marges(zone)` : ce qui cache l'image de près ; `surVue()` : la vue a changé.
//   camp.mettreAJour({ postes: { atelier: 1, repos: 2, … }, enPlace: ['forge'], classes: ['gemme', 'forge'] });
//       `postes` : niveau de chaque poste ; `enPlace` : améliorations de classe
//       achetées ; `classes` : les possibles, dans un ordre stable (leur place).
//   camp.voir('repos')     la vue s'approche de cette zone ; null : vue d'ensemble
//   camp.sous(x, y)        la zone sous un point de l'écran
//   camp.cadrer(anime)     après un changement de taille ou de panneaux
//   camp.animer(oui)       arrêt quand la vue n'est pas affichée
//
// images.json : taille de l'image, cadre de chaque couche, boucles, lueurs.
// ---------------------------------------------------------------------------
const ICI = new URL('.', import.meta.url).href;
const ORDRE = ['repos', 'atelier', 'feu', 'detente', 'securite'];      // du fond vers l'avant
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

export async function ouvrir(conteneur, { marges = () => ({}), surVue = () => {}, fixe = false } = {}) {
  const plan = await (await fetch(`${ICI}images.json`)).json(), [L, H] = plan.taille, E = plan.echelle, K = plan.toile || E;      // pixels par point : E pour les images, K pour les toiles
  const photos = new Map();
  const photo = nom => { if (!photos.has(nom)) photos.set(nom, attendre(`${ICI}images/${nom}.webp`)); return photos.get(nom); };
  const lieu = document.createElement('div');
  lieu.className = 'camp-plan';
  lieu.style.width = `${L}px`;
  lieu.style.height = `${H}px`;
  const papier = (l, h) => { const c = document.createElement('canvas'); c.width = l; c.height = h; return c; };
  const toile = () => { const c = papier(Math.round(L * K), Math.round(H * K)), d = c.getContext('2d'); d.scale(K, K); lieu.append(c); return d; };
  const fond = toile(), vif = toile();
  const [clairiere, flammes] = await Promise.all([photo('base'), photo('flammes')]);
  fond.drawImage(clairiere, 0, 0, L, H);
  conteneur.prepend(lieu);

  const teintes = { or: halo('255,176,84'), braise: halo('255,120,40'), bleu: halo('90,150,255'), vert: halo('110,255,160'), violet: halo('190,120,255'), blanc: halo('205,220,255') };
  const fumees = halo('128,134,150');
  let etat = { postes: {}, enPlace: [], classes: [] }, boucles = [], effets = [], couches = [], zone = null, premier = true, file = Promise.resolve();

  // --- Ce qui est en place -------------------------------------------------------------------
  const nomDe = (poste, niveau) => `${poste}${niveau}`;
  const placeDe = id => plan.places[Math.max(0, etat.classes.indexOf(id)) % plan.places.length];
  /** Les images à poser, du fond vers l'avant. */
  function liste() {
    const classes = etat.enPlace.filter(id => plan.classes[id]).map(id => {
      const c = plan.classes[id], [x, y] = id === 'cheval' ? plan.charrette : placeDe(id);
      return { nom: id, cadre: [x - c.pied[0], y - c.pied[1], c.taille[0], c.taille[1]], fond: y, boucles: c.boucles || [], effets: c.effets || [] };
    });
    // Un poste peut avoir un second morceau ailleurs dans le camp (« securiteb » : l'autre côté).
    const postes = ORDRE.flatMap(id => [id, `${id}b`].map(p => nomDe(p, etat.postes[id] || 0))).filter(nom => plan.couches[nom]).map(nom => ({ boucles: [], effets: [], ...plan.couches[nom], nom }));
    return [...postes, ...classes].sort((a, b) => a.fond - b.fond);
  }
  async function composer() {
    const voulues = liste();
    const images = await Promise.all(voulues.map(c => photo(c.nom)));
    const boucs = (await Promise.all(voulues.flatMap(c => c.boucles.map(async b => ({ ...b, x: c.cadre[0] + b.x, y: c.cadre[1] + b.y, image: await photo(b.nom), fond: c.fond }))))).sort((a, b) => a.fond - b.fond);
    const avant = new Set(couches);
    const nouvelles = voulues.filter(c => !avant.has(c.nom));
    fond.drawImage(clairiere, 0, 0, L, H);
    voulues.forEach((c, i) => fond.drawImage(images[i], ...c.cadre));
    boucs.forEach((b, i) => {          // le décor sous chaque boucle, gardé à part
      b.lp = Math.round(b.l * E); b.hp = Math.round(b.h * E); b.retard = voulues.some(c => c.effets.some(f => f.e === 'etincelles' && f.duree === b.duree)) ? 0 : i * 1.37;      // le marteau et ses étincelles ensemble
      b.relais = papier(b.lp, b.hp);
      const sx = Math.floor(b.x * K), sy = Math.floor(b.y * K), sl = Math.ceil((b.x + b.l) * K) - sx, sh = Math.ceil((b.y + b.h) * K) - sy;      // pixels entiers : le décor reste net
      b.socle = papier(sl, sh); b.sol = [sx / K, sy / K, sl / K, sh / K];
      b.socle.getContext('2d').drawImage(fond.canvas, -sx, -sy);
    });
    boucs.forEach(b => fond.drawImage(b.image, 0, 0, b.lp, b.hp, b.x, b.y, b.l, b.h));
    couches = voulues.map(c => c.nom);
    boucles = boucs;
    effets = voulues.flatMap(c => c.effets.map(f => ({ ...f, x: c.cadre[0] + f.x, y: c.cadre[1] + f.y })));
    vif.clearRect(0, 0, L, H);
    if (!premier && !fixe) nouvelles.forEach(c => { eclats.push({ x: c.cadre[0] + c.cadre[2] / 2, y: c.cadre[1] + c.cadre[3] * .55, l: c.cadre[2], h: c.cadre[3], t: null }); });
    premier = false;
    dessiner(performance.now() / 1000);
  }

  // --- Ce qui bouge --------------------------------------------------------------------------
  // Tout se pose en transparence, jamais en « lighter » : la couche animée est opaque par
  // endroits, et une lueur ajoutée y serait plus claire qu'à côté.
  const eclats = [];                     // poussière d'or à l'arrivée d'une nouveauté
  const salis = [];                      // rectangles à effacer à l'image suivante
  const poser = (image, x, y, l, h, force) => { if (force <= .004) return; vif.globalAlpha = Math.min(1, force); vif.drawImage(image, x - l / 2, y - h / 2, l, h); };
  const zoneDe = (x, y, l, h) => salis.push([Math.floor(x) - 2, Math.floor(y) - 2, Math.ceil(l) + 4, Math.ceil(h) + 4]);
  const vent = t => .6 * Math.sin(t * 7.3) + .3 * Math.sin(t * 12.7 + 1) + .25 * Math.sin(t * 23.1 + 2);
  const EFFETS = {
    /** Le feu : boucle calculée, étincelles qui montent. */
    feu(f, t) {
      const [l, h] = plan.flammes.taille, g = (f.h || 1) * .62, i = Math.floor(t * 24) % plan.flammes.images;
      const L2 = l * g, H2 = h * g;
      vif.globalAlpha = 1;
      vif.drawImage(flammes, (i % 8) * l, Math.floor(i / 8) * h, l, h, f.x - L2 / 2, f.y - H2 * plan.flammes.pied, L2, H2);
      poser(teintes.braise, f.x, f.y - 10, 980, 600, .15 + .05 * vent(t * .8));      // la clairière s'éclaire et s'assombrit
      poser(teintes.braise, f.x, f.y - 20, 300, 190, .2 + .05 * vent(t));
      for (let n = 0; n < 12; n++) {
        const p = (t * .32 + n * .618) % 1, a = n * 2.4;
        poser(teintes.or, f.x + Math.sin(a + p * 7) * (8 + 34 * p), f.y - 40 - p * 210 * g, 9 - 5 * p, 9 - 5 * p, (1 - p) * .9);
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
    /** Coups de marteau : trois par boucle, en mesure avec l'image. */
    etincelles(f, t) {
      const p = ((t / f.duree) % 1) * 3, d = ((p % 1) - .78) * f.duree / 3;
      if (d > 0 && d < .28) for (let i = 0; i < 12; i++) { const a = i * 2.4, v = 60 + (i * 37) % 70; poser(teintes.or, f.x + Math.cos(a) * v * d, f.y - Math.abs(Math.sin(a)) * v * 1.4 * d + 260 * d * d, 8, 8, 1 - d * 3.5); }
      zoneDe(f.x - 50, f.y - 50, 100, 90);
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
    lucioles.forEach(({ x, y, d }) => {
      const a = x + Math.sin(t * .23 + d) * 70 + Math.sin(t * .61 + d * 3) * 18, b = y + Math.cos(t * .31 + d * 2) * 34, f = Math.max(0, Math.sin(t * .9 + d * 5)) ** 2;
      poser(teintes.vert, a, b, 15, 15, .8 * f);
      if (f) zoneDe(a - 8, b - 8, 16, 16);
    });
  }
  // De près, ce qui est hors de l'écran ne se calcule pas (une fois l'approche finie).
  let vue = null, minuterieVue = null;
  const dansLaVue = ({ x, y, l, h }) => !vue || (x < vue[2] && x + l > vue[0] && y < vue[3] && y + h > vue[1]);
  function dessiner(t) {
    vif.globalAlpha = 1;
    salis.splice(0).forEach(r => vif.clearRect(...r));
    // Une boucle : son décor d'abord (sans la chose qui bouge), puis deux images voisines
    // fondues. Seize images suffisent à un mouvement lent.
    const visibles = boucles.filter(dansLaVue);
    visibles.forEach(b => { vif.drawImage(b.socle, ...b.sol); zoneDe(...b.sol); });
    visibles.forEach(b => {
      const k = (((t + b.retard) / b.duree) % 1) * b.n, i = Math.floor(k), reste = k - i;
      const d = b.relais.getContext('2d'), image = (j, force, mode) => { d.globalCompositeOperation = mode; d.globalAlpha = force; d.drawImage(b.image, (j % b.col) * b.lp, Math.floor(j / b.col) * b.hp, b.lp, b.hp, 0, 0, b.lp, b.hp); };
      d.globalCompositeOperation = 'source-over';
      d.clearRect(0, 0, b.lp, b.hp);
      image(i, 1 - reste, 'source-over');
      image((i + 1) % b.n, reste, 'lighter');
      vif.drawImage(b.relais, b.x, b.y, b.l, b.h);
    });
    effets.filter(f => dansLaVue({ x: f.x - 120, y: f.y - 300, l: 240, h: 360 })).forEach(f => EFFETS[f.e]?.(f, t));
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
    mettreAJour(nouvel) {
      file = file.then(async () => { etat = { postes: { ...nouvel.postes }, enPlace: [...nouvel.enPlace], classes: [...nouvel.classes] }; await composer(); if (zone) cadrer(); }).catch(erreur => console.error('Campement :', erreur));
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
    etat: () => ({ couches: [...couches], boucles: boucles.map(b => b.nom), zone, fixe })
  };
}
