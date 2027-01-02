// session.js
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { creerDepot, cheminDonnees, signalerFichierIllisible } = require('./storage');
const initiativeModele = require('./initiative');
const reposModele = require('./repos');
const desModele = require('./des');
const stressModele = require('./stress');
const campementModele = require('./campement');
const baseModele = require('./base-principale');
const { bornerRessource, appliquerVariations, normaliserValeursPersonnage } = require('./etat-personnage');

const cheminFichier = cheminDonnees('session.json');

const STATUTS_JOUEUR = Object.freeze({
  agonie: { id: 'agonie', nom: 'Agonie', automatique: true },
  poison: { id: 'poison', nom: 'Poison', automatique: false },
  brulure: { id: 'brulure', nom: 'Brûlure', automatique: false },
  paralysie: { id: 'paralysie', nom: 'Paralysie', automatique: false }
});
function getStatutsJoueurDisponibles(){return Object.values(STATUTS_JOUEUR).map(s=>({...s}));}
function normaliserStatutsJoueur(statuts){
  if(!Array.isArray(statuts))return [];
  const out=[],seen=new Set();
  for(const item of statuts){
    const id=typeof item==='string'?item:item?.id;
    if(!STATUTS_JOUEUR[id]||seen.has(id))continue;
    // V2.7 : durée restante en rounds (absente : sans fin).
    const tours=Number.isInteger(item?.tours)&&item.tours>0?Math.min(item.tours,99):null;
    seen.add(id);out.push({id,nom:STATUTS_JOUEUR[id].nom,appliedAt:item?.appliedAt||new Date().toISOString(),...(tours?{tours}:{})});
  }
  return out;
}

function normaliserInventaireSession(inventaire){
  if(!Array.isArray(inventaire)) return [];
  return inventaire
    .filter(item => item && typeof item === 'object')
    .map(item => ({
      id: typeof item.id === 'string' && item.id ? item.id : crypto.randomUUID(),
      nom: typeof item.nom === 'string' ? item.nom.trim() : '',
      type: typeof item.type === 'string' ? item.type : 'Objet',
      quantite: Math.max(1, Number.isFinite(Number(item.quantite)) ? Number(item.quantite) : 1),
      emplacement: typeof item.emplacement === 'string' ? item.emplacement : '',
      equipe: item.equipe === true,
      description: typeof item.description === 'string' ? item.description : ''
    }))
    .filter(item => item.nom.length > 0);
}

function normaliserNotesPersonnelles(notes){
  return typeof notes === 'string' ? notes : '';
}

function normaliserNotesPubliques(notes){
  if(!Array.isArray(notes)) return [];
  return notes
    .filter(item => item && typeof item === 'object' && typeof item.content === 'string')
    .map(item => ({
      id: item.id || crypto.randomUUID(),
      title: typeof item.title === 'string' ? item.title.trim() : '',
      content: item.content.trim(),
      createdAt: item.createdAt || new Date().toISOString(),
      updatedAt: item.updatedAt || item.createdAt || new Date().toISOString()
    }))
    .filter(item => item.content.length > 0 || item.title.length > 0);
}

// Ressources {current, max} (PV, mana, durabilité, protection), vie bonus,
// intoxication bornée par la Constitution : voir etat-personnage.js.

/** Jets de survie : { reussi: [b, b, b], echec: [b, b, b] }. */
function normaliserSurvie(survie){
  const trois=liste=>[0,1,2].map(i=>Array.isArray(liste)&&liste[i]===true);
  return {reussi:trois(survie?.reussi),echec:trois(survie?.echec)};
}

function synchroniserAgonie(etat){
  const hp=Number(etat?.hp?.current??0);
  let statuts=normaliserStatutsJoueur(etat?.statuts);
  if(hp<=0&&!statuts.some(s=>s.id==='agonie'))statuts.push({id:'agonie',nom:'Agonie',appliedAt:new Date().toISOString()});
  if(hp>0)statuts=statuts.filter(s=>s.id!=='agonie');
  return statuts;
}



const DEFAULT_SCENE = Object.freeze({
  width: 1200,
  height: 675,
  gridSize: 50,
  tokens: {}
});

function defaultScenePosition(index) {
  const columns = 6;
  const col = index % columns;
  const row = Math.floor(index / columns);
  return {
    x: Math.min(0.92, 0.12 + col * 0.15),
    y: Math.min(0.90, 0.18 + row * 0.18)
  };
}

function buildSceneTokens(existingTokens = {}) {
  const tokens = {...existingTokens};
  const players = Object.values(session.players || {});
  players.forEach((player, index) => {
    const id = `player:${player.id}`;
    if (!tokens[id]) {
      const pos = defaultScenePosition(index);
      tokens[id] = {id, type:'player', entityId:player.id, x:pos.x, y:pos.y};
    }
  });

  const mobs = Object.values(session.mobs || {});
  mobs.forEach((mob, index) => {
    const id = `mob:${mob.id}`;
    if (!tokens[id]) {
      const pos = defaultScenePosition(players.length + index);
      tokens[id] = {id, type:'mob', entityId:mob.id, x:pos.x, y:pos.y, visibleToPlayers:true};
    }
  });

  const validIds = new Set([
    ...players.map(player => `player:${player.id}`),
    ...mobs.map(mob => `mob:${mob.id}`)
  ]);
  Object.keys(tokens).forEach(id => {
    if (!validIds.has(id)) delete tokens[id];
  });
  return tokens;
}

function getSceneState(viewerRole='viewer', viewerPlayerId=null) {
  const raw = session.scene || DEFAULT_SCENE;
  const allTokens = buildSceneTokens(raw.tokens || {});
  const isMj = viewerRole === 'mj';

  // Les pions cachés restent dans la session et restent visibles par le MJ,
  // mais ne sont jamais envoyés aux joueurs ni à l'Écran. V2.4 : comme sur
  // la carte, un personnage peut être caché aussi ; son joueur voit toujours
  // son propre pion.
  const visibleTokens = Object.fromEntries(
    Object.entries(allTokens).filter(([, token]) =>
      isMj
      || token.visibleToPlayers !== false
      || (token.type === 'player' && viewerPlayerId && token.entityId === viewerPlayerId)
    )
  );

  const visibleMobIds = new Set(
    Object.values(visibleTokens)
      .filter(token => token.type === 'mob')
      .map(token => token.entityId)
  );
  const visiblePlayerIds = new Set(
    Object.values(visibleTokens)
      .filter(token => token.type === 'player')
      .map(token => token.entityId)
  );

  return {
    width: raw.width || DEFAULT_SCENE.width,
    height: raw.height || DEFAULT_SCENE.height,
    gridSize: raw.gridSize || DEFAULT_SCENE.gridSize,
    tokens: visibleTokens,
    entities: {
      // V2.4 : le mana n'est transmis qu'au MJ (liste des participants),
      // comme sur la carte.
      players: Object.values(session.players || {})
        .filter(player => isMj || visiblePlayerIds.has(player.id))
        .map(player => ({
        id: player.id,
        nom: player.nom || 'Joueur',
        hp: player.hp || {current:0,max:0},
        ...(isMj ? { mana: player.mana || {current:0,max:0} } : {}),
        statuts: player.statuts || []
      })),
      mobs: Object.values(session.mobs || {})
        .filter(mob => isMj || visibleMobIds.has(mob.id))
        .map(mob => ({
          id: mob.id,
          nom: mob.nom || 'Mob',
          // V2.4 : la rencontre d'origine (sous-liste des participants) est
          // un secret du MJ, comme le mana. V2.8 : les PV d'une créature
          // aussi ; les joueurs ne voient que les leurs.
          ...(isMj ? { hp: mob.hp || {current:0,max:0}, mana: mob.mana || {current:0,max:0}, rencontre: mob.rencontre || null } : {}),
          statut: mob.statut || 'vivant',
          // V2.7 : statuts (et leur durée) d'une créature visible, comme sur la carte.
          statuts: normaliserStatutsJoueur(mob.statuts)
        }))
    }
  };
}

function setMobSceneVisibility(mobId, visible) {
  return setSceneTokenVisibility(`mob:${mobId}`, visible);
}

/**
 * V2.4 — Visibilité d'un pion du tableau blanc (créature ou personnage),
 * comme sur la carte. Un pion caché n'est envoyé qu'au MJ (et, pour un
 * personnage, à son propre joueur).
 */
function setSceneTokenVisibility(tokenId, visible) {
  const resultat = setSceneTokensVisibility([tokenId], visible);
  if (!resultat.success) return resultat;
  return {
    success:true,
    mobId:session.scene.tokens[tokenId].entityId,
    visibleToPlayers:Boolean(visible)
  };
}

