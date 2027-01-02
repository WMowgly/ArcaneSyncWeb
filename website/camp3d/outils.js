// camp3d/outils.js
// ---------------------------------------------------------------------------
// V2.8 — De quoi bâtir le campement en 3D : matières photographiées, modèles
// (chargés une seule fois), formes de base, flammes et lueurs. Tout est servi
// par le site : rien ne vient d'Internet. Mètres ; y vers le haut.
// Photos et modèles : Poly Haven (CC0). Moteur : three.js (MIT).
// ---------------------------------------------------------------------------
import * as T from './three/three.module.min.js';
import { GLTFLoader } from './three/GLTFLoader.js';
import { mergeGeometries } from './three/BufferGeometryUtils.js';

const ICI = new URL('.', import.meta.url).href;
const images = new T.TextureLoader().setPath(`${ICI}photos/`);
const gltf = new GLTFLoader().setPath(`${ICI}modeles/`);
export const temps = { value: 0 };          // secondes, commun à toutes les animations

// --- Hasard reproductible : le camp est le même à chaque ouverture ------------
export function hasard(graine) {
  let a = graine;
  return (min = 0, max = 1) => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return min + ((t ^ (t >>> 14)) >>> 0) / 4294967296 * (max - min);
  };
}

// --- Matières -------------------------------------------------------------------
const cache = new Map();
const une = (cle, fabriquer) => { if (!cache.has(cle)) cache.set(cle, fabriquer()); return cache.get(cle); };

export function photo(nom, couleur = false) {
  return une(`photo ${nom}`, () => {
    const t = images.load(`${nom}.webp`);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 8;
    if (couleur) t.colorSpace = T.SRGBColorSpace;
    return t;
  });
}

/** Matière photographiée ; les formes ci-dessous ont leurs UV en mètres. */
export function matiere(nom, { teinte = '#fff', relief = 1, rugosite = 1, ...reste } = {}) {
  return une(`matiere ${nom} ${JSON.stringify([teinte, relief, rugosite, reste])}`, () => new T.MeshStandardMaterial({
    map: photo(`${nom}-c`, true), normalMap: photo(`${nom}-n`), roughnessMap: photo(`${nom}-r`),
    normalScale: new T.Vector2(relief, relief), color: teinte, roughness: rugosite, ...reste
  }));
}
export const unie = (couleur, options = {}) => une(`unie ${couleur} ${JSON.stringify(options)}`,
  () => new T.MeshStandardMaterial({ color: couleur, roughness: .7, ...options }));
export const METAL = {
  fer: () => unie('#3a3a3d', { metalness: .9, roughness: .45 }),
  laiton: () => unie('#d6ab58', { metalness: .85, roughness: .36 }),
  cuivre: () => unie('#c07a4c', { metalness: .85, roughness: .36 }),
  acier: () => unie('#9a9da3', { metalness: 1, roughness: .3 })
};

// --- Formes -----------------------------------------------------------------------
export function pose(objet, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, e } = {}) {
  objet.position.set(x, y, z);
  objet.rotation.set(rx, ry, rz);
  if (Array.isArray(e)) objet.scale.set(...e); else if (e !== undefined) objet.scale.setScalar(e);
  return objet;
}
export function maille(forme, mat, place) {
  const m = new T.Mesh(forme, mat);
  m.castShadow = m.receiveShadow = true;
  return place ? pose(m, place) : m;
}
/** Boîte dont la photo garde son échelle sur chaque face. */
export function boite(l, h, p, mat, place, echelle = 1) {
  const g = new T.BoxGeometry(l, h, p), uv = g.attributes.uv;
  [[p, h], [p, h], [l, p], [l, p], [l, h], [l, h]].forEach(([u, v], face) => {
    for (let i = face * 4; i < face * 4 + 4; i++) uv.setXY(i, uv.getX(i) * u * echelle, uv.getY(i) * v * echelle);
  });
  return maille(g, mat, place);
}
export function cylindre(haut, bas, h, mat, place, cotes = 14) {
  const g = new T.CylinderGeometry(haut, bas, h, cotes), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(bas * 6.3)), uv.getY(i) * h);
  return maille(g, mat, place);
}
const V = (...p) => new T.Vector3(...p);
/** Poteau ou branche d'un point à un autre. */
export function poteau(de, a, r, mat, pointe = .8) {
  const d = V(...de), f = V(...a), m = cylindre(r * pointe, r, d.distanceTo(f), mat, null, 9);
  m.position.copy(d).lerp(f, .5);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), f.sub(d).normalize());
  return m;
}
export function corde(de, a, creux = .1, r = .012, mat = unie('#8a7048', { roughness: 1 })) {
  const d = V(...de), f = V(...a), milieu = d.clone().lerp(f, .5);
  milieu.y -= creux * 2;
  return maille(new T.TubeGeometry(new T.QuadraticBezierCurve3(d, milieu, f), 14, r, 5), mat);
}
/** Toile : point(u, v) -> [x, y, z], u et v de 0 à 1 ; `motif` : répétitions de la photo. */
export function toile(point, mat, motif = [3, 3], n = 18) {
  const g = new T.PlaneGeometry(1, 1, n, n), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    p.setXYZ(i, ...point(u, v));
    uv.setXY(i, u * motif[0], v * motif[1]);
  }
  g.computeVertexNormals();
  return maille(g, mat);
}
/** Forme tournée : profil [[rayon, hauteur], …]. */
export const tourne = (profil, mat, place, cotes = 28) => maille(new T.LatheGeometry(profil.map(([x, y]) => new T.Vector2(x, y)), cotes), mat, place);
export const groupe = (...enfants) => { const g = new T.Group(); g.add(...enfants.flat().filter(Boolean)); return g; };

