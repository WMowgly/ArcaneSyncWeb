// camp3d/ameliorations.js
// ---------------------------------------------------------------------------
// V2.8 — Ce que chaque amélioration du camp (campement.js) ajoute à la scène.
// Une fonction par identifiant ; elle rend un groupe posé à l'origine, tourné
// vers +z (le feu). L'endroit où il va est choisi par scene.js.
// `userData.lumiere` : { couleur, force, x, y, z }, une des lumières du camp.
// ---------------------------------------------------------------------------
import { T, hasard, matiere, unie, METAL, pose, maille, boite, cylindre, poteau, corde, toile, tourne, groupe, modele, peinte, lueur, flamme, bougie, etincelles } from './outils.js';

const PI = Math.PI;
const bois = (teinte = '#c9b09a') => matiere('planches', { teinte });
const ecorce = (teinte = '#b8a08c') => matiere('ecorce', { teinte });
const avecLumiere = (objet, lumiere) => { objet.userData.lumiere = lumiere; return objet; };

// --- Campement : ce qui se transporte ---------------------------------------------------------------
function tente(teinte, graine) {
  const r = hasard(graine), L = 2.5, H = 1.55, l = 1.15;
  const drap = matiere('toile', { teinte, side: T.DoubleSide, relief: .8 });
  const pan = cote => toile((u, v) => {
    const z = (u - .5) * L, creux = Math.sin(u * PI) * Math.sin(v * PI) * .11 + Math.sin(u * 19 + graine) * .012 * v;
    const faite = H - Math.sin(u * PI) * .07;
    return [cote * (v * l - creux * .55), faite * (1 - v) + .02 - creux * .25 + (v > .97 ? 0 : 0), z];
  }, drap, [4, 3], 22);
  // Entrée : deux rabats, l'un tiré sur le côté.
  const rabat = (cote, ouvert) => toile((u, v) => {
    const bas = cote * l * (1 - u * (ouvert ? .42 : .9)), haut = cote * .02;
    return [haut + (bas - haut) * v, H * (1 - v) + .02, L / 2 + .02 + Math.sin(u * 9 + v * 3) * .035 * v + (ouvert ? u * v * .22 : 0)];
  }, drap, [1.6, 2], 12);
  const fond = toile((u, v) => [(u - .5) * 2 * l * v, H * (1 - v) + .02, -L / 2], drap, [3, 2], 6);
  const mat = ecorce(), g = groupe(pan(1), pan(-1), rabat(1, false), rabat(-1, true), fond,
    poteau([0, 0, L / 2 + .05], [0, H + .18, L / 2 + .05], .035, mat), poteau([0, 0, -L / 2], [0, H + .12, -L / 2], .035, mat));
  [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(([x, z]) => {
    const p = [x * (l + .55 + r(0, .15)), .04, z * (L / 2 + .25)];
    g.add(corde([x * .5, H * .58, z * L / 2], p, .02, .009), poteau([p[0], -.08, p[2]], [p[0] + x * .07, .2, p[2]], .022, mat));
  });
  g.add(corde([0, H + .1, L / 2], [0, .05, L / 2 + 1.25], .02, .009), poteau([0, -.08, L / 2 + 1.25], [0, .2, L / 2 + 1.33], .022, mat));
  return g;
}
function couchage(teinte) {
  const drap = matiere('toile', { teinte, relief: 1.2 });
  return groupe(
    toile((u, v) => [(u - .5) * .72, .09 + Math.sin(u * PI) * .07 + Math.sin(v * 31 + u * 4) * .012, (v - .5) * 1.75], drap, [2, 5], 16),
    boite(.74, .09, 1.78, drap, { y: .05 }),
    pose(cylindre(.14, .14, .62, matiere('toile', { teinte: '#e6dcc6' })), { y: .19, z: -.72, rz: PI / 2, e: [.8, 1, 1.1] }));
}
async function tentes() {
  const lanterne = await modele('wooden_lantern_01', { h: .42, x: 1.75, z: 1.55, ry: .5 });
  return avecLumiere(groupe(
    pose(tente('#e2cfa6', 3), { x: 1.15, ry: -.12 }), pose(tente('#a7ad8c', 8), { x: -1.9, z: .55, ry: .34 }),
    pose(couchage('#8d4a3c'), { x: 1.15, z: .75, ry: -.1 }), pose(couchage('#5d6f8a'), { x: -1.65, z: 1.25, ry: .34 }),
    lanterne, bougie(1.75, .13, 1.55, 1.6)), { couleur: '#ffb066', force: 5, x: 1.1, y: .85, z: .5 });
}

/** Corde tendue autour du lieu, clochettes et boîtes qui s'entrechoquent ; `tour` : sommets [x, z]. */
function piege(tour) {
  const g = new T.Group(), r = hasard(21), mat = ecorce(), points = [];
  tour.slice(1).forEach(([x, z], k) => {
    const [a, c] = tour[k], n = Math.round(Math.hypot(x - a, z - c) / 2.3);
    for (let i = k ? 1 : 0; i <= n; i++) points.push([a + (x - a) * i / n + r(-.1, .1), .62 + r(-.05, .06), c + (z - c) * i / n + r(-.1, .1)]);
  });
  points.forEach(([x, y, z], i) => {
    g.add(poteau([x, -.1, z], [x + r(-.06, .06), y + .14, z + r(-.06, .06)], .045, mat));
    if (!i) return;
    const a = points[i - 1];
    g.add(corde(a, [x, y, z], .09, .018));
    [.3, .52, .74].forEach((k, n) => {
      const cloche = (i + n) % 3 ? tourne([[.005, .1], [.03, .095], [.042, .05], [.062, .004], [.055, 0]], METAL.laiton()) : cylindre(.045, .045, .11, METAL.fer());
      pose(cloche, { x: a[0] + (x - a[0]) * k, y: a[1] + (y - a[1]) * k - .25 - Math.sin(k * PI) * .085, z: a[2] + (z - a[2]) * k, rz: r(-.25, .25), e: 2 });
      g.add(cloche);
    });
  });
  return g;
}

/** Trépied et marmite sur le feu ; la table est posée à part (voir scene.js). */
async function cantine() {
  const sommet = [0, 2.05, 0], pieds = [0, 1, 2].map(i => i * PI * 2 / 3 + .5), mat = ecorce('#9a8370');
  const trepied = groupe(pieds.map(a => poteau([Math.cos(a) * 1.08, 0, Math.sin(a) * 1.08], [Math.cos(a) * -.1, 2.2, Math.sin(a) * -.1], .036, mat)),
    corde(sommet, [0, 1.5, 0], 0, .012, METAL.fer()), await modele('brass_pot_01', { h: .4, y: 1.06 }),
    maille(new T.TorusGeometry(.19, .009, 6, 20, PI), METAL.fer(), { y: 1.33, e: [1, 1, 1] }));
  const table = await modele('wooden_table_02', { h: .78, e: [1.35, 1, 1.05] });
  const dessus = .785, t = groupe(table,
    await modele('wooden_bowl_01', { e: .85, x: -.5, y: dessus, z: .16 }), await modele('wooden_bowl_01', { e: .7, x: -.16, y: dessus, z: -.14, ry: 2 }),
    await modele('brass_goblets', { e: .9, x: .22, y: dessus, z: .1 }), await modele('wicker_basket_01', { x: .58, y: dessus, z: -.1, ry: .4 }),
    await modele('food_apple_01', { x: .52, y: dessus + .05, z: -.1 }), await modele('food_apple_01', { x: .62, y: dessus + .05, z: -.06, ry: 2 }), await modele('food_apple_01', { x: .58, y: dessus + .1, z: -.11, ry: 1 }),
    await modele('wine_barrel_01', { x: -1.35, z: -.3, ry: 2.4 }), await modele('wooden_bucket_01', { x: 1.15, z: .15, ry: 1 }),
    await modele('wooden_stool_01', { mat: bois('#9a7a60'), x: -.35, z: .8, ry: .6 }), await modele('wooden_stool_01', { mat: bois('#9a7a60'), x: .55, z: .85, ry: 2 }));
  trepied.name = 'feu'; t.name = 'table';
  return groupe(trepied, t);
}

// --- Verrerie de l'alchimiste ---
const verre = () => unie('#cfe3df', { transparent: true, opacity: .28, roughness: .05, metalness: .1, depthWrite: false, side: T.DoubleSide });
function fiole(couleur, place, rond = true) {
  const p = rond ? [[.001, 0], [.055, .004], [.088, .05], [.085, .095], [.045, .14], [.022, .165], [.022, .25], [.032, .26]] : [[.001, 0], [.05, .002], [.052, .01], [.05, .17], [.024, .2], [.024, .25], [.032, .26]];
  const liquide = p.slice(0, rond ? 4 : 4).map(([x, y]) => [x * .9, y * (rond ? .95 : .7) + .004]);
  liquide.push([.001, liquide[3][1]]);
  const g = groupe(tourne(liquide, unie(couleur, { emissive: couleur, emissiveIntensity: .55, roughness: .2 }), null, 18), tourne(p, verre(), null, 18),
    cylindre(.02, .017, .045, unie('#8d6a44'), { y: .27 }), lueur(couleur, .4, .22, { y: .07 }));
  return pose(g, place);
}
async function atelier() {
  const y = .8, cuivre = METAL.cuivre();
  const alambic = groupe(tourne([[.001, 0], [.13, .01], [.17, .1], [.13, .22], [.05, .29], [.05, .33], [.085, .37], [.07, .43], [.001, .46]], cuivre),
    maille(new T.TubeGeometry(new T.CatmullRomCurve3([[0, .42, 0], [.16, .47, 0], [.32, .36, 0], [.42, .2, 0], [.44, .1, 0]].map(p => new T.Vector3(...p))), 20, .014, 8), cuivre),
    flamme(.1, .12, { y: -.1 }, { graine: 4 }));
  return avecLumiere(groupe(
    await modele('wooden_table_02', { h: y - .005, e: [1.5, 1, 1.1] }),
    pose(alambic, { x: -.42, y: y + .09 }), maille(new T.TorusGeometry(.13, .012, 6, 20), METAL.fer(), { x: -.42, y: y + .08, rx: PI / 2 }),
    ...[0, 2.1, 4.2].map(a => poteau([-.42 + Math.cos(a) * .14, y, Math.sin(a) * .14], [-.42 + Math.cos(a) * .13, y + .09, Math.sin(a) * .13], .008, METAL.fer())),
    fiole('#3fd07a', { x: .03, y, z: .16, e: 1.15 }), fiole('#a64fe0', { x: .22, y, z: -.1, e: 1.3 }, false), fiole('#ff8a2a', { x: .38, y, z: .18 }), fiole('#3aa7e8', { x: .5, y, z: -.14, e: 1.2 }),
    await modele('book_encyclopedia_set_01', { piece: 0, x: .7, y, z: .08, rx: -PI / 2, e: 1 }), await modele('wooden_candlestick', { h: .24, x: -.72, y, z: -.16 }), bougie(-.72, y + .24, -.16),
    await modele('wooden_crate_02', { x: 1.25, z: -.1, ry: .25, h: .42 }), await modele('wooden_bowl_01', { x: .75, y, z: -.18, e: .5 }),
    await modele('wooden_stool_01', { mat: bois('#9a7a60'), x: -.15, z: .75 }), await modele('jug_01', { x: 1.25, y: .42, z: -.3, mat: unie('#8a5a3c', { roughness: .8 }) })), { couleur: '#7fe0a0', force: 3, x: .2, y: 1.3, z: .5 });
}

// --- Base des aventuriers : améliorations de classe, fixes -----------------------------------------------------------
const runes = (couleur, cle) => peinte(`runes ${cle}`, 1024, 128, (c, l, h) => {
  c.clearRect(0, 0, l, h);
  const r = hasard(cle.length * 31 + 7);
  c.strokeStyle = couleur; c.lineWidth = 9; c.lineCap = 'round'; c.shadowColor = couleur; c.shadowBlur = 14;
  for (let i = 0; i < 16; i++) {
    const x = i * 64 + 18;
    c.beginPath(); c.moveTo(x + 14, 24); c.lineTo(x + 14, 104);
    for (let k = 0; k < 2; k++) { const y = r(28, 90); c.moveTo(x + 14, y); c.lineTo(x + 14 + (r() < .5 ? -14 : 16), y + r(-22, 22)); }
    c.stroke();
  }
});
const anneauRunes = (couleur, cle, r1, r2, place) => {
  const g = new T.RingGeometry(r1, r2, 72, 1), uv = g.attributes.uv, p = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (i % 73) / 72 * 2, Math.hypot(p.getX(i), p.getY(i)) > (r1 + r2) / 2 ? 1 : 0);
  return pose(new T.Mesh(g, new T.MeshBasicMaterial({ map: runes(couleur, cle), transparent: true, blending: T.AdditiveBlending, depthWrite: false })), { rx: -PI / 2, ...place });
};
const pierre = (teinte = '#b9b4ab') => matiere('pierre', { teinte });
const roche = (teinte = '#d4d0c8') => matiere('roche', { teinte });