/**
 * V2.4 — Plusieurs pions cachés ou montrés en une seule écriture (sous-liste
 * d'une rencontre déployée). Les pions absents de la scène sont ignorés.
 */
function setSceneTokensVisibility(tokenIds, visible) {
  const scene = ensureSceneState();
  const ids = [...new Set(Array.isArray(tokenIds) ? tokenIds : [])].filter(id => scene.tokens[id]);
  if (!ids.length) return {success:false,message:'Pion introuvable dans la scène.'};

  const tokens = { ...session.scene.tokens };
  ids.forEach(id => { tokens[id] = { ...tokens[id], visibleToPlayers: Boolean(visible) }; });
  const nouvelleSession = {
    ...session,
    scene: { ...session.scene, tokens },
    lastSaved:new Date().toISOString()
  };

  if(!ecrireSession(nouvelleSession)) {
    return {success:false,message:'Impossible de sauvegarder la visibilité.'};
  }

  session=nouvelleSession;
  return { success:true, tokenIds:ids, visibleToPlayers:Boolean(visible) };
}

/**
 * Met la scène en cohérence avec la partie et la renvoie COMPLÈTE (vue MJ,
 * pions cachés compris) : usage interne au serveur, jamais envoyée telle
 * quelle. V2.4 : renvoyait la vue d'un spectateur, sans les pions cachés ;
 * un pion caché ne pouvait plus être montré ni déplacé, et « Replacer les
 * pions » le rendait visible.
 */
function ensureSceneState() {
  const raw = session.scene || DEFAULT_SCENE;
  const tokens = buildSceneTokens(raw.tokens || {});
  const next = {
    width: raw.width || DEFAULT_SCENE.width,
    height: raw.height || DEFAULT_SCENE.height,
    gridSize: raw.gridSize || DEFAULT_SCENE.gridSize,
    tokens
  };
  if (JSON.stringify(session.scene || {}) === JSON.stringify(next)) return getSceneState('mj');

  const nouvelleSession = {...session, scene:next, lastSaved:new Date().toISOString()};
  if (!ecrireSession(nouvelleSession)) return getSceneState('mj');
  session = nouvelleSession;
  return getSceneState('mj');
}

function moveSceneToken(tokenId, x, y, role, playerId) {
  const scene = ensureSceneState();
  const token = scene.tokens[tokenId];
  if (!token) return {success:false,message:'Token introuvable.'};

  const allowed = role === 'mj' ||
    (role === 'player' && token.type === 'player' && token.entityId === playerId);
  if (!allowed) return {success:false,message:'Vous ne pouvez pas déplacer ce token.'};

  const nx = Number(x);
  const ny = Number(y);
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) {
    return {success:false,message:'Position invalide.'};
  }

  const clampedX=Math.max(0,Math.min(1,nx));
  const clampedY=Math.max(0,Math.min(1,ny));
  const nouvelleSession={
    ...session,
    scene:{
      ...session.scene,
      tokens:{
        ...session.scene.tokens,
        [tokenId]:{...session.scene.tokens[tokenId],x:clampedX,y:clampedY}
      }
    },
    lastSaved:new Date().toISOString()
  };
  if(!ecrireSession(nouvelleSession)) return {success:false,message:'Impossible de sauvegarder la position.'};
  session=nouvelleSession;
  return {success:true,scene:getSceneState()};
}

function resetScenePositions() {
  const scene=ensureSceneState();
  const ids=Object.keys(scene.tokens);
  const tokens={};
  ids.forEach((id,index)=>{
    const pos=defaultScenePosition(index);
    tokens[id]={...scene.tokens[id],x:pos.x,y:pos.y};
  });
  const nouvelleSession={
    ...session,
    scene:{...session.scene,tokens},
    lastSaved:new Date().toISOString()
  };
  if(!ecrireSession(nouvelleSession)) return {success:false,message:'Impossible de réinitialiser la scène.'};
  session=nouvelleSession;
  return {success:true,scene:getSceneState()};
}

let session = {
  id: 'session_active',
  lastSaved: null,
  players: {},
  mobs: {},
  publicNotes: [],
  scene: {...DEFAULT_SCENE},
  // V1.13 : identifiant de la carte active dans maps.json.
  // Les cartes elles-mêmes vivent hors de la session : seul le choix de
  // la carte en cours d'utilisation appartient à la partie.
  activeMapId: null,
  // Vue affichée par l'Écran partagé, choisie par le MJ.
  ecranVue: 'carte',
  // V2.3 : les créatures mortes n'apparaissent pas sur l'Écran (option MJ).
  ecranMasquerMorts: true,
  // V2.4 : bandeau des PV du groupe, cadrage (zone de la carte, en cases ;
  // null = carte entière) et suivi du combattant actif.
  ecranGroupe: true,
  ecranCadrage: null,
  ecranSuivreActif: false,
  // V2.4 : rideau baissé = l'Écran masque tout (préparation du MJ).
  ecranRideau: false,
  // V2.6 : texte affiché sur le rideau ('' : message par défaut).
  ecranRideauMessage: '',
  // V2.7 : thème de l'Écran, choisi par le MJ (themes.css).
  ecranTheme: 'parchemin',
  // Ordre d'initiative du combat en cours (voir initiative.js).
  initiative: null,
  // Règles des repos court / long, choisies par le MJ (voir repos.js).
  repos: reposModele.normaliserRegles(null),
  // V2.7 : journal de partie (MJ seulement), les 300 derniers événements.
  journal: [],
  // V2.8 : jets de dés de la table, jetons d'avantage / de désavantage par
  // joueur, stress du groupe (voir des.js et stress.js).
  jets: [],
  jetons: {},
  stress: 0,
  // V2.8 : campement du groupe (campement.js), ce que montre la télé, et
  // personnages absents de la séance (ni télé, ni liste de combat).
  campement: campementModele.normaliser(null),
  base: baseModele.normaliser(null),      // base principale (base-principale.js)
  tele: { vue: 'joueurs', zone: null, theme: 'nuit', message: '' },
  absents: []
};

const ZONES_CAMP = ['confiance', ...[...campementModele.POSTES, ...(campementModele.CLASSES_AU_CAMP ? campementModele.CLASSES : [])].map(z => z.id)];
const ZONES_BASE = baseModele.PIECES.map(p => p.id);
/** V2.8 — Réglages de la télé, choisis par le MJ. `zone` : partie du campement, ou pièce de la base, montrée de près. */
function normaliserTele(tele) {
  const vue = ['joueurs', 'campement', 'base', 'rideau'].includes(tele?.vue) ? tele.vue : 'joueurs';
  return {
    vue,
    zone: (vue === 'base' ? ZONES_BASE : ZONES_CAMP).includes(tele?.zone) ? tele.zone : null,
    theme: tele?.theme ? normaliserThemeEcran(tele.theme) : 'nuit',
    message: normaliserMessageRideau(tele?.message)
  };
}
const normaliserAbsents = absents => [...new Set((Array.isArray(absents) ? absents : []).filter(id => typeof id === 'string' && id))];

const VUES_ECRAN = ['carte', 'tableau'];

/**
 * Cadrage de l'Écran (V2.4) : rectangle de cases {x, y, w, h}, entiers,
 * x et y >= 0, largeur et hauteur d'au moins une case. Toute autre valeur :
 * null (carte entière). Les limites de la carte sont appliquées à
 * l'affichage, la carte active pouvant changer.
 */
function normaliserCadrage(cadrage) {
  if (!cadrage || typeof cadrage !== 'object') return null;
  const [x, y, w, h] = ['x', 'y', 'w', 'h'].map(cle => Math.round(Number(cadrage[cle])));
  if (![x, y, w, h].every(Number.isFinite) || w < 1 || h < 1) return null;
  return { x: Math.max(0, x), y: Math.max(0, y), w: Math.min(500, w), h: Math.min(500, h) };
}
const normaliserVueEcran = vue => (VUES_ECRAN.includes(vue) ? vue : 'carte');

