// camp3d/postes.js
// ---------------------------------------------------------------------------
// V2.8 — Les cinq postes du campement (campement.js) et leurs niveaux, 0 à 3.
// Une couche par ligne de COUCHES : visible du niveau `min` au niveau `max`
// du poste. Passer au niveau suivant n'ajoute donc que ce qui est nouveau.
// Chaque couche est posée à l'origine, tournée vers +z (le feu), et porte sa
// petite animation : `userData.vie = t => …` sur l'objet qui bouge.
// ---------------------------------------------------------------------------
import { T, hasard, matiere, unie, METAL, pose, maille, boite, cylindre, poteau, corde, toile, tourne, groupe, modele, peinte, lueur, flamme, bougie, etincelles, auVent, vapeur, tache } from './outils.js';
import { bois, ecorce, avecLumiere, fiole } from './ameliorations.js';

const PI = Math.PI;
const anime = (objet, vie) => { objet.userData.vie = vie; return objet; };
const doux = k => { const c = Math.min(1, Math.max(0, k)); return c * c * (3 - 2 * c); };
const tissu = (nom, teinte, reste = {}) => matiere(nom, { teinte, side: T.DoubleSide, ...reste });
const fer = () => unie('#35343a', { metalness: .85, roughness: .5 });
/** Ce qui touche aux flammes : couleur propre, sinon la lumière du feu la brûle. */
const pres = new Map(), mijote = c => { if (!pres.has(c)) pres.set(c, new T.MeshBasicMaterial({ color: c })); return pres.get(c); };
const fonte = () => unie('#121113', { metalness: .25, roughness: .8 });

// --- Atelier de fabrication -------------------------------------------------------------------------
/** 0 : quelques vieux outils rouillés autour d'une souche. */
async function vieuxOutils() {
  const rouille = unie('#6a4028', { metalness: .35, roughness: .95 });
  const mouches = groupe([0, 1, 2, 3].map(i => anime(maille(new T.SphereGeometry(.014, 5, 4), unie('#15120f')), function (t) { const u = t * (1.6 + i * .3) + i * 2; this.position.set(Math.sin(u) * .3, .72 + Math.sin(u * 2.3) * .14, Math.cos(u * 1.3) * .26); })));
  mouches.children.forEach(m => { m.userData.vie = m.userData.vie.bind(m); });
  return groupe(await modele('tree_stump_01', { e: .8, y: -.06 }),
    await modele('wooden_hammer_01', { mat: rouille, x: -.72, y: .05, z: .62, rx: PI / 2, rz: .7, e: 1.35 }), await modele('handsaw_wood', { x: .85, y: .07, z: .6, rz: PI / 2, ry: .7, e: 1.1 }),
    await modele('rusted_spade_01', { x: -1.2, y: .1, z: -.05, rx: PI / 2 - .05, rz: -.5, e: 1.1 }), await modele('wooden_bucket_01', { x: 1.15, y: .17, z: -.1, rz: PI / 2 + .1, ry: .5 }),
    await modele('dry_branches_medium_01', { x: .2, z: 1.1, e: .7, ry: .5 }), mouches);
}