/** Réunit les formes immobiles de même matière : beaucoup moins d'appels à la carte graphique. */
export function regrouper(objet) {
  const lots = new Map();
  objet.updateMatrixWorld(true);
  const voir = o => {
    const u = o.userData;
    if (u.vie || u.tourne || u.flotte || u.vivant || o.name) return;
    if (o.isMesh && !o.isInstancedMesh && !o.children.length && o.material.isMeshStandardMaterial && !o.material.transparent && o.frustumCulled && o.geometry.attributes.position.array instanceof Float32Array) {
      const cle = o.material.uuid;
      if (!lots.has(cle)) lots.set(cle, []);
      lots.get(cle).push(o);
    } else o.children.forEach(voir);
  };
  objet.children.forEach(voir);
  const inverse = objet.matrixWorld.clone().invert();
  lots.forEach(l => {
    if (l.length < 2) return;
    const formes = l.map(o => {
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      Object.keys(g.attributes).forEach(a => { if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a); });
      return g.applyMatrix4(inverse.clone().multiply(o.matrixWorld));
    });
    const une = mergeGeometries(formes);
    if (!une) return;
    l.forEach(o => o.removeFromParent());
    objet.add(maille(une, l[0].material));
  });
  return objet;
}

// --- Modèles ------------------------------------------------------------------------
const charger = nom => une(`modele ${nom}`, () => gltf.loadAsync(`${nom}.glb`).then(({ scene }) => {
  scene.traverse(m => {
    if (!m.isMesh) return;
    m.castShadow = m.receiveShadow = true;
    if (m.material.transparent) { m.material.transparent = false; m.material.alphaTest = .4; }
  });
  return scene;
}));
/**
 * Modèle posé au sol et centré, à la hauteur `h` (mètres ; sa taille d'origine
 * sinon). `piece` : numéro de la pièce dans un lot. `mat` remplace sa matière.
 */
export async function modele(nom, { piece = null, h = 0, mat = null, ...place } = {}) {
  const scene = await charger(nom);
  const objet = (piece === null ? scene : scene.children[piece]).clone(true);
  if (piece !== null) objet.position.set(0, 0, 0);
  const b = new T.Box3().setFromObject(objet), c = b.getCenter(V()), t = b.getSize(V());
  objet.position.sub(V(c.x, b.min.y, c.z));
  if (mat) objet.traverse(m => { if (m.isMesh) m.material = mat; });
  const g = groupe(objet), e = h ? h / t.y : 1, voulu = place.e ?? 1;
  return pose(g, { ...place, e: Array.isArray(voulu) ? voulu.map(v => v * e) : voulu * e });
}
export const maillesDe = async nom => { const l = []; (await charger(nom)).children.forEach(o => o.traverse(m => m.isMesh && l.push(m))); return l; };