function lireSession() {
  if (!fs.existsSync(cheminFichier)) {
    return;
  }

  try {
    const contenu = fs.readFileSync(cheminFichier, 'utf-8');
    const donnees = JSON.parse(contenu);

    if (!donnees || typeof donnees !== 'object' || Array.isArray(donnees)) {
      throw new Error('session.json doit contenir un objet.');
    }

    const loadedPlayers = donnees.players && typeof donnees.players === 'object'
      ? donnees.players
      : {};

    Object.values(loadedPlayers).forEach(player => {
      // Les messages privés (privateMessages, ex-privateNotes) ont été
      // retirés : ces champs ne sont plus lus, mais laissés en place.
      player.personalNotes = normaliserNotesPersonnelles(player.personalNotes);
      player.inventaire = normaliserInventaireSession(player.inventaire);
    });

    session = {
      id: donnees.id || 'session_active',
      lastSaved: donnees.lastSaved || null,
      players: loadedPlayers,
      mobs: donnees.mobs && typeof donnees.mobs === 'object'
        ? donnees.mobs
        : {},
      publicNotes: normaliserNotesPubliques(donnees.publicNotes),
      scene: {
        width: donnees.scene?.width || DEFAULT_SCENE.width,
        height: donnees.scene?.height || DEFAULT_SCENE.height,
        gridSize: donnees.scene?.gridSize || DEFAULT_SCENE.gridSize,
        tokens: donnees.scene?.tokens && typeof donnees.scene.tokens === 'object'
          ? donnees.scene.tokens
          : {}
      },
      activeMapId: typeof donnees.activeMapId === 'string' && donnees.activeMapId
        ? donnees.activeMapId
        : null,
      ecranVue: normaliserVueEcran(donnees.ecranVue),
      ecranMasquerMorts: donnees.ecranMasquerMorts !== false,
      ecranGroupe: donnees.ecranGroupe !== false,
      ecranCadrage: normaliserCadrage(donnees.ecranCadrage),
      ecranSuivreActif: donnees.ecranSuivreActif === true,
      ecranRideau: donnees.ecranRideau === true,
      ecranRideauMessage: normaliserMessageRideau(donnees.ecranRideauMessage),
      ecranTheme: normaliserThemeEcran(donnees.ecranTheme),
      initiative: initiativeModele.normaliserEtat(donnees.initiative),
      repos: reposModele.normaliserRegles(donnees.repos),
      journal: normaliserJournal(donnees.journal),
      jets: desModele.normaliserJets(donnees.jets),
      jetons: desModele.normaliserJetons(donnees.jetons),
      stress: stressModele.normaliserNiveau(donnees.stress),
      campement: campementModele.normaliser(donnees.campement),
      base: baseModele.normaliser(donnees.base),
      tele: normaliserTele(donnees.tele),
      absents: normaliserAbsents(donnees.absents)
    };
  } catch (err) {
    // Fichier présent mais illisible : on ne démarre pas à vide par-dessus
    // (voir storage.js, fichiers illisibles).
    console.error("Erreur lors de la lecture de session.json:", err);
    signalerFichierIllisible(cheminFichier, err);
  }
}

// V1.13.5 : écriture atomique factorisée dans storage.js.
// L'écriture reste SYNCHRONE — session.json fait une quinzaine de kilo-octets
// et de nombreux appelants dépendent du booléen retourné pour décider s'ils
// valident ou non la mutation en mémoire.
const depotSession = creerDepot(cheminFichier, { etiquette: 'session.json' });

function ecrireSession(nouvelleSession) {
  return depotSession.ecrire(JSON.stringify(nouvelleSession, null, 2));
}

function extraireEtatSessionDepuisPersonnage(joueur) {
  // La session conserve l'intégralité des paramètres du personnage.
  // Les champs normalisés ci-dessous garantissent une structure stable
  // pour les données utilisées directement pendant la partie.
  return normaliserValeursPersonnage({
    ...joueur,
    statuts: synchroniserAgonie({ hp: joueur.hp }),
    id: joueur.id,
    nom: joueur.nom || '',
    classe: joueur.classe || '',
    race: joueur.race || '',
    niveau: joueur.niveau ?? 1,

    // Valeurs utilisables directement pendant la partie.
    hp: {
      max: joueur.hp?.max ?? 0,
      current: joueur.hp?.current ?? 0
    },
    mana: {
      max: joueur.mana?.max ?? 0,
      current: joueur.mana?.current ?? 0
    },
    armure: {
      type: joueur.armure?.type || '',
      resistance: joueur.armure?.resistance || '',
      // V2.8 : bonus de durabilité de chaque palier (armures.js), absent sans bonus.
      ...(joueur.armure?.paliers ? { paliers: joueur.armure.paliers } : {}),
      durabilite: {
        max: joueur.armure?.durabilite?.max ?? 0,
        current: joueur.armure?.durabilite?.current ?? 0
      },
      protection: {
        max: joueur.armure?.protection?.max ?? 0,
        current: joueur.armure?.protection?.current ?? 0
      }
    },
    bonus_vie: joueur.bonus_vie ?? 0,
    intox: joueur.intox ?? 0,

    // Jets de survie : trois cases « réussi » et trois « échec ».
    survie: normaliserSurvie(joueur.survie),

    // Métadonnées utiles à l'interface de jeu.
    stats: { ...(joueur.stats || {}) },

    // Inventaire structuré du personnage.
    inventaire: normaliserInventaireSession(joueur.inventaire),

    // Notes personnelles du joueur.
    personalNotes: normaliserNotesPersonnelles(joueur.personalNotes),

    lastSaved: null
  });
}

function validerSessionImport(donnees) {
  if (!donnees || typeof donnees !== 'object' || Array.isArray(donnees)) {
    return { valid: false, message: 'La session importée doit être un objet.' };
  }

  if (typeof donnees.id !== 'string' || !donnees.id) {
    return { valid: false, message: 'Identifiant de session manquant.' };
  }

  if (!donnees.players || typeof donnees.players !== 'object' || Array.isArray(donnees.players)) {
    return { valid: false, message: 'La session importée ne contient pas de joueurs valides.' };
  }

  for (const [id, joueur] of Object.entries(donnees.players)) {
    if (!joueur || typeof joueur !== 'object' || Array.isArray(joueur)) {
      return { valid: false, message: `État invalide pour le joueur ${id}.` };
    }

    if (joueur.id !== id) {
      return { valid: false, message: `L'ID du joueur ${id} ne correspond pas à sa clé de session.` };
    }

    if (joueur.hp && typeof joueur.hp !== 'object') {
      return { valid: false, message: `HP invalide pour le joueur ${id}.` };
    }

    if (joueur.mana && typeof joueur.mana !== 'object') {
      return { valid: false, message: `Mana invalide pour le joueur ${id}.` };
    }

    if (joueur.armure && typeof joueur.armure !== 'object') {
      return { valid: false, message: `Armure invalide pour le joueur ${id}.` };
    }

    if (joueur.inventaire !== undefined && !Array.isArray(joueur.inventaire)) {
      return { valid: false, message: `Inventaire invalide pour le joueur ${id}.` };
    }
  }

  if (donnees.mobs !== undefined) {
    if (typeof donnees.mobs !== 'object' || Array.isArray(donnees.mobs)) {
      return { valid: false, message: 'Les mobs de la session doivent être un objet.' };
    }

    for (const [id, mob] of Object.entries(donnees.mobs)) {
      if (!mob || typeof mob !== 'object' || Array.isArray(mob)) {
        return { valid: false, message: `État invalide pour le mob ${id}.` };
      }
      if (mob.id !== id) {
        return { valid: false, message: `L'ID du mob ${id} ne correspond pas à sa clé de session.` };
      }
      if (!mob.nom || typeof mob.nom !== 'string') {
        return { valid: false, message: `Nom invalide pour le mob ${id}.` };
      }
      if (mob.hp !== undefined && (typeof mob.hp !== 'object' || Array.isArray(mob.hp))) {
        return { valid: false, message: `HP invalide pour le mob ${id}.` };
      }
    }
  }

  if (donnees.activeMapId !== undefined &&
      donnees.activeMapId !== null &&
      typeof donnees.activeMapId !== 'string') {
    return { valid: false, message: 'La carte active de la session est invalide.' };
  }

  return { valid: true };
}

/**
 * Remplace entièrement l'état de la partie active.
 * L'opération est utilisée uniquement pour l'import explicite d'une session.
 */