/** Marteau qui frappe toutes les deux secondes, et ses éclats ; `plan` : hauteur de l'enclume. */
function frappe(marteau, plan) {
  const bras = groupe(marteau), eclats = [...Array(12)].map((_, i) => lueur('#ffb057', .17, 0, { y: plan })), r = hasard(61), vitesses = eclats.map(() => [r(-1, 1), r(1.1, 2.2), r(-.4, 1)]);
  anime(bras, t => {
    const p = (t % 4.4) / 1.1, k = p % 1, frappes = p < 3;      // trois coups, puis une pause
    bras.rotation.x = frappes ? -1.05 * (k < .68 ? doux(k / .68) : 1 - doux((k - .68) / .16)) : 0;
    const d = frappes ? (k - .84) * 1.1 : -1;
    eclats.forEach((s, i) => { const [x, y, z] = vitesses[i]; s.material.opacity = d > 0 ? Math.max(0, 1 - d * 5) : 0; if (d > 0) s.position.set(x * d, plan + y * d - 5 * d * d, .45 + z * d); });
  });
  return groupe(bras, eclats);
}
/** 1 : établi, étau, râtelier à outils ; on y redresse une armure. */
function plastron() {
  const acier = unie('#a2a6ad', { metalness: .8, roughness: .42, side: T.DoubleSide }), filet = METAL.laiton(), e = [1, 1, .7];
  const corps = tourne([[.185, 0], [.15, .1], [.145, .15], [.185, .3], [.19, .38], [.14, .46], [.085, .49]], acier, { e }, 32);
  return groupe(corps, [[.187, .005], [.087, .49]].map(([r, y]) => maille(new T.TorusGeometry(r, .008, 6, 32), filet, { y, rx: PI / 2, e: [1, .7, 1] })), [-1, 1].map(s => maille(new T.SphereGeometry(.085, 20, 12, 0, PI * 2, 0, PI * .6), acier, { x: s * .19, y: .39, rz: -s * .5, e: [1.05, .9, 1] })),
    poteau([0, .05, .112], [0, .4, .137], .007, filet), boite(.34, .035, .012, matiere('cuir', { teinte: '#6b4630' }), { y: .13, z: .1 }));
}
async function reparation() {
  const P = bois('#d0b08c'), m = ecorce('#9b8470'), y = .84;
  const etabli = groupe(boite(2, .09, .78, P, { y: y - .045 }), boite(1.8, .05, .6, P, { y: .24 }), [[-.9, -.3], [.9, -.3], [-.9, .3], [.9, .3]].map(([x, z]) => boite(.1, y - .09, .1, P, { x, y: (y - .09) / 2, z })), boite(1.8, .14, .05, P, { y: y - .17, z: .34 }));
  const dosseret = groupe([-.95, .95].map(x => poteau([x, 0, -.46], [x, 1.95, -.46], .045, m, .9)), boite(1.95, .6, .04, P, { y: 1.5, z: -.46 }));
  const marteau = await modele('cross_pein_hammer', { z: .3, rx: PI / 2, e: [1.9, 1.5, 1.9] });
  return avecLumiere(groupe(etabli, dosseret,
pose(plastron(), { x: -.22, y, z: -.02, ry: .25 }), pose(maille(new T.SphereGeometry(.15, 24, 12, 0, PI * 2, 0, PI * .5), unie('#a2a6ad', { metalness: .8, roughness: .42, side: T.DoubleSide })), { x: .24, y, z: .12, e: [1, .6, 1.2] }),
    pose(frappe(marteau, -.02), { x: .24, y: y + .13, z: -.28 }),
    await modele('bench_vice_01', { x: -.72, y, z: .12, h: .3, ry: .4 }),
    await modele('handsaw_wood', { x: -.45, y: 1.36, z: -.42, ry: PI / 2, rx: .2, e: .95 }), await modele('wooden_hammer_01', { x: .1, y: 1.32, z: -.42, e: 1.25 }), await modele('wooden_axe', { x: .6, y: 1.22, z: -.42, ry: PI / 2, e: .95 }),
    pose(groupe([0, 1, 2].map(i => cylindre(.085, .085, .5 - i * .06, matiere('cuir', { teinte: ['#8a5636', '#a8754a', '#5f4434'][i] }), { x: -.2 + i * .2, y: .36, rx: PI / 2 })))),
    await modele('wooden_crate_02', { x: -1.42, z: .1, ry: .3, h: .44 }), await modele('wooden_lantern_01', { x: .8, y, z: -.1, e: .75 }), bougie(.8, y + .1, -.1, 1.5)), { couleur: '#ffb469', force: 5, x: .5, y: 1.5, z: .7 });
}
/** 2 : alambic sur son feu, fioles qui bouillonnent, mortier, herbes qui sèchent. */
async function alchimie() {
  const y = .8, cuivre = METAL.cuivre(), m = ecorce('#9b8470');
  const alambic = groupe(tourne([[.001, 0], [.13, .01], [.17, .1], [.13, .22], [.05, .29], [.05, .33], [.085, .37], [.07, .43], [.001, .46]], cuivre),
    maille(new T.TubeGeometry(new T.CatmullRomCurve3([[0, .42, 0], [.16, .47, 0], [.32, .36, 0], [.42, .2, 0], [.44, .1, 0]].map(p => new T.Vector3(...p))), 20, .014, 8), cuivre), flamme(.13, .15, { y: -.1 }, { graine: 4 }));
  const bulles = (x, h, z, c, n) => groupe([...Array(n)].map((_, i) => anime(lueur(c, .1, .9, { x, z }), null))).children.map((s, i) => anime(s, t => { const p = (t * .55 + i / n) % 1; s.position.set(x + Math.sin(i * 7 + t * 2) * .03, h + p * .42, z); s.material.opacity = .9 * Math.sin(p * PI); s.scale.setScalar(.08 + p * .11); }));
  const herbes = [-.5, -.25, 0, .25, .5].map((x, i) => { const g = pose(groupe([...Array(7)].map((_, k) => poteau([0, 0, 0], [Math.sin(k * .9) * .09, -.3 - (k % 3) * .04, Math.cos(k * .9) * .07], .012, unie(['#6d7c3c', '#8a7a3e', '#7a5a72'][i % 3], { roughness: 1 }), .4))), { x, y: 1.62 - Math.sin((i + 1) * .52) * .05, z: -.4 }); return anime(g, t => { g.rotation.z = Math.sin(t * 1.3 + i) * .09; }); });
  return groupe(await modele('wooden_table_02', { h: y - .005, e: [1.5, 1, 1.1] }), pose(alambic, { x: -.42, y: y + .09 }), maille(new T.TorusGeometry(.13, .012, 6, 20), METAL.fer(), { x: -.42, y: y + .08, rx: PI / 2 }),
    [0, 2.1, 4.2].map(a => poteau([-.42 + Math.cos(a) * .14, y, Math.sin(a) * .14], [-.42 + Math.cos(a) * .13, y + .09, Math.sin(a) * .13], .008, METAL.fer())),
    fiole('#3fbf70', { x: .03, y, z: .16, e: 1.15 }), fiole('#8c46c4', { x: .22, y, z: -.1, e: 1.3 }, false), fiole('#d97a26', { x: .38, y, z: .18 }), fiole('#3a90c4', { x: .5, y, z: -.14, e: 1.2 }),
    bulles(.03, y + .3, .16, '#7dffa8', 4), bulles(.22, y + .32, -.1, '#c98cff', 4), pose(vapeur(5, { taille: .55, haut: 1.1, force: .5, couleur: '#c4beb4' }), { x: -.42, y: y + .5 }),
    await modele('book_encyclopedia_set_01', { piece: 0, x: .72, y, z: .08, rx: -PI / 2 }), await modele('wooden_bowl_01', { x: -.12, y, z: -.2, e: .55 }), pose(cylindre(.022, .03, .2, unie('#a49a8c', { roughness: .8 })), { x: -.1, y: y + .11, z: -.2, rz: .5 }),
    [-.68, .68].map(x => poteau([x, 0, -.4], [x * .98, 1.75, -.4], .035, m)), corde([-.67, 1.7, -.4], [.67, 1.7, -.4], .05, .01), herbes,
    await modele('wooden_crate_02', { x: 1.02, z: .35, ry: .25, h: .36 }), await modele('jug_01', { x: 1.02, y: .36, z: .35, mat: unie('#7c5238', { roughness: .85 }) }));
}
function engrenage(r, dents, mat, e = .05) {
  const f = new T.Shape(), pas = PI * 2 / dents;
  for (let i = 0; i < dents; i++) [[0, .86], [.22, .88], [.3, 1], [.55, 1], [.63, .88], [1, .86]].forEach(([k, l], j) => { const a = (i + k) * pas, p = [Math.cos(a) * r * l, Math.sin(a) * r * l]; if (i || j) f.lineTo(...p); else f.moveTo(...p); });
  for (let i = 0; i < 5; i++) { const t = new T.Path(), a = i * PI * 2 / 5; t.absarc(Math.cos(a) * r * .5, Math.sin(a) * r * .5, r * .17, 0, PI * 2, true); f.holes.push(t); }
  const g = new T.ExtrudeGeometry(f, { depth: e, bevelEnabled: true, bevelSize: .006, bevelThickness: .006, bevelSegments: 1, curveSegments: 10 }); g.translate(0, 0, -e / 2);
  return groupe(maille(g, mat), pose(cylindre(r * .16, r * .16, e * 2.4, fer()), { rx: PI / 2 }));
}
/** 3 : une machine à engrenages qui tourne, plans, boussole. */
async function ingenierie() {
  const P = bois('#c9a883'), y = .8, laiton = METAL.laiton(), cuivre = METAL.cuivre(), L = [[-.28, .36, .3, 20, laiton], [.155, .23, .2, 13, cuivre], [.05, .62, .2, 13, laiton], [.42, .45, .14, 9, laiton]];
  const roues = L.map(([x, h, r, n, mat], i) => { const g = pose(engrenage(r, n, mat, .045), { x, y: y + h, z: -.1 + (i === 2 ? .07 : 0) }), sens = i % 2 ? -1 : 1; return anime(g, t => { g.rotation.z = sens * t * .5 * 20 / n + i * .17; }); });
  const bati = groupe(boite(1.15, .05, .34, P, { x: .02, y: y + .025, z: -.1 }), [-.56, .6].map(x => boite(.05, .85, .06, fer(), { x, y: y + .45, z: -.2 })), boite(1.2, .05, .06, fer(), { x: .02, y: y + .88, z: -.2 }));
  const plan = toile((u, v) => [(u - .5) * .62, y + .008 + Math.max(0, .12 - u) ** 2 * 3 + Math.max(0, u - .9) ** 2 * 4, (v - .5) * .36 + .25], new T.MeshStandardMaterial({ roughness: 1, side: T.DoubleSide, map: peinte('plan', 256, 160, c => {
    c.fillStyle = '#e4d3a6'; c.fillRect(0, 0, 256, 160); c.strokeStyle = '#5c3d22'; c.lineWidth = 2;
    [[80, 80, 48], [80, 80, 30], [150, 62, 26], [196, 100, 34], [196, 100, 12]].forEach(([x, z, r]) => { c.beginPath(); c.arc(x, z, r, 0, 7); c.stroke(); }); for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(14, 12 + i * 5); c.lineTo(40 + (i * 13) % 30, 12 + i * 5); c.stroke(); } }) }), [1, 1], 16);
  // Balancier : un poids de laiton au bout d'une tige.
  const balancier = pose(groupe(cylindre(.008, .008, .42, fer(), { y: -.21 }), maille(new T.SphereGeometry(.055, 18, 12), laiton, { y: -.43, e: [1, 1, .5] })), { x: .5, y: y + .86, z: -.04 });
  return groupe(boite(1.5, .07, .9, P, { y: y - .035 }), [[-.68, -.36], [.68, -.36], [-.68, .36], [.68, .36]].map(([x, z]) => boite(.08, y - .07, .08, P, { x, y: (y - .07) / 2, z })), bati, roues, plan,
    anime(balancier, t => { balancier.rotation.z = Math.sin(t * 2.6) * .42; }), await modele('seadogs_compass', { x: -.55, y, z: .28, e: 1.6, ry: .4 }), await modele('brass_candleholders', { piece: 0, x: .62, y, z: .3, h: .34 }), lueur('#ffcf7d', .5, .5, { x: .62, y: y + .36, z: .3 }),
    pose(engrenage(.17, 12, laiton), { x: -.95, y: .17, z: .45, ry: .5, rx: -.25 }), await modele('wooden_stool_01', { mat: bois('#8f7359'), x: .1, z: .95, ry: .6 }));
}

