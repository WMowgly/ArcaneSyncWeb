// camp3d/vie.js
// ---------------------------------------------------------------------------
// V2.8 — Ce qui donne vie au campement, sans rien acheter : les personnages
// assis autour du feu, le ruisseau, les papillons, les oiseaux.
// Un objet animé porte `userData.vie = t => …`, appelé à chaque image.
// ---------------------------------------------------------------------------
import { T, temps, hasard, matiere, unie, pose, maille, boite, cylindre, poteau, corde, toile, tourne, groupe, modele, lueur } from './outils.js';

const PI = Math.PI;
const anime = (objet, vie) => { objet.userData.vie = vie; return objet; };

// --- Personnages -----------------------------------------------------------------------
// Par classe : la cape, et l'objet posé à côté.
const TENUES = {
  guerrier: ['#a8402f', () => modele('ornate_war_hammer', { x: .5, y: .02, z: .05, rx: -.3, e: 1.05 })],
  paladin: ['#c79a3a', () => modele('kite_shield', { x: .52, y: .02, z: .12, rx: -.25, ry: .2, e: .62 })],
  clerc: ['#d9cfb8', () => modele('wooden_candlestick', { x: .48, z: .2, h: .3 })],
  mage: ['#6a4a9c', () => baton('#9a7bff')],
  druide: ['#6f8f3a', () => baton('#8dff6a')],
  ranger: ['#2f6b62', () => arc()],
  aventurier: ['#3a6a94', () => modele('antique_estoc', { x: .48, y: 0, z: .1, rx: -.25, e: .85 })],
  sorceleur: ['#737b85', () => modele('antique_estoc', { x: .48, y: 0, z: .1, rx: -.25, e: .85 })],
  voleur: ['#4b4560', () => modele('wicker_basket_01', { x: .5, z: .15 })],
  marchand: ['#b8692c', () => modele('treasure_chest', { x: .62, z: .1, ry: -.3, e: .5 })]
};
const baton = couleur => groupe(poteau([.45, 0, .15], [.5, 1.45, -.02], .028, matiere('ecorce', { teinte: '#a98c70' })), maille(new T.OctahedronGeometry(.085), unie(couleur, { emissive: couleur, emissiveIntensity: 1.2 }), { x: .5, y: 1.53, z: -.02 }), lueur(couleur, .8, .7, { x: .5, y: 1.53, z: -.02 }));
const arc = () => {
  const c = new T.CatmullRomCurve3([[.42, .02, .1], [.62, .32, .06], [.6, .68, 0], [.62, 1.02, -.06], [.42, 1.32, -.1]].map(p => new T.Vector3(...p)));
  return groupe(maille(new T.TubeGeometry(c, 24, .018, 6), unie('#7a4a26')), corde([.42, .02, .1], [.42, 1.32, -.1], 0, .005, unie('#efe6cf')));
};
/** Un voyageur encapuchonné tourné vers +z, assis ou `debout` ; `rang` décale ses mouvements. */
export async function personnage(classe, rang, debout = false) {
  const [couleur, objet] = TENUES[String(classe || '').trim().toLowerCase().split(' ')[0]] || ['#8a6242', null];
  const cape = matiere('laine', { teinte: couleur, side: T.DoubleSide, relief: 1.4 }), tunique = matiere('toile', { teinte: '#75695a' }), braies = matiere('toile', { teinte: '#5b4c3e' }), cuir = matiere('cuir', { teinte: '#6b4630' }), ombre = unie('#0e0a08', { roughness: 1 }), peau = unie('#b98560', { roughness: .75 });
  const h = debout ? .9 : .48, r = hasard(rang * 31 + 7), plis = [...Array(5)].map(() => r(0, 6.3));      // h : hauteur des hanches
  // Cape fendue devant ; les plis se creusent vers le bas.
  const bas = debout ? .2 : .03, haut = h + .62;
  const pan = toile((u, v) => {
    const a = (u - .5) * PI * 1.62 + PI, creux = Math.sin(a * 7 + plis[0]) * .55 + Math.sin(a * 13 + plis[1]) * .3 + Math.sin(a * 4 + plis[2] + v * 2) * .4;
    const large = v < .16 ? .1 + Math.sin(v / .16 * PI / 2) * .15 : .25 + (v - .16) * (debout ? .1 : .22) + Math.max(0, v - .5) * .1, l = large + creux * .034 * Math.max(0, v - .12);
    return [Math.sin(a) * l * 1.12, haut - (haut - bas) * v + Math.sin(a * 5 + plis[3]) * .02 * v, Math.cos(a) * l * .86 - (debout ? .03 : .05 * v)];
  }, cape, [2.2, 2], 44);
  const buste = groupe(tourne([[.19, 0], [.2, .1], [.165, .22], [.19, .4], [.18, .52], [.07, .6], [.001, .61]], tunique, { y: h, e: [1, 1, .78] }, 22), cylindre(.172, .176, .055, cuir, { y: h + .2, e: [1, 1, .8] }, 22), boite(.05, .055, .02, unie('#a9843f', { metalness: 1, roughness: .35 }), { y: h + .2, z: .145 }));
  const capuche = toile((u, v) => {
    // v : du bord du visage vers la nuque ; la pointe retombe derrière.
    const a = (u - .5) * PI * 1.55, l = .168 * Math.cos(v * 1.25) ** .55 + .012 * Math.sin(a * 6 + plis[4]) * v, p = v ** 3;
    return [Math.sin(a) * l, .03 + Math.cos(a) * l * 1.18 - p * .05, .15 - v * .34 - p * .08];
  }, cape, [1.4, 1], 24);
  const fond = maille(new T.SphereGeometry(.15, 18, 12), cape, { y: .04, z: -.06, e: [1.02, 1.1, .95] });
  const tete = pose(groupe(capuche, fond, maille(new T.SphereGeometry(.118, 18, 14), ombre, { y: .03, z: .03 }), maille(new T.SphereGeometry(.088, 18, 14), peau, { y: -.005, z: .062, e: [.9, 1.15, .9] }), maille(new T.ConeGeometry(.016, .045, 6), peau, { y: .0, z: .145, rx: .35 }),
    rang % 2 ? maille(new T.SphereGeometry(.07, 12, 10), unie(['#4a3222', '#7a7068'][rang % 4 > 1 ? 1 : 0], { roughness: 1 }), { y: -.065, z: .07, e: [.95, .8, .75] }) : null), { y: haut + .07, z: .02 });
  const membres = [-1, 1].flatMap(s => [poteau([s * .21, haut - .14, .01], [s * .25, h + .22, .12], .062, tunique, .9), poteau([s * .25, h + .22, .12], [s * .13, h + (debout ? .2 : .26), .37], .052, tunique, .85), maille(new T.SphereGeometry(.042, 10, 8), peau, { x: s * .125, y: h + (debout ? .2 : .265), z: .4, e: [.85, .7, 1.25] })]);
  const bras = groupe(membres);
  const jambes = [-1, 1].flatMap(s => (debout ? [poteau([s * .1, h + .05, 0], [s * .12, .34, .02], .09, braies, .75), poteau([s * .12, .4, .02], [s * .12, .05, 0], .066, cuir, .9)]
    : [poteau([s * .1, h + .05, .04], [s * .16, .5, .45], .09, braies, .82), poteau([s * .16, .5, .44], [s * .17, .28, .5], .07, braies, .9), poteau([s * .17, .32, .5], [s * .17, .05, .5], .064, cuir, .9)])
    .concat(pose(maille(new T.CapsuleGeometry(.055, .15, 6, 12), cuir), { x: s * (debout ? .12 : .17), y: .055, z: debout ? .07 : .57, rx: PI / 2 })));
  const corps = groupe(pan, buste, tete, bras, maille(new T.TorusGeometry(.085, .028, 8, 18), cape, { y: haut - .02, rx: PI / 2 }));
  return anime(groupe(corps, jambes, objet && await objet()), t => {
    const u = t + rang * 2.7;
    corps.scale.y = 1 + Math.sin(u * 1.7) * .008;
    corps.rotation.x = (debout ? 0 : .05) + Math.sin(u * .43) * .03;
    tete.rotation.y = debout ? Math.sin(u * .45) * .85 : Math.sin(u * .37) * .5 * Math.abs(Math.sin(u * .19 + rang));
    tete.rotation.x = (debout ? .05 : .12) + Math.sin(u * .9) * .05;
    bras.position.y = Math.sin(u * .61) * .02;
  });
}

