// mj-table.js
// ---------------------------------------------------------------------------
// V2.8 — Page du MJ : onglets, ce que montre la télé, le combat sur un seul
// écran, le campement et la base. Les listes détaillées, le journal, l'ordre du tour et
// les notes restent dans mj.html.
//
// Le combat se joue sans ordre du tour : la liste (joueurs, adversaires), les
// PV, le stress et les armures ne le consultent jamais. Il ne fait que
// changer l'ordre d'affichage quand le MJ l'a choisi.
// ---------------------------------------------------------------------------
const $ = id => document.getElementById(id);
const e = ArcaneOutils.echapper;
const A = ArcaneArmures;
const socket = window.ArcaneMjSocket;
const nombre = v => Math.max(0, Math.round(Number(v) || 0));

async function appel(methode, route, corps) {
  let reponse;
  try {
    reponse = await fetch(route, { method: methode, headers: { 'Content-Type': 'application/json' }, ...(methode === 'GET' ? {} : { body: JSON.stringify(corps || {}) }) });
  } catch (_) { throw new Error('Le serveur ne répond pas.'); }
  const donnees = await reponse.json().catch(() => ({}));
  if (!reponse.ok) throw new Error(donnees.message || `Erreur HTTP ${reponse.status}`);
  return donnees;
}
/** Exécute une action du MJ ; une erreur s'affiche sous les onglets. */
async function essayer(action) {
  $('table-statut').textContent = '';
  try { await action(); } catch (erreur) { $('table-statut').textContent = erreur.message; }
}