async function gemme() {
  const cristal = (h, l) => { const g = new T.Mesh(new T.OctahedronGeometry(1, 0), unie('#6a5cff', { emissive: '#4536ff', emissiveIntensity: 1.3, roughness: .08, metalness: .15, flatShading: true })); g.scale.set(l, h, l); g.castShadow = true; return g; };
  const coeur = pose(groupe(cristal(.42, .2), lueur('#7c6bff', 2.3, .85)), { y: 1.95 });
  coeur.userData.tourne = .5; coeur.userData.flotte = .07;
  const eclats = pose(groupe([0, 1, 2, 3, 4].map(i => pose(cristal(.1, .045), { x: Math.cos(i * 1.257) * .55, y: Math.sin(i * 2.2) * .16, z: Math.sin(i * 1.257) * .55, rz: .4 * i }))), { y: 1.95 });
  eclats.userData.tourne = -.35;
  const socle = groupe(cylindre(.95, 1.05, .2, roche(), { y: .1 }, 8), cylindre(.62, .7, .22, roche(), { y: .31 }, 8), cylindre(.3, .4, .7, roche('#e6e2da'), { y: .76 }, 8), cylindre(.44, .32, .16, roche(), { y: 1.18 }, 8));
  const griffes = [0, 1, 2, 3].map(i => i * PI / 2 + .4).map(a => maille(new T.TubeGeometry(new T.CatmullRomCurve3([[.34, 1.22], [.5, 1.45], [.42, 1.72], [.26, 1.84]].map(([d, y]) => new T.Vector3(Math.cos(a) * d, y, Math.sin(a) * d))), 12, .024, 6), METAL.laiton()));
  return avecLumiere(groupe(socle, griffes, coeur, eclats, anneauRunes('#8f7dff', 'mage', 1.15, 1.5, { y: .03 }),
    pose(etincelles(40, { couleur: '#8f80ff', taille: .05, rayon: .9, haut: 2.4, vitesse: .35 }), { y: .2 }),
    await modele('book_encyclopedia_set_01', { piece: 1, x: -.72, y: .2, z: .42, rx: -PI / 2, ry: .4 }), await modele('wooden_candlestick', { x: .74, y: .2, z: .38 }), bougie(.74, .42, .38)),
  { couleur: '#8a78ff', force: 16, x: 0, y: 2, z: .5 });
}