// --- Images peintes (lueurs, runes, cible…) --------------------------------------------
export const peinte = (cle, l, h, dessiner) => une(`peinte ${cle}`, () => {
  const c = document.createElement('canvas');
  c.width = l; c.height = h;
  dessiner(c.getContext('2d'), l, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
});
const halo = () => peinte('halo', 128, 128, (c, l) => {
  const d = c.createRadialGradient(l / 2, l / 2, 0, l / 2, l / 2, l / 2);
  [[0, 1], [.15, .55], [.4, .16], [.7, .035], [1, 0]].forEach(([p, a]) => d.addColorStop(p, `rgba(255,255,255,${a})`));
  c.fillStyle = d; c.fillRect(0, 0, l, l);
});
/** Lueur douce autour d'une source (toujours face à l'écran). */
export function lueur(couleur, taille, force, place) {
  const s = new T.Sprite(new T.SpriteMaterial({ map: halo(), color: couleur, opacity: force, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
  pose(s, place);
  s.scale.setScalar(taille);
  return s;
}

const SOMMET_FACE = `varying vec2 vUv; void main(){ vUv = uv;
  vec3 axe = vec3(modelMatrix[1][0], modelMatrix[1][1], modelMatrix[1][2]); float h = length(axe);
  vec3 o = modelMatrix[3].xyz; vec3 d = normalize(cross(axe / h, cameraPosition - o));
  float l = length(vec3(modelMatrix[0][0], modelMatrix[0][1], modelMatrix[0][2]));
  gl_Position = projectionMatrix * viewMatrix * vec4(o + d * position.x * l + axe * position.y, 1.); }`;
const BRUIT = `float h2(vec2 p){ p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 34.5); return fract(p.x * p.y); }
  float br(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p){ return .5 * br(p) + .27 * br(p * 2.1 + 7.) + .15 * br(p * 4.3 + 3.) + .08 * br(p * 8.7); }`;
/** Flamme verticale, tournée vers l'écran : un quad, bruit animé, couleurs d'un corps chaud. */
export function flamme(largeur, hauteur, place, { graine = 0, langues = 1, force = 1 } = {}) {
  const g = new T.PlaneGeometry(1, 1);
  g.translate(0, .5, 0);
  const m = new T.Mesh(g, new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { t: temps, g: { value: graine }, n: { value: langues }, f: { value: force } },
    vertexShader: SOMMET_FACE,
    fragmentShader: `uniform float t, g, n, f; varying vec2 vUv; ${BRUIT}
      void main(){
        vec2 p = vec2((vUv.x - .5) * 2., vUv.y);
        float monte = t * 1.25 + g * 7.;
        float vent = (br(vec2(t * .5 + g, 1.)) - .5) * .5;
        p.x += (fbm(vec2(p.x * 1.6 + g, p.y * 1.7 - monte)) - .5) * (.25 + p.y * 1.15) + vent * p.y * p.y;
        float larg = mix(.62, .05, pow(p.y, .8)) * smoothstep(-.05, .16, p.y);
        float corps = 1. - abs(p.x) / max(larg, .001);
        float d = fbm(vec2(p.x * 3.2 * n + g * 3., p.y * 2.6 - monte * 1.7));
        float v = corps * 1.15 + (d - .55) * (1.1 + p.y * 2.4) - p.y * .28;
        v *= smoothstep(1., .72, vUv.y) * smoothstep(0., .05, vUv.y);
        v = clamp(v, 0., 1.);
        vec3 c = mix(vec3(.55, .045, .004), vec3(1.5, .32, .03), smoothstep(.04, .34, v));
        c = mix(c, vec3(2.1, 1.05, .24), smoothstep(.3, .68, v));
        c = mix(c, vec3(2.5, 2., 1.15), smoothstep(.66, 1., v));
        float a = smoothstep(.02, .3, v);
        gl_FragColor = vec4(c * a * f, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  m.frustumCulled = false;
  m.userData.vivant = true;
  return pose(m, { ...place, e: [largeur, hauteur, largeur] });
}
/** Petite flamme de bougie avec sa lueur. */
export const bougie = (x, y, z, e = 1) => groupe(flamme(.05 * e, .11 * e, { x, y, z }, { graine: x * 9 + z * 5, force: 1.3 }), lueur('#ffae5a', .55 * e, .5, { x, y: y + .05 * e, z }));

/** Points lumineux qui montent ou volent : braises, lucioles, poussière d'or. */
export function etincelles(nombre, { couleur = '#ffb057', taille = .05, rayon = .5, haut = 2, vitesse = .5, errance = .3, graine = 1, clignote = 0 } = {}) {
  const r = hasard(graine * 77 + 5), g = new T.BufferGeometry(), base = [], alea = [];
  for (let i = 0; i < nombre; i++) {
    const a = r(0, 6.283), d = rayon * Math.sqrt(r());
    base.push(Math.cos(a) * d, 0, Math.sin(a) * d);
    alea.push(r(), r(), r());
  }
  g.setAttribute('position', new T.Float32BufferAttribute(base, 3));
  g.setAttribute('alea', new T.Float32BufferAttribute(alea, 3));
  const m = new T.Points(g, new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { t: temps, c: { value: new T.Color(couleur) }, s: { value: taille }, h: { value: haut }, v: { value: vitesse }, e: { value: errance }, k: { value: clignote } },
    vertexShader: `attribute vec3 alea; uniform float t, s, h, v, e, k; varying float a;
      void main(){ float p = fract(alea.x + t * v * (.6 + alea.y * .8) / h); vec3 q = position;
        float w = t * (.6 + alea.z) + alea.y * 40.;
        q += vec3(sin(w) + sin(w * 2.3 + 1.), 0., cos(w * .9) + sin(w * 1.7)) * e * (.3 + p); q.y += p * h;
        a = smoothstep(0., .08, p) * (1. - p) * (1. - k + k * smoothstep(.1, 1., sin(t * 2. + alea.z * 60.)));
        vec4 m = modelViewMatrix * vec4(q, 1.); gl_Position = projectionMatrix * m; gl_PointSize = min(22., s * (.5 + alea.z) * projectionMatrix[1][1] * 540.); }`,
    fragmentShader: 'uniform vec3 c; varying float a; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(c * 2.2, a * pow(max(0., 1. - d), 2.)); }'
  }));
  m.frustumCulled = false;
  m.userData.vivant = true;
  return m;
}
/** Tache au sol (cendre, flaque, trou) : un contour irrégulier, au bord fondu ou net. */
export function tache(x, z, r, couleur, { y = .015, opacite = .8, net = false, graine = 1, ...options } = {}) {
  const dessin = peinte(`tache ${net} ${graine % 4}`, 128, 128, (c, l) => {
    const a = hasard(graine % 4 * 13 + 3), pts = [...Array(11)].map((_, i) => { const t = i / 11 * Math.PI * 2, d = l * a(.27, .4); return [l / 2 + Math.cos(t) * d, l / 2 + Math.sin(t) * d]; });
    c.filter = `blur(${net ? 1.5 : 9}px)`; c.fillStyle = '#fff'; c.beginPath();
    pts.forEach((p, i) => { const q = pts[(i + 1) % 11], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; if (i) c.quadraticCurveTo(...p, ...m); else c.moveTo(...m); });
    c.quadraticCurveTo(...pts[0], (pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2); c.fill();
  });
  const m = new T.Mesh(new T.PlaneGeometry(r * 2.6, r * 2.6), unie(couleur, { map: dessin, transparent: true, opacity: opacite, depthWrite: false, roughness: 1, ...options }));
  m.receiveShadow = true;
  return pose(m, { x, y, z, rx: -Math.PI / 2, rz: graine });
}
/** Vapeur ou fumée : `n` bouffées qui montent et s'étalent. */
export function vapeur(n, { taille = .6, haut = 1.5, force = .3, couleur = '#8d8984' } = {}) {
  const g = new T.Group();
  for (let i = 0; i < n; i++) { const s = lueur(couleur, .1, 0); s.material.blending = T.NormalBlending; g.add(s); }
  g.userData.vie = t => g.children.forEach((s, i) => {
    const p = (t * .32 / Math.sqrt(haut) + i / n) % 1, a = i * 9 + t * .7;
    s.position.set(Math.sin(a) * .09 * (1 + p * haut) + p * p * haut * .22, p * haut, Math.cos(a * .8) * .06 * (1 + p));
    s.scale.setScalar(taille * (.35 + p * .9));
    s.material.opacity = force * Math.sin(p * Math.PI) * (1 - p * .45);
  });
  return g;
}
/** La même matière, qui ondule au vent (calculé par la carte graphique). */
export function auVent(mat, force = .04) {
  return une(`vent ${mat.uuid} ${force}`, () => {
    const m = mat.clone();
    m.onBeforeCompile = s => {
      s.uniforms.t = temps; s.uniforms.vent = { value: force };
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        uniform float t, vent; float souffle(vec3 p){ return sin(p.x * 2.1 + t * 1.9 + p.z) * .6 + sin(p.x * 4.7 - p.z * 3.1 + t * 2.9) * .3 + sin(p.y * 5. + t * 2.3) * .2; }`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        float s0 = souffle(position); vec3 pente = vec3(souffle(position + vec3(.05, 0, 0)), souffle(position + vec3(0, .05, 0)), souffle(position + vec3(0, 0, .05))) - s0;
        objectNormal = normalize(objectNormal - pente * vent * 20.);`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normal * s0 * vent;');
    };
    m.customProgramCacheKey = () => 'vent';
    return m;
  });
}
/** Ciel et sous-bois photographiés (128 × 64, demi-flottants) : lumière et reflets. */
export async function ciel(rendu) {
  const t = new T.DataTexture(new Uint16Array(await (await fetch(`${ICI}ciel.bin`)).arrayBuffer()), 128, 64, T.RGBAFormat, T.HalfFloatType);
  Object.assign(t, { mapping: T.EquirectangularReflectionMapping, magFilter: T.LinearFilter, minFilter: T.LinearFilter, needsUpdate: true });
  const pm = new T.PMREMGenerator(rendu), image = pm.fromEquirectangular(t).texture;
  pm.dispose(); t.dispose();
  return image;
}
export { T };