// --- Zone de repos --------------------------------------------------------------------------------------
const TEINTES = ['#9c4a35', '#3f6a72', '#b08a3a', '#5d6f45'];
function couchage(teinte, { neuf = true, graine = 0 } = {}) {
  const laine = tissu(neuf ? 'laine' : 'jute', teinte, { relief: 1.5 });
  const use = neuf ? 0 : 1;
  return groupe(
    // Bouts arrondis, matelassé en travers ; usé, il est plat, tordu et bosselé.
    toile((u, v) => {
      const bout = Math.abs(2 * v - 1), l = .4 * (1 - bout ** 7) ** .4 * (1 + use * .07 * Math.sin(v * 11 + graine * 2)), k = 2 * u - 1, bord = Math.max(0, 1 - Math.abs(k) ** 4) ** .5 * Math.max(0, 1 - bout ** 10) ** .5;
      const piqure = Math.abs(Math.sin(v * PI * 9)) ** .4;
      return [k * l + use * Math.sin(v * 4 + graine) * .035, .012 + bord * ((neuf ? .13 + Math.abs(piqure) * .035 : .085 + piqure * .012) + use * (Math.sin(u * 9 + v * 13 + graine) * .022 + Math.sin(u * 5 - v * 23) * .014)), (v - .5) * 1.86 + .06];
    }, laine, [3, 6], 40),
    // Haut du sac rabattu, doublure claire.
    neuf && toile((u, v) => [(u - .5) * .8, .03 + Math.sin(u * PI) ** .4 * (.15 + Math.sin(v * PI) * .03), -.5 + v * .28], tissu('toile', '#e2d6bd'), [2, 1], 12),
    pose(maille(new T.SphereGeometry(.2, 20, 14), tissu('toile', neuf ? '#cfc4ad' : '#8f8672')), { y: .1, z: -.72, e: [1.35, neuf ? .42 : .25, .8] }));
}
/** 0 : vieux sacs de couchage troués et humides. */
function vieuxSacs() {
  const r = hasard(8);
  const sacs = [[-1.75, .2, .16, '#9a8f7a'], [-.55, -.1, -.12, '#85846e'], [.7, .15, .08, '#8f7860'], [1.85, -.05, -.22, '#7c8073']].map(([x, z, ry, c], i) => pose(groupe(couchage(c, { neuf: false, graine: i }),
    [0, 1, 2].map(k => tache(r(-.2, .2), r(-.45, .65), r(.05, .1), '#120d09', { y: .125, opacite: .95, net: true, graine: i + k })), tache(-.1, .1, .09, ['#6e5a3c', '#4f5b52', '#7a4a38', '#5a5a48'][i], { y: .124, opacite: 1, net: true, graine: i + 1 }), tache(r(-.1, .1), .35, .3, '#2a261e', { y: .122, opacite: .5, graine: i + 2 })), { x, z, ry }));
  // Une goutte tombe d'une branche, et la flaque frémit.
  const rond = new T.Mesh(new T.RingGeometry(.9, 1, 32), new T.MeshBasicMaterial({ color: '#cfdcd8', transparent: true, opacity: 0, depthWrite: false })), goutte = maille(new T.SphereGeometry(.018, 8, 6), unie('#cfe0e4', { roughness: .1 }));
  const pluie = pose(groupe(pose(rond, { y: .03, rx: -PI / 2 }), goutte), { x: .1, z: 1.05 });
  anime(pluie, t => { const p = (t % 2.6) / 2.6, tombe = p < .25; goutte.visible = tombe; goutte.position.y = 1.35 - (p / .25) ** 2 * 1.3; const k = (p - .25) / .5; rond.visible = !tombe && k < 1; rond.scale.setScalar(.05 + Math.max(0, k) * .4); rond.material.opacity = Math.max(0, .5 * (1 - k)); });
  return groupe(sacs, tache(.1, 1.05, .5, '#20262a', { roughness: .04, metalness: .2, net: true, graine: 1, opacite: .8 }), tache(-1.25, 1.35, .3, '#20262a', { roughness: .04, metalness: .2, net: true, graine: 2, opacite: .8 }), pluie, poteau([1.05, 0, 1.25], [.9, 1.15, 1.15], .035, ecorce('#8f8070')), poteau([.9, 1.15, 1.15], [.08, 1.4, 1.05], .022, ecorce('#8f8070'), .5));
}
/** 1 : sacs neufs sous un large drap tendu, qui ondule. */
function tenteCommune() {
  const L = 5, m = ecorce('#9b8470'), drap = auVent(tissu('toile', '#d9c9a4', { relief: 1 }), .05);
  const h = (u, v) => 1.2 + .62 * v - Math.sin(v * PI) * .12 - Math.abs(Math.sin(u * PI * 2)) * .1 * (1 - .4 * v);
  const grand = toile((u, v) => [(u - .5) * (L + .2), h(u, v), -1.35 + v * 2], drap, [6, 3], 34);
  const fond = toile((u, v) => [(u - .5) * (L + .2), h(u, 0) * (1 - v) + .03, -1.35 - v * .35 + Math.sin(u * 40) * .03 * v], drap, [6, 1.5], 34);
  const frange = toile((u, v) => [(u - .5) * (L + .2), h(u, 1) - v * .2 * (1 + .25 * Math.sin(u * 50)), .65 + .02 * Math.sin(u * 31)], drap, [6, .4], 34);
  const pieces = [[-1.2, .45, '#b08a62'], [1.3, .6, '#8c9a86']].map(([x, v, c]) => toile((u, w) => { const k = (x + (u - .5) * .5) / (L + .2) + .5, n = v + (w - .5) * .22; return [x + (u - .5) * .5, h(k, n) + .012, -1.35 + n * 2]; }, auVent(tissu('toile', c), .05), [1, 1], 6));
  return groupe(grand, fond, frange, pieces, [-1, 0, 1].flatMap(x => { const X = x * L / 2; return [poteau([X, 0, .68], [X, h(.5 + x / 2, 1) + .16, .66], .04, m, .9), corde([X, h(.5 + x / 2, 1) + .08, .66], [X * 1.08, .04, 1.75], .03, .009), poteau([X * 1.08, -.06, 1.75], [X * 1.1, .2, 1.83], .022, m), poteau([X, -.05, -1.38], [X, h(.5 + x / 2, 0) + .1, -1.37], .035, m)]; }),
    TEINTES.map((c, i) => pose(couchage(c), { x: -1.8 + i * 1.2, z: .42, ry: (i % 2 ? .05 : -.04) })));
}
/** Tente d'une personne : toile de lin, coutures, un rabat qui bouge. */
function tente(teinte, graine) {
  const L = 2.1, H = 1.32, l = .58, drap = auVent(tissu('toile', teinte, { relief: 1.1 }), .018), m = ecorce('#9b8470'), ourlet = tissu('toile', '#7b6a4f');
  const creux = (u, v) => Math.sin(u * PI) * Math.sin(v * PI) * .07 + Math.sin(u * 17 + graine + v * 4) * .008;
  const pan = c => toile((u, v) => [c * (v * l - creux(u, v)), (H - Math.sin(u * PI) * .06) * (1 - v) + .02 - creux(u, v) * .3, (u - .5) * L], drap, [3, 2.2], 20);
  const couture = (c, u) => toile((a, v) => { const k = u + (a - .5) * .022; return [c * (v * l - creux(k, v) + .006), (H - Math.sin(k * PI) * .06) * (1 - v) + .026 - creux(k, v) * .3, (k - .5) * L]; }, ourlet, [.2, 2], 12);
  const rabat = s => { const g = pose(groupe(toile((u, v) => [s * (-u * .42 * v), -H * .96 * v, Math.sin(v * 7 + u * 5) * .03 * v + u * v * .3], drap, [1, 2], 12)), { x: s * .02, y: H, z: L / 2 + .02 }); g.children[0].geometry.applyMatrix4(new T.Matrix4().makeShear(0, 0, 0, 0, 0, 0)); return g; };
  // Les deux rabats sont ouverts le long des pans ; l'un d'eux bat un peu.
  const ouvert = s => { const g = pose(groupe(toile((u, v) => [s * v * (l - u * .2 * (1 + .3 * Math.sin(v * 6))), -H * v + .02, u * .26 * v + Math.sin(v * 9) * .02], drap, [1, 2], 12)), { y: H, z: L / 2 }); return s > 0 ? anime(g, t => { g.rotation.y = Math.sin(t * 1.9 + graine) * .1 + Math.sin(t * 3.1 + graine) * .05; }) : g; };
  return groupe(pan(1), pan(-1), [.02, .5, .98].flatMap(u => [couture(1, u), couture(-1, u)]), ouvert(1), ouvert(-1), toile((u, v) => [(u - .5) * 2 * l * v, H * (1 - v) + .02, -L / 2], drap, [2, 2], 6),
    poteau([0, 0, L / 2 + .04], [0, H + .16, L / 2 + .04], .026, m), poteau([0, 0, -L / 2 - .02], [0, H + .1, -L / 2 - .02], .026, m), poteau([0, H + .01, -L / 2 - .1], [0, H + .01, L / 2 + .1], .02, m, 1),
    corde([0, H + .06, L / 2 + .04], [0, .05, L / 2 + .95], .02, .008), poteau([0, -.08, L / 2 + .95], [0, .17, L / 2 + 1.02], .02, m), corde([0, H + .06, -L / 2], [0, .05, -L / 2 - .6], .02, .008),
    lueur('#ffb560', 1.5, .2, { y: .5, z: .5 }));
}
const TENTES = [[-1.98, -.1, .07], [-.66, -.3, .02], [.66, -.3, -.02], [1.98, -.1, -.07]];
/** 2 : chacun sa tente, et de quoi s'occuper : livre, jeu, luth. */
async function tentes() {
  const mats = ['#cdb88f', '#a9a68a', '#c4a078', '#b9b6a4'];
  const occupations = [await modele('book_encyclopedia_set_01', { piece: 2, rx: -PI / 2, e: .9 }), groupe(boite(.3, .03, .3, bois('#6f5038'), { y: .05 }), [...Array(6)].map((_, i) => cylindre(.012, .016, .05, unie(i % 2 ? '#e6d8b8' : '#2f2620'), { x: -.1 + (i % 3) * .1, y: .09, z: i < 3 ? -.07 : .07 }))),
    groupe(pose(maille(new T.SphereGeometry(.15, 24, 16), unie('#9c6233', { roughness: .4 })), { y: .07, e: [.85, .5, 1.15] }), boite(.045, .025, .42, unie('#4a2f1c'), { y: .1, z: -.34 }), [-1, 0, 1].map(i => boite(.002, .002, .55, unie('#e9dcc0'), { x: i * .012, y: .15, z: -.15 }))), await modele('wooden_bowl_01', { e: .6 })];
  const lanternes = await Promise.all([0, 2].map(i => modele('wooden_lantern_01', { h: .3, x: TENTES[i][0] + .62, z: 1.12 })));
  return avecLumiere(groupe(TENTES.map(([x, z, ry], i) => pose(groupe(tente(mats[i], i * 3 + 1), pose(couchage(TEINTES[i]), { z: .52, e: [.95, 1, 1] }), pose(occupations[i], { x: .36, z: 1.3, ry: .4 })), { x, z, ry })),
    lanternes, [0, 2].map(i => bougie(TENTES[i][0] + .62, .1, 1.12, 1.4))), { couleur: '#ffb066', force: 5, x: 0, y: .9, z: 1.3 });
}
/** Un tapis épais, roulé à partir de `k` (0 : rouleau, 1 : à plat). */
function tapis(mat, L = 2, l = .86) {
  const n = 60, g = new T.PlaneGeometry(1, 1, 1, n), p = g.attributes.position, uv = g.attributes.uv, objet = maille(g, mat), e = .035;
  for (let i = 0; i < p.count; i++) uv.setXY(i, uv.getX(i) * l * 2, uv.getY(i) * L * 2);
  objet.userData.derouler = k => {
    const plat = L * k, reste = L - plat;
    for (let i = 0; i < p.count; i++) {
      const rang = Math.floor(i / 2), s = rang / n * L, x = (i % 2 - .5) * l;
      if (s <= plat) p.setXYZ(i, x, .05, -L / 2 + s);
      else { const R = Math.sqrt(reste * e / PI + .0016), q = s - plat, r = Math.sqrt(Math.max(.0016, R * R - q * e / PI)), a = 2 * PI * (R - r) / e; p.setXYZ(i, x, .05 + R - r * Math.cos(a), -L / 2 + plat + r * Math.sin(a)); }
    }
    p.needsUpdate = true; g.computeVertexNormals();
  };
  objet.userData.derouler(1); objet.frustumCulled = false;
  return objet;
}
/** 3 : sous chaque sac, un matelas épais d'un beau tissu ; l'un se roule et se déroule. */
function matelas() {
  const toison = tissu('toison', '#b79f7c', { relief: 1.6 }), liseres = ['#7c2f35', '#2f5a63', '#a5782b', '#47613a'];
  const poses = TENTES.map(([x, z, ry], i) => pose(groupe(boite(.96, .07, 2.05, toison, { y: .04, z: .6 }, .8), boite(1, .03, 2.1, tissu('laine', liseres[i]), { y: .012, z: .6 }, 2)), { x, z, ry }));
  const libre = pose(tapis(toison), { x: 0, z: 2.35, ry: PI / 2 + .12 }), doublure = pose(tapis(tissu('laine', '#7c2f35'), 2.06, .92), { x: 0, y: -.02, z: 2.35, ry: PI / 2 + .12 });
  let vu = -1;
  return groupe(poses, doublure, anime(libre, t => { const p = t % 15, k = Math.round((p < 3.2 ? doux(p / 3.2) : p < 11 ? 1 : 1 - doux((p - 11) / 2.4)) * 200) / 200; if (k !== vu) { vu = k; [libre, doublure].forEach(o => o.userData.derouler(.04 + k * .96)); } }));
}

