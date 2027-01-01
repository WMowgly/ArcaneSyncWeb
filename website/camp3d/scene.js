// camp3d/scene.js
// ---------------------------------------------------------------------------
// V2.8 — La télé en 3D isométrique : le campement du groupe, sa clairière au
// soleil couchant, le feu, les personnages présents (vie.js) et ce que le
// groupe a acheté (ameliorations.js). Chaque achat arrive sous les yeux des
// joueurs ; la caméra va le voir, puis revient. Son angle ne change jamais.
//
//   const camp = await ouvrir(conteneur, { marges, surFixe });
//   camp.mettreAJour({ enPlace: ['tentes', 'forge'], classes: ['gemme', 'forge'], personnages: ['Mage', 'Guerrier'] });
//       `classes` : améliorations de classe possibles, dans un ordre stable :
//       chacune garde sa place. `personnages` : classes des présents.
//   camp.voir('forge')     la caméra s'en approche quelques secondes
//   camp.animer(oui)       arrêt quand la vue n'est pas affichée
//
// Écran trop lent : la qualité baisse par paliers, et au dernier la scène
// devient une image, refaite seulement quand le camp change.
// ---------------------------------------------------------------------------
import { T, temps, hasard, photo, matiere, pose, maille, poteau, groupe, modele, maillesDe, lueur, flamme, etincelles } from './outils.js';
import { BATIR } from './ameliorations.js';
import { personnage, ruisseau, lit, fleurs, papillons, oiseaux } from './vie.js';

const PI = Math.PI;
// Les axes du lieu, a et b, descendent à droite et à gauche de l'écran (vue
// isométrique). Une place : [a, b, axe vers lequel la chose est tournée].
const auSol = (a, b) => [(a - b) * Math.SQRT1_2, (a + b) * Math.SQRT1_2];
const versSol = (x, z) => [(z + x) * Math.SQRT1_2, (z - x) * Math.SQRT1_2];
const TOURNE = { a: PI / 4, b: -PI / 4 };
const LIEUX = { tentes: [-4.2, .5, 'a'], atelier: [.5, -4.2, 'b'], cantine: [3.7, -.3, 'b'], cheval: [2, 5, 'b'] };
const PLACES = [[-4.9, -4.9, 'b'], [5, -4.4, 'b'], [-4, 5.3, 'a'], [5, 3.1, 'b']];      // améliorations de classe
const CORDE = [[6.3, 4.4], [6.3, -6.3], [-6.3, -6.3], [-6.3, 6.3], [4.4, 6.3]];
const SIEGES = [[-.62, -2.02], [2.02, -.72], [-1.95, 1.3], [.5, -2.08]];               // x, z, sur les troncs
const VUE = { demi: 7.9, large: 10 }, BORD = 7;                                     // `large` : avec des améliorations de classe
const GROS_PLAN = { effigie: 3.6, nature: 3.6, piege: 1.6 };      // 2 sinon
const PALIERS = [{ finesse: 1, ombres: 2048 }, { finesse: .75, ombres: 1024 }, { finesse: .5, ombres: 1024 }, { finesse: 1, ombres: 2048, fixe: true }];
const LENT = 1 / 22;             // au-delà, on baisse d'un palier