function importerSession(nouvelleSession) {
  const validation = validerSessionImport(nouvelleSession);

  if (!validation.valid) {
    return { success: false, message: validation.message };
  }

  const sessionNormalisee = {
    id: nouvelleSession.id,
    lastSaved: nouvelleSession.lastSaved || new Date().toISOString(),
    players: Object.fromEntries(
      Object.entries(nouvelleSession.players).map(([id, joueur]) => [
        id,
        normaliserValeursPersonnage({...joueur, inventaire: normaliserInventaireSession(joueur.inventaire)})
      ])
    ),
    mobs: nouvelleSession.mobs && typeof nouvelleSession.mobs === 'object'
      ? nouvelleSession.mobs
      : {},
    publicNotes: normaliserNotesPubliques(nouvelleSession.publicNotes),
    scene: {
      width: nouvelleSession.scene?.width || DEFAULT_SCENE.width,
      height: nouvelleSession.scene?.height || DEFAULT_SCENE.height,
      gridSize: nouvelleSession.scene?.gridSize || DEFAULT_SCENE.gridSize,
      tokens: nouvelleSession.scene?.tokens && typeof nouvelleSession.scene.tokens === 'object'
        ? nouvelleSession.scene.tokens
        : {}
    },
    // La carte active est un simple pointeur : si la carte n'existe pas
    // sur ce serveur, l'interface MJ proposera d'en choisir une autre.
    activeMapId: typeof nouvelleSession.activeMapId === 'string' && nouvelleSession.activeMapId
      ? nouvelleSession.activeMapId
      : null,
    ecranVue: normaliserVueEcran(nouvelleSession.ecranVue),
    ecranMasquerMorts: nouvelleSession.ecranMasquerMorts !== false,
    ecranGroupe: nouvelleSession.ecranGroupe !== false,
    ecranCadrage: normaliserCadrage(nouvelleSession.ecranCadrage),
    ecranSuivreActif: nouvelleSession.ecranSuivreActif === true,
    ecranRideau: nouvelleSession.ecranRideau === true,
    ecranRideauMessage: normaliserMessageRideau(nouvelleSession.ecranRideauMessage),
    ecranTheme: normaliserThemeEcran(nouvelleSession.ecranTheme),
    initiative: initiativeModele.normaliserEtat(nouvelleSession.initiative),
    repos: reposModele.normaliserRegles(nouvelleSession.repos),
    journal: normaliserJournal(nouvelleSession.journal),
    jets: desModele.normaliserJets(nouvelleSession.jets),
    jetons: desModele.normaliserJetons(nouvelleSession.jetons),
    stress: stressModele.normaliserNiveau(nouvelleSession.stress),
    campement: campementModele.normaliser(nouvelleSession.campement),
    base: baseModele.normaliser(nouvelleSession.base),
    tele: normaliserTele(nouvelleSession.tele),
    absents: normaliserAbsents(nouvelleSession.absents)
  };

  if (!ecrireSession(sessionNormalisee)) {
    return {
      success: false,
      message: "Impossible d'écrire la session importée."
    };
  }

  session = sessionNormalisee;

  return {
    success: true,
    session
  };
}

function getSession() {
  return session;
}

function getSessionPlayerById(id) {
  return session.players[id] || null;
}

function ensureSessionPlayer(joueur) {
  if (!joueur || !joueur.id) {
    throw new Error('Un joueur avec un ID stable est requis.');
  }

  if (!session.players[joueur.id]) {
    const nouveauEtat = extraireEtatSessionDepuisPersonnage(joueur);
    const nouvelleSession = {
      ...session,
      players: {
        ...session.players,
        [joueur.id]: nouveauEtat
      }
    };

    if (!ecrireSession(nouvelleSession)) {
      throw new Error("Impossible d'initialiser l'état de session du joueur.");
    }

    session = nouvelleSession;
  }

  const joueurSession = session.players[joueur.id];
  const statuts = synchroniserAgonie(joueurSession);
  if (JSON.stringify(statuts) !== JSON.stringify(joueurSession.statuts || [])) {
    const nouvelleSession = {
      ...session,
      players: {...session.players,[joueur.id]: {...joueurSession, statuts, lastSaved:new Date().toISOString()}},
      lastSaved:new Date().toISOString()
    };
    if(ecrireSession(nouvelleSession)) session=nouvelleSession;
  }
  return session.players[joueur.id];
}

/**
 * Quand la Fiche de Perso est sauvegardée, les données de personnage
 * deviennent la nouvelle base de la session.
 *
 * C'est volontairement un flux à sens unique :
 *
 * Fiche de Perso -> Session de Jeu
 *
 * L'inverse n'est jamais effectué automatiquement.
 */
function synchroniserSessionDepuisPersonnage(joueur) {
  if (!joueur || !joueur.id) {
    return false;
  }

  // Règle : la fiche porte la DÉFINITION du personnage (stats, maximums,
  // sorts, inventaire...) ; la partie porte l'ÉTAT DE JEU. Enregistrer la
  // fiche ne doit donc jamais écraser les PV, le mana, la durabilité, la
  // protection, la vie bonus, l'intoxication ni les jets de survie en cours :
  // ils sont conservés, bornés aux éventuels nouveaux maximums.
  const ancienEtat = session.players[joueur.id];
  const definition = extraireEtatSessionDepuisPersonnage(joueur);
  const nouvelEtat = {
    ...(ancienEtat || {}),
    ...definition,
    lastSaved: new Date().toISOString()
  };

  if (ancienEtat) {
    const garder = (nouveau, ancien) =>
      bornerRessource({ ...nouveau, current: ancien?.current ?? nouveau.current });
    // V2.8 : maximums baissés tant que le groupe est en « Pression ».
    nouvelEtat.hp = stressModele.plafonner('hp', garder(definition.hp, ancienEtat.hp), session.stress);
    nouvelEtat.mana = stressModele.plafonner('mana', garder(definition.mana, ancienEtat.mana), session.stress);
    nouvelEtat.armure = {
      ...definition.armure,
      durabilite: garder(definition.armure.durabilite, ancienEtat.armure?.durabilite),
      protection: garder(definition.armure.protection, ancienEtat.armure?.protection)
    };
    nouvelEtat.bonus_vie = ancienEtat.bonus_vie ?? definition.bonus_vie;
    nouvelEtat.intox = ancienEtat.intox ?? definition.intox;
    if (ancienEtat.survie) nouvelEtat.survie = ancienEtat.survie;
    nouvelEtat.statuts = synchroniserAgonie({ hp: nouvelEtat.hp, statuts: ancienEtat.statuts });
  }

  const nouvelleSession = {
    ...session,
    players: {
      ...session.players,
      // L'intoxication conservée est rebornée par la Constitution de la fiche.
      [joueur.id]: normaliserValeursPersonnage(nouvelEtat)
    },
    lastSaved: new Date().toISOString()
  };

  if (!ecrireSession(nouvelleSession)) {
    return false;
  }

  session = nouvelleSession;
  return true;
}

/**
 * Sauvegarde d'une modification de l'ÉTAT DE JEU d'un personnage (Interface
 * de Jeu, éditeur du MJ, repos). Ne touche jamais data.json.
 * (V2.3 : l'ancienne recopie manuelle partie -> fiche, sans appelant, a été
 * retirée avec sa route.)
 */
// ---------------------------------------------------------------------------
// V2.7 — Journal de partie (MJ seulement) : changements de PV et de mana,
// morts, statuts, combats. Du plus ancien au plus récent, 300 au plus.
// Une ligne de PV ou de mana peut être annulée (annulerEntreeJournal).
// ---------------------------------------------------------------------------
function normaliserJournal(journal) {
  return Array.isArray(journal)
    ? journal.filter(e => e && typeof e === 'object' && typeof e.texte === 'string' && typeof e.id === 'string').slice(-300)
    : [];
}

function ajouterAuJournal(journal, entrees) {
  if (!entrees.length) return normaliserJournal(journal);
  const le = new Date().toISOString();
  return [...normaliserJournal(journal), ...entrees.map(e => ({ id: crypto.randomUUID(), le, ...e }))].slice(-300);
}

/** Lignes « PV / Mana : avant → après » entre deux états d'un personnage ou d'une créature. */
function entreesRessources(cible, avant, apres, source) {
  const entrees = [];
  for (const [ressource, libelle] of [['hp', 'PV'], ['mana', 'Mana']]) {
    const a = Number(avant?.[ressource]?.current) || 0;
    const b = Number(apres?.[ressource]?.current) || 0;
    // V2.8 : la vie bonus absorbe les dégâts, elle est donc suivie avec les PV.
    const [bonusA, bonusB] = ressource === 'hp' ? [avant, apres].map(x => Number(x?.bonus_vie) || 0) : [0, 0];
    if (a === b && bonusA === bonusB) continue;
    const ecart = b + bonusB - a - bonusA;
    const valeur = (pv, bonus) => (bonus ? `${pv} +${bonus}` : pv);
    entrees.push({
      type: 'ressource', ressource, cible, avant: a, apres: b, source,
      ...(bonusA !== bonusB ? { bonusAvant: bonusA } : {}),
      texte: `${cible.nom} : ${libelle} ${valeur(a, bonusA)} → ${valeur(b, bonusB)} (${ecart < 0 ? '−' : '+'}${Math.abs(ecart)})`
    });
  }
  return entrees;
}

