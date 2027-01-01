// camp3d/scene.js
// ---------------------------------------------------------------------------
// V2.8 — Le campement en 3D de la télé : une clairière la nuit, un feu, et ce
// que le groupe a acheté (ameliorations.js). Chaque achat arrive sous les yeux
// des joueurs ; la caméra va le voir, puis revient.
//
//   const camp = await ouvrir(conteneur, { marges, surFixe });
//   camp.mettreAJour({ enPlace: ['tentes', 'forge'], classes: ['gemme', 'forge'] });
//       `classes` : améliorations de classe possibles, dans un ordre stable :
//       chacune garde sa place dans la clairière.
//   camp.voir('forge')     la caméra s'en approche quelques secondes
//   camp.animer(oui)       arrêt quand la vue n'est pas affichée
//
// Écran trop lent : la qualité baisse par paliers, et au dernier la scène
// devient une image, refaite seulement quand le camp change.
// ---------------------------------------------------------------------------
import { T, temps, hasard, photo, matiere, pose, maille, poteau, groupe, modele, maillesDe, lueur, flamme, etincelles } from './outils.js';
import { BATIR } from './ameliorations.js';

const PI = Math.PI;
// Où va chaque chose : position, et orientation vers le feu (calculée).
const LIEUX = { tentes: [-4.5, -3.3], cantine: [2.9, 2.5], atelier: [4.45, -.7], piege: [0, 0] };
const PLACES = [[-.7, -5.9], [3, -5.9], [-4.9, 1], [6, -3.5]];
const PALIERS = [{ finesse: 1, ombres: 2048 }, { finesse: .75, ombres: 1024 }, { finesse: .5, ombres: 1024 }, { finesse: 1, ombres: 2048, fixe: true }];
const LENT = 1 / 22;             // au-delà, on baisse d'un palier

const relief = (x, z) => { const d = Math.hypot(x, z * .95); const s = Math.max(0, d - 8.4); return Math.min(1.6, s * s * .008) + Math.sin(x * .5) * Math.cos(z * .43) * .22 * Math.min(1, s / 3); };