// --- Feu de camp et cuisine : au centre du camp ---------------------------------------------------------
const buches = (n, l, mat, braise) => [...Array(n)].map((_, i) => { const a = i * PI * 2 / n + .25; return poteau([Math.cos(a) * l, .07, Math.sin(a) * l], [Math.cos(a) * -.05, l * 1.1, Math.sin(a) * -.05], .05 + l * .025, i % 2 ? mat : braise, .8); });
const braises = () => new T.MeshStandardMaterial({ color: '#120907', emissive: '#ff6a24', emissiveIntensity: .9, emissiveMap: matiere('ecorce').map, map: matiere('ecorce').map, roughness: 1 });
const cendres = r => tache(0, 0, r, '#1d1a18', { opacite: .85 });
/** 0 : feu improvisé, petit, qui fume. */
async function feuImprovise() {
  const mat = ecorce('#6a5444');
  return groupe(cendres(.75), buches(4, .32, mat, braises()), await modele('dry_branches_medium_01', { x: .75, z: .55, e: .55, ry: 1 }), flamme(.55, .72, { y: .06 }, { graine: 2, langues: 1.3, force: .9 }), lueur('#ff7a2a', 3, .3, { y: .4 }),
    pose(vapeur(7, { taille: 1.1, haut: 3, force: .3, couleur: '#6f6a68' }), { y: .6 }), pose(etincelles(18, { couleur: '#ff9a3c', taille: .04, rayon: .2, haut: 2, vitesse: .6 }), { y: .25 }));
}
/** 1 et plus : cercle de pierres, deux pics en bois et leur barre. */
async function foyer() {
  const mat = ecorce('#6a5444'), b = braises(), pic = ecorce('#8a7460');
  const fourche = x => [poteau([x, -.05, 0], [x * .98, 1.5, 0], .045, pic, .85), poteau([x * .98, 1.44, 0], [x * .98, 1.68, .12], .028, pic), poteau([x * .98, 1.44, 0], [x * .98, 1.68, -.12], .028, pic)];
  return groupe(await modele('stone_fire_pit'), cendres(1.25), buches(6, .47, mat, b), maille(new T.SphereGeometry(.45, 20, 8, 0, PI * 2, 0, PI / 2), b, { y: .06, e: [1, .26, 1] }), fourche(-1.02), fourche(1.02), poteau([-1.25, 1.57, 0], [1.25, 1.55, 0], .032, pic, .9),
    flamme(1.05, 1.15, { y: .12 }, { graine: 1, langues: 1.2 }), flamme(.72, .85, { x: .14, y: .1, z: .16 }, { graine: 5, langues: 1.5, force: .8 }), flamme(.7, .8, { x: -.17, y: .1, z: .12 }, { graine: 9, langues: 1.5, force: .8 }),
    lueur('#ff7a2a', 5, .36, { y: .7 }), pose(etincelles(60, { couleur: '#ff9a3c', taille: .05, rayon: .4, haut: 4.4, vitesse: .95, errance: .42 }), { y: .35 }));
}
/** 1 seulement : une grille pendue, des vivres qui grésillent. */
function grille() {
  const f = fonte(), y = .98, viande = mijote('#6a2f16'), g = groupe([...Array(9)].map((_, i) => poteau([-.44 + i * .11, y, -.3], [-.44 + i * .11, y, .3], .008, f, 1)), [-.3, .3].map(z => poteau([-.46, y, z], [.46, y, z], .012, f, 1)), [[-.44, -.3], [.44, -.3], [-.44, .3], [.44, .3]].map(([x, z]) => corde([x, y, z], [x * .8, 1.56, 0], 0, .006, f)));
  const vivres = [[-.26, -.1, .4], [-.05, .1, -.3], [.18, -.08, .8], [.3, .14, .1]].map(([x, z, ry], i) => { const o = pose(i % 2 ? groupe(maille(new T.CapsuleGeometry(.038, .17, 6, 12), viande, { rz: PI / 2 })) : groupe(maille(new T.SphereGeometry(.085, 18, 12), mijote('#8a5426'), { e: [1.2, .45, .85] })), { x, y: y + .045, z, ry }); return anime(o, t => { o.position.y = y + .045 + Math.abs(Math.sin(t * 9 + i * 2)) * .012; }); });
  const tout = groupe(g, vivres, pose(vapeur(6, { taille: .6, haut: 1.5, force: .32 }), { y: y + .1 }));
  return groupe(anime(tout, t => { tout.rotation.z = Math.sin(t * 1.4) * .02; }));
}
/** 2 et plus : une marmite de ragoût qui mijote, touillée ; allume-feu et alcool gélifié. */
async function marmite() {
  const f = fonte(), y = .72, ragout = mijote('#6b3210');
  const pot = groupe(tourne([[.001, 0], [.2, .015], [.31, .1], [.36, .24], [.33, .38], [.3, .42], [.345, .45], [.345, .47], [.3, .47]], f, { y }, 36), tourne([[.3, .47], [.285, .44], [.29, .36]], mijote('#1d130d'), { y }, 36), [0, 1, 2].map(i => poteau([Math.cos(i * 2.09) * .22, y + .05, Math.sin(i * 2.09) * .22], [Math.cos(i * 2.09) * .27, y - .08, Math.sin(i * 2.09) * .27], .02, f)),
    maille(new T.TorusGeometry(.34, .012, 8, 28, PI), f, { y: y + .44 }), corde([0, y + .78, 0], [0, 1.57, 0], 0, .012, f), pose(maille(new T.CircleGeometry(.29, 30), ragout), { y: y + .385, rx: -PI / 2 }));
  const bulles = [...Array(7)].map((_, i) => { const b = maille(new T.SphereGeometry(.045, 12, 8), ragout), a = i * 2.4, d = .06 + (i % 3) * .075; b.material = mijote('#8a4a1c'); return anime(b, t => { const p = (t * .9 + i * .37) % 1; b.position.set(Math.cos(a) * d, y + .375, Math.sin(a) * d); b.scale.setScalar(Math.max(.01, Math.sin(p * PI)) * (p > .93 ? .2 : 1)); }); });
  const legumes = [[.13, .1, '#b5601a'], [-.15, .06, '#a08a3e'], [.02, -.16, '#b5601a'], [-.06, .17, '#556b2a']].map(([x, z, c]) => maille(new T.SphereGeometry(.035, 8, 6), mijote(c), { x, y: y + .385, z }));
  const cuillere = groupe(await modele('wooden_spoon', { y: .22, rx: -PI / 2, e: 2.5 }));
  const touille = pose(groupe(pose(cuillere, { x: .13, rz: -.28 })), { y: y + .36 });
  const pots = [0, 1, 2].map(i => cylindre(.055, .055, .09, METAL.laiton(), { x: 1.28 + (i % 2) * .13, y: .06, z: .62 + i * .1 }));
  const allume = pose(groupe(boite(.05, .03, .14, fer(), { y: .02 }), boite(.06, .05, .05, unie('#3a3d40', { roughness: .6 }), { x: .1, y: .03 }), anime(lueur('#ffc46a', .18, 0, { x: .07, y: .08 }), null)), { x: 1.05, z: .9, ry: .6 });
  const etincelle = allume.children[2]; anime(etincelle, t => { etincelle.material.opacity = (t % 3.4) < .28 ? Math.abs(Math.sin(t * 60)) : 0; });
  const planche = pose(groupe(await modele('wooden_cutting_board'), await modele('yellow_onion', { x: -.08, y: .035 }), await modele('yellow_onion', { x: .02, y: .035, z: .05, ry: 2 }), await modele('sweet_potato', { x: .12, y: .07, rz: PI / 2 })), { x: 1.35, y: .02, z: 1.1, ry: -.7 });
  return groupe(pot, bulles, legumes, anime(touille, t => { touille.rotation.y = t * 1.15; }), pose(vapeur(6, { taille: .8, haut: 2, force: .24 }), { y: y + .62 }), pots, lueur('#6fa8ff', .32, .5, { x: 1.28, y: .14, z: .62 }), allume, planche);
}
/** Papier écrit, pour les livres ouverts. */
const pageEcrite = (cle, options = {}) => new T.MeshStandardMaterial({ roughness: .95, side: T.DoubleSide, map: peinte(`page ${cle}`, 128, 160, c => {
  const r = hasard(cle.length * 7 + 1);
  c.fillStyle = '#cdbb8e'; c.fillRect(0, 0, 128, 160); c.fillStyle = '#4f3a26';
  for (let i = 0; i < 16; i++) c.fillRect(14, 16 + i * 8, i % 6 === 5 ? r(20, 50) : r(84, 100), 2.5);
}), ...options });
/** Couvert elfique : manche en liseré d'or, lame en feuille. */
function couvert(forme) {
  const argent = unie('#dfe6ea', { metalness: 1, roughness: .18 }), or = unie('#d8ae58', { metalness: 1, roughness: .25 }), f = new T.Shape(), l = forme ? .045 : .028;
  f.moveTo(0, .1); f.quadraticCurveTo(l, .17, 0, .3); f.quadraticCurveTo(-l, .17, 0, .1);
  const vrille = new T.CatmullRomCurve3([...Array(9)].map((_, i) => new T.Vector3(Math.sin(i * 1.6) * .007, i * .0125, Math.cos(i * 1.6) * .007)));
  return groupe(maille(new T.ExtrudeGeometry(f, { depth: .004, bevelEnabled: true, bevelSize: .002, bevelThickness: .002, bevelSegments: 1 }), argent), poteau([0, 0, 0], [0, .11, 0], .006, argent), maille(new T.TubeGeometry(vrille, 24, .0025, 5), or));
}
/** 3 : table dressée, ustensiles elfiques, livre de cuisine dont les pages tournent. */
async function cuisineElfique() {
  const y = .8, P = bois('#a88a6c'), nappe = tissu('laine', '#7d8f63');
  const papier = new T.MeshStandardMaterial({ roughness: .95, side: T.DoubleSide, map: peinte('recette', 128, 160, c => { c.fillStyle = '#d3c296'; c.fillRect(0, 0, 128, 160); c.fillStyle = '#6b4a2c'; for (let i = 0; i < 13; i++) c.fillRect(14, 62 + i * 7, 60 + (i * 29) % 40, 2); c.fillStyle = '#a2452c'; c.fillRect(14, 12, 64, 5); c.fillStyle = '#7f9350'; c.beginPath(); c.arc(92, 40, 17, 0, 7); c.fill(); }) });
  const feuille = s => toile((u, v) => [s * u * .25, .03 + Math.sin(u * PI) * .028, (v - .5) * .36], papier, [1, 1], 10), page = groupe(feuille(1));
  const livre = pose(groupe(boite(.54, .02, .39, matiere('cuir', { teinte: '#6f3428' }), { y: .01 }), feuille(1), feuille(-1), pose(page, { y: .004 })), { y: y + .14, x: -.1, z: -.02, rx: .55, e: 1.15 });
  anime(page, t => { const p = t % 5; page.rotation.z = p < 1.5 ? doux(p / 1.5) * (PI - .06) : 0; page.visible = p < 1.5; });
  const argent = unie('#dfe6ea', { metalness: 1, roughness: .2 }), plat = (x, z, r) => tourne([[.001, .012], [r * .7, .012], [r, .035], [r, .042], [r * .7, .02], [.001, .02]], argent, { x, y, z }, 36);
  const supports = [-.5, -.36, -.22].map((x, i) => { const g = pose(groupe(couvert(i % 2)), { x: x + .32, y: y + .96, z: -.36, rz: PI, e: 1.9 }); return anime(g, t => { g.rotation.z = PI + Math.sin(t * 2 + i) * .07; }); });
  return groupe(boite(1.7, .06, .8, P, { y: y - .03 }), [[-.76, -.32], [.76, -.32], [-.76, .32], [.76, .32]].map(([x, z]) => poteau([x * 1.06, 0, z * 1.1], [x, y - .05, z], .04, ecorce('#9b8470'), .9)),
    toile((u, v) => { const w = (v - .5) * 1.25, b = Math.max(0, Math.abs(w) - .41); return [(u - .5) * .9 - .12, y + .006 - b, Math.sign(w) * Math.min(Math.abs(w), .42) + Math.sin(u * 15) * .012 * (b > 0)]; }, nappe, [3, 4], 24),
    livre, plat(.5, .18, .17), plat(-.58, .16, .15), pose(groupe(couvert(1)), { x: .24, y: y + .015, z: .32, rx: -PI / 2, e: 1.1 }), pose(groupe(couvert(0)), { x: .3, y: y + .015, z: .32, rx: -PI / 2, e: 1.1 }),
    await modele('food_apple_01', { x: .46, y: y + .03, z: .16 }), await modele('food_apple_01', { x: .55, y: y + .03, z: .21, ry: 2 }), await modele('yellow_onion', { x: -.6, y: y + .03, z: .18 }), await modele('brass_goblets', { x: -.62, y, z: -.2, e: .75 }),
    [-.3, .6].map(x => poteau([x - .1, y, -.37], [x - .1, y + 1.02, -.37], .02, ecorce('#9b8470'))), poteau([-.5, y + 1, -.37], [.6, y + 1, -.37], .016, ecorce('#9b8470')), supports, await modele('brass_pan_01', { x: .36, y: y + .48, z: -.34, rx: PI / 2, e: .95, rz: 0 }),
    await modele('wicker_basket_01', { x: 1.15, z: .1, e: 1.1, ry: .3 }), await modele('sweet_potato', { x: 1.1, y: .12, z: .1, e: 1.2 }), await modele('sweet_potato', { x: 1.2, y: .13, z: .14, rz: 1, e: 1.2 }));
}