function getJournal() {
  return normaliserJournal(session.journal);
}

/** Ajoute des événements au journal (combat commencé, terminé...). */
function noterJournal(entrees) {
  const liste = (Array.isArray(entrees) ? entrees : [entrees]).filter(Boolean);
  if (!liste.length) return true;
  const nouvelleSession = { ...session, journal: ajouterAuJournal(session.journal, liste), lastSaved: new Date().toISOString() };
  if (!ecrireSession(nouvelleSession)) return false;
  session = nouvelleSession;
  return true;
}

/**
 * Annule une ligne de PV ou de mana : la valeur d'avant revient (bornée au
 * maximum actuel) et la ligne est marquée annulée. L'annulation elle-même
 * apparaît dans le journal. Résultat : { success, cible } ou { success: false, message }.
 */
function annulerEntreeJournal(entreeId) {
  const entree = getJournal().find(e => e.id === entreeId);
  if (!entree) return { success: false, introuvable: true, message: 'Événement introuvable dans le journal.' };
  if (entree.type !== 'ressource') return { success: false, message: 'Seuls les changements de PV et de mana peuvent être annulés.' };
  if (entree.annulee) return { success: false, message: 'Ce changement a déjà été annulé.' };
  const { kind, id } = entree.cible || {};
  const bonus = entree.bonusAvant === undefined ? {} : { bonus_vie: entree.bonusAvant };
  let fait = false;
  if (kind === 'player' && session.players[id]) {
    fait = sauvegarderEtatSession(id, { [entree.ressource]: { current: entree.avant }, ...bonus }, 'annulation');
  } else if (kind === 'mob' && session.mobs?.[id]) {
    const mob = session.mobs[id];
    const ressource = { ...(mob[entree.ressource] || {}) };
    ressource.current = Math.max(0, Math.min(entree.avant, Number(ressource.max) || 0));
    const hp = entree.ressource === 'hp' ? ressource : mob.hp;
    fait = sauvegarderMobSession({ ...mob, ...bonus, [entree.ressource]: ressource, statut: (Number(hp?.current) || 0) <= 0 ? 'mort' : 'vivant' }, 'annulation');
  } else {
    return { success: false, message: 'Ce personnage ou cette créature n\'est plus dans la partie.' };
  }
  if (!fait) return { success: false, message: 'Impossible d\'annuler ce changement.' };
  if (!marquerAnnulee(entreeId)) return { success: false, message: 'Changement annulé, mais le journal n\'a pas pu être mis à jour.' };
  return { success: true, cible: entree.cible };
}

function marquerAnnulee(entreeId) {
  const journal = getJournal().map(e => (e.id === entreeId ? { ...e, annulee: true } : e));
  const nouvelleSession = { ...session, journal, lastSaved: new Date().toISOString() };
  if (!ecrireSession(nouvelleSession)) return false;
  session = nouvelleSession;
  return true;
}

/** `source` (V2.7, journal) : 'mj', 'joueur', 'repos' ou 'annulation'. */
function sauvegarderEtatSession(id, nouvellesDonnees, source = 'mj') {
  if (!id) {
    return false;
  }

  const joueurSession = session.players[id];

  if (!joueurSession) {
    return false;
  }

  nouvellesDonnees = appliquerVariations(joueurSession, nouvellesDonnees);

  // V2.8 : maximums baissés tant que le groupe est en « Pression » (stress.js).
  const hp = stressModele.plafonner('hp',
    bornerRessource({ ...(joueurSession.hp || {}), ...(nouvellesDonnees.hp || {}) }), session.stress);
  // V2.8 : un personnage qui sort de l'agonie repart avec des jets de survie vides.
  const releve = (Number(joueurSession.hp?.current) || 0) <= 0 && (Number(hp.current) || 0) > 0;

  const nouvelEtat = normaliserValeursPersonnage({
    ...joueurSession,
    ...nouvellesDonnees,
    id,
    hp,
    mana: stressModele.plafonner('mana', bornerRessource({
      ...(joueurSession.mana || {}),
      ...(nouvellesDonnees.mana || {})
    }), session.stress),
    ...(nouvellesDonnees.survie !== undefined
      ? { survie: normaliserSurvie(nouvellesDonnees.survie) }
      : releve ? { survie: normaliserSurvie(null) } : {}),
    statuts: synchroniserAgonie({
      ...joueurSession,
      ...nouvellesDonnees,
      hp
    }),
    armure: {
      ...(joueurSession.armure || {}),
      ...(nouvellesDonnees.armure || {}),
      durabilite: bornerRessource({
        ...((joueurSession.armure && joueurSession.armure.durabilite) || {}),
        ...((nouvellesDonnees.armure && nouvellesDonnees.armure.durabilite) || {})
      }),
      protection: bornerRessource({
        ...((joueurSession.armure && joueurSession.armure.protection) || {}),
        ...((nouvellesDonnees.armure && nouvellesDonnees.armure.protection) || {})
      })
    },
    lastSaved: new Date().toISOString()
  });

  const nouvelleSession = {
    ...session,
    players: {
      ...session.players,
      [id]: nouvelEtat
    },
    journal: ajouterAuJournal(session.journal,
      entreesRessources({ kind: 'player', id, nom: nouvelEtat.nom || joueurSession.nom || 'Personnage' }, joueurSession, nouvelEtat, source)),
    lastSaved: new Date().toISOString()
  };

  if (!ecrireSession(nouvelleSession)) {
    return false;
  }

  session = nouvelleSession;
  return true;
}





// ---------------------------------------------------------------------------
// V1.13.8 — Statuts sur les créatures.
//
// Même catalogue que les personnages (STATUTS_JOUEUR) : Poison, Brûlure,
// Paralysie s'appliquent aussi bien à un gobelin qu'à un joueur, et il serait
// absurde d'en maintenir deux listes.
//
// Une nuance toutefois : synchroniserAgonie() est propre aux personnages —
// l'agonie y traduit automatiquement 0 PV. Pour une créature, c'est le champ
// `statut` (vivant / mort), déjà calculé par mob.js, qui joue ce rôle.
// L'agonie n'est donc pas proposée aux créatures.
// ---------------------------------------------------------------------------

/** `tours` (V2.7) : durée en rounds, de 1 à 99 ; absente ou vide : sans fin. */
function ajouterStatutMob(id, statutId, tours){
  const mob=session.mobs?.[id], statut=STATUTS_JOUEUR[statutId];
  if(!mob||!statut)return {success:false,message:'Créature ou statut introuvable.'};
  if(statutId==='agonie')return {success:false,message:'L’agonie ne s’applique qu’aux personnages.'};
  const sansFin=tours===undefined||tours===null||tours==='';
  if(!sansFin&&!(Number.isInteger(tours)&&tours>=1&&tours<=99))return {success:false,message:'Durée : un nombre de rounds entre 1 et 99.'};

  const statuts=normaliserStatutsJoueur(mob.statuts);
  if(statuts.some(s=>s.id===statutId))return {success:false,message:'Ce statut est déjà appliqué.'};
  statuts.push({id:statut.id,nom:statut.nom,appliedAt:new Date().toISOString(),...(sansFin?{}:{tours})});

  const journal=ajouterAuJournal(session.journal,[{type:'statut',texte:`${mob.nom} : ${statut.nom}${sansFin?'':` (${tours} round${tours>1?'s':''})`}`}]);
  const ns={...session,mobs:{...session.mobs,[id]:{...mob,statuts,updatedAt:new Date().toISOString()}},journal,lastSaved:new Date().toISOString()};
  if(!ecrireSession(ns))return {success:false,message:'Impossible de sauvegarder le statut.'};
  session=ns;return {success:true,mob:session.mobs[id]};
}

/**
 * V2.7 — Nouveau round : la durée des statuts des créatures baisse d'un ;
 * ceux qui arrivent à 0 sont retirés. Une seule écriture.
 * Résultat : { success, expires: [{ mobId, nom, statut }] }.
 */
function decompterStatutsMobs(){
  const expires=[];
  let modifie=false;
  const mobs={...session.mobs};
  for(const [id,mob] of Object.entries(mobs)){
    const avant=normaliserStatutsJoueur(mob.statuts);
    if(!avant.some(s=>s.tours))continue;
    const apres=[];
    for(const s of avant){
      if(!s.tours){apres.push(s);continue;}
      if(s.tours>1)apres.push({...s,tours:s.tours-1});
      else expires.push({mobId:id,nom:mob.nom,statut:s.nom});
    }
    mobs[id]={...mob,statuts:apres,updatedAt:new Date().toISOString()};
    modifie=true;
  }
  if(!modifie)return {success:true,expires};
  const journal=ajouterAuJournal(session.journal,expires.map(e=>({type:'statut',texte:`${e.nom} : ${e.statut} terminé`})));
  const ns={...session,mobs,journal,lastSaved:new Date().toISOString()};
  if(!ecrireSession(ns))return {success:false,expires:[]};
  session=ns;
  return {success:true,expires};
}