const relief = (x, z) => { const d = Math.hypot(x, z * .95); const s = Math.max(0, d - 12.5); return Math.min(1.6, s * s * .008) + Math.sin(x * .5) * Math.cos(z * .43) * .22 * Math.min(1, s / 3); };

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
        float d = length(vSol.xz), k = smoothstep(2.4, 5.6, d + (tache.g - .45) * 6. + (loin.r - .3) * 3.);
        terre = mix(terre, vec3(dot(terre, vec3(.3, .55, .15))), .7) * (.8 + loin.r * 1.2) * vec3(1.5, 1.08, .66);
        diffuseColor.rgb *= mix(terre, mix(vert, vec3(dot(vert, vec3(.33))) * vec3(1.15, 1.9, .42), .72) * (.55 + tache.g * 1.1), k) * mix(.34, 1., smoothstep(.55, 1.5, d));`)
      .replaceAll('vNormalMapUv', '(vSol.xz * .22)').replaceAll('vRoughnessMapUv', '(vSol.xz * .22)');
  };
  const sol = new T.Mesh(g, m);
  sol.receiveShadow = true;
  return sol;
}

const mouille = (x, z) => { const [a, b] = versSol(x, z); return Math.abs(b - lit(a)) < 1.35; };

/** Herbe, fougères, pierres : répétées par la carte graphique, hors des allées. */
async function vegetation() {
  const r = hasard(4), g = new T.Group();
  const semer = (mailles, nombre, place, eclat = 1, teintes = null) => mailles.forEach((m, k) => {
    const n = Math.ceil(nombre / mailles.length), i = new T.InstancedMesh(m.geometry, Object.assign(m.material.clone(), { color: new T.Color(eclat, eclat * 1.04, eclat * .85) }), n), o = new T.Object3D();
    // La pièce ramenée à l'origine, pied au sol.
    m.updateMatrix(); m.geometry.computeBoundingBox();
    const b = m.geometry.boundingBox.clone().applyMatrix4(m.matrix), c = b.getCenter(new T.Vector3());
    const normal = new T.Matrix4().makeTranslation(-c.x, -b.min.y, -c.z).multiply(m.matrix);
    for (let j = 0; j < n; j++) { place(o, k); o.updateMatrix(); i.setMatrixAt(j, o.matrix.clone().multiply(normal)); if (teintes) i.setColorAt(j, new T.Color(...teintes[Math.floor(r(0, teintes.length))])); }
    i.receiveShadow = true; i.frustumCulled = false; g.add(i);
  });
  // Au-delà du carré du lieu (`dehors`), ou dans la clairière.
  const ecart = (x, z) => Math.max(...versSol(x, z).map(Math.abs));
  const semis = (min, max, dehors) => (o, e1, e2) => {
    let x, z;
    do { const a = r(0, 6.283), d = Math.sqrt(r(min * min, max * max)); x = Math.cos(a) * d; z = Math.sin(a) * d; } while (dehors === ecart(x, z) < BORD || mouille(x, z));
    o.position.set(x, relief(x, z) - .01, z); o.rotation.set(0, r(0, 6.283), 0); o.scale.setScalar(r(e1, e2));
  };
  const loin = semis(BORD, BORD + 8, true), pres = semis(3.4, BORD * 1.3, false);
  semer(await maillesDe('grass_medium_01'), 1100, o => (r() < .6 ? loin(o, 1.5, 3) : pres(o, .8, 1.5)), 2.4, [[1, 1.5, .5], [1.3, 1.6, .5], [.8, 1.5, .6], [1.6, 1.4, .5]]);
  semer(await maillesDe('fern_02'), 70, o => loin(o, .8, 1.6), 1.5);
  semer(await maillesDe('shrub_02'), 44, o => loin(o, .7, 1.3), 1.6, [[1.1, 1.5, .6], [2.2, 1, .4], [2.4, 1.5, .4], [1.9, .8, 1.1]]);
  semer((await maillesDe('rock_moss_set_01')).slice(0, 4), 16, o => { loin(o, .4, .85); o.position.y -= .3; }, 1.4);
  return g;
}

/** Lisière : sapins en panneaux tournés vers l'écran, hauts au fond, absents devant. */
function foret() {
  const r = hasard(11), g = new T.Group();
  // Verts, et quelques arbres d'automne.
  const teintes = [[1.2, 2.5, .9], [1.5, 2.7, .7], [.9, 2.3, 1.3], [3.4, 2.3, .5], [3.6, 1.5, .5]];
  const mats = teintes.map(c => [0, 1, 2].map(i => new T.MeshStandardMaterial({ map: photo(`sapin-${i}`, true), alphaTest: .32, roughness: 1, side: T.DoubleSide, color: new T.Color(...c) })));
  const formes = [.598, .548, .729].map(l => { const f = new T.PlaneGeometry(l, 1); f.translate(0, .49, 0); return f; });
  for (let i = 0; i < 260; i++) {
    const [a, b] = [r(-19, 19), r(-19, 19)], [x, z] = auSol(a, b);
    if (Math.max(Math.abs(a), Math.abs(b)) < BORD + .7 || (Math.max(a, b) > BORD && z > -1.5) || mouille(x, z)) continue;
    const k = i % 3, m = new T.Mesh(formes[k], mats[r() < .28 ? 3 + i % 2 : i % 5 % 3][k]), h = r(4.2, 6.6);
    pose(m, { x, y: relief(x, z) - .1, z, ry: r(-.35, .35), rz: r(-.03, .03), e: [h * (r() < .5 ? -1 : 1), h, h] });
    const penche = m.rotation.z;
    m.castShadow = true;
    m.userData.vie = t => { m.rotation.z = penche + Math.sin(t * .9 + x * .5 + z * .3) * .018 + Math.sin(t * 2.1 + x) * .006; };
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

/** Reflets des métaux et du verre : ciel du soir, feu orange (aucune image). */
function reflets(rendu) {
  const s = new T.Scene(), pm = new T.PMREMGenerator(rendu);
  s.background = new T.Color('#5d83b5');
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
  rendu.toneMapping = T.NeutralToneMapping;      // garde les couleurs vives
  rendu.toneMappingExposure = 1;
  rendu.shadowMap.enabled = true;
  rendu.shadowMap.type = T.PCFSoftShadowMap;
  rendu.shadowMap.autoUpdate = false;
  conteneur.append(rendu.domElement);

  const scene = new T.Scene(), camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 110);
  scene.environment = reflets(rendu);
  scene.environmentIntensity = .5;
  scene.add(new T.HemisphereLight('#a8c8ff', '#9a8258', 2.3));
  const lune = new T.DirectionalLight('#ffd9a0', 5);
  lune.position.set(-12, 13, 7);
  lune.castShadow = true;
  Object.assign(lune.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 2, far: 44 });
  lune.shadow.bias = -.003;
  const feu = new T.PointLight('#ff8b3d', 48, 0, 2);
  feu.position.set(0, 1.15, .05);
  feu.castShadow = true;
  feu.shadow.camera.near = .55; feu.shadow.camera.far = 16; feu.shadow.bias = -.004; feu.shadow.normalBias = .04; feu.shadow.radius = 4;
  scene.add(lune, feu);
  // Nombre de lumières fixe : en ajouter une ferait recompiler toutes les matières.
  const appoints = [0, 1, 2, 3, 4, 5].map(() => { const l = new T.PointLight('#fff', 0, 7.5, 1.8); scene.add(l); return l; });

  const souffle = fumee();
  // Les fleurs laissent leur place aux achats.
  const occupe = [...Object.values(LIEUX), ...PLACES].map(([a, b]) => auSol(a, b));
  const libre = (x, z) => Math.hypot(x, z) > 4 && !mouille(x, z) && occupe.every(([u, w]) => Math.hypot(x - u, z - w) > 2.5);
  const nature = foret();
  scene.add(sol(), souffle, nature, papillons(), oiseaux(), fleurs(libre, relief), ...await Promise.all([foyer(), vegetation(), ruisseau(auSol)]));

  // --- Ce qui est en place --------------------------------------------------------
  const places = new Map();          // id -> { objet, ancre, lumiere, depuis }
  const batis = new Map();           // déjà construits, gardés pour un nouvel achat
  const assis = new Map();           // siège -> { classe, objet }
  let premier = true, vivants = [], voulu = { enPlace: [], classes: [] }, file = Promise.resolve(), vise = null, ombres = true, enChantier = false;

  const placeDe = id => LIEUX[id] || PLACES[Math.max(0, voulu.classes.indexOf(id)) % PLACES.length];
  async function batir(id) {
    if (!batis.has(id)) {
      const objet = id === 'piege' ? BATIR.piege(CORDE.map(([a, b]) => auSol(a, b))) : await BATIR[id]();
      objet.userData.parties = objet.children.map(o => [o, o.position.y, o.scale.clone()]);
      batis.set(id, objet);
    }
    return batis.get(id);
  }
  async function asseoir(classes) {
    for (let i = 0; i < SIEGES.length; i++) {
      const classe = classes[i], [x, z] = SIEGES[i], la = assis.get(i);
      if (la?.classe === classe) continue;
      if (la) scene.remove(la.objet);
      assis.delete(i);
      if (classe === undefined) continue;
      const objet = pose(await personnage(classe, i), { x, y: .05, z, ry: Math.atan2(-x, -z), e: .88 });
      assis.set(i, { classe, objet });
      scene.add(objet);
    }
  }
  function installer(id, objet, anime) {
    const [a, b, axe] = placeDe(id), [x, z] = auSol(a, b), ry = TOURNE[axe];
    const ancre = new T.Vector3(x, .9, z), cle = `${a} ${b}`;
    if (id === 'cantine') pose(objet.getObjectByName('table'), { x, z, ry });      // la marmite sur le feu, la table à côté
    else if (id === 'piege') ancre.set(auSol(...CORDE[1])[0] * .6, .5, 4.5);
    else pose(objet, { x, z, ry });
    const ligne = { objet, ancre, cle, depuis: anime ? temps.value : -99, parties: objet.userData.parties };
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
    file = file.then(async () => {
      const anime = !premier && !fixe();
      voulu = { enPlace: etat.enPlace.filter(id => BATIR[id]), classes: etat.classes };
      places.forEach((ligne, id) => { if (!voulu.enPlace.includes(id) || ligne.cle !== placeDe(id).slice(0, 2).join(' ')) retirer(id); });
      const nouveaux = voulu.enPlace.filter(id => !places.has(id));
      enChantier = true;
      const [objets] = await Promise.all([Promise.all(nouveaux.map(batir)), asseoir((etat.personnages || []).slice(0, 4))]).finally(() => { enChantier = false; });
      reposer();
      nouveaux.forEach((id, i) => { installer(id, objets[i], anime); if (anime) voir(id, 9); });
      taille();
      vivants = []; scene.traverse(o => { if (o.userData.vie) vivants.push(o); });
      if (premier) recadrer = true;
      premier = false;
      ombres = true;
      figer();
    }).catch(erreur => console.error('Campement 3D :', erreur));
    return file;
  }

  // --- Caméra isométrique : même angle partout, elle glisse et s'approche ------------------
  const ANGLE = new T.Vector3(0, Math.SQRT1_2, 1).normalize().multiplyScalar(48);      // 35,26° au-dessus du sol
  const cible = new T.Vector3(), but = new T.Vector3();
  // Avec des améliorations de classe, la vue s'élargit.
  const charge = () => voulu.enPlace.some(id => voulu.classes.includes(id));
  let recadrer = true;
  function voir(id, duree = 8) {
    const ligne = places.get(id);
    if (!ligne) return;
    vise = { ancre: ligne.ancre, zoom: GROS_PLAN[id] || 2, fin: temps.value + duree };
    if (fixe()) figer();
  }
  function cadrer(dt) {
    const t = temps.value;
    if (vise && t > vise.fin) vise = null;
    if (vise) cible.copy(vise.ancre); else cible.set(Math.sin(t * .07) * .3, .9, Math.sin(t * .05) * .2 - (charge() ? .7 : .5));
    const k = dt === null || recadrer ? 1 : 1 - Math.exp(-dt * 1.6), zoom = vise ? vise.zoom : 1;
    recadrer = false;
    but.lerp(cible, k);
    camera.zoom += (zoom - camera.zoom) * k;
    camera.position.copy(but).add(ANGLE);
    camera.lookAt(but);
    camera.updateProjectionMatrix();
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
    const r = utile / visible, demi = charge() ? VUE.large : VUE.demi, haut = Math.max(demi / r, demi / 1.85);
    Object.assign(camera, { left: -haut * r, right: haut * r, top: haut, bottom: -haut });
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
    feu.intensity = 48 * (1 + v);
    feu.position.set(Math.sin(t * 7.3) * .025, 1.15 + v * .2, .05 + Math.cos(t * 6.1) * .025);
    appoints.forEach((l, i) => { l.intensity = l.userData.id ? l.userData.force * (l.userData.allume ?? 1) * (1 + Math.sin(t * (5 + i) + i) * .05) : 0; });
    places.forEach(({ objet, fini }) => objet.children.forEach(o => {
      if (o.userData.tourne) o.rotation.y = t * o.userData.tourne;
      if (o.userData.flotte && fini) o.position.y = 1.95 + Math.sin(t * 1.1) * o.userData.flotte;
    }));
    souffle.userData.souffle(t);
    vivants.forEach(o => o.userData.vie(t));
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
  return { mettreAJour, voir, animer, image: () => { dessiner(null); return rendu.domElement; }, etat: () => ({ niveau, vivants: vivants.length, personnages: [...assis.values()].map(a => a.classe), enPlace: [...places.keys()], moyenne, triangles: rendu.info.render.triangles, appels: rendu.info.render.calls }), temps };
}