// ---------------------------------------------------------------------------
// Onglets : une page à la fois, mémorisée dans l'adresse (#...).
// ---------------------------------------------------------------------------
const liens = [...document.querySelectorAll('.mj-sommaire a')];
function ouvrirPage(id) {
  const visee = liens.some(a => a.hash === `#${id}`) ? id : 'combat-management';
  document.querySelectorAll('.mj-page > section.card').forEach(section => { section.hidden = section.id !== visee; });
  liens.forEach(a => { if (a.hash === `#${visee}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  plus(false);
}
// Téléphone : Journal, Notes et Partie derrière « Plus », qui porte la couleur de la page ouverte.
function plus(ouvert) {
  $('mj-plus').setAttribute('aria-expanded', String(ouvert));
  $('mj-plus').classList.toggle('actif', !ouvert && !!document.querySelector('.mj-sommaire .second[aria-current]'));
}
$('mj-plus').addEventListener('click', () => plus($('mj-plus').getAttribute('aria-expanded') !== 'true'));
document.addEventListener('click', event => { if (!event.target.closest('.mj-sommaire')) plus(false); });
document.addEventListener('keydown', event => { if (event.key === 'Escape') plus(false); });
liens.forEach(lien => lien.addEventListener('click', event => {
  event.preventDefault();
  history.replaceState(null, '', lien.hash);
  ouvrirPage(lien.hash.slice(1));
  window.scrollTo(0, 0);
}));
window.addEventListener('hashchange', () => ouvrirPage(location.hash.slice(1)));
ouvrirPage(location.hash.slice(1));

// ---------------------------------------------------------------------------
// Télé : vue choisie ici, suivie aussitôt par la télé.
// ---------------------------------------------------------------------------
let teleZone = null;                     // « campement:feu », « base:cuisine » : zone montrée de près
function dessinerTele({ vue, message, zone }) {
  teleZone = zone && ['campement', 'base'].includes(vue) ? `${vue}:${zone}` : null;
  document.querySelectorAll('[data-montrer]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.montrer === teleZone)));
  $('tele-vues').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.vue === vue)));
  $('tele-message-ligne').hidden = vue !== 'rideau';
  if (document.activeElement !== $('tele-message')) $('tele-message').value = message || '';
}
const chargerTele = async () => dessinerTele(await appel('GET', '/api/tele'));
$('tele-vues').addEventListener('click', event => {
  const { vue } = event.target.dataset;
  if (vue) essayer(async () => dessinerTele(await appel('PUT', '/api/tele', { vue, zone: null })));
});
$('tele-message').addEventListener('change', event => essayer(() => appel('PUT', '/api/tele', { message: event.target.value })));

// ---------------------------------------------------------------------------
// Combat.
// ---------------------------------------------------------------------------
const CLE_ORDRE = 'arcanesync.mj.ordreDuTour';
let joueurs = [], creatures = [], presents = null, ordre = null, stress = null, maximumTele = 4;
let avecOrdre = false;
try { avecOrdre = localStorage.getItem(CLE_ORDRE) === '1'; } catch (_) { /* stockage indisponible */ }
let choisi = null;              // combattant dont les seuils sont dépliés
const P = ArcaneOutils.picto;
const C = ArcaneCompteur;

const cleDe = (kind, id) => `${kind}:${id}`;
const estMort = mob => nombre(mob.hp?.current) === 0;
const combattants = () => [
  ...joueurs.filter(j => !presents || presents.includes(j.id)).map(j => ({ kind: 'player', fiche: j })),
  ...creatures.map(m => ({ kind: 'mob', fiche: m }))
].map(c => ({ ...c, cle: cleDe(c.kind, c.fiche.id) }));

/** Combattant d'une clé « player:… » ou « mob:… », présent ou non. */
function trouver(cle) {
  const [, kind, id] = String(cle).match(/^(player|mob):(.*)$/) || [];
  const fiche = (kind === 'player' ? joueurs : creatures).find(f => f.id === id);
  return fiche ? { kind, fiche, cle } : null;
}

function ressource(c, cle) {
  const brut = nombre(c.fiche[cle]?.max);
  const max = c.kind === 'player' ? ArcaneOutils.maximumEnJeu(cle, brut, stress) : brut;
  return { max, actuel: Math.min(max, nombre(c.fiche[cle]?.current)), bonus: cle === 'hp' ? nombre(c.fiche.bonus_vie) : 0 };
}
const compteur = (c, cle) => C.html({ cle: c.cle, ressource: cle, nom: c.fiche.nom, ...ressource(c, cle) });

/** Armure : le poids, puis le nombre du palier en cours ; les deux autres paliers se choisissent. */
function armureReglable(c) {
  const etat = A.etat(c.fiche.armure);
  if (etat.categorie === 'aucune') return '';
  const nom = A.libelle(c.fiche.armure), qui = e(c.fiche.nom);
  const picto = P({ legere: 'armure-legere', moyenne: 'armure-moyenne', lourde: 'armure-lourde' }[etat.categorie] || 'armure');
  const debut = `<span class="compteur-nom" title="Armure">${picto}</span><b>${e(nom.charAt(0).toUpperCase() + nom.slice(1))}</b>`;
  if (!etat.usure || c.kind !== 'player') return `<div class="rang-armure">${debut}</div>`;
  return `<div class="rang-armure usure">${debut}
    <span class="paliers" role="group" aria-label="Palier de l'armure de ${qui}">${etat.paliers.map(p => `<button type="button" class="palier p${p.stade}" data-palier="${p.stade}"
      aria-pressed="${p.stade === etat.stade}" title="${p.nom} : ${p.effet.toLowerCase()}">${p.stade === etat.stade ? '' : p.reste}</button>${p.stade === etat.stade ? `<span class="palier-regle ton-${etat.ton}">
        <button type="button" data-armure-pas="-1" aria-label="Retirer 1 à l'armure de ${qui}">${P('retirer')}</button>
        <input type="text" inputmode="numeric" data-armure-reste value="${p.reste}" aria-label="Durabilité, ${p.nom.toLowerCase()}, armure de ${qui}"><span>/${p.taille}</span>
        <button type="button" data-armure-pas="1" aria-label="Rendre 1 à l'armure de ${qui}">${P('ajouter')}</button></span>` : ''}`).join('')}</span>
    <span class="rang-stade ton-${etat.ton}">${etat.nom}</span></div>`;
}

const GENRES = { joueur: ['personnage', 'Joueur'], pnj: ['pnj', 'PNJ'], adversaire: ['creature', 'Adversaire'] };
const genreDe = c => (c.kind === 'player' ? 'joueur' : c.fiche.pnj ? 'pnj' : 'adversaire');

function rang(c, { valeur = null, courant = false, groupe = false } = {}) {
  const f = c.fiche, mort = c.kind === 'mob' && estMort(f), genre = genreDe(c);
  const [picto, nomGenre] = GENRES[genre];
  const aTerre = c.kind === 'player' && ressource(c, 'hp').actuel === 0 && ressource(c, 'hp').max;
  const note = [courant ? 'C\'est son tour' : '', mort ? (f.pnj ? 'À terre' : 'Mort') : '', aTerre ? 'À terre' : ''].filter(Boolean).join(', ');
  const deplie = !groupe && c.cle === choisi;
  const actions = groupe ? `<button type="button" data-reserve="${f.cache ? 0 : 1}" aria-pressed="${!f.cache}" >Dans le combat</button>
      <button type="button" data-modifier>Modifier</button><button type="button" data-retirer>Retirer</button>`
    : c.kind === 'mob' && !mort ? `<button type="button" class="rang-reserve" data-reserve="1" title="Le retirer du combat sans le supprimer">Réserve</button>` : '';
  return `<li class="rang ${genre}${mort ? ' mort' : ''}${courant ? ' courant' : ''}" data-cle="${e(c.cle)}">
    <div class="rang-nom">${valeur === null ? '' : `<span class="rang-valeur">${valeur}</span>`}
      ${groupe ? `<b>${e(f.nom)}</b>` : `<button type="button" class="avec-picto" data-seuils aria-expanded="${deplie}" title="Voir ses caractéristiques">${mort ? P('mort') : valeur === null ? '' : P(picto)}<span class="hors-ecran">${nomGenre} : </span>${e(f.nom)}</button>`}
      ${note ? `<small>${note}</small>` : genre === 'pnj' && !groupe ? '<small>PNJ</small>' : ''}<span class="rang-actions">${actions}</span></div>
    ${compteur(c, 'hp')}${ressource(c, 'mana').max ? compteur(c, 'mana') : ''}${armureReglable(c)}
    ${deplie ? seuils(c) : ''}</li>`;
}

function dessinerCombat() {
  const tous = combattants();
  const enJeu = tous.filter(c => c.kind === 'player' || !c.fiche.cache);
  const reserve = tous.filter(c => c.kind === 'mob' && c.fiche.cache && !c.fiche.pnj && !estMort(c.fiche));
  const actif = ordre?.actif === true;

  $('combat-ordre').checked = avecOrdre || actif;
  $('initiative-management').hidden = !(avecOrdre || actif);
  $('initiative-management').querySelector('summary').textContent = actif ? 'Modifier l\'ordre du tour' : 'Préparer l\'ordre du tour';
  $('combat-titre').textContent = actif ? `Round ${ordre.round}` : 'Combat';
  ['combat-precedent', 'combat-suivant'].forEach(id => { $(id).hidden = !actif; });

  const zone = $('combat-listes');
  const reserveOuverte = zone.querySelector('.combat-reserve')?.open === true;
  const liste = (rangs, vide) => (rangs.length ? `<ul class="rangs">${rangs.join('')}</ul>` : vide ? `<p class="combat-vide">${vide}</p>` : '');
  const camp = (classe, picto, titre, membres, vide) => `<section class="camp ${classe}"><h3>${P(picto)}${titre}<span>${membres.length || ''}</span></h3>${liste(membres.map(c => rang(c)), vide)}</section>`;

  let html;
  if (actif) {
    const parCle = new Map(tous.map(c => [c.cle, c]));
    const rangs = ordre.entrees.map((entree, i) => {
      const c = parCle.get(cleDe(entree.kind, entree.entityId));
      parCle.delete(cleDe(entree.kind, entree.entityId));
      return c && !c.fiche.cache ? rang(c, { valeur: entree.valeur, courant: i === ordre.tour }) : '';
    }).filter(Boolean);
    const restants = enJeu.filter(c => parCle.has(c.cle));
    html = liste(rangs, 'Personne dans l\'ordre du tour.') + (restants.length ? `<h3 class="hors-ordre">Hors de l'ordre du tour</h3>${liste(restants.map(c => rang(c)))}` : '');
  } else {
    html = `<div class="camps">${camp('joueurs', 'groupe', 'Joueurs', enJeu.filter(c => genreDe(c) !== 'adversaire').sort((a, b) => (a.kind === 'mob') - (b.kind === 'mob')), 'Aucun personnage présent : cochez-les dans Groupe.')}
      ${camp('adversaires', 'creature', 'Adversaires', enJeu.filter(c => genreDe(c) === 'adversaire'), 'Aucun adversaire.')}</div>`;
  }

  html += reserve.length ? `<details class="combat-reserve" ${reserveOuverte ? 'open' : ''}><summary><span class="avec-picto">${P('reserve')}En réserve, hors du combat (${reserve.length})</span></summary>
    <ul>${reserve.map(c => `<li data-cle="${e(c.cle)}"><span>${e(c.fiche.nom)}</span><span class="doux">${ressource(c, 'hp').actuel}/${ressource(c, 'hp').max} PV</span>
      <button type="button" data-reserve="0">Faire entrer</button></li>`).join('')}</ul></details>` : '';
  C.redessiner(zone, () => { zone.innerHTML = html; });
}

const STATS = [['force', 'Force'], ['dexterite', 'Dextérité'], ['magie', 'Magie'], ['constitution', 'Constitution'],
  ['charisme', 'Charisme'], ['perception', 'Perception'], ['chance', 'Chance'], ['intelligence', 'Intelligence']];
/** Caractéristiques du combattant choisi, dépliées sous ses PV. */
function seuils(c) {
  const malus = c.kind === 'player' ? nombre(stress?.malus) : 0;
  const stats = STATS.filter(([cle]) => nombre(c.fiche.stats?.[cle]));
  const textes = liste => (Array.isArray(liste) ? liste : []).map(x => (typeof x === 'string' ? x : [x?.nom || x?.type, x?.degats].filter(Boolean).join(', '))).filter(Boolean);
  const armes = c.kind === 'mob' ? [...textes(c.fiche.armes), ...textes(c.fiche.spells)] : [];
  const lignes = stats.map(([cle, nom]) => [cle, nom, Math.max(0, nombre(c.fiche.stats[cle]) - malus)]);
  return `<div class="rang-seuils">${lignes.length ? `<dl class="seuils">${lignes.map(([cle, nom, v]) => `<div><dt class="avec-picto">${P(cle)}${nom}</dt><dd>${v}</dd></div>`).join('')}</dl>` : '<p class="combat-vide">Aucune caractéristique remplie.</p>'}
    ${malus ? '<p class="doux">Stress déjà retiré.</p>' : ''}${armes.length ? `<p>${armes.map(e).join('<br>')}</p>` : ''}
    ${c.kind === 'mob' ? '<button type="button" data-modifier>Modifier</button>' : ''}</div>`;
}

/** PV, mana ou vie bonus : affiché tout de suite, puis envoyé ; le serveur fait foi. */
function envoyer(cle, ressourceVisee, envoi) {
  const c = trouver(cle);
  if (!c) return;
  C.appliquer(c.fiche, ressourceVisee, envoi, ressource(c, ressourceVisee));
  dessinerCombat();
  const corps = C.corps(ressourceVisee, envoi);
  essayer(async () => {
    try {
      if (c.kind === 'player') await appel('POST', '/api/session/player', { id: c.fiche.id, nouvellesDonnees: corps });
      else await appel('PUT', `/api/mobs/${encodeURIComponent(c.fiche.id)}`, corps);
    } catch (erreur) { await charger(); throw erreur; }
  });
}
const lire = (cle, ressourceVisee) => { const c = trouver(cle); return c ? ressource(c, ressourceVisee) : { actuel: 0, max: 0, bonus: 0 }; };
['combat-listes', 'joueurs-list', 'active-mobs-list', 'pnj-liste'].forEach(id => C.brancher($(id), { lire, envoyer }));

// --- Armures : le nombre du palier en cours, ou un autre palier.
async function reglerArmure(c, points) {
  const { armure } = await appel('POST', `/api/session/player/${encodeURIComponent(c.fiche.id)}/armure`, { points });
  c.fiche.armure = armure;
  dessinerCombat();
}
/** Total restant quand le palier `stade` garde `reste` points. */
const pointsArmure = (etat, stade, reste) => etat.paliers.filter(p => p.stade > stade).reduce((total, p) => total + p.taille, reste);
$('combat-listes').addEventListener('change', event => {
  if (!event.target.matches('[data-armure-reste]')) return;
  const c = trouver(event.target.closest('[data-cle]').dataset.cle);
  const etat = A.etat(c.fiche.armure);
  essayer(() => reglerArmure(c, pointsArmure(etat, etat.stade, Math.min(etat.taille, nombre(event.target.value)))));
});

$('combat-listes').addEventListener('click', event => {
  const bouton = event.target.closest('button');
  const c = bouton && trouver(bouton.closest('[data-cle]')?.dataset.cle);
  if (!c) return;
  if (bouton.dataset.seuils !== undefined) { choisi = choisi === c.cle ? null : c.cle; dessinerCombat(); }
  if (bouton.dataset.armurePas || bouton.dataset.palier) {
    const etat = A.etat(c.fiche.armure);
    const points = bouton.dataset.palier ? pointsArmure(etat, Number(bouton.dataset.palier), etat.paliers[bouton.dataset.palier].taille)
      : pointsArmure(etat, etat.stade, etat.reste) + Number(bouton.dataset.armurePas);
    const maximum = etat.paliers.reduce((total, p) => total + p.taille, 0);
    if (points >= 0 && points <= maximum) essayer(() => reglerArmure(c, points));
  }
  actionsCreature(bouton, c);
});
/** Réserve, fiche complète, retrait : mêmes boutons dans Combat et dans Groupe. */
function actionsCreature(bouton, c) {
  const adresse = `/api/mobs/${encodeURIComponent(c.fiche.id)}`;
  if (bouton.dataset.reserve) essayer(async () => { await appel('PUT', `${adresse}/reserve`, { reserve: bouton.dataset.reserve === '1' }); await charger(); });
  if (bouton.dataset.modifier !== undefined) { ouvrirPage('mob-management'); window.ArcaneModifierCreature(c.fiche); }
  if (bouton.dataset.retirer !== undefined && confirm(`Retirer ${c.fiche.nom} de la partie ?`)) essayer(async () => { await appel('DELETE', adresse); await charger(); });
}
$('combat-terminer').addEventListener('click', () => {
  if (!confirm('Terminer le combat ?\n\nLes créatures mortes sont retirées, les autres passent en réserve.')) return;
  essayer(async () => { await appel('POST', '/api/combat/terminer'); await charger(); });
});

// --- Ordre du tour : facultatif.
$('combat-ordre').addEventListener('change', event => essayer(async () => {
  const voulu = event.target.checked;
  if (!voulu && ordre?.actif) {
    if (!confirm('Abandonner l\'ordre du tour ? Les combattants restent en place.')) { event.target.checked = true; return; }
    await appel('POST', '/api/initiative/terminer');
  }
  avecOrdre = voulu;
  try { localStorage.setItem(CLE_ORDRE, voulu ? '1' : '0'); } catch (_) { /* stockage indisponible */ }
  $('initiative-management').open = voulu;
  await charger();
}));
for (const [id, action] of [['combat-precedent', 'precedent'], ['combat-suivant', 'suivant']]) {
  $(id).addEventListener('click', () => essayer(() => appel('POST', `/api/initiative/${action}`)));
}

// --- Ajouter un adversaire : une créature improvisée, ou un modèle.
async function dessinerBestiaire() {
  const modeles = await appel('GET', '/api/mob-templates');
  $('ajout-bestiaire').innerHTML = modeles.length ? modeles.map(m => `<div><span><b>${e(m.nom)}</b> ${nombre(m.hp?.max)} PV${nombre(m.mana?.max) ? `, ${nombre(m.mana.max)} mana` : ''}</span>
    <button type="button" data-modele="${e(m.id)}">Ajouter</button></div>`).join('') : '<p class="combat-vide">Le bestiaire est vide. Les modèles se créent dans Données de jeu.</p>';
}
const ajouter = action => async () => {
  try {
    const { mob } = await action();
    $('ajout-statut').textContent = `${mob.nom} rejoint le combat.`;
    await charger();
    return true;
  } catch (erreur) { $('ajout-statut').textContent = erreur.message; return false; }
};
$('combat-ajouter').addEventListener('click', () => {
  $('ajout-statut').textContent = '';
  dessinerBestiaire().catch(erreur => { $('ajout-statut').textContent = erreur.message; });
  $('ajout-adversaire').showModal();
});
$('ajout-fermer').addEventListener('click', () => $('ajout-adversaire').close());
/** Un nom et des PV, rien d'autre : adversaire (Combat) ou PNJ (Groupe). */
const creer = (nom, pv, autres) => appel('POST', '/api/mobs', { nom: nom.value.trim(), hp: { max: nombre(pv.value), current: nombre(pv.value) }, ...autres });
$('ajout-rapide').addEventListener('submit', async event => {
  event.preventDefault();
  if (await ajouter(() => creer($('ajout-nom'), $('ajout-pv')))()) { event.target.reset(); $('ajout-nom').focus(); }
});
$('ajout-bestiaire').addEventListener('click', event => {
  const { modele } = event.target.dataset;
  if (modele) ajouter(() => appel('POST', `/api/mob-templates/${encodeURIComponent(modele)}/spawn`))();
});

// ---------------------------------------------------------------------------
// Groupe : PNJ qui accompagnent les joueurs, avec leurs PV.
// ---------------------------------------------------------------------------
function dessinerPnj() {
  const liste = creatures.filter(m => m.pnj).map(fiche => ({ kind: 'mob', fiche, cle: cleDe('mob', fiche.id) }));
  C.redessiner($('pnj-liste'), () => {
    $('pnj-liste').innerHTML = liste.length ? `<ul class="rangs">${liste.map(c => rang(c, { groupe: true })).join('')}</ul>` : '<p class="combat-vide">Aucun PNJ avec le groupe.</p>';
  });
}
$('pnj-ajout').addEventListener('submit', event => {
  event.preventDefault();
  essayer(async () => { await creer($('pnj-nom'), $('pnj-pv'), { pnj: true, cache: true }); event.target.reset(); $('pnj-nom').focus(); await charger(); });
});
$('pnj-liste').addEventListener('click', event => {
  const bouton = event.target.closest('button');
  const c = bouton && trouver(bouton.closest('[data-cle]')?.dataset.cle);
  if (c) actionsCreature(bouton, c);
});

// ---------------------------------------------------------------------------
// Groupe : personnages présents à la séance.
// ---------------------------------------------------------------------------
function dessinerPresents() {
  const n = presents?.length || 0;
  $('presents-liste').innerHTML = joueurs.map(j =>
    `<label><input type="checkbox" value="${e(j.id)}" ${presents?.includes(j.id) ? 'checked' : ''}> ${e(j.nom)}</label>`).join('')
    + (n > maximumTele ? `<p>La télé montre les ${maximumTele} premiers : décochez les absents.</p>` : '');
}
$('presents-liste').addEventListener('change', event => essayer(async () => {
  await appel('PUT', `/api/presents/${encodeURIComponent(event.target.value)}`, { present: event.target.checked });
  await charger();
}));

// ---------------------------------------------------------------------------
// Campement, et base principale.
// ---------------------------------------------------------------------------
let camp = null;
const boutonMontrer = (lieu, id, nom) => `<button type="button" data-montrer="${lieu}:${id}" aria-pressed="${teleZone === `${lieu}:${id}`}" aria-label="Montrer sur la télé : ${e(nom)}">Montrer sur la télé</button>`;
/** Un poste du camp ou une pièce de la base : ses quatre niveaux à toucher, ce qu'il apporte, et la suite. */
function posteOuPiece(lieu, p) {
  const s = p.niveaux[p.suivant];
  return `<div class="camp-poste"><b id="${lieu}-${p.id}">${e(p.nom)}</b>
    <div class="segments" role="group" aria-labelledby="${lieu}-${p.id}">${[0, 1, 2, 3].map(n => `<button type="button" data-poste="${p.id}" data-rang="${n}" aria-pressed="${n === p.niveau}" aria-label="Niveau ${n}" ${p.niveaux[n] ? '' : 'disabled title="Pas encore écrit"'}>${n}</button>`).join('')}</div>
    ${p.texte ? `<p>${e(p.texte)}</p>` : ''}${p.effet ? `<p class="camp-effet">${e(p.effet)}</p>` : ''}
    ${s ? `<p class="camp-suite"><b>Niveau ${s.niveau}, ${s.achetable ? `${s.prix} PO` : 'non achetable'}</b> ${e([s.texte, s.effet].filter(Boolean).map(x => x.replace(/\.?$/, '.')).join(' '))}</p>` : p.aVenir ? '<p class="camp-suite">Améliorations à venir.</p>' : ''}
    <div class="camp-actions">${s ? `<button type="button" class="principal" data-poste="${p.id}" data-rang="${s.niveau}">${s.achetable ? `Améliorer pour ${s.prix} PO` : `Débloquer le niveau ${s.niveau}`}</button>` : ''}${boutonMontrer(lieu, p.id, p.nom)}</div></div>`;
}
/** Un second appui rend la vue d'ensemble. */
function montrerSurLaTele(cle) {
  const [vue, zone] = cle.split(':');
  essayer(async () => dessinerTele(await appel('PUT', '/api/tele', { vue, zone: teleZone === cle ? null : zone })));
}
function dessinerCampement(c) {
  camp = c;
  const montrer = (id, nom) => boutonMontrer('campement', id, nom);
  const cases = (groupe, liste) => liste.map(a => `<div class="camp-achat"><label class="camp-case"><input type="checkbox" data-groupe="${groupe}" value="${a.id}" ${a.enPlace ? 'checked' : ''}>
    <span><b>${e(a.nom)}</b>${a.classe ? `${e(a.classe)} : ` : ''}${e(a.effet)}</span><span class="camp-prix">${a.prix} PO</span></label>${montrer(a.id, a.nom)}</div>`).join('');
  const suivant = c.niveaux[c.confiance], precedent = c.niveaux[c.confiance - 2];
  $('camp-contenu').innerHTML = `
    <div><h3>Campement</h3>${c.postes.map(p => posteOuPiece('campement', p)).join('')}
      ${c.ameliorations.classes.length ? `<h3>Améliorations de classe</h3>${cases('classes', c.ameliorations.classes)}` : ''}</div>
    <div><h3>Confiance du groupe</h3><div class="camp-actions">${montrer('confiance', 'Confiance du groupe')}</div>${c.niveaux.map(n => `<div class="camp-rang${n.atteint ? '' : ' a-venir'}${n.actuel ? ' actuel' : ''}"><b class="camp-chiffre">${n.chiffre}</b><div><b>${e(n.nom)}</b>
        ${n.choix.length ? `<div class="camp-choix">${n.choix.map(x => `<button type="button" data-niveau="${n.niveau}" data-choix="${x.id}" aria-pressed="${x.pris}" ${n.atteint ? '' : 'disabled'}>${e(x.nom)}<small>${e(x.effet)}</small></button>`).join('')}</div>`
          : '<span class="doux">Pas encore d\'amélioration de groupe</span>'}</div></div>`).join('')}
      <div class="camp-niveaux">${suivant ? `<button type="button" data-confiance="${suivant.niveau}">Passer au niveau ${suivant.chiffre}</button>` : ''}
        ${precedent ? `<button type="button" data-confiance="${precedent.niveau}">Revenir au niveau ${precedent.chiffre}</button>` : ''}</div></div>
    <div><h3>Au prochain réveil</h3>${c.reveil.map(r => `<p class="camp-reveil"><b>${e(r.texte)}</b><span class="doux">${e(r.source)}</span></p>`).join('')}
      <p class="camp-repos">Repos courts pris : <b>${c.reposCourts} sur ${c.reposCourtsMax}</b></p>
      <p class="doux">Le repos long applique les PV, le mana, les PV bonus et l'intoxication. Le reste est à appliquer à la main.</p></div>`;
}
const regler = partiel => essayer(async () => dessinerCampement(await appel('PUT', '/api/campement', partiel)));
$('camp-contenu').addEventListener('change', event => {
  const { groupe } = event.target.dataset;
  if (!groupe) return;
  const autres = camp[groupe].filter(id => id !== event.target.value);
  regler({ [groupe]: event.target.checked ? [...autres, event.target.value] : autres });
});
$('camp-contenu').addEventListener('click', event => {
  const { confiance, choix, niveau, poste, rang, montrer } = event.target.dataset;
  if (montrer) montrerSurLaTele(montrer);
  if (poste) regler({ postes: { [poste]: Number(rang) } });
  if (confiance) regler({ confiance: Number(confiance) });
  if (choix) regler({ choix: { ...camp.choix, [niveau]: camp.choix[niveau] === choix ? null : choix } });
});
const chargerCampement = async () => dessinerCampement(await appel('GET', '/api/campement'));

const dessinerBase = b => { $('base-contenu').innerHTML = b.postes.map(p => posteOuPiece('base', p)).join(''); };
$('base-contenu').addEventListener('click', event => {
  const { poste, rang, montrer } = event.target.dataset;
  if (montrer) montrerSurLaTele(montrer);
  if (poste) essayer(async () => dessinerBase(await appel('PUT', '/api/base', { pieces: { [poste]: Number(rang) } })));
});
const chargerBase = async () => dessinerBase(await appel('GET', '/api/base'));

// ---------------------------------------------------------------------------
// Chargement : une lecture par rafale d'évènements ; la dernière gagne.
// ---------------------------------------------------------------------------
let numero = 0, minuterie = null;
async function charger() {
  const moi = ++numero;
  const [j, m, p, o, s] = await Promise.all(['/api/session/players', '/api/mobs', '/api/presents', '/api/initiative', '/api/stress'].map(route => appel('GET', route)));
  if (moi !== numero) return;
  [joueurs, creatures, presents, maximumTele, ordre, stress] = [j, m, p.presents, p.maximum, o, s];
  dessinerCombat();
  dessinerPnj();
  dessinerPresents();
}
const planifier = () => { clearTimeout(minuterie); minuterie = setTimeout(() => charger().catch(() => {}), 120); };
['connect', 'mobUpdated', 'sessionUpdated', 'sessionPlayerUpdate', 'playerUpdate', 'initiativeUpdated', 'stressUpdated', 'presentsUpdated'].forEach(nom => socket.on(nom, planifier));
['connect', 'campementUpdated', 'playerUpdate'].forEach(nom => socket.on(nom, () => chargerCampement().catch(() => {})));
['connect', 'baseUpdated'].forEach(nom => socket.on(nom, () => chargerBase().catch(() => {})));
['connect', 'teleUpdated'].forEach(nom => socket.on(nom, () => chargerTele().catch(() => {})));
essayer(() => Promise.all([charger(), chargerCampement(), chargerBase(), chargerTele()]));