function retirerStatutMob(id, statutId){
  const mob=session.mobs?.[id];
  if(!mob)return {success:false,message:'Créature introuvable.'};

  const anciens=normaliserStatutsJoueur(mob.statuts);
  if(!anciens.some(s=>s.id===statutId))return {success:false,message:'Ce statut n’est pas appliqué.'};
  const statuts=anciens.filter(s=>s.id!==statutId);
  const retire=anciens.find(s=>s.id===statutId);

  const journal=ajouterAuJournal(session.journal,[{type:'statut',texte:`${mob.nom} : ${retire.nom} retiré`}]);
  const ns={...session,mobs:{...session.mobs,[id]:{...mob,statuts,updatedAt:new Date().toISOString()}},journal,lastSaved:new Date().toISOString()};
  if(!ecrireSession(ns))return {success:false,message:'Impossible de retirer le statut.'};
  session=ns;return {success:true,mob:session.mobs[id]};
}


function getPlayerPersonalNotes(id) {
  const joueur=session.players[id];
  return joueur ? normaliserNotesPersonnelles(joueur.personalNotes) : null;
}

function setPlayerPersonalNotes(id, content) {
  const joueur=session.players[id];
  if(!joueur) return {success:false,message:'Joueur introuvable.'};
  if(typeof content!=='string') return {success:false,message:'Contenu invalide.'};
  if(content.length>20000) return {success:false,message:'Les notes personnelles sont limitées à 20000 caractères.'};

  const now=new Date().toISOString();
  const updatedPlayer={...joueur,personalNotes:content,lastSaved:now};
  const nouvelleSession={...session,players:{...session.players,[id]:updatedPlayer},lastSaved:now};
  if(!ecrireSession(nouvelleSession)) return {success:false,message:'Impossible de sauvegarder les notes personnelles.'};
  session=nouvelleSession;
  return {success:true,content};
}

function getPublicNotes() {
  return normaliserNotesPubliques(session.publicNotes);
}

function savePublicNote(note) {
  const title=typeof note?.title==='string'?note.title.trim():'';
  const content=typeof note?.content==='string'?note.content.trim():'';
  if(!title && !content) return {success:false,message:'La note publique est vide.'};
  if(title.length>200) return {success:false,message:'Le titre est trop long.'};
  if(content.length>20000) return {success:false,message:'La note publique est trop longue.'};

  const now=new Date().toISOString();
  const newNote={id:note?.id||crypto.randomUUID(),title,content,createdAt:note?.createdAt||now,updatedAt:now};
  let notes=normaliserNotesPubliques(session.publicNotes);
  if(note?.id){
    if(!notes.some(n=>n.id===note.id)) return {success:false,message:'Note publique introuvable.'};
    notes=notes.map(n=>n.id===note.id?newNote:n);
  } else {
    notes=[...notes,newNote];
  }

  const nouvelleSession={...session,publicNotes:notes,lastSaved:now};
  if(!ecrireSession(nouvelleSession)) return {success:false,message:'Impossible de sauvegarder la note publique.'};
  session=nouvelleSession;
  return {success:true,note:newNote,notes};
}

function deletePublicNote(id) {
  const notes=normaliserNotesPubliques(session.publicNotes);
  if(!notes.some(n=>n.id===id)) return {success:false,message:'Note publique introuvable.'};
  const nouvelleSession={...session,publicNotes:notes.filter(n=>n.id!==id),lastSaved:new Date().toISOString()};
  if(!ecrireSession(nouvelleSession)) return {success:false,message:'Impossible de supprimer la note publique.'};
  session=nouvelleSession;
  return {success:true,notes:nouvelleSession.publicNotes};
}

// ------------------------------------------------------------------
// V1.13 — Carte active de la partie.
//
// La bibliothèque de cartes vit dans maps.json (module map.js).
// La session ne conserve que le pointeur vers la carte utilisée : c'est
// une donnée de partie, exportée/importée avec elle.
// ------------------------------------------------------------------
function getActiveMapId() {
  return session.activeMapId || null;
}

function setActiveMapId(mapId) {
  const valeur = typeof mapId === 'string' && mapId ? mapId : null;
  if (session.activeMapId === valeur) {
    return { success: true, activeMapId: valeur, modifie: false };
  }

  const nouvelleSession = {
    ...session,
    activeMapId: valeur,
    // V2.4 : un cadrage tracé sur l'ancienne carte n'a pas de sens sur la
    // nouvelle : l'Écran repart sur la carte entière.
    ecranCadrage: null,
    lastSaved: new Date().toISOString()
  };

  if (!ecrireSession(nouvelleSession)) {
    return { success: false, message: "Impossible de sauvegarder la carte active." };
  }

  session = nouvelleSession;
  return { success: true, activeMapId: valeur, modifie: true };
}

function getEcranVue() {
  return normaliserVueEcran(session.ecranVue);
}

/** Écran partagé : masquer les créatures mortes (vrai par défaut). */
function getEcranMasquerMorts() {
  return session.ecranMasquerMorts !== false;
}

/** Réglages de l'Écran choisis par le MJ (hors vue carte / tableau). */
function getEcranReglages() {
  return {
    masquerMorts: getEcranMasquerMorts(),
    groupe: session.ecranGroupe !== false,
    cadrage: normaliserCadrage(session.ecranCadrage),
    suivreActif: session.ecranSuivreActif === true,
    rideau: session.ecranRideau === true,
    rideauMessage: normaliserMessageRideau(session.ecranRideauMessage),
    theme: normaliserThemeEcran(session.ecranTheme)
  };
}

/** V2.7 — Thèmes de l'interface (website/themes.css). */
function normaliserThemeEcran(theme) {
  return ['parchemin', 'nuit', 'divin', 'steampunk'].includes(theme) ? theme : 'parchemin';
}

/**
 * V2.6 — Message du rideau : une ligne de texte, 120 caractères au plus.
 * (Limite écrite ici : la fonction sert dès la lecture de la session, au
 * chargement du module.)
 */
function normaliserMessageRideau(message) {
  return typeof message === 'string' ? message.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
}

/**
 * Modifie un ou plusieurs réglages de l'Écran, en une seule écriture.
 * `partiel` : { masquerMorts?, groupe?, suivreActif?, rideau? (booléens),
 * cadrage? (rectangle ou null), rideauMessage? (texte, '' = par défaut) }.
 */
function setEcranReglages(partiel = {}) {
  const BOOLEENS = { masquerMorts: 'ecranMasquerMorts', groupe: 'ecranGroupe', suivreActif: 'ecranSuivreActif', rideau: 'ecranRideau' };
  const changements = {};
  for (const [cle, champ] of Object.entries(BOOLEENS)) {
    if (partiel[cle] === undefined) continue;
    if (typeof partiel[cle] !== 'boolean') return { success: false, message: `Réglage « ${cle} » invalide.` };
    changements[champ] = partiel[cle];
  }
  if (partiel.rideauMessage !== undefined) {
    if (typeof partiel.rideauMessage !== 'string') return { success: false, message: 'Message du rideau : texte attendu.' };
    changements.ecranRideauMessage = normaliserMessageRideau(partiel.rideauMessage);
  }
  if (partiel.theme !== undefined) {
    if (normaliserThemeEcran(partiel.theme) !== partiel.theme) return { success: false, message: 'Thème inconnu.' };
    changements.ecranTheme = partiel.theme;
  }
  if (partiel.cadrage !== undefined) {
    const cadrage = normaliserCadrage(partiel.cadrage);
    if (partiel.cadrage !== null && !cadrage) return { success: false, message: 'Cadrage invalide.' };
    changements.ecranCadrage = cadrage;
  }

  const avant = getEcranReglages();
  const modifie = Object.entries(changements)
    .some(([champ, valeur]) => JSON.stringify(session[champ] ?? null) !== JSON.stringify(valeur));
  if (!modifie) return { success: true, reglages: avant, modifie: false, masquerMortsModifie: false };

  const nouvelleSession = { ...session, ...changements, lastSaved: new Date().toISOString() };
  if (!ecrireSession(nouvelleSession)) {
    return { success: false, message: "Impossible de sauvegarder les réglages de l'écran." };
  }
  session = nouvelleSession;
  const reglages = getEcranReglages();
  return { success: true, reglages, modifie: true, masquerMortsModifie: reglages.masquerMorts !== avant.masquerMorts };
}