function ciel() {
  const m = new T.Mesh(new T.SphereGeometry(70, 32, 18), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: { t: temps },
    vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float t; varying vec3 p; float h(vec3 q){ q = fract(q * vec3(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.x + q.y) * q.z); }
      void main(){ float y = max(p.y, 0.); vec3 c = mix(vec3(.11, .175, .29), vec3(.018, .035, .09), smoothstep(0., .55, y));
        c += vec3(.16, .1, .07) * exp(-y * 9.) * smoothstep(-.4, 1., -p.z) * .55;
        vec3 q = p * 150., i = floor(q); float s = h(i); vec3 f = fract(q) - .5;
        c += vec3(.9, .95, 1.1) * step(.9965, s) * smoothstep(.34, 0., length(f)) * (.55 + .45 * sin(t * (1. + s * 3.) + s * 90.)) * smoothstep(.06, .3, y);
        gl_FragColor = vec4(c, 1.); #include <colorspace_fragment>
      }`.replace('#include', '\n#include') }));
  m.renderOrder = -1;
  return m;
}

function sol() {
  const g = new T.PlaneGeometry(64, 64, 96, 96); g.rotateX(-PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, relief(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  const m = new T.MeshStandardMaterial({ map: photo('sol-c', true), normalMap: photo('sol-n'), roughnessMap: photo('sol-r'), normalScale: new T.Vector2(1.5, 1.5), roughness: 1 });
  // Terre battue près du feu, herbe autour, et deux échelles pour casser la répétition.
  m.onBeforeCompile = s => {
    s.uniforms.herbe = { value: photo('herbe-c', true) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSol;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSol = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSol; uniform sampler2D herbe;')
      .replace('#include <map_fragment>', `vec3 terre = texture2D(map, vSol.xz * .22).rgb, loin = texture2D(map, vSol.zx * .083 + .37).rgb;
        vec3 vert = texture2D(herbe, vSol.xz * .24).rgb * vec3(.72, .8, .6), tache = texture2D(herbe, vSol.zx * .05).rgb;
        float d = length(vSol.xz), k = smoothstep(2.6, 7.5, d + (tache.g - .45) * 7. + (loin.r - .3) * 4.);
        terre = mix(terre, vec3(dot(terre, vec3(.3, .55, .15))), .82) * (.75 + loin.r * 1.3) * vec3(1.2, 1., .64);
        diffuseColor.rgb *= mix(terre, mix(vert, vec3(dot(vert, vec3(.33))) * vec3(.82, .95, .62), .5) * (.4 + tache.g * .8), k) * mix(.34, 1., smoothstep(.55, 1.5, d));`)
      .replaceAll('vNormalMapUv', '(vSol.xz * .22)').replaceAll('vRoughnessMapUv', '(vSol.xz * .22)');
  };
  const sol = new T.Mesh(g, m);
  sol.receiveShadow = true;
  return sol;
}

/** Herbe, fougères, pierres : répétées par la carte graphique, hors des allées. */
async function vegetation() {
  const r = hasard(4), g = new T.Group();
  const semer = (mailles, nombre, place, eclat = 1) => mailles.forEach((m, k) => {
    const n = Math.ceil(nombre / mailles.length), i = new T.InstancedMesh(m.geometry, Object.assign(m.material.clone(), { color: new T.Color(eclat, eclat * 1.04, eclat * .85) }), n), o = new T.Object3D();
    // La pièce ramenée à l'origine, pied au sol.
    m.updateMatrix(); m.geometry.computeBoundingBox();
    const b = m.geometry.boundingBox.clone().applyMatrix4(m.matrix), c = b.getCenter(new T.Vector3());
    const normal = new T.Matrix4().makeTranslation(-c.x, -b.min.y, -c.z).multiply(m.matrix);
    for (let j = 0; j < n; j++) { place(o, k); o.updateMatrix(); i.setMatrixAt(j, o.matrix.clone().multiply(normal)); }
    i.receiveShadow = true; i.frustumCulled = false; g.add(i);
  });
  const cercle = (min, max) => (o, e1, e2) => { let x, z; do { const a = r(0, 6.283), d = Math.sqrt(r(min * min, max * max)); x = Math.cos(a) * d; z = Math.sin(a) * d; } while (z > 7.5); o.position.set(x, relief(x, z) - .01, z); o.rotation.set(0, r(0, 6.283), 0); o.scale.setScalar(r(e1, e2)); };
  const loin = cercle(6.6, 14), pres = cercle(3.4, 8), bord = cercle(8.6, 14);
  semer(await maillesDe('grass_medium_01'), 760, o => (r() < .72 ? loin(o, 1.1, 2.4) : pres(o, .5, 1.1)), 2.6);
  semer(await maillesDe('fern_02'), 54, o => bord(o, .9, 1.9), 1.3);
  semer(await maillesDe('shrub_02'), 20, o => bord(o, .8, 1.3));
  semer((await maillesDe('rock_moss_set_01')).slice(0, 4), 14, o => { do bord(o, .5, 1.3); while (o.position.z > 2.5); o.position.y -= .15; });
  return g;
}

/** Lisière : sapins en panneaux tournés vers le feu, plus serrés au fond. */
function foret() {
  const r = hasard(11), g = new T.Group();
  const mats = [0, 1, 2].map(i => new T.MeshStandardMaterial({ map: photo(`sapin-${i}`, true), alphaTest: .32, roughness: 1, side: T.DoubleSide, color: new T.Color(1.9, 2.15, 1.75) }));
  const formes = [.598, .548, .729].map(l => { const f = new T.PlaneGeometry(l, 1); f.translate(0, .49, 0); return f; });
  for (let i = 0; i < 150; i++) {
    const a = r(0, 6.283), d = r(11, 25), x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (z > 3.5 && Math.abs(x) < 10 + z * .5) continue;      // place de la caméra
    const k = i % 3, m = new T.Mesh(formes[k], mats[k]), h = r(6.5, 11.5);
    pose(m, { x, y: relief(x, z) - .1, z, ry: Math.atan2(-x, 9 - z) + r(-.35, .35), rz: r(-.03, .03), e: [h * (r() < .5 ? -1 : 1), h, h] });
    g.add(m);
  }
  return g;
}

async function foyer() {
  const ecorce = matiere('ecorce', { teinte: '#6a5444' }), braise = new T.MeshStandardMaterial({ color: '#120907', emissive: '#ff4a10', emissiveIntensity: 1.7, emissiveMap: photo('ecorce-c', true), map: photo('ecorce-c', true), roughness: 1 });
  const buches = [0, 1, 2, 3, 4, 5].map(i => { const a = i * PI / 3 + .25; return poteau([Math.cos(a) * .47, .1, Math.sin(a) * .47], [Math.cos(a) * -.05, .56, Math.sin(a) * -.05], .062, i % 2 ? ecorce : braise, .8); });
  const lit = maille(new T.SphereGeometry(.45, 20, 8, 0, PI * 2, 0, PI / 2), braise, { y: .06, e: [1, .26, 1] });
  const assises = await Promise.all([['dead_tree_trunk', { x: -1.95, z: 1.35, ry: .95, e: [.62, 1.15, 1.15] }], ['dead_tree_trunk', { x: -.15, z: -2.05, ry: .08, e: [.6, 1.2, 1.2] }], ['dead_tree_trunk', { x: 2.05, z: -.75, ry: -1.25, e: [.5, 1.1, 1.1] }]].map(([n, p]) => modele(n, p)));
  // La caméra passe d'un côté à l'autre : plusieurs flammes donnent du volume.
  return groupe(await modele('stone_fire_pit'), buches, lit, assises,
    flamme(1.05, 1.5, { y: .12 }, { graine: 1, langues: 1.2 }), flamme(.72, 1.05, { x: .14, y: .1, z: .16 }, { graine: 5, langues: 1.5, force: .8 }), flamme(.7, .95, { x: -.17, y: .1, z: .12 }, { graine: 9, langues: 1.5, force: .8 }),
    lueur('#ff7a2a', 5.4, .42, { y: .75 }), pose(etincelles(70, { couleur: '#ff9a3c', taille: .05, rayon: .4, haut: 4.6, vitesse: .95, errance: .42 }), { y: .35 }));
}

/** Fumée : quelques bouffées étirées, éclairées par le bas. */
function fumee() {
  const g = new T.Group();
  for (let i = 0; i < 7; i++) { const s = lueur('#8a7f86', 1, 0, {}); s.material.blending = T.NormalBlending; s.userData.phase = i / 7; g.add(s); }
  g.userData.souffle = t => g.children.forEach(s => { const p = (t * .085 + s.userData.phase) % 1; s.position.set(Math.sin(t * .3 + s.userData.phase * 9) * .25 * p + p * p * 1.5, 1.3 + p * 6, -p * .8); s.scale.setScalar(.7 + p * 3.6); s.material.opacity = .15 * Math.sin(p * PI) * (1 - p * .5); });
  return g;
}

/** Reflets des métaux et du verre : ciel bleu nuit, feu orange (aucune image). */
function reflets(rendu) {
  const s = new T.Scene(), pm = new T.PMREMGenerator(rendu);
  s.background = new T.Color('#0b1322');
  const boule = (c, f, r, x, y, z) => { const m = new T.Mesh(new T.SphereGeometry(r, 12, 8), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(f) })); m.position.set(x, y, z); s.add(m); };
  boule('#ff8a3a', 9, 1.1, 0, -.6, 4); boule('#ff8a3a', 5, .9, 3, -.4, 2.5); boule('#9db8e8', 2.5, 1.5, -3, 5, -2); boule('#1a1410', 1, 6, 0, -8.5, 0);
  const t = pm.fromScene(s, .05).texture;
  pm.dispose();
  return t;
}

const doux = k => k * k * (3 - 2 * k);
const rebond = k => 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2;

export async function ouvrir(conteneur, { marges = () => ({ droite: 0, bas: 0 }), surFixe = () => {}, palier = 0 } = {}) {
  const rendu = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  rendu.toneMapping = T.ACESFilmicToneMapping;
  rendu.toneMappingExposure = 1.2;
  rendu.shadowMap.enabled = true;
  rendu.shadowMap.type = T.PCFSoftShadowMap;
  rendu.shadowMap.autoUpdate = false;
  conteneur.append(rendu.domElement);

  const scene = new T.Scene(), camera = new T.PerspectiveCamera(34, 16 / 9, .2, 120);
  scene.fog = new T.FogExp2('#1a2940', .026);
  scene.environment = reflets(rendu);
  scene.environmentIntensity = .75;
  scene.add(new T.HemisphereLight('#8fb0ea', '#3a3028', 1.9));
  const lune = new T.DirectionalLight('#b4cbff', 2.1);
  lune.position.set(-9, 15, 7);
  lune.castShadow = true;
  Object.assign(lune.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 2, far: 36 });
  lune.shadow.bias = -.0006; lune.shadow.normalBias = .03;
  const feu = new T.PointLight('#ff8b3d', 60, 0, 1.75);
  feu.position.set(0, 1.15, .05);
  feu.castShadow = true;
  feu.shadow.camera.near = .55; feu.shadow.camera.far = 16; feu.shadow.bias = -.004; feu.shadow.normalBias = .04; feu.shadow.radius = 4;
  scene.add(lune, feu);
  // Nombre de lumières fixe : en ajouter une ferait recompiler toutes les matières.
  const appoints = [0, 1, 2, 3, 4, 5].map(() => { const l = new T.PointLight('#fff', 0, 7.5, 1.8); scene.add(l); return l; });

  const souffle = fumee();
  scene.add(ciel(), sol(), foret(), souffle, await foyer(), await vegetation());

  // --- Ce qui est en place --------------------------------------------------------
  const places = new Map();          // id -> { objet, ancre, lumiere, depuis, sens }
  let voulu = { enPlace: [], classes: [] }, premier = true, file = Promise.resolve(), vise = null, ombres = true, enChantier = false;

  const ancreDe = id => LIEUX[id] || PLACES[Math.max(0, voulu.classes.indexOf(id)) % PLACES.length];
  function installer(id, objet, anime) {
    const [x, z] = ancreDe(id), ry = x || z ? Math.atan2(-x, -z) : 0;
    const ancre = new T.Vector3(x, 1, z);
    if (id === 'cantine') {          // la marmite sur le feu, la table à côté
      const table = objet.getObjectByName('table');
      pose(table, { x, z, ry: ry + .25 });
    } else pose(objet, { x, z, ry: id === 'piege' ? 0 : ry * .8 });
    // `deProfil` : garde son angle vers l'écran, où que soit sa place.
    objet.traverse(o => { if (o.userData.deProfil) o.rotation.y -= objet.rotation.y; });
    if (id === 'piege') ancre.set(-5, .5, 4.6);
    const ligne = { objet, ancre, sens: 1, depuis: anime ? temps.value : -99, parties: objet.children.map(o => [o, o.position.y, o.scale.clone()]) };
    const info = objet.userData.lumiere;
    if (info) {
      const libre = appoints.find(l => !l.userData.id);
      if (libre) {
        libre.userData.id = id; libre.userData.force = info.force;
        libre.color.set(info.couleur);
        objet.updateMatrixWorld(true);
        libre.position.copy(objet.localToWorld(new T.Vector3(info.x, info.y, info.z)));
        ligne.lumiere = libre;
      }
    }
    places.set(id, ligne);
    evoluer(ligne);
    scene.add(objet);
    ombres = true;
  }
  function retirer(id) {
    const ligne = places.get(id);
    if (ligne.lumiere) { ligne.lumiere.intensity = 0; ligne.lumiere.userData.id = null; }
    scene.remove(ligne.objet);
    places.delete(id);
    ombres = true;
  }
  /** Les pièces d'un achat se posent l'une après l'autre. */
  function evoluer(ligne) {
    const t = temps.value - ligne.depuis, n = ligne.parties.length, pas = Math.min(.12, 1.8 / n);
    let fini = true;
    ligne.parties.forEach(([o, y, e], i) => {
      const k = Math.min(1, Math.max(0, (t - .9 - i * pas) / .6));
      if (k < 1) fini = false;
      o.visible = k > 0;
      o.position.y = y + (1 - doux(k)) * .55;
      o.scale.copy(e).multiplyScalar(k < 1 ? Math.max(.01, rebond(k)) : 1);
    });
    if (ligne.lumiere) ligne.lumiere.userData.allume = doux(Math.min(1, Math.max(0, (t - 1.4) / 1.6)));
    ligne.fini = fini;
    return !fini;
  }

  function mettreAJour(etat) {
    voulu = { enPlace: etat.enPlace.filter(id => BATIR[id]), classes: etat.classes };
    file = file.then(async () => {
      const anime = !premier && !fixe();
      premier = false;
      for (const id of [...places.keys()]) {
        const [x, z] = ancreDe(id), { ancre } = places.get(id);
        if (!voulu.enPlace.includes(id) || (id !== 'piege' && (ancre.x !== x || ancre.z !== z))) retirer(id);
      }
      const nouveaux = voulu.enPlace.filter(id => !places.has(id));
      enChantier = true;
      const objets = await Promise.all(nouveaux.map(id => BATIR[id]())).finally(() => { enChantier = false; });
      reposer();
      nouveaux.forEach((id, i) => { installer(id, objets[i], anime); if (anime) voir(id, 9); });
      figer();
    }).catch(erreur => console.error('Campement 3D :', erreur));
    return file;
  }

  // --- Caméra : un lent va-et-vient, ou l'approche d'un endroit ------------------------
  const oeil = new T.Vector3(), cible = new T.Vector3(), pos = new T.Vector3(0, 3.7, 13.7), but = new T.Vector3(0, 1.55, -1);
  function voir(id, duree = 8) {
    const ligne = places.get(id);
    if (!ligne) return;
    vise = { ancre: ligne.ancre, fin: temps.value + duree };
    if (fixe()) figer();
  }
  function cadrer(dt) {
    const t = temps.value;
    if (vise && t > vise.fin) vise = null;
    if (vise) {
      const { ancre } = vise, d = new T.Vector3(-ancre.x * .25, 0, 1).normalize();
      oeil.copy(ancre).addScaledVector(d, 6.2 + (ancre.z < -4 ? .8 : 0)).setY(2.5);
      cible.copy(ancre).setY(1.05);
      if (ancre.z > 3) { oeil.set(ancre.x * .25, 1.8, 11); cible.set(ancre.x, .6, ancre.z); }
    } else {
      const a = Math.sin(t * .07) * .15;
      oeil.set(Math.sin(a) * 14, 3.7 + Math.sin(t * .05) * .25, Math.cos(a) * 14 - .3);
      cible.set(0, 1.55, -1);
    }
    const k = dt === null ? 1 : 1 - Math.exp(-dt * 1.35);
    pos.lerp(oeil, k); but.lerp(cible, k);
    camera.position.copy(pos);
    camera.lookAt(but);
  }

  // --- Rendu et qualité ----------------------------------------------------------------
  let niveau = palier, actif = true, moyenne = 1 / 60, mesures = 0, calme = 0, avant = 0, demande = 0;
  const fixe = () => Boolean(PALIERS[niveau].fixe);
  function taille() {
    const l = conteneur.clientWidth || 1, h = conteneur.clientHeight || 1, { droite, bas } = marges();
    rendu.setPixelRatio(Math.min(devicePixelRatio, 2) * (Math.min(1, 1920 / (l * devicePixelRatio))) * PALIERS[niveau].finesse);
    rendu.setSize(l, h);
    // Les panneaux couvrent la droite et le bas : le feu reste au milieu du reste.
    const utile = Math.max(1, l - droite), visible = Math.max(1, h - bas);
    camera.aspect = utile / visible;
    camera.fov = Math.min(60, 2 * Math.atan(Math.tan(16.2 * PI / 180) * Math.max(1, 1.62 / camera.aspect)) * 180 / PI);
    camera.setViewOffset(utile, visible, 0, 0, l, h);
  }
  function reglerOmbres() {
    const t = PALIERS[niveau].ombres || 1024;
    lune.shadow.mapSize.set(t, t); feu.shadow.mapSize.set(t / 2, t / 2);
    [lune, feu].forEach(l => { l.shadow.map?.dispose(); l.shadow.map = null; });
    ombres = true;
  }
  function dessiner(dt) {
    const t = temps.value;
    let bouge = false;
    places.forEach(ligne => { if (!ligne.fini) bouge = evoluer(ligne) || bouge; });
    if (bouge) ombres = true;
    const v = Math.sin(t * 9.1) * .05 + Math.sin(t * 13.7 + 1) * .05 + Math.sin(t * 23.3) * .03 + Math.sin(t * 3.1) * .06;
    feu.intensity = 62 * (1 + v);
    feu.position.set(Math.sin(t * 7.3) * .025, 1.15 + v * .2, .05 + Math.cos(t * 6.1) * .025);
    appoints.forEach((l, i) => { l.intensity = l.userData.id ? l.userData.force * (l.userData.allume ?? 1) * (1 + Math.sin(t * (5 + i) + i) * .05) : 0; });
    places.forEach(({ objet, fini }) => objet.children.forEach(o => {
      if (o.userData.tourne) o.rotation.y = t * o.userData.tourne;
      if (o.userData.flotte && fini) o.position.y = 1.95 + Math.sin(t * 1.1) * o.userData.flotte;
    }));
    souffle.userData.souffle(t);
    cadrer(dt);
    if (ombres) { rendu.shadowMap.needsUpdate = true; ombres = bouge; }
    rendu.render(scene, camera);
  }
  function figer() {
    if (!fixe()) return;
    places.forEach(l => { l.depuis = -99; l.fini = false; });
    if (temps.value < 3) temps.value = 3;
    dessiner(null);
  }
  /** Après un chargement, les images sont lentes sans que l'écran le soit. */
  function reposer() { calme = performance.now() + 1500; mesures = 0; moyenne = 1 / 60; }
  function baisser(vers = niveau + 1) {
    if (niveau >= PALIERS.length - 1) return;
    niveau = vers;
    reposer();
    reglerOmbres(); taille();
    if (fixe()) { cancelAnimationFrame(demande); demande = 0; vise = null; figer(); surFixe(); }
  }
  function boucle(maintenant) {
    demande = requestAnimationFrame(boucle);
    const dt = Math.min(.1, (maintenant - avant) / 1000), vrai = (maintenant - avant) / 1000;
    avant = maintenant;
    temps.value += dt;
    dessiner(dt);
    // Les premières images après un chargement ou un retour d'onglet ne comptent pas.
    if (maintenant > calme) { mesures++; moyenne += (Math.min(vrai, .5) - moyenne) * .08; }
    if (mesures > 6 && moyenne > .12) baisser(PALIERS.length - 1);
    else if (mesures > 40 && moyenne > LENT) baisser();
  }
  function animer(oui) {
    actif = oui;
    cancelAnimationFrame(demande); demande = 0;
    if (!oui) return;
    if (fixe()) { taille(); figer(); return; }
    avant = performance.now(); reposer();
    demande = requestAnimationFrame(boucle);
  }
  new ResizeObserver(() => { taille(); if (actif && fixe()) figer(); }).observe(conteneur);
  rendu.domElement.addEventListener('webglcontextlost', () => animer(false));
  rendu.domElement.addEventListener('webglcontextrestored', () => { ombres = true; animer(true); });
  // Une photo finie de charger après coup doit se voir aussi sur l'image fixe.
  T.DefaultLoadingManager.onLoad = () => { ombres = true; if (actif && !enChantier) figer(); };
  reglerOmbres();
  taille();
  // Essai à blanc : un écran sans vraie carte graphique passe tout de suite à l'image.
  if (!fixe()) {
    const gl = rendu.getContext(), pixel = new Uint8Array(4);
    const essai = () => { const debut = performance.now(); dessiner(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); return (performance.now() - debut) / 1000; };
    essai();                                   // celui-ci prépare les matières
    if (Math.min(essai(), essai()) > .11) baisser(PALIERS.length - 1);
  }
  return { mettreAJour, voir, animer, image: () => { dessiner(null); return rendu.domElement; }, etat: () => ({ niveau, enPlace: [...places.keys()], moyenne, triangles: rendu.info.render.triangles, appels: rendu.info.render.calls }), temps };
}