// --- Sécurité : sur le tour du camp ; `tour` : sommets [x, z] ------------------------------------------------
/** Points le long du tour, tous les `pas` mètres : [x, z, direction du côté]. */
function jalons(tour, pas) {
  const l = [];
  tour.slice(1).forEach(([x, z], k) => { const [a, c] = tour[k], n = Math.round(Math.hypot(x - a, z - c) / pas); for (let i = k ? 1 : 0; i <= n; i++) l.push([a + (x - a) * i / n, c + (z - c) * i / n, Math.atan2(-(z - c), x - a), k]); });
  return l;
}
/** 1 : fils et clochettes ; un coup de vent les fait tinter, l'une après l'autre. */
function clochettes(tour) {
  const g = new T.Group(), r = hasard(21), mat = ecorce('#9b8470'), points = jalons(tour, 2.3).map(([x, z]) => [x + r(-.1, .1), .62 + r(-.05, .06), z + r(-.1, .1)]);
  points.forEach(([x, y, z], i) => {
    g.add(poteau([x, -.1, z], [x + r(-.06, .06), y + .14, z + r(-.06, .06)], .04, mat));
    if (!i) return;
    const a = points[i - 1];
    g.add(corde(a, [x, y, z], .09, .012));
    [.3, .52, .74].forEach((k, n) => {
      const cloche = groupe(pose(tourne([[.005, .1], [.03, .095], [.042, .05], [.062, .004], [.055, 0]], METAL.laiton()), { y: -.1 }), maille(new T.SphereGeometry(.014, 8, 6), fer(), { y: -.1 }));
      pose(cloche, { x: a[0] + (x - a[0]) * k, y: a[1] + (y - a[1]) * k - .02 - Math.sin(k * PI) * .085, z: a[2] + (z - a[2]) * k, ry: r(0, 3), e: 1.7 });
      const quand = (i + k) * .22;
      g.add(anime(cloche, t => { const d = (t - quand + 90) % 9; cloche.rotation.z = Math.sin(t * 1.2 + i + n) * .05 + Math.exp(-d * 1.1) * Math.sin(d * 17) * .75; }));
    });
  });
  return g;
}
/** 2 : filets de camouflage garnis de feuilles, sur les deux côtés du fond. */
function filets(tour) {
  const g = new T.Group(), m = ecorce('#8f7b68'), r = hasard(77), H = 1.95;
  const maillage = new T.MeshStandardMaterial({ side: T.DoubleSide, alphaTest: .4, roughness: 1, map: peinte('filet', 128, 128, c => { c.clearRect(0, 0, 128, 128); c.strokeStyle = '#5d5a3a'; c.lineWidth = 7; for (let i = -1; i < 3; i++) { c.beginPath(); c.moveTo(i * 64, 0); c.lineTo(i * 64 + 128, 128); c.moveTo(i * 64 + 128, 0); c.lineTo(i * 64, 128); c.stroke(); } }) });
  const feuille = new T.Shape(); feuille.moveTo(0, 0); feuille.quadraticCurveTo(.07, .07, 0, .2); feuille.quadraticCurveTo(-.07, .07, 0, 0);
  const formes = [], teintes = ['#4f6a2c', '#6d7d33', '#3d5526', '#8a7a36', '#7a5a2c'];
  [[1, 2], [2, 3]].forEach(([i, j], cote) => {
    const [x1, z1] = tour[i], [x2, z2] = tour[j], n = 4, P = k => [x1 + (x2 - x1) * k, z1 + (z2 - z1) * k];
    for (let k = 0; k < n; k++) {
      const de = P((k + .06) / n), a = P((k + .94) / n), dx = (a[0] - de[0]), dz = a[1] - de[1], L = Math.hypot(dx, dz), vers = [-(de[0] + a[0]) / 2, -(de[1] + a[1]) / 2], q = Math.hypot(...vers), ox = -vers[0] / q, oz = -vers[1] / q;
      const pt = (u, v) => { const s = Math.sin(u * PI), h = (H + Math.sin(u * 9 + k) * .08) * (1 - v) - s * .35 * (1 - v); return [de[0] + dx * u + ox * (v * v * .55), Math.max(.03, h), de[1] + dz * u + oz * (v * v * .55)]; };
      g.add(toile(pt, auVent(maillage, .05), [L * 2.4, 4.6], 14), poteau([de[0], -.05, de[1]], [de[0], H + .12, de[1]], .04, m), poteau([a[0], -.05, a[1]], [a[0], H + .12, a[1]], .04, m), corde([de[0], H + .04, de[1]], [a[0], H + .04, a[1]], .18, .012));
      for (let f = 0; f < 150; f++) formes.push([...pt(r(.01, .99), Math.sqrt(r()) * .98), cote]);
    }
  });
  const touffes = new T.InstancedMesh(new T.ShapeGeometry(feuille, 4), auVent(new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: .85 }), .06), formes.length), o = new T.Object3D();
  formes.forEach(([x, y, z], i) => { o.position.set(x + r(-.05, .05), y, z + r(-.05, .05)); o.rotation.set(r(-1.6, 1.6), r(0, 6.3), r(1.8, 4.4)); o.scale.setScalar(r(.9, 1.9)); o.updateMatrix(); touffes.setMatrixAt(i, o.matrix); touffes.setColorAt(i, new T.Color(teintes[Math.floor(r(0, 5))])); });
  touffes.frustumCulled = false; touffes.castShadow = touffes.receiveShadow = true;
  g.add(touffes);
  return g;
}
/** 3 : petits dispositifs sonores reliés ; quand l'un part, tous suivent. */
function sonores(tour) {
  const g = new T.Group(), laiton = METAL.laiton(), acier = fer(), rond = new T.RingGeometry(.93, 1, 48);
  const points = jalons(tour.map(([x, z]) => [x * .9, z * .9]), 2.9);
  points.forEach(([x, z], i) => {
    const onde = [0, 1].map(() => new T.Mesh(rond, new T.MeshBasicMaterial({ color: '#ffd98a', transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide }))), voyant = lueur('#ffb13d', .5, .25, { y: .17 });
    const plateau = groupe(cylindre(.15, .17, .035, laiton, { y: .075 }, 28), pose(tourne([[.02, 0], [.025, .05], [.05, .1], [.1, .13]], laiton), { y: .1 }));
    const d = pose(groupe(cylindre(.2, .23, .06, acier, { y: .03 }, 28), plateau, voyant, onde.map(o => pose(o, { y: .06, rx: -PI / 2 }))), { x, z, e: 1.25 });
    g.add(anime(d, t => {
      const p = (t + 2) % 11 - Math.min(i, points.length - i) * .09;      // le premier part, les autres aussitôt
      plateau.position.y = p > 0 && p < .5 ? -.03 : 0;
      voyant.material.opacity = p > 0 && p < 1.8 ? .95 * (1 - p / 1.8) + .2 : .2 + Math.sin(t * 2 + i) * .08;
      onde.forEach((o, k) => { const q = (p - k * .35) / 1.3; o.visible = q > 0 && q < 1; if (o.visible) { o.scale.setScalar(.2 + q * 1.35); o.material.opacity = .85 * (1 - q); } });
    }));
    if (i) { const [a, c] = points[i - 1]; g.add(corde([a, .04, c], [x, .04, z], .01, .009, unie('#2c2620'))); }
  });
  return g;
}