// --- Ruisseau ---------------------------------------------------------------------------
/** Distance le long de b du milieu du ruisseau, selon a (axes du lieu, voir scene.js). */
export const lit = a => 8.9 + Math.sin(a * .42) * .55;
export async function ruisseau(auSol) {
  const n = 90, large = 1.15, g = new T.PlaneGeometry(1, 1, n, 6), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const a = -20 + uv.getX(i) * 40, [x, z] = auSol(a, lit(a) + (uv.getY(i) - .5) * 2 * large * (1 + Math.sin(a * 1.3) * .12));
    p.setXYZ(i, x, .035, z); uv.setXY(i, a, uv.getY(i));
  }
  const eau = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { t: temps }, vertexShader: 'varying vec2 q; void main(){ q = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float t; varying vec2 q; float h(vec2 p){ p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 34.5); return fract(p.x * p.y); }
      float br(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      // Deux trains de rides qui descendent le courant, à des vitesses différentes.
      float rides(vec2 p){ return br(p * vec2(1.5, 2.6) - vec2(t * .8, 0.)) * .5 + br(p * vec2(3.6, 5.5) + vec2(-t * 1.35, t * .1)) * .3 + br(p * vec2(8., 11.) + vec2(-t * 1.9, -t * .2)) * .13; }
      void main(){ vec2 p = vec2(q.x, q.y * 2.3); float bord = 1. - abs(q.y - .5) * 2., rive = bord + (br(vec2(q.x * 2.3, q.y * 5.)) - .5) * .3, e = .03;
        float r0 = rides(p); vec3 n = normalize(vec3((r0 - rides(p + vec2(e, 0.))) / e * .11, 1., (r0 - rides(p + vec2(0., e))) / e * .11));
        vec3 vue = normalize(vec3(-.4, .71, .58)), ref = reflect(-vue, n), soleil = normalize(vec3(-.52, .58, -.63));
        float fond = smoothstep(.05, .8, bord), fresnel = .05 + .75 * pow(1. - max(dot(vue, n), 0.), 3.);
        vec3 lit = mix(vec3(.17, .13, .075) * (.6 + .8 * br(p * 7.)), vec3(.018, .045, .038), fond);
        vec3 ciel = mix(vec3(.62, .5, .36), vec3(.28, .42, .62), smoothstep(.1, .9, ref.y)) * (.35 + .9 * br(ref.xz * 5. + 3.));
        vec3 k = mix(lit, ciel, fresnel * 1.5) + vec3(1., .86, .62) * pow(max(dot(ref, soleil), 0.), 70.) * 1.4;
        k += vec3(.5, .52, .48) * smoothstep(.2, .08, rive) * smoothstep(.45, .8, br(p * 6. - vec2(t * .7, 0.))) * .35;
        gl_FragColor = vec4(k, smoothstep(.02, .1, rive) * mix(.72, .97, fond));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }));
  const r = hasard(31), galets = await Promise.all([...Array(34)].map((_, i) => { const a = -16 + i * .95 + r(-.3, .3), [x, z] = auSol(a, lit(a) + (i % 2 ? 1 : -1) * r(1, 1.35)); return modele('rock_moss_set_01', { piece: i % 6, h: r(.16, .36), x, y: -.05, z, ry: r(0, 6) }); }));
  // Un petit pont de planches.
  const planches = matiere('planches', { teinte: '#a3a08c' }), a = .6, [px, pz] = auSol(a, lit(a));
  const pont = pose(groupe([...Array(9)].map((_, i) => boite(1.15, .07, .3, planches, { y: .22 + Math.cos((i - 4) * .33) * .14, z: (i - 4) * .33, rx: (i - 4) * .09, ry: r(-.03, .03) })), [-.5, .5].map(x => poteau([x, .12, -1.5], [x, .12, 1.5], .07, matiere('ecorce'), 1))), { x: px, z: pz, ry: -PI / 4 });
  return groupe(eau, galets, pont);
}

