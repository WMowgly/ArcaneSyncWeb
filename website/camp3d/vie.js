// camp3d/vie.js
// ---------------------------------------------------------------------------
// V2.8 — Ce qui donne vie au campement, sans rien acheter : les personnages
// assis autour du feu, le ruisseau, les fleurs, les papillons, les oiseaux.
// Un objet animé porte `userData.vie = t => …`, appelé à chaque image.
// ---------------------------------------------------------------------------
import { T, temps, hasard, matiere, unie, pose, maille, boite, cylindre, poteau, corde, tourne, groupe, modele, peinte, lueur } from './outils.js';

const PI = Math.PI;
const anime = (objet, vie) => { objet.userData.vie = vie; return objet; };

// --- Personnages -----------------------------------------------------------------------
// Par classe : la cape, et l'objet posé à côté.
const TENUES = {
  guerrier: ['#c2372b', () => modele('ornate_war_hammer', { x: .5, y: .02, z: .05, rx: -.3, e: 1.05 })],
  paladin: ['#f0b92e', () => modele('kite_shield', { x: .52, y: .02, z: .12, rx: -.25, ry: .2, e: .62 })],
  clerc: ['#f6efe0', () => modele('wooden_candlestick', { x: .48, z: .2, h: .3 })],
  mage: ['#7a4be0', () => baton('#9a7bff')],
  druide: ['#7cc22e', () => baton('#8dff6a')],
  ranger: ['#14808a', () => arc()],
  aventurier: ['#2585d6', () => modele('antique_estoc', { x: .48, y: 0, z: .1, rx: -.25, e: .85 })],
  sorceleur: ['#8d97a6', () => modele('antique_estoc', { x: .48, y: 0, z: .1, rx: -.25, e: .85 })],
  voleur: ['#4a4266', () => modele('wicker_basket_01', { x: .5, z: .15 })],
  marchand: ['#ee7f24', () => modele('treasure_chest', { x: .62, z: .1, ry: -.3, e: .5 })]
};
const baton = couleur => groupe(poteau([.45, 0, .15], [.5, 1.45, -.02], .028, matiere('ecorce', { teinte: '#a98c70' })), maille(new T.OctahedronGeometry(.085), unie(couleur, { emissive: couleur, emissiveIntensity: 1.2 }), { x: .5, y: 1.53, z: -.02 }), lueur(couleur, .8, .7, { x: .5, y: 1.53, z: -.02 }));
const arc = () => {
  const c = new T.CatmullRomCurve3([[.42, .02, .1], [.62, .32, .06], [.6, .68, 0], [.62, 1.02, -.06], [.42, 1.32, -.1]].map(p => new T.Vector3(...p)));
  return groupe(maille(new T.TubeGeometry(c, 24, .018, 6), unie('#7a4a26')), corde([.42, .02, .1], [.42, 1.32, -.1], 0, .005, unie('#efe6cf')));
};
/** Quelqu'un d'assis, en cape, tourné vers +z ; `rang` décale ses mouvements. */
export async function personnage(classe, rang) {
  const [couleur, objet] = TENUES[String(classe || '').trim().toLowerCase().split(' ')[0]] || ['#b0764a', null];
  const cape = matiere('toile', { teinte: couleur, side: T.DoubleSide, relief: 1.2 }), sombre = unie('#2b211b', { roughness: .9 }), peau = unie('#e0a67e', { roughness: .8 }), cuir = matiere('cuir', { teinte: '#c79a72' });
  const plis = tourne([[.4, 0], [.385, .2], [.33, .45], [.27, .68], [.2, .84], [.1, .92], [.001, .93]], cape, { y: .06, e: [1, 1, .85] }, 30), p = plis.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + Math.sin(a * 9 + rang) * .05 * (1 - p.getY(i)); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  plis.geometry.computeVertexNormals();
  const tete = pose(groupe(maille(new T.SphereGeometry(.155, 18, 14), peau, { y: .02, z: .035 }), maille(new T.SphereGeometry(.2, 20, 14, 0, PI * 2, 0, PI * .62), cape, { y: .03, z: -.03, rx: -.5, e: [1, 1.12, 1.1] }),
    maille(new T.ConeGeometry(.1, .24, 10), cape, { y: .18, z: -.17, rx: -1 }), [-.055, .055].map(x => maille(new T.SphereGeometry(.016, 6, 5), sombre, { x, y: .04, z: .185 }))), { y: 1.1 });
  const bras = groupe([-1, 1].flatMap(s => [poteau([s * .24, .74, .05], [s * .2, .6, .42], .085, cape, .75), maille(new T.SphereGeometry(.05, 10, 8), peau, { x: s * .2, y: .6, z: .45 })]));
  const corps = groupe(plis, tete, bras, cylindre(.24, .25, .06, cuir, { y: .6, e: [1, 1, .85] }));
  const bottes = [-.13, .13].map(x => boite(.13, .12, .28, sombre, { x, y: .06, z: .4 }));
  return anime(groupe(corps, bottes, objet && await objet()), t => {
    const u = t + rang * 2.7;
    corps.scale.y = 1 + Math.sin(u * 1.7) * .012;
    corps.rotation.x = .03 + Math.sin(u * .43) * .035;
    tete.rotation.y = Math.sin(u * .37) * .5 * Math.abs(Math.sin(u * .19 + rang));
    tete.rotation.x = Math.sin(u * .9) * .06;
    bras.position.y = Math.sin(u * .61) * .03;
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
      void main(){ float bord = 1. - abs(q.y - .5) * 2., rive = bord + (br(vec2(q.x * 2.3, q.y * 5.)) - .5) * .3;
        vec2 c = vec2(q.x * 1.6 - t * .9, q.y * 7.); float v = br(c + br(c * 1.7 + t * .3) * 1.4);
        vec3 k = mix(vec3(.2, .42, .34), vec3(.03, .27, .4), smoothstep(.08, .75, bord)) * (.7 + v * .65);
        k += vec3(.75, .95, 1.) * smoothstep(.72, .95, br(c * vec2(1.5, 4.5) + 4.)) * .5 + vec3(.8, .95, .95) * smoothstep(.2, .1, rive) * v * .3;
        gl_FragColor = vec4(k, smoothstep(.02, .24, rive) * .94);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }));
  const r = hasard(31), galets = await Promise.all([...Array(34)].map((_, i) => { const a = -16 + i * .95 + r(-.3, .3), [x, z] = auSol(a, lit(a) + (i % 2 ? 1 : -1) * r(1, 1.35)); return modele('rock_moss_set_01', { piece: i % 6, h: r(.16, .36), x, y: -.05, z, ry: r(0, 6) }); }));
  // Un petit pont de planches.
  const planches = matiere('planches', { teinte: '#d9a871' }), a = .6, [px, pz] = auSol(a, lit(a));
  const pont = pose(groupe([...Array(9)].map((_, i) => boite(1.15, .07, .3, planches, { y: .22 + Math.cos((i - 4) * .33) * .14, z: (i - 4) * .33, rx: (i - 4) * .09, ry: r(-.03, .03) })), [-.5, .5].map(x => poteau([x, .12, -1.5], [x, .12, 1.5], .07, matiere('ecorce'), 1))), { x: px, z: pz, ry: -PI / 4 });
  return groupe(eau, galets, pont);
}