async function commerce() {
  const P = bois('#c4a686'), m = ecorce(), L = 2.9, rayures = peinte('rayures', 256, 32, (c, l, h) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#e9dcc0' : '#8e2a22'; c.fillRect(i * l / 8, 0, l / 8 + 1, h); } });
  const drap = new T.MeshStandardMaterial({ map: rayures, normalMap: matiere('toile').normalMap, roughness: 1, side: T.DoubleSide });
  const auvent = toile((u, v) => [(u - .5) * (L + .5), 2.35 - v * .62 - Math.sin(v * PI) * .09 - Math.sin(u * PI * 4) ** 2 * .03 * v, -.75 + v * 1.75], drap, [1, 1], 30);
  const frange = toile((u, v) => [(u - .5) * (L + .5), 1.73 - v * .2 * (.55 + .45 * Math.abs(Math.cos(u * PI * 8))) - Math.sin(u * PI * 4) ** 2 * .03, 1 + Math.sin(u * 40) * .012], drap, [1, 1], 48);
  const y = .96;
  return avecLumiere(groupe(auvent, frange,
    [-1, 1].flatMap(x => [poteau([x * L / 2, 0, -.72], [x * L / 2, 2.4, -.72], .045, m, .9), poteau([x * L / 2, 0, .8], [x * L / 2, 1.85, .8], .045, m, .9)]),
    boite(L, .07, .72, P, { y: y - .035, z: .38 }), boite(L - .1, .82, .05, P, { y: .45, z: .7 }), boite(.05, .85, .6, P, { x: -L / 2 + .08, y: .44, z: .38 }), boite(.05, .85, .6, P, { x: L / 2 - .08, y: .44, z: .38 }),
    toile((u, v) => [(u - .5) * 1.1, y + .012 - Math.max(0, v - .6) * .9, .05 + Math.min(v, .6) * 1.13 + (v > .6 ? .012 : 0)], matiere('toile', { teinte: '#6a3f6e', side: T.DoubleSide }), [3, 3], 20),
    await modele('treasure_chest', { x: -.95, y, z: .36, e: .62, ry: .25 }), await modele('brass_goblets', { x: -.15, y: y + .02, z: .3 }), await modele('brass_pot_02', { x: .28, y: y + .02, z: .36 }),
    await modele('wicker_basket_01', { x: .9, y, z: .36, e: 1.2, ry: .2 }), ...await Promise.all([[.82, .3], [.95, .36], [.88, .44], [1, .28], [.92, .35]].map(([x, z], i) => modele('food_apple_01', { x, y: y + .07 + (i === 4 ? .07 : 0), z, ry: i }))),
    await modele('jug_01', { x: .55, y, z: .3, mat: unie('#7a4a30', { roughness: .75 }) }),
    await modele('wine_barrel_01', { x: 1.95, z: .15, ry: 1 }), await modele('wooden_crate_02', { x: -2, z: .1, ry: 1.35 }), await modele('wooden_crate_02', { x: -2.02, y: .46, z: .05, ry: 1.7, e: .75 }),
    await modele('wooden_lantern_01', { x: -1.2, y: 1.28, z: .82, e: .8 }), corde([-1.2, 1.98, .82], [-1.2, 1.7, .82], 0, .006), bougie(-1.2, 1.38, .82, 1.5)), { couleur: '#ffb766', force: 9, x: -.3, y: 1.55, z: .55 });
}

async function recueil() {
  const r = roche('#e9e4d8'), blanc = matiere('toile', { teinte: '#f4eee0', side: T.DoubleSide, relief: .5 }), m = bois('#a8886c');
  const arche = [[-1.15, 0], [-1.15, 1.35], [-.95, 1.95], [-.45, 2.4], [0, 2.55], [.45, 2.4], [.95, 1.95], [1.15, 1.35], [1.15, 0]];
  const pierres = arche.slice(1).map(([x, y], i) => { const [a, b] = arche[i], d = Math.hypot(x - a, y - b); return boite(.34, d + .1, .38, r, { x: (a + x) / 2, y: (b + y) / 2, z: -.55, rz: -Math.atan2(x - a, y - b) }); });
  const livre = pose(groupe(toile((u, v) => { const x = (u - .5) * .66; return [x, .035 + Math.abs(Math.sin(Math.abs(x) * 7)) * .035, (v - .5) * .44]; }, unie('#efe3c4', { side: T.DoubleSide, roughness: .95 }), [1, 1], 20), boite(.7, .025, .48, matiere('cuir', { teinte: '#8a4a30' }), { y: .012 })), { y: 1.13, z: .17, rx: .42 });
  const pupitre = groupe(cylindre(.2, .28, .1, m, { y: .24 }, 8), cylindre(.06, .08, .85, m, { y: .7 }, 8), boite(.72, .05, .5, m, { y: 1.1, z: .17, rx: .42 }), livre);
  const bougies = [[-.85, .2, .35, .22], [-.68, .2, .5, .14], [-.95, .2, .58, .1], [.82, .2, .42, .2], [.98, .2, .28, .12], [.7, .2, .6, .1], [-.5, .2, .72, .08], [.48, .2, .74, .13]];
  return avecLumiere(groupe(cylindre(1.5, 1.6, .2, roche(), { y: .1 }, 10), pierres, pupitre,
    toile((u, v) => [(u - .5) * .62, 2.2 - v * 1.35, -.34 + Math.sin(u * PI * 3) * .03 * (v + .3)], blanc, [2, 4], 18),
    (() => { const o = METAL.laiton(); return groupe(boite(.05, .55, .03, o, { y: 1.62, z: -.27 }), boite(.34, .05, .03, o, { y: 1.72, z: -.27 }), maille(new T.TorusGeometry(.13, .014, 8, 26), o, { y: 1.72, z: -.27 })); })(),
    bougies.flatMap(([x, y, z, h]) => [cylindre(.032, .034, h, unie('#eee2c8', { roughness: .6, emissive: '#5a3008', emissiveIntensity: .5 }), { x, y: y + h / 2, z }), bougie(x, y + h, z)]),
    await modele('brass_candleholders', { piece: 0, x: 1.05, y: .2, z: -.2 }), await modele('wooden_stool_01', { mat: bois('#9a7a60'), x: .05, z: 1.75, e: [1, .6, 1] }),
    pose(etincelles(26, { couleur: '#ffe7ae', taille: .04, rayon: 1.1, haut: 2.6, vitesse: .2 }), { y: .3 })), { couleur: '#ffe2a8', force: 14, x: 0, y: 1.7, z: .55 });
}

/** Rayon de lumière : un cône qui s'efface vers le bas. */
const rayon = (couleur, r, h, force, place) => {
  const g = new T.CylinderGeometry(r * .35, r, h, 40, 1, true);
  return pose(new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { c: { value: new T.Color(couleur) }, f: { value: force } },
    vertexShader: 'varying vec3 n, v; varying float y; void main(){ y = uv.y; vec4 m = modelViewMatrix * vec4(position, 1.); n = normalize(normalMatrix * normal); v = vec3(0., 0., 1.); gl_Position = projectionMatrix * m; }',
    fragmentShader: 'uniform vec3 c; uniform float f; varying vec3 n, v; varying float y; void main(){ float b = pow(abs(dot(n, v)), 2.5); gl_FragColor = vec4(c, b * f * smoothstep(0., .25, y) * (1. - y * .75)); }' })), place);
};
async function autel() {
  const r = roche('#dcd6c8'), or = unie('#d8a84a', { metalness: 1, roughness: .28, emissive: '#4a2c05', emissiveIntensity: .5 });
  const nappe = toile((u, v) => { const z = (v - .5) * 1.9, a = Math.abs(z) - .46; return [(u - .5) * .62 + (a > 0 ? Math.sin(u * 11) * .012 : 0), 1.085 - Math.max(0, a), Math.sign(z) * Math.min(Math.abs(z), .47 + (a > 0 ? .012 : 0))]; }, matiere('toile', { teinte: '#f2e6c4', side: T.DoubleSide, relief: .5 }), [2, 6], 30);
  return avecLumiere(groupe(boite(2.5, .18, 1.9, r, { y: .09 }), boite(2.1, .16, 1.5, r, { y: .26 }), boite(1.5, .62, .78, pierre('#cfc8ba'), { y: .65 }), boite(1.75, .13, .94, r, { y: 1.02 }), nappe,
    boite(.64, .05, .05, or, { y: .42, z: .482 }), await modele('antique_estoc', { y: 2.5, z: 0, rz: PI, e: 1.05 }), lueur('#ffdf8a', 2.2, .5, { y: 1.75 }), rayon('#ffe3a0', 1.25, 4.6, .34, { y: 2.5 }),
    await modele('kite_shield', { x: -1.02, y: .18, z: .62, rx: -.22, ry: .18, e: .78 }), await modele('ornate_war_hammer', { x: 1.02, y: .18, z: .6, rx: -.3, rz: .12, e: 1.25 }),
    await modele('brass_candleholders', { piece: 0, x: .62, y: 1.085, z: -.05, e: .62 }), await modele('brass_candleholders', { piece: 0, x: -.62, y: 1.085, z: -.05, e: .62 }),
    [[-.62, 1.5], [.62, 1.5]].map(([x, y]) => lueur('#ffcf7d', 1, .5, { x, y: y + .05, z: 0 })), [[-.9, .34, .8], [.75, .34, .78], [.9, .34, .35]].flatMap(([x, y, z]) => [cylindre(.04, .042, .16, unie('#eee2c8'), { x, y: y + .08, z }), bougie(x, y + .16, z)]),
    pose(etincelles(46, { couleur: '#ffd877', taille: .045, rayon: 1, haut: 3, vitesse: .28 }), { y: .3 })), { couleur: '#ffd68a', force: 18, x: 0, y: 2.2, z: .6 });
}