function setEcranVue(vue) {
  if (!VUES_ECRAN.includes(vue)) {
    return { success: false, message: "Vue d'écran inconnue." };
  }
  if (session.ecranVue === vue) return { success: true, vue, modifie: false };

  const nouvelleSession = { ...session, ecranVue: vue, lastSaved: new Date().toISOString() };
  if (!ecrireSession(nouvelleSession)) {
    return { success: false, message: "Impossible de sauvegarder la vue de l'écran." };
  }
  session = nouvelleSession;
  return { success: true, vue, modifie: true };
}

function getInitiative() {
  return initiativeModele.normaliserEtat(session.initiative);
}

function setInitiative(etat) {
  const initiative = initiativeModele.normaliserEtat(etat);
  const nouvelleSession = { ...session, initiative, lastSaved: new Date().toISOString() };
  if (!ecrireSession(nouvelleSession)) {
    return { success: false, message: "Impossible de sauvegarder l'initiative." };
  }
  session = nouvelleSession;
  return { success: true, initiative };
}

function getSessionMobs() {
  return session.mobs || {};
}

function getSessionMobById(id) {
  return session.mobs?.[id] || null;
}

/** `source` (V2.7, journal) : 'mj' ou 'annulation'. Une créature nouvelle n'est pas journalisée. */
function sauvegarderMobSession(mob, source = 'mj') {
  if (!mob || !mob.id || !mob.nom) return false;

  const avant = session.mobs?.[mob.id];
  const entrees = avant ? entreesRessources({ kind: 'mob', id: mob.id, nom: mob.nom }, avant, mob, source) : [];
  if (avant && avant.statut !== 'mort' && mob.statut === 'mort') entrees.push({ type: 'mort', texte: `${mob.nom} meurt` });

  const nouvelleSession = {
    ...session,
    mobs: {
      ...(session.mobs || {}),
      [mob.id]: {
        ...mob,
        id: mob.id,
        updatedAt: new Date().toISOString()
      }
    },
    journal: ajouterAuJournal(session.journal, entrees),
    lastSaved: new Date().toISOString()
  };

  if (!ecrireSession(nouvelleSession)) return false;
  session = nouvelleSession;
  return true;
}

/**
 * Retire un combattant de l'ordre d'initiative, s'il y figure, sans perdre
 * le fil du tour (voir initiative.retirer). Renvoie l'état, modifié ou non.
 */
function initiativeSans(kind, entityId) {
  const etat = initiativeModele.normaliserEtat(session.initiative);
  const resultat = initiativeModele.retirer(etat, `${kind}:${entityId}`);
  return resultat.success ? resultat.etat : etat;
}

/**
 * V2.4 — Plusieurs créatures retirées de la partie en une seule écriture
 * (suppression d'une rencontre déployée). Résultat : { success, nombre }.
 */
function supprimerMobsSession(ids) {
  const presents = [...new Set(Array.isArray(ids) ? ids : [])].filter(id => session.mobs?.[id]);
  if (!presents.length) return { success: true, nombre: 0 };

  const mobs = { ...session.mobs };
  let initiative = initiativeModele.normaliserEtat(session.initiative);
  presents.forEach(id => {
    delete mobs[id];
    // Une créature retirée de la partie quitte aussi l'ordre d'initiative.
    const resultat = initiativeModele.retirer(initiative, `mob:${id}`);
    if (resultat.success) initiative = resultat.etat;
  });

  const nouvelleSession = { ...session, mobs, initiative, lastSaved: new Date().toISOString() };
  if (!ecrireSession(nouvelleSession)) return { success: false, nombre: 0 };
  session = nouvelleSession;
  return { success: true, nombre: presents.length };
}

function supprimerMobSession(id) {
  const resultat = supprimerMobsSession([id]);
  return resultat.success && resultat.nombre === 1;
}

/**
 * Personnage supprimé (fiche) : son état de partie et sa place dans l'ordre
 * d'initiative disparaissent avec lui. Sans cela, un export de la partie
 * contiendrait un personnage inconnu et serait refusé à l'import.
 * Rien à retirer : succès.
 */
function supprimerJoueurSession(id) {
  const players = { ...session.players };
  const avaitEtat = Boolean(players[id]);
  delete players[id];
  const jetons = { ...session.jetons };
  delete jetons[id];
  const absents = getAbsents().filter(autre => autre !== id);
  const initiative = initiativeSans('player', id);
  if (!avaitEtat && JSON.stringify(initiative) === JSON.stringify(initiativeModele.normaliserEtat(session.initiative))) {
    return true;
  }

  const nouvelleSession = { ...session, players, jetons, absents, initiative, lastSaved: new Date().toISOString() };
  if (!ecrireSession(nouvelleSession)) return false;
  session = nouvelleSession;
  return true;
}

lireSession();

function getReglesRepos() {
  return reposModele.normaliserRegles(session.repos);
}

function setReglesRepos(regles) {
  const repos = reposModele.normaliserRegles({ ...getReglesRepos(), ...(regles || {}) });
  const nouvelleSession = { ...session, repos, lastSaved: new Date().toISOString() };
  if (!ecrireSession(nouvelleSession)) {
    return { success: false, message: 'Impossible de sauvegarder les règles de repos.' };
  }
  session = nouvelleSession;
  return { success: true, repos };
}

/**
 * Applique un repos aux personnages demandés (tous si `ids` est absent).
 * Renvoie la liste des personnages modifiés avec leurs valeurs avant / après.
 */
function appliquerRepos(type, ids) {
  if (!reposModele.TYPES.includes(type)) return { success: false, message: 'Type de repos inconnu.' };
  const regle = getReglesRepos()[type];
  const cibles = Array.isArray(ids) ? ids : Object.keys(session.players);
  const resultats = [];
  const vieBonus = type === 'long' ? campementModele.vieBonusAuReveil(session.campement, classesDuGroupe()) : 0;

  for (const id of cibles) {
    const joueur = session.players[id];
    if (!joueur) continue;
    const { avant, apres, modifications } = reposModele.calculerRepos(avecMaximumsEnJeu(joueur), regle);
    // V2.8 — Repos long : l'intoxication retombe à 0 et le campement donne sa
    // vie bonus (elle ne s'ajoute pas à celle de la veille).
    const reveil = {};
    if (type === 'long') {
      avant.intox = Number(joueur.intox) || 0;
      avant.bonus_vie = Number(joueur.bonus_vie) || 0;
      apres.intox = 0;
      apres.bonus_vie = Math.max(avant.bonus_vie, vieBonus);
      if (avant.intox) reveil.intox = 0;
      if (apres.bonus_vie !== avant.bonus_vie) reveil.bonus_vie = apres.bonus_vie;
    }
    if (!modifications && !Object.keys(reveil).length) continue;
    if (!sauvegarderEtatSession(id, { ...modifications, ...reveil }, 'repos')) {
      return { success: false, message: `Repos interrompu : ${joueur.nom || id} n'a pas pu être enregistré.`, resultats };
    }
    resultats.push({ id, nom: joueur.nom || '', avant, apres });
  }
  // Le campement compte les repos courts pris depuis le dernier repos long.
  const pris = type === 'long' ? 0 : Math.min(campementModele.REPOS_COURTS_MAX, getCampement().reposCourts + 1);
  if (cibles.length) setCampement({ reposCourts: pris });
  return { success: true, type, resultats };
}

// ---------------------------------------------------------------------------
// V2.8 — Campement, télé et personnages présents.
// ---------------------------------------------------------------------------
function enregistrerChamps(champs, message) {
  const nouvelleSession = { ...session, ...champs, lastSaved: new Date().toISOString() };
  if (!ecrireSession(nouvelleSession)) return { success: false, message };
  session = nouvelleSession;
  return { success: true };
}

/** Classes des personnages présents (améliorations de classe du campement). */
function classesDuGroupe() {
  return Object.values(session.players).filter(j => !session.absents.includes(j.id)).map(j => j.classe).filter(Boolean);
}

const getCampement = () => campementModele.normaliser(session.campement);
const decrireCampement = () => campementModele.decrire(session.campement, classesDuGroupe());
function setCampement(partiel = {}) {
  const avant = getCampement(), postes = { ...avant.postes, ...partiel.postes };
  return enregistrerChamps({ campement: campementModele.normaliser({ ...avant, ...partiel, postes }) }, 'Impossible d\'enregistrer le campement.');
}