// --- Coin détente et lecture ----------------------------------------------------------------------------------
/** 0 : rien d'accueillant : des cailloux, une branche morte, une feuille qui traîne. */
async function coinVide() {
  const feuille = new T.Shape(); feuille.moveTo(0, -.09); feuille.quadraticCurveTo(.07, 0, 0, .1); feuille.quadraticCurveTo(-.07, 0, 0, -.09);
  const morte = maille(new T.ShapeGeometry(feuille), unie('#8a5a26', { side: T.DoubleSide, roughness: .9 }));
  anime(morte, t => { const p = (t * .11) % 1, u = p * PI * 2; morte.position.set(Math.sin(u) * 1, .05 + Math.abs(Math.sin(u * 4)) * .22, .3 + Math.cos(u * 2) * .5); morte.rotation.set(-PI / 2 + Math.sin(u * 7) * .8, 0, u * 5); });
  return groupe(await modele('dry_branches_medium_01', { x: -.35, z: .1, ry: .9, e: 1.1 }), ...await Promise.all([[0, .75, -.35, .32], [2, 1.05, .15, .2], [4, -.95, -.5, .24]].map(([piece, x, z, h], i) => modele('rock_moss_set_01', { piece, x, z, y: -.04, h, ry: i * 2 }))), tache(.1, .45, .6, '#2b2017', { opacite: .55, graine: 3 }), morte);
}
/** 1 : un sac ouvert, des livres et des manuels ; une page se soulève. */
async function sacDeLivres() {
  const cuir = matiere('cuir', { teinte: '#c98f5c', side: T.DoubleSide }), sac = groupe(
    toile((u, v) => { const a = u * PI * 2, k = .82 + Math.sin(v * PI) * .2 + Math.sin(a * 5) * .03 * v; return [Math.cos(a) * .36 * k, .02 + v * .5, Math.sin(a) * .22 * k]; }, cuir, [3, 1], 28),
    toile((u, v) => [(u - .5) * .64, .52 - v * .1 + Math.sin(v * PI) * .05, -.19 - v * .42], cuir, [1, 1], 10), pose(maille(new T.TorusGeometry(.17, .016, 8, 20, PI), matiere('cuir', { teinte: '#6d4327' })), { y: .5, z: .17, rx: .3 }), [-.2, .2].map(x => boite(.05, .07, .015, METAL.laiton(), { x, y: .3, z: .23 })));
  const livres = await Promise.all([[0, -.18, .36, 0, .25], [1, -.03, .4, .06, -.1], [2, .14, .37, 0, .18]].map(([piece, x, y, z, rz]) => modele('book_encyclopedia_set_01', { piece, x, y, z, rz })));
  const aterre = await Promise.all([[3, .62, .25, .5], [1, .66, .22, 1.1], [0, -.6, .42, -.4]].map(([piece, x, z, rz], i) => modele('book_encyclopedia_set_01', { piece, x, y: i === 1 ? .07 : .01, z, rx: -PI / 2, rz })));
  const papier = pageEcrite('manuel'), feuille = s => toile((u, v) => [s * u * .22, .03 + Math.sin(u * PI) * .025, (v - .5) * .32], papier, [1, 1], 8), page = groupe(feuille(1));
  anime(page, t => { const p = t % 4; page.rotation.z = p < 1.8 ? doux(p / 1.8) * (PI - .05) : Math.max(0, .18 * Math.sin((p - 1.8) * 5) * Math.exp(-(p - 1.8))); page.visible = true; });
  return groupe(sac, livres, aterre, pose(groupe(boite(.47, .02, .35, matiere('cuir', { teinte: '#3f5a4a' }), { y: .01 }), feuille(1), feuille(-1), page), { x: .02, z: .62, ry: .3, e: 1.15 }));
}
/** 2 : chaises pliantes et coussins, du thé qui fume. */
async function chaises() {
  const teintes = ['#8d3f35', '#3f6a72', '#a8802f'], places = [[-1.15, .35, .7], [1.2, .15, -.75], [.05, -.85, 0]];
  const assises = await Promise.all(places.map(async ([x, z, ry], i) => {
    const dossier = groupe([-.2, .2].map(a => poteau([a, .4, -.2], [a, .98, -.32], .018, bois('#a88a6c'), 1)), toile((u, v) => [(u - .5) * .44, .95 - v * .34, -.31 + v * .07 - Math.sin(u * PI) * .05], tissu('jute', '#cdb58c'), [1, 1], 10));
    const coussin = maille(new T.SphereGeometry(.24, 26, 18), tissu('laine', teintes[i], { relief: 1.6 }), { y: .49, z: .02, e: [.95, .3, .88] }), p = coussin.geometry.attributes.position;
    for (let k = 0; k < p.count; k++) { const a = Math.atan2(p.getZ(k), p.getX(k)), c = 1 + .2 * Math.abs(Math.sin(a * 2)) ** 2; p.setX(k, p.getX(k) * c); p.setZ(k, p.getZ(k) * c); }
    coussin.geometry.computeVertexNormals();
    return pose(groupe(await modele('folding_wooden_stool', { h: .44 }), dossier, coussin), { x, z, ry, e: 1.08 });
  }));
  const gueridon = pose(groupe(await modele('tea_set_01', { y: .5, e: .62, ry: .5 }), cylindre(.42, .42, .035, bois('#8f7359'), { y: .48 }, 30), [0, 2.1, 4.2].map(a => poteau([Math.cos(a) * .32, 0, Math.sin(a) * .32], [Math.cos(a) * -.1, .47, Math.sin(a) * -.1], .02, ecorce('#9b8470'), 1)), pose(vapeur(4, { taille: .28, haut: .6, force: .45 }), { x: -.16, y: .62, z: 0 })), { x: 0, z: .95, e: 1 });
  return groupe(assises, gueridon, pose(maille(new T.CircleGeometry(1.75, 40), tissu('laine', '#7a4038', { relief: 1.8 })), { y: .018, rx: -PI / 2, e: [1, .78, 1] }));
}
/** 3 : bibliothèque de voyage et tableau ; un livre ouvert flotte et s'éclaire. */
async function etude() {
  const rangees = (await Promise.all([.1, .66].flatMap((h, r) => [0, 1].map(k => modele('book_encyclopedia_set_01', { x: -.26 + k * .5, y: h + .03, z: .06, e: .95, ry: r ? PI : 0 })))));
  const P = bois('#c9a883'), meuble = groupe(boite(1.12, .05, .36, P, { y: .08 }), boite(1.12, .05, .36, P, { y: .64 }), boite(1.12, .05, .36, P, { y: 1.2 }), [-.56, .56].map(x => boite(.05, 1.24, .36, P, { x, y: .6 })), boite(1.1, 1.2, .03, P, { y: .6, z: -.17 }), rangees);
  const papier = pageEcrite('grimoire', { emissive: '#ffb95a', emissiveIntensity: .06 }), aile = s => groupe(toile((u, v) => [s * u * .24, .02 + Math.sin(u * PI) * .035, (v - .5) * .34], papier, [1, 1], 8), pose(boite(.25, .014, .36, matiere('cuir', { teinte: '#34507a' })), { x: s * .125, y: 0 }));
  const g = aile(-1), d = aile(1), livre = pose(groupe(g, d, lueur('#ffd88a', 1.1, .4, { y: .08 })), { y: 1.72, rx: .5, e: 1.3 });
  anime(livre, t => { livre.position.y = 1.72 + Math.sin(t * 1.2) * .08; livre.rotation.y = Math.sin(t * .5) * .5; const b = .12 + Math.sin(t * 1.7) * .1; g.rotation.z = -b; d.rotation.z = b; });
  const tableau = await modele('standing_chalkboard_01', { x: 1.15, z: .05, ry: -.45, e: .92 });
  return avecLumiere(groupe(meuble, livre, tableau, await modele('wooden_candlestick', { h: .22, x: -.42, y: 1.225, z: .02 }), bougie(-.42, 1.45, .02, 1.3), pose(etincelles(22, { couleur: '#ffd98a', taille: .04, rayon: .4, haut: .9, vitesse: .18, errance: .2 }), { y: 1.5 })), { couleur: '#ffd79a', force: 6, x: 0, y: 2.3, z: 1.5 });
}