async function effigie() {
  const m = ecorce('#6f5a4b'), os = unie('#d8cbb0', { roughness: .8 }), r = hasard(5);
  const tronc = groupe(cylindre(.17, .24, 2.1, m, { y: 1.05 }), poteau([-.95, 1.62, 0], [.95, 1.72, 0], .07, m), poteau([-.5, .1, -.1], [-.04, 1.3, 0], .055, m), poteau([.5, .1, -.1], [.04, 1.3, 0], .055, m));
  const pendus = [-.82, -.56, -.34, .36, .6, .84].flatMap((x, i) => { const h = r(.25, .62), y = 1.66 + x * .05; return [corde([x, y, .05], [x, y - h, .05], 0, .006), i % 2 ? poteau([x - .07, y - h - .05, .05], [x + .07, y - h - .02, .06], .017, os, 1) : maille(new T.TorusGeometry(.055, .012, 6, 16), METAL.acier(), { x, y: y - h - .06, z: .05 })]; });
  const bande = new T.Mesh(new T.CylinderGeometry(.215, .235, .3, 24, 1, true), new T.MeshBasicMaterial({ map: runes('#ff5a2a', 'sorceleur'), transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
  bande.position.y = .75;
  const pierres = await Promise.all([0, 1, 2, 3, 4, 5, 6].map(i => modele('rock_moss_set_01', { piece: i % 6, h: .26, x: Math.cos(i * .9 + .2) * 1.15, z: Math.sin(i * .9 + .2) * 1.05, ry: i })));
  // Une statuette d'une quarantaine de centimètres, sur une souche, et des pierres dressées autour.
  const statuette = pose(groupe(tronc, pendus, bande, await modele('bull_head', { y: 1.98, e: 2, mat: null }), lueur('#ff4a1a', .5, .9, { x: -.11, y: 2.52, z: .32 }), lueur('#ff4a1a', .5, .9, { x: .13, y: 2.52, z: .32 })), { y: .42, e: .23 });
  return avecLumiere(groupe(statuette, cylindre(.25, .31, .42, ecorce('#a08a78'), { y: .21 }, 16), pierres, lueur('#ff5a2a', 1.3, .35, { y: .7 }),
    anneauRunes('#ff5a2a', 'sorceleur', .52, .74, { y: .03 }), fiole('#9be03a', { x: .42, y: .02, z: .62, e: 1.1 }), fiole('#e0463a', { x: -.38, y: .02, z: .7 }), [[-.7, .55], [.72, .42], [.05, .82]].flatMap(([x, z]) => [cylindre(.05, .055, .14, unie('#3a2420'), { x, y: .07, z }), bougie(x, .14, z)]),
    pose(etincelles(30, { couleur: '#ff6a33', taille: .045, rayon: .5, haut: 1.5, vitesse: .3 }), { y: .4 })), { couleur: '#ff6a3a', force: 4, x: 0, y: 1, z: .6 });
}

async function ecuries() {
  const m = ecorce('#a08a78'), chaume = matiere('chaume', { teinte: '#e8c98a', side: T.DoubleSide, relief: 1.4 }), L = 3.3, foin = matiere('chaume', { teinte: '#ffd98a', relief: 1.6 });
  const toit = toile((u, v) => [(u - .5) * (L + .7), 2.75 - v * .95 + Math.sin(u * 23) * .012, -1.15 + v * 2.35], chaume, [3, 2], 20), dessous = toile((u, v) => [(u - .5) * (L + .7), 2.62 - v * .95, -1.15 + v * 2.35], chaume, [3, 2], 4);
  const poteaux = [-1, 1].flatMap(x => [poteau([x * L / 2, 0, -1], [x * L / 2, 2.62, -1], .07, m, .9), poteau([x * L / 2, 0, .95], [x * L / 2, 1.88, .95], .07, m, .9)]);
  const lisses = [.55, 1.02].flatMap(y => [poteau([-L / 2, y, .98], [L / 2, y + .03, .98], .04, m), poteau([-L / 2, y, -1], [-L / 2, y, .98], .04, m), poteau([L / 2, y, -1], [L / 2, y, .98], .04, m)]);
  const mur = boite(L, 1.5, .05, bois('#a88f7a'), { y: .75, z: -1.05 });
  // Quatre montures : deux à l'abri, deux devant.
  const chevaux = [['#4a2c1a', -.55, -.15, .1, 0], ['#8d8378', .75, -.2, -.1, .1], ['#50331f', -1.75, 2.15, .75, .75], ['#2a211d', .7, 2.2, -.55, .15]].map(([c, x, z, ry, tete]) => monture(c, { x, z, ry, e: 1.05 }, tete));
  return avecLumiere(groupe(toit, dessous, poteaux, lisses, mur, chevaux,
    boite(.95, .5, .55, foin, { x: -1.9, y: .25, z: .5, ry: 1.5 }, 1.6), boite(.95, .48, .55, foin, { x: -1.95, y: .74, z: .45, ry: 1.7 }, 1.6), boite(.95, .5, .55, foin, { x: -.1, y: .25, z: 1.5, ry: -.25 }, 1.6),
    await modele('wooden_bucket_01', { x: 1.2, z: 1.35 }), await modele('wicker_basket_01', { x: .3, z: 1.4, e: 1.1 }), ...await Promise.all([0, 1, 2].map(i => modele('food_apple_01', { x: .22 + i * .08, y: .05, z: 1.38 + (i % 2) * .06, ry: i }))),
    await modele('wooden_lantern_01', { x: L / 2 - .02, y: 1.18, z: 1.12, e: .8 }), bougie(L / 2 - .02, 1.27, 1.12, 1.5)), { couleur: '#ffb566', force: 10, x: .9, y: 1.6, z: 1.2 });
}

async function forge() {
  const P = pierre('#a9a39a'), fer = METAL.fer(), braise = new T.MeshStandardMaterial({ color: '#1a0d08', emissive: '#ff4a0a', emissiveIntensity: 2.2, roughness: 1, emissiveMap: matiere('ecorce').map });
  const hotte = new T.CylinderGeometry(.24, .72, .95, 4, 1, false); hotte.rotateY(PI / 4);
  const foyer = groupe(boite(1.5, .82, 1.05, P, { y: .41 }), boite(1.5, .5, .2, P, { y: 1.07, z: -.42 }), boite(.2, .5, .85, P, { x: -.65, y: 1.07, z: .1 }), boite(.2, .5, .85, P, { x: .65, y: 1.07, z: .1 }), boite(1.6, .14, 1.1, P, { y: 1.39 }),
    maille(hotte, P, { y: 1.92 }), boite(.42, .95, .42, P, { y: 2.75 }), toile((u, v) => [(u - .5) * 1.05, .86 + Math.sin(u * 17) * Math.cos(v * 13) * .035 + Math.sin(u * PI) * .05, (v - .5) * .8 + .08], braise, [2, 1], 16),
    flamme(.85, .48, { y: .86, z: .1 }, { graine: 9, langues: 1.8 }), lueur('#ff6a1f', 2.4, .6, { y: 1.02, z: .45 }));
  const f = new T.Shape(); [[-.2, 0], [.2, 0], [.15, .07], [.07, .12], [.07, .2], [.2, .25], [.2, .34], [-.2, .34], [-.44, .3], [-.2, .24], [-.07, .2], [-.07, .12], [-.15, .07]].forEach(([x, y], i) => (i ? f.lineTo(x, y) : f.moveTo(x, y)));
  const enclume = maille(new T.ExtrudeGeometry(f, { depth: .15, bevelEnabled: true, bevelSize: .012, bevelThickness: .012, bevelSegments: 2 }), fer, { z: -.075 });
  const poste = pose(groupe(cylindre(.26, .29, .5, ecorce(), { y: .25 }, 18), pose(groupe(enclume), { y: .5 }), boite(.5, .016, .035, new T.MeshStandardMaterial({ color: '#331006', emissive: '#ff5a14', emissiveIntensity: 1.8 }), { x: .06, y: .86, ry: .5 }), await modele('cross_pein_hammer', { x: .12, y: .9, z: .03, rz: PI / 2 - .1, ry: .4, e: 1.2 }),
    pose(etincelles(18, { couleur: '#ffa24a', taille: .035, rayon: .12, haut: .9, vitesse: .9, errance: .2 }), { y: .86 })), { x: -1.25, z: 1, ry: .5 });
  return avecLumiere(groupe(foyer, poste, await modele('wooden_bucket_01', { x: 1.15, z: .75, e: 1.1 }), poteau([1.1, 0, -.2], [1.1, 1.5, -.2], .045, ecorce()), poteau([2.1, 0, -.2], [2.1, 1.5, -.2], .045, ecorce()), poteau([1, 1.25, -.14], [2.2, 1.25, -.14], .035, ecorce()),
    await modele('kite_shield', { x: 1.62, y: .02, z: .05, rx: -.16, e: .85 }), await modele('ornate_medieval_mace', { x: 1.2, y: .55, z: -.02, e: 1.15 }), await modele('ornate_war_hammer', { x: 2.04, y: .5, z: -.02, e: 1.1 }),
    pose(etincelles(34, { couleur: '#ff8a3a', taille: .05, rayon: .35, haut: 2.6, vitesse: .8 }), { y: .95, z: .3 })), { couleur: '#ff7a2a', force: 20, x: 0, y: 1.15, z: .95 });
}

async function preparation() {
  const m = ecorce(), P = bois();
  const cible = peinte('cible', 256, 256, (c, l) => { c.fillStyle = '#d9bd82'; c.fillRect(0, 0, l, l); [['#e9dfc8', 118], ['#2c2a2a', 94], ['#345f8f', 70], ['#a3302a', 46], ['#e0b640', 22]].forEach(([t, r]) => { c.fillStyle = t; c.beginPath(); c.arc(l / 2, l / 2, r, 0, 7); c.fill(); }); c.globalAlpha = .25; for (let i = 0; i < 700; i++) { c.fillStyle = i % 2 ? '#5b3d16' : '#fff2c8'; c.fillRect((i * 97) % l, (i * 57) % l, 9, 1); } });
  const paille = matiere('chaume', { teinte: '#ffd98a' });
  const disque = new T.Mesh(new T.CylinderGeometry(.6, .6, .2, 36), [paille, new T.MeshStandardMaterial({ map: cible, roughness: 1, normalMap: matiere('chaume').normalMap }), paille]); disque.castShadow = disque.receiveShadow = true; disque.rotation.set(PI / 2, PI / 2, 0, 'XYZ');
  const fleche = (x, y, rx, ry) => pose(groupe(poteau([0, 0, 0], [0, 0, .72], .009, unie('#a98355'), 1), [0, 1, 2].map(i => pose(boite(.002, .055, .14, unie(i ? '#d9d2c2' : '#a3302a')), { z: .64, rz: i * 2.09, y: Math.cos(i * 2.09) * .03, x: -Math.sin(i * 2.09) * .03 }))), { x, y, z: .08, rx, ry });
  const but = pose(groupe(pose(groupe(disque, fleche(.05, .03, .1, .08), fleche(-.16, .12, .05, -.12), fleche(.2, -.2, .12, .1)), { y: 1.25, rx: -.12 }), poteau([-.6, 0, .28], [-.1, 1.95, -.08], .04, m), poteau([.6, 0, .28], [.1, 1.95, -.08], .04, m), poteau([0, 0, -.85], [0, 1.85, -.12], .04, m), poteau([-.45, .62, .17], [.45, .62, .17], .035, m)), { x: 1, z: -.35, ry: -.18 });
  const arc = (x, y, z, rz) => { const c = new T.CatmullRomCurve3([[0, -.78, .1], [.13, -.6, 0], [.22, -.2, 0], [.2, 0, 0], [.22, .2, 0], [.13, .6, 0], [0, .78, .1]].map(p => new T.Vector3(...p))); return pose(groupe(maille(new T.TubeGeometry(c, 40, .017, 8), unie('#6b3f22', { roughness: .45 })), corde([0, -.77, .09], [0, .77, .09], 0, .003, unie('#e9e0c8')), cylindre(.024, .024, .2, matiere('cuir'), { x: .2 })), { x, y, z, rz }); };
  const ratelier = pose(groupe(poteau([-.75, 0, 0], [-.75, 1.75, 0], .045, m), poteau([.75, 0, 0], [.75, 1.75, 0], .045, m), poteau([-.85, 1.55, 0], [.85, 1.58, 0], .035, m), poteau([-.8, .45, 0], [.8, .42, 0], .03, m), arc(-.5, 1, .07, .03), arc(-.1, 1, .07, -.04), await modele('wooden_axe', { x: .5, y: .62, z: .06, e: 1.3 })), { x: -1.15, z: -.55, ry: .3 });
  const peau = toile((u, v) => { const x = (u - .5) * 2, y = (v - .5) * 2, l = 1 - .22 * Math.cos(y * 5) * Math.abs(x); return [x * .46 * l, .95 + y * .6 * (1 - .15 * Math.abs(x)), Math.sin(u * PI) * .03]; }, matiere('cuir', { teinte: '#d8a070', side: T.DoubleSide }), [1, 1], 16);
  const cadre = pose(groupe(peau, [[-.6, .2, .6, .2], [-.6, 1.7, .6, 1.7], [-.6, .05, -.6, 1.85], [.6, .05, .6, 1.85]].map(([a, b, c, d]) => poteau([a, b, 0], [c, d, 0], .03, m))), { x: -2.35, z: .35, ry: .75, rx: -.1 });
  const carquois = pose(groupe(cylindre(.085, .065, .55, matiere('cuir', { teinte: '#b98a66' }), { y: .28 }), [0, 1, 2, 3, 4].map(i => pose(fleche(0, 0, 0, 0), { x: Math.cos(i * 1.3) * .035, y: .02, z: Math.sin(i * 1.3) * .035, rx: -PI / 2 }))), { x: -.3, z: .15, rz: .16, rx: -.12 });
  return avecLumiere(groupe(but, ratelier, cadre, carquois, boite(1.1, .06, .5, P, { x: -1, y: .62, z: .75 }), [[-1.45, .58], [-.55, .58], [-1.45, .92], [-.55, .92]].map(([x, z]) => poteau([x, 0, z], [x, .6, z], .035, m)), await modele('wooden_bowl_01', { x: -1.2, y: .65, z: .75, e: .7 }), await modele('wooden_lantern_01', { x: -.75, y: .65, z: .72, e: .7 }), bougie(-.75, .74, .72, 1.4)), { couleur: '#ffbe78', force: 9, x: -.3, y: 1.4, z: 1.1 });
}

async function nature() {
  const m = ecorce('#d8cf98'), r = hasard(13), branches = [];
  const pousser = (d, dir, l, ray, n) => {
    const f = d.clone().addScaledVector(dir, l);
    branches.push(poteau(d.toArray(), f.toArray(), ray, m, .7));
    if (n) [-1, 1].forEach(s => pousser(f, dir.clone().applyAxisAngle(new T.Vector3(0, 0, 1), s * r(.25, .6)).applyAxisAngle(new T.Vector3(0, 1, 0), r(-.5, .5)).normalize(), l * r(.62, .8), ray * .68, n - 1));
  };
  // Un cerf de bois tressé : poitrail, encolure, tête, ramure.
  const torsade = (pts, ray, nb) => Array.from({ length: nb }, (_, i) => maille(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(([x, y, z], k) => new T.Vector3(x + Math.cos(i * 6.283 / nb + k * 1.3) * ray * (1 - k * .13), y, z + Math.sin(i * 6.283 / nb + k * 1.3) * ray * (1 - k * .13)))), 26, .045, 6), m));
  branches.push(...torsade([[0, 0, 0], [0, .5, -.05], [0, 1, 0], [0, 1.45, .12], [0, 1.75, .28]], .26, 9), ...torsade([[0, 1.72, .18], [0, 1.72, .4], [0, 1.62, .62], [0, 1.54, .76]], .1, 7));
  [-1, 1].forEach(s => pousser(new T.Vector3(s * .07, 1.82, .22), new T.Vector3(s * .62, .8, -.1).normalize(), .5, .05, 3));
  const roches = await Promise.all([[0, -1.6, .1, .8], [1, -1.15, -.8, 1.15], [3, 1.2, -.8, 1.25], [4, 1.65, .15, .75], [5, .1, -1.2, .7]].map(([piece, x, z, h], i) => modele('rock_moss_set_01', { piece, x, z, y: -.1, h: h * .6, ry: i * 1.7, e: [.55, 1, .55] })));
  const plantes = await Promise.all([...Array(9)].map((_, i) => modele(i % 3 === 2 ? 'fern_02' : 'flower_gazania', { piece: i % 3 === 2 ? i % 4 : i % 8, x: Math.cos(i * .75 - .2) * r(.75, 1.5), z: .2 + Math.abs(Math.sin(i * .75 - .2)) * r(.5, 1.05), ry: r(0, 6), e: i % 3 === 2 ? .85 : 1.6 })));
  // « Une petite effigie, disposée discrètement dans un coin du campement. »
  const effigie = pose(groupe(branches, roches, lueur('#8dff7a', .32, 1, { x: -.1, y: 1.72, z: .58 }), lueur('#8dff7a', .32, 1, { x: .1, y: 1.72, z: .58 })), { e: .38 });
  return avecLumiere(groupe(effigie, pose(groupe(plantes), { e: .62 }), lueur('#7dff8a', 1.2, .25, { y: .5, z: .1 }), anneauRunes('#8dff7a', 'druide', .5, .68, { y: .03 }),
    pose(etincelles(24, { couleur: '#b6ff7a', taille: .06, rayon: 1, haut: 1.3, vitesse: .12, errance: .5, clignote: 1 }), { y: .1 })), { couleur: '#86f08a', force: 4, x: 0, y: 1, z: .6 });
}

/** Cheval debout, tourné vers +z. */
function monture(robe, place, tete = 0) {
  const c = unie(robe, { roughness: 1, envMapIntensity: .25 }), n = unie('#17110e', { roughness: .8 }), os = (a, b, r, p = .8, m = c) => poteau(a, b, r, m, p);
  const boule = (r, p) => maille(new T.SphereGeometry(r, 18, 12), c, p);
  const jambe = (x, z, arriere) => [os([x, 1, z], [x, .52, z + (arriere ? .09 : 0)], .1, .62), os([x, .54, z + (arriere ? .09 : 0)], [x, .08, z], .058, .8), cylindre(.05, .07, .1, n, { x, y: .05, z: z + .02 })];
  const encolure = groupe(os([0, -.22, -.14], [0, .6, .36], .25, .5), boule(.13, { y: .62, z: .4, e: [.85, 1, 1.15] }), os([0, .64, .4], [0, .34, .78], .115, .62), boule(.078, { y: .35, z: .77 }),
    [-1, 1].flatMap(s => [os([s * .06, .7, .36], [s * .075, .85, .36], .034, .2), maille(new T.SphereGeometry(.017, 8, 6), n, { x: s * .095, y: .58, z: .5 })]),
    // Crinière : des mèches le long de l'encolure.
    [...Array(11)].map((_, i) => os([0, .8 - i * .075, .3 - i * .045], [.13, .62 - i * .075, .24 - i * .045], .045, .3, n)), os([0, .78, .42], [.02, .6, .56], .04, .3, n));
  // Corps tourné d'un bloc : croupe, ventre, poitrail.
  const corps = tourne([[.001, -.84], [.14, -.82], [.25, -.7], [.3, -.5], [.285, -.25], [.3, 0], [.305, .2], [.28, .42], [.2, .58], [.09, .66], [.001, .68]], c, { y: 1.16, rx: PI / 2, e: [.92, 1, 1.06] });
  return pose(groupe(corps, [-1, 1].flatMap(s => [boule(.2, { x: s * .12, y: 1.06, z: -.55, e: [.75, 1.35, 1] }), boule(.17, { x: s * .12, y: 1.05, z: .4, e: [.75, 1.4, .95] })]),
    pose(encolure, { y: 1.3, z: .5, rx: tete }), jambe(-.15, .42), jambe(.15, .42), jambe(-.16, -.55, 1), jambe(.16, -.55, 1),
    os([0, 1.34, -.78], [.02, .62, -.98], .07, .5, n)), place);
}

/** Base mobile : le cheval qui porte le matériel. */
async function cheval() {
  const ballot = matiere('toile', { teinte: '#8f7a52' });
  return groupe(monture('#46301f', { ry: -.5 }, .5), pose(groupe(boite(.95, .36, .5, ballot, { y: 1.3 }), cylindre(.13, .13, .9, matiere('toile', { teinte: '#8d4a3c' }), { y: 1.56, rz: PI / 2 })), { ry: -.5 }),
    await modele('wooden_crate_02', { x: 1.3, z: .2, ry: .3, h: .5 }), await modele('wicker_basket_01', { x: 1.2, z: .85, e: 1.2 }));
}

/** Base des aventuriers : la maison commune, pierre, bois et chaume ; façade vers +z. */
export async function maison() {
  const L = 6, P = 3.5, H = 2.55, F = 4.55, r = pierre('#b9b2a6'), mur = bois('#b3937a'), m = ecorce('#8a7462'), chaume = matiere('chaume', { teinte: '#d9bd86', side: T.DoubleSide, relief: 1.5 }), vitre = unie('#3a2410', { emissive: '#ffa640', emissiveIntensity: 1.9 });
  const pan = s => toile((u, v) => [(u - .5) * (L + .9), F - v * (F - 2.2) - Math.sin(v * PI) * .1 + Math.sin(u * 27) * .012, s * v * (P / 2 + .6)], chaume, [5, 2], 22);
  const pignon = x => { const f = new T.Shape(); f.moveTo(-P / 2, 0); f.lineTo(P / 2, 0); f.lineTo(0, F - H - .1); const g = new T.ShapeGeometry(f); return maille(g, mur, { x, y: H, ry: x > 0 ? PI / 2 : -PI / 2 }); };
  const poteaux = [-1, -.34, .34, 1].flatMap(x => [1, -1].map(z => boite(.18, H - .4, .18, m, { x: x * L / 2, y: .4 + (H - .4) / 2, z: z * P / 2 })));
  const fenetre = x => groupe(boite(.82, .8, .06, vitre, { x, y: 1.6, z: P / 2 + .02 }), boite(.06, .86, .1, m, { x, y: 1.6, z: P / 2 + .03 }), boite(.9, .06, .1, m, { x, y: 1.6, z: P / 2 + .03 }), boite(1, .1, .2, m, { x, y: 1.15, z: P / 2 + .06 }), lueur('#ffa850', 2, .3, { x, y: 1.6, z: P / 2 + .35 }));
  const cote = groupe(boite(.06, .75, .9, vitre, { x: L / 2 + .02, y: 1.6, z: 0 }), boite(.1, .8, .06, m, { x: L / 2 + .03, y: 1.6, z: 0 }), boite(.1, .06, 1, m, { x: L / 2 + .03, y: 1.6, z: 0 }));
  return avecLumiere(groupe(boite(L + .3, .45, P + .3, r, { y: .22 }), boite(L, H - .4, P, mur, { y: .4 + (H - .4) / 2 }), pan(1), pan(-1), pignon(L / 2), pignon(-L / 2), poteaux, poteau([-L / 2 - .5, F + .03, 0], [L / 2 + .5, F + .03, 0], .09, m, 1),
    [1, -1].map(z => boite(L + .1, .16, .2, m, { y: H - .05, z: z * P / 2 })), boite(1.05, 1.85, .1, bois('#6b4a36'), { y: 1.35, z: P / 2 + .03 }), boite(1.3, .14, .2, m, { y: 2.33, z: P / 2 + .05 }), boite(1.6, .28, .7, r, { y: .14, z: P / 2 + .45 }), boite(1.3, .44, .4, r, { y: .22, z: P / 2 + .3 }),
    fenetre(-1.9), fenetre(1.9), cote, boite(.85, 5.4, .85, r, { x: -1.7, y: 2.7, z: -.75 }), boite(1.02, .16, 1.02, r, { x: -1.7, y: 5.4, z: -.75 }),
    await modele('wooden_lantern_01', { x: .85, y: 1.75, z: P / 2 + .2 }), bougie(.85, 1.84, P / 2 + .2, 1.8), await modele('wine_barrel_01', { x: -2.75, z: P / 2 + .55 }), await modele('wooden_bucket_01', { x: 2.7, z: P / 2 + .5 })), { couleur: '#ffb060', force: 12, x: .3, y: 1.7, z: P / 2 + 1 });
}

/** Palissade carrée de demi-côté S (axes du lieu) : haute au fond, basse devant ; porte en bas à gauche. */
export function palissade(S) {
  const m = matiere('ecorce', { teinte: '#9fa58e' }), g = new T.Group(), r = hasard(8), o = new T.Object3D(), pieux = [];
  const bord = (de, a, h, trou = 0) => {
    const l = Math.hypot(a[0] - de[0], a[1] - de[1]), n = Math.round(l / .27), at = k => [de[0] + (a[0] - de[0]) * k, de[1] + (a[1] - de[1]) * k];
    for (let i = 0; i <= n; i++) if (Math.abs(i / n - .5) * l > trou) { const [x, z] = at(i / n); pieux.push([x, z, h * r(.93, 1.06)]); }
    (trou ? [[0, .5 - trou / l], [.5 + trou / l, 1]] : [[0, 1]]).forEach(([d, f]) => [.35, .75].forEach(y => { const [x, z] = at(d), [u, w] = at(f); g.add(poteau([x, h * y, z], [u, h * y, w], .05, m, 1)); }));
  };
  bord([-S, -S], [S, -S], 2.3); bord([S, -S], [S, S], 2.3); bord([S, S], [-S, S], .95); bord([-S, -S], [-S, S], .95, 1.35);
  const forme = new T.LatheGeometry([[.13, 0], [.125, .86], [.001, 1]].map(([x, y]) => new T.Vector2(x, y)), 7), i = new T.InstancedMesh(forme, m, pieux.length);
  pieux.forEach(([x, z, h], k) => { o.position.set(x, -.05, z); o.rotation.set(r(-.03, .03), r(0, 6), r(-.03, .03)); o.scale.set(1, h, 1); o.updateMatrix(); i.setMatrixAt(k, o.matrix); });
  i.castShadow = i.receiveShadow = true; i.frustumCulled = false;
  const drap = matiere('toile', { teinte: '#8e2a22', side: T.DoubleSide });
  g.add(i, ...[-1.35, 1.35].map(z => poteau([-S, 0, z], [-S, 2.9, z], .14, m, .9)), poteau([-S, 2.65, -1.75], [-S, 2.65, 1.75], .1, m, 1),
    toile((u, v) => [-S - .12 - Math.sin(v * 3) * .05, 2.6 - v * (1.1 - Math.abs(u - .5) * .5), (u - .5) * .95], drap, [1, 1], 12));
  return g;
}

export const BATIR = { tentes, piege, cantine, atelier, gemme, commerce, recueil, autel, effigie, ecuries, forge, preparation, nature, cheval };