const getBase = () => baseModele.normaliser(session.base);
const decrireBase = () => baseModele.decrire(session.base);
function setBase({ pieces } = {}) {
  return enregistrerChamps({ base: baseModele.normaliser({ pieces: { ...getBase().pieces, ...pieces } }) }, 'Impossible d\'enregistrer la base principale.');
}

const getTele = () => normaliserTele(session.tele);
function setTele(partiel = {}) {
  const tele = normaliserTele({ ...getTele(), ...partiel });
  if (partiel.vue !== undefined && tele.vue !== partiel.vue) return { success: false, invalide: true, message: 'Vue de la télé inconnue.' };
  if (partiel.zone !== undefined && tele.zone !== partiel.zone) return { success: false, invalide: true, message: 'Zone inconnue.' };
  if (partiel.theme !== undefined && tele.theme !== partiel.theme) return { success: false, invalide: true, message: 'Thème inconnu.' };
  return enregistrerChamps({ tele }, 'Impossible d\'enregistrer l\'affichage de la télé.');
}

const getAbsents = () => normaliserAbsents(session.absents);
function setPresence(id, present) {
  const absents = getAbsents().filter(autre => autre !== id);
  return enregistrerChamps({ absents: present ? absents : [...absents, id] }, 'Impossible d\'enregistrer la présence.');
}

/**
 * Fin du combat : les créatures mortes quittent la partie, les autres passent
 * en réserve, et l'ordre du tour (s'il servait) est effacé.
 */
function terminerCombat() {
  const mobs = {};
  let mortes = 0;
  Object.entries(session.mobs || {}).forEach(([id, mob]) => {
    if (mob.statut === 'mort' && !mob.pnj) mortes += 1;   // un PNJ à terre reste dans le groupe
    else mobs[id] = { ...mob, cache: true };
  });
  const journal = ajouterAuJournal(session.journal, [{ type: 'combat', texte: 'Combat terminé' }]);
  const resultat = enregistrerChamps({ mobs, initiative: initiativeModele.normaliserEtat(null), journal }, 'Impossible de terminer le combat.');
  return { ...resultat, mortes, reserve: Object.keys(mobs).length };
}

// ---------------------------------------------------------------------------
// V2.8 — Stress du groupe (0 à 5), réglé par le MJ.
// ---------------------------------------------------------------------------
function getStress() {
  return stressModele.decrire(session.stress);
}

/** Copie d'un personnage dont les maximums de PV et de mana tiennent compte du stress. */
function avecMaximumsEnJeu(joueur) {
  const copie = { ...joueur };
  ['hp', 'mana'].forEach(cle => {
    if (joueur?.[cle]) copie[cle] = { ...joueur[cle], max: stressModele.maximumEnJeu(cle, joueur[cle].max, session.stress) };
  });
  return copie;
}

/**
 * Change le niveau de stress. En « Pression » et au-delà, les PV et la mana
 * qui dépassent le maximum abaissé sont ramenés à ce maximum ; tout est noté
 * au journal, en une seule écriture.
 * Résultat : { success, stress, modifies: [ids des personnages touchés] }.
 */
function setStress(niveau) {
  if (!Number.isInteger(niveau) || niveau < 0 || niveau >= stressModele.NIVEAUX.length) {
    return { success: false, message: 'Stress : un niveau entre 0 et 5.' };
  }
  const avant = getStress();
  if (avant.niveau === niveau) return { success: true, stress: avant, modifies: [] };

  const apres = stressModele.decrire(niveau);
  const entrees = [{ type: 'stress', texte: `Stress du groupe : ${avant.niveau} – ${avant.nom} → ${apres.niveau} – ${apres.nom}` }];
  const players = { ...session.players };
  const modifies = [];
  for (const [id, joueur] of Object.entries(players)) {
    const hp = stressModele.plafonner('hp', joueur.hp, niveau);
    const mana = stressModele.plafonner('mana', joueur.mana, niveau);
    if (hp?.current === joueur.hp?.current && mana?.current === joueur.mana?.current) continue;
    players[id] = { ...joueur, hp, mana, lastSaved: new Date().toISOString() };
    entrees.push(...entreesRessources({ kind: 'player', id, nom: joueur.nom || 'Personnage' }, joueur, players[id], 'stress'));
    modifies.push(id);
  }

  const nouvelleSession = {
    ...session, players, stress: niveau,
    journal: ajouterAuJournal(session.journal, entrees), lastSaved: new Date().toISOString()
  };
  if (!ecrireSession(nouvelleSession)) return { success: false, message: 'Impossible de sauvegarder le stress.' };
  session = nouvelleSession;
  return { success: true, stress: getStress(), modifies };
}

// ---------------------------------------------------------------------------
// V2.8 — Jets de dés de la table et jetons d'avantage / de désavantage.
// ---------------------------------------------------------------------------
function getJets() {
  return desModele.normaliserJets(session.jets);
}

function getJetons() {
  return desModele.normaliserJetons(session.jetons);
}

function getJeton(playerId) {
  return desModele.normaliserJeton(session.jetons?.[playerId]);
}

/** Ajoute un jet ; `jeton` : nouveaux jetons du joueur qui a lancé, s'ils changent. */
function enregistrerJet(jet, jeton) {
  const entree = { id: crypto.randomUUID(), le: new Date().toISOString(), ...jet };
  const nouvelleSession = {
    ...session,
    jets: desModele.normaliserJets([...getJets(), entree]),
    ...(jeton ? { jetons: { ...getJetons(), [jet.auteur.id]: desModele.normaliserJeton(jeton) } } : {}),
    lastSaved: new Date().toISOString()
  };
  if (!ecrireSession(nouvelleSession)) return null;
  session = nouvelleSession;
  return entree;
}

/** Le MJ donne, retire ou impose un jeton (champs absents : inchangés). */
function setJeton(playerId, partiel = {}) {
  if (!session.players[playerId]) return { success: false, introuvable: true, message: 'Personnage introuvable.' };
  const jeton = desModele.normaliserJeton({ ...getJeton(playerId), ...partiel });
  const nouvelleSession = { ...session, jetons: { ...getJetons(), [playerId]: jeton }, lastSaved: new Date().toISOString() };
  if (!ecrireSession(nouvelleSession)) return { success: false, message: 'Impossible de sauvegarder les jetons.' };
  session = nouvelleSession;
  return { success: true, jeton };
}

/** Note sur un jet de dégâts la cible à laquelle le MJ l'a appliqué. */
function noterApplicationJet(jetId, application) {
  const jets = getJets().map(j => (j.id === jetId ? { ...j, applications: [...(j.applications || []), application] } : j));
  const nouvelleSession = { ...session, jets, lastSaved: new Date().toISOString() };
  if (!ecrireSession(nouvelleSession)) return false;
  session = nouvelleSession;
  return true;
}

function viderJets() {
  const nouvelleSession = { ...session, jets: [], lastSaved: new Date().toISOString() };
  if (!ecrireSession(nouvelleSession)) return false;
  session = nouvelleSession;
  return true;
}

module.exports = {
  getCampement,
  decrireCampement,
  setCampement,
  getBase,
  decrireBase,
  setBase,
  getTele,
  setTele,
  getAbsents,
  setPresence,
  terminerCombat,
  avecMaximumsEnJeu,
  getStress,
  setStress,
  getJets,
  getJetons,
  getJeton,
  setJeton,
  enregistrerJet,
  noterApplicationJet,
  viderJets,
  getSession,
  getSessionPlayerById,
  ensureSessionPlayer,
  synchroniserSessionDepuisPersonnage,
  sauvegarderEtatSession,
  importerSession,
  validerSessionImport,
  STATUTS_JOUEUR,
  getStatutsJoueurDisponibles,
  normaliserStatutsJoueur,
  ajouterStatutMob,
  retirerStatutMob,
  decompterStatutsMobs,
  getJournal,
  noterJournal,
  annulerEntreeJournal,
  getPlayerPersonalNotes,
  setPlayerPersonalNotes,
  getPublicNotes,
  savePublicNote,
  deletePublicNote,
  getSceneState,
  ensureSceneState,
  moveSceneToken,
  resetScenePositions,
  setMobSceneVisibility,
  setSceneTokenVisibility,
  setSceneTokensVisibility,
  getActiveMapId,
  setActiveMapId,
  getEcranVue,
  getEcranMasquerMorts,
  getEcranReglages,
  setEcranReglages,
  normaliserCadrage,
  setEcranVue,
  getInitiative,
  setInitiative,
  getReglesRepos,
  setReglesRepos,
  appliquerRepos,
  getSessionMobs,
  getSessionMobById,
  sauvegarderMobSession,
  supprimerMobSession,
  supprimerMobsSession,
  supprimerJoueurSession
};