/** id de la couche : [poste, niveau min, niveau max, fabrique, décalage dans le poste { x, z, ry }]. */
export const COUCHES = {
  atelier0: ['atelier', 0, 0, vieuxOutils], atelier1: ['atelier', 1, 3, reparation, { x: 0 }], atelier2: ['atelier', 2, 3, alchimie, { x: 2.5, z: .15, ry: -.25 }], atelier3: ['atelier', 3, 3, ingenierie, { x: -2.5, z: .15, ry: .25 }],
  repos0: ['repos', 0, 0, vieuxSacs], repos1: ['repos', 1, 1, tenteCommune], repos2: ['repos', 2, 3, tentes], repos3: ['repos', 3, 3, matelas],
  feu0: ['feu', 0, 0, feuImprovise], feu1: ['feu', 1, 3, foyer], feu1g: ['feu', 1, 1, grille], feu2: ['feu', 2, 3, marmite], feu3: ['feu', 3, 3, cuisineElfique],
  securite1: ['securite', 1, 3, clochettes], securite2: ['securite', 2, 3, filets], securite3: ['securite', 3, 3, sonores],
  detente0: ['detente', 0, 0, coinVide], detente1: ['detente', 1, 3, sacDeLivres, { x: -1.5, z: .9, ry: .3 }], detente2: ['detente', 2, 3, chaises, { z: .5 }], detente3: ['detente', 3, 3, etude, { z: -1.05 }]
};
/** Couches visibles pour { atelier: 0…3, repos, feu, securite, detente }. */
export const couchesDe = niveaux => Object.keys(COUCHES).filter(id => { const [poste, min, max] = COUCHES[id], n = Number(niveaux?.[poste]) || 0; return n >= min && n <= max; });