// --- Fleurs -----------------------------------------------------------------------------
const PETALES = ['#ff4f8b', '#ffd23c', '#a86bff', '#ffffff', '#ff5a3c', '#4fb4ff', '#ff9ad5'];
/** Des fleurs par touffes ; `libre(x, z)` dit où elles peuvent pousser. */
export function fleurs(libre, relief) {
  const r = hasard(17), dessin = peinte('fleur', 64, 64, c => {
    c.fillStyle = '#fff';
    for (let i = 0; i < 6; i++) { c.beginPath(); c.ellipse(32 + Math.cos(i * 1.047) * 16, 32 + Math.sin(i * 1.047) * 16, 13, 9, i * 1.047, 0, 7); c.fill(); }
    c.fillStyle = '#ffcf33'; c.beginPath(); c.arc(32, 32, 9, 0, 7); c.fill();
  });
  const places = [];
  for (let k = 0; k < 210 && places.length < 900; k++) {
    const a = r(0, 6.283), d = r(4.5, 15), x = Math.cos(a) * d, z = Math.sin(a) * d, teinte = new T.Color(PETALES[Math.floor(r(0, PETALES.length))]);
    for (let i = 0, n = r(4, 11); i < n; i++) { const u = x + r(-.7, .7), w = z + r(-.7, .7); if (libre(u, w)) places.push([u, w, teinte]); }
  }
  const forme = new T.PlaneGeometry(.24, .24), m = new T.InstancedMesh(forme, new T.MeshStandardMaterial({ map: dessin, alphaTest: .5, side: T.DoubleSide, roughness: .9 }), places.length), o = new T.Object3D();
  const tige = new T.CylinderGeometry(.008, .012, 1, 4); tige.translate(0, .5, 0);
  const tiges = new T.InstancedMesh(tige, unie('#4f8f33'), places.length);
  places.forEach(([x, z, teinte], i) => {
    const y = relief(x, z), h = r(.1, .24);
    o.position.set(x, y, z); o.rotation.set(0, 0, 0); o.scale.set(1, h, 1); o.updateMatrix(); tiges.setMatrixAt(i, o.matrix);
    o.position.y = y + h; o.rotation.set(-PI / 2 + r(.15, .8), r(-.4, .4), r(0, 6)); o.scale.setScalar(r(.5, .95)); o.updateMatrix();
    m.setMatrixAt(i, o.matrix); m.setColorAt(i, teinte);
  });
  m.frustumCulled = tiges.frustumCulled = false; m.receiveShadow = true;
  return groupe(m, tiges);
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
export function papillons(nombre = 14) {
  const r = hasard(41), g = new T.Group();
  for (let i = 0; i < nombre; i++) {
    const c = PETALES[i % PETALES.length], [d, q] = ailes(c, PAPILLON, .2), x = r(-7.5, 7.5), z = r(-5, 6), v = r(.35, .7), e = r(0, 40);
    const b = pose(groupe(d, q, cylindre(.012, .012, .14, unie('#1d1712'), { rx: PI / 2 })), { e: 1.1 });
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
    const [d, q] = ailes('#f4efe4', OISEAU, .62), b = groupe(d, q, cylindre(.05, .02, .34, unie('#d9d2c4'), { rx: -PI / 2 }));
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