// --- Papillons et oiseaux ------------------------------------------------------------------
/** Deux ailes (gauche, droite) d'après leur contour [[écart, avant], …], charnière au milieu. */
const ailes = (couleur, contour, l) => [1, -1].map(s => {
  const c = new T.CatmullRomCurve3(contour.map(([x, y]) => new T.Vector3(s * x * l, y * l, 0)), true, 'catmullrom', .4);
  const g = new T.ShapeGeometry(new T.Shape(c.getPoints(30).map(p => new T.Vector2(p.x, p.y)))); g.rotateX(-PI / 2);
  return new T.Mesh(g, unie(couleur, { side: T.DoubleSide, roughness: .8, emissive: couleur, emissiveIntensity: .2 }));
});
const PAPILLON = [[0, .15], [.45, .85], [1, .9], [.95, .3], [.4, .02], [.7, -.35], [.5, -.8], [.15, -.55]];
const OISEAU = [[0, .22], [.45, .3], [1, -.12], [.5, .02], [0, -.2]];
const ROBES = ['#d98a2b', '#e6dfc8', '#6f8fb5', '#c9a63a', '#a8502c'];
export function papillons(nombre = 6) {
  const r = hasard(41), g = new T.Group();
  for (let i = 0; i < nombre; i++) {
    const c = ROBES[i % ROBES.length], [d, q] = ailes(c, PAPILLON, .085), x = r(-7.5, 7.5), z = r(-5, 6), v = r(.35, .7), e = r(0, 40);
    const b = pose(groupe(d, q, cylindre(.006, .006, .07, unie('#1d1712'), { rx: PI / 2 })), { e: 1.1 });
    b.userData.vie = t => {
      const u = t * v + e, bat = Math.sin(t * 13 + e) * .95;
      const avant = [x + Math.sin(u) * 1.7 + Math.sin(u * 2.3) * .5, z + Math.cos(u * .83) * 1.5], dx = Math.cos(u) * 1.7 + Math.cos(u * 2.3) * 1.15, dz = -Math.sin(u * .83) * 1.25;
      b.position.set(avant[0], .9 + Math.sin(u * 2.7) * .35 + Math.sin(t * 6 + e) * .05, avant[1]);
      b.rotation.y = Math.atan2(-dx, -dz);
      d.rotation.z = .25 + bat; q.rotation.z = -.25 - bat;
    };
    g.add(b);
  }
  return g;
}
/** Trois oiseaux qui traversent le ciel de temps en temps. */
export function oiseaux() {
  const g = groupe([0, 1, 2].map(i => {
    const [d, q] = ailes('#a9a59a', OISEAU, .3), b = groupe(d, q, cylindre(.025, .01, .18, unie('#8d887c'), { rx: -PI / 2 }));
    b.userData.vie = t => {
      const u = (t + 9) % 26, bat = Math.sin(t * 8 + i) * .6 * (Math.sin(t * .9 + i) > -.3 ? 1 : .15);
      b.visible = u < 11;
      b.position.set(-13 + u * 2.5 - i * .9, 4 + Math.sin(t + i) * .15, 2.5 - u * .6 + (i - 1) * .95 - (i === 1 ? .9 : 0));
      b.rotation.y = -1.28; d.rotation.z = bat; q.rotation.z = -bat;
    };
    return b;
  }));
  return g;
}
