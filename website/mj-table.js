// mj-table.js
// ---------------------------------------------------------------------------
// V2.8 — Page du MJ : onglets, ce que montre la télé, le combat sur un seul
// écran et le campement. Les listes détaillées, le journal, l'ordre du tour et
// les notes restent dans mj.html.
//
// Le combat se joue sans ordre du tour : la liste (joueurs, adversaires), les
// dégâts, le stress et les armures ne le consultent jamais. Il ne fait que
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
}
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
function dessinerTele({ vue, message }) {
  $('tele-vues').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.vue === vue)));
  $('tele-message-ligne').hidden = vue !== 'rideau';
  if (document.activeElement !== $('tele-message')) $('tele-message').value = message || '';
}
const chargerTele = async () => dessinerTele(await appel('GET', '/api/tele'));
$('tele-vues').addEventListener('click', event => {
  const { vue } = event.target.dataset;
  if (vue) essayer(async () => dessinerTele(await appel('PUT', '/api/tele', { vue })));
});
$('tele-message').addEventListener('change', event => essayer(() => appel('PUT', '/api/tele', { message: event.target.value })));

// ---------------------------------------------------------------------------
// Combat.
// ---------------------------------------------------------------------------
const CLE_ORDRE = 'arcanesync.mj.ordreDuTour';
let joueurs = [], creatures = [], presents = null, ordre = null, stress = null, journal = [], maximumTele = 4;
let avecOrdre = false;
try { avecOrdre = localStorage.getItem(CLE_ORDRE) === '1'; } catch (_) { /* stockage indisponible */ }
let choisi = null;              // combattant dont on lit les seuils
const quantites = new Map();    // clé du combattant -> quantité saisie
const cibles = new Map();       // clé -> 'mana' si − et + touchent le mana

const cleDe = (kind, id) => `${kind}:${id}`;
const estMort = mob => nombre(mob.hp?.current) === 0;
const combattants = () => [
  ...joueurs.filter(j => !presents || presents.includes(j.id)).map(j => ({ kind: 'player', fiche: j })),
  ...creatures.map(m => ({ kind: 'mob', fiche: m }))
].map(c => ({ ...c, cle: cleDe(c.kind, c.fiche.id) }));

function ressource(c, cle) {
  const brut = nombre(c.fiche[cle]?.max);
  const max = c.kind === 'player' ? ArcaneOutils.maximumEnJeu(cle, brut, stress) : brut;
  return { max, actuel: Math.min(max, nombre(c.fiche[cle]?.current)) };
}

function jauge(c, cle, nom) {
  const { max, actuel } = ressource(c, cle);
  const bonus = cle === 'hp' ? nombre(c.fiche.bonus_vie) : 0;
  const visee = (cibles.get(c.cle) || 'hp') === cle;
  return `<button type="button" class="rang-jauge ${cle}${cle === 'hp' && max && actuel / max < .35 ? ' bas' : ''}" data-cible="${cle}" aria-pressed="${visee}"
    title="− et + changent ${cle === 'hp' ? 'les PV' : 'le mana'}"><span>${nom}</span><b>${actuel}${bonus ? `<span class="vie-bonus"> +${bonus}</span>` : ''}/${max}</b>
    ${ArcaneOutils.jauge({ actuel, max, bonus, classe: cle })}</button>`;
}

function rang(c, { valeur = null, courant = false } = {}) {
  const f = c.fiche, mort = c.kind === 'mob' && estMort(f);
  const note = [courant ? 'C\'est son tour' : '', mort ? 'Mort' : '', c.kind === 'player' && ressource(c, 'hp').actuel === 0 && ressource(c, 'hp').max ? 'À terre' : ''].filter(Boolean).join(', ');
  const nom = c.cle === choisi ? 'aria-pressed="true"' : 'aria-pressed="false"';
  return `<li class="rang ${c.kind === 'mob' ? 'adversaire' : ''}${mort ? ' mort' : ''}${courant ? ' courant' : ''}" data-cle="${e(c.cle)}">
    ${valeur === null ? '' : `<span class="rang-valeur">${valeur}</span>`}
    <div class="rang-nom"><button type="button" data-seuils ${nom} title="Voir ses seuils">${e(f.nom)}</button>${note ? `<small>${note}</small>` : ''}
      ${c.kind === 'mob' && !mort ? '<button type="button" class="rang-reserve" data-reserve="1" title="Le retirer du combat sans le supprimer">Mettre en réserve</button>' : ''}</div>
    ${jauge(c, 'hp', 'PV')}${jauge(c, 'mana', 'Mana')}
    <div class="rang-commandes">
      <input type="number" min="1" max="9999" inputmode="numeric" value="${quantites.get(c.cle) ?? 1}" aria-label="Quantité pour ${e(f.nom)}">
      <button type="button" class="gm-moins" data-sens="-1" aria-label="Retirer à ${e(f.nom)}">−</button>
      <button type="button" class="gm-plus" data-sens="1" aria-label="Rendre à ${e(f.nom)}">+</button>
    </div></li>`;
}

function dessinerCombat() {
  const tous = combattants();
  const enJeu = tous.filter(c => c.kind === 'player' || !c.fiche.cache);
  const reserve = tous.filter(c => c.kind === 'mob' && c.fiche.cache && !estMort(c.fiche));
  const actif = ordre?.actif === true;

  $('combat-ordre').checked = avecOrdre || actif;
  $('initiative-management').hidden = !(avecOrdre || actif);
  $('initiative-management').querySelector('summary').textContent = actif ? 'Modifier l\'ordre du tour' : 'Préparer l\'ordre du tour';
  $('combat-titre').textContent = actif ? `Round ${ordre.round}` : 'Combat';
  ['combat-precedent', 'combat-suivant'].forEach(id => { $(id).hidden = !actif; });

  const zone = $('combat-listes');
  const focus = zone.contains(document.activeElement) && document.activeElement.matches('input')
    ? document.activeElement.closest('[data-cle]')?.dataset.cle : null;
  const reserveOuverte = zone.querySelector('.combat-reserve')?.open === true;
  const liste = (rangs, vide) => (rangs.length ? `<ul class="rangs">${rangs.join('')}</ul>` : vide ? `<p class="combat-vide">${vide}</p>` : '');
  const separees = liste2 => `<h3>Joueurs</h3>${liste(liste2.filter(c => c.kind === 'player').map(c => rang(c)), 'Aucun personnage présent : cochez-les dans Groupe.')}
    <h3>Adversaires</h3>${liste(liste2.filter(c => c.kind === 'mob').map(c => rang(c)), 'Aucun adversaire.')}`;

  let html;
  if (actif) {
    const parCle = new Map(tous.map(c => [c.cle, c]));
    const rangs = ordre.entrees.map((entree, i) => {
      const c = parCle.get(cleDe(entree.kind, entree.entityId));
      parCle.delete(cleDe(entree.kind, entree.entityId));
      return c && !c.fiche.cache ? rang(c, { valeur: entree.valeur, courant: i === ordre.tour }) : '';
    }).filter(Boolean);
    const restants = enJeu.filter(c => parCle.has(c.cle));
    html = liste(rangs, 'Personne dans l\'ordre du tour.') + (restants.length ? `<h3>Hors de l'ordre du tour</h3>${liste(restants.map(c => rang(c)))}` : '');
  } else html = separees(enJeu);

  html += reserve.length ? `<details class="combat-reserve" ${reserveOuverte ? 'open' : ''}><summary>En réserve, hors du combat (${reserve.length})</summary>
    <ul>${reserve.map(c => `<li data-cle="${e(c.cle)}"><span>${e(c.fiche.nom)}</span><span class="doux">${ressource(c, 'hp').actuel} / ${ressource(c, 'hp').max} PV</span>
      <button type="button" data-reserve="0">Faire entrer</button></li>`).join('')}</ul></details>` : '';
  zone.innerHTML = html;
  if (focus) zone.querySelector(`[data-cle="${CSS.escape(focus)}"] input`)?.focus({ preventScroll: true });
  dessinerSeuils(enJeu);
}

const STATS = [['force', 'Force'], ['dexterite', 'Dextérité'], ['magie', 'Magie'], ['constitution', 'Constitution'],
  ['charisme', 'Charisme'], ['perception', 'Perception'], ['chance', 'Chance'], ['intelligence', 'Intelligence']];
/** Seuils du combattant choisi ; par défaut, le premier adversaire. */
function dessinerSeuils(enJeu) {
  const c = enJeu.find(x => x.cle === choisi) || enJeu.find(x => x.kind === 'mob' && !estMort(x.fiche));
  if (!c) { $('combat-seuils').innerHTML = ''; return; }
  const malus = c.kind === 'player' ? nombre(stress?.malus) : 0;
  const stats = STATS.filter(([cle]) => nombre(c.fiche.stats?.[cle])).map(([cle, nom]) => [nom, Math.max(0, nombre(c.fiche.stats[cle]) - malus)]);
  const protection = nombre(c.fiche.armure?.protection?.max) ? `${nombre(c.fiche.armure.protection.current)} / ${nombre(c.fiche.armure.protection.max)}` : '';
  const lignes = protection ? [...stats, ['Protection', protection]] : stats;
  const textes = liste => (Array.isArray(liste) ? liste : []).map(x => (typeof x === 'string' ? x : [x?.nom || x?.type, x?.degats].filter(Boolean).join(', '))).filter(Boolean);
  const armes = c.kind === 'mob' ? [...textes(c.fiche.armes), ...textes(c.fiche.spells)] : [];
  $('combat-seuils').innerHTML = `<h3>${c.kind === 'mob' ? 'Seuils' : 'Seuils, stress retiré'} : ${e(c.fiche.nom)}</h3>
    ${lignes.length ? `<dl class="seuils">${lignes.map(([nom, v]) => `<div><dt>${nom}</dt><dd>${v}</dd></div>`).join('')}</dl>` : '<p class="combat-vide">Aucune caractéristique remplie.</p>'}
    ${armes.length ? `<p class="combat-armes">${armes.map(e).join('<br>')}</p>` : ''}
    ${c.kind === 'mob' ? `<button type="button" id="seuils-modifier" data-mob="${e(c.fiche.id)}">Modifier cette créature</button>` : ''}`;
}

function dessinerArmures() {
  const liste = joueurs.filter(j => !presents || presents.includes(j.id));
  $('combat-armures').innerHTML = liste.length ? liste.map(j => {
    const etat = A.etat(j.armure);
    const detail = etat.categorie === 'legere' ? 'Légère, ne s\'use pas' : etat.stade === 0 && etat.usure ? (etat.coups ? `${etat.coups} coup${etat.coups > 1 ? 's' : ''} sur ${etat.seuil}` : etat.nom) : etat.nom;
    const bouton = (action, texte, titre = '') => `<button type="button" data-armure="${action}" ${titre ? `title="${titre}" aria-label="${titre} (${e(j.nom)})"` : ''}>${texte}</button>`;
    return `<div class="armure-rang" data-id="${e(j.id)}">${A.dessin(j.armure)}<p><b>${e(j.nom)}</b><span class="ton-${etat.ton}">${e(detail)}</span></p>
      ${etat.usure && (etat.stade > 0 || etat.coups > 0) ? bouton('precedent', '↩', 'Revenir en arrière') : ''}
      ${etat.usure && etat.stade < 3 ? bouton(etat.stade ? 'suivant' : 'coup', etat.stade ? 'Stade suivant' : 'Coup reçu') : ''}</div>`;
  }).join('') : '<p class="combat-vide">Aucun personnage présent.</p>';
}

function dessinerJournal() {
  const lignes = journal.slice(-6).reverse();
  $('combat-journal').innerHTML = lignes.length ? lignes.map(l => `<li class="${l.annulee ? 'annulee' : ''}"><span>${e(l.texte)}</span>
    ${l.type === 'ressource' && !l.annulee ? `<button type="button" data-annuler="${e(l.id)}" title="Remettre la valeur d'avant">Annuler</button>` : ''}</li>`).join('')
    : '<li class="combat-vide">Rien pour l\'instant.</li>';
}

/** − et + : le serveur reçoit la variation et retire la vie bonus en premier. */
async function changer(c, sens, quantite) {
  const cle = cibles.get(c.cle) || 'hp';
  const { max, actuel } = ressource(c, cle);
  const variation = sens * Math.round(quantite);
  const avant = { actuel, max, bonus: cle === 'hp' ? nombre(c.fiche.bonus_vie) : 0 };
  const apres = ArcaneOutils.varier(avant, variation);
  if (apres.actuel === avant.actuel && apres.bonus === avant.bonus) return;
  c.fiche[cle] = { ...c.fiche[cle], current: apres.actuel };   // deux clics rapides s'additionnent
  if (cle === 'hp') c.fiche.bonus_vie = apres.bonus;
  dessinerCombat();
  if (c.kind === 'player') await appel('POST', '/api/session/player', { id: c.fiche.id, nouvellesDonnees: { [cle]: { variation } } });
  else await appel('PUT', `/api/mobs/${encodeURIComponent(c.fiche.id)}`, { [cle]: { variation } });
}

$('combat-listes').addEventListener('input', event => {
  const cle = event.target.closest('[data-cle]')?.dataset.cle;
  if (cle) quantites.set(cle, event.target.value);
});
$('combat-listes').addEventListener('click', event => {
  const bouton = event.target.closest('button');
  const cle = bouton?.closest('[data-cle]')?.dataset.cle;
  const c = cle && combattants().find(x => x.cle === cle);
  if (!c) return;
  if (bouton.dataset.cible) { cibles.set(cle, bouton.dataset.cible); dessinerCombat(); }
  if (bouton.dataset.seuils !== undefined) { choisi = cle; dessinerCombat(); }
  if (bouton.dataset.sens) essayer(async () => {
    const quantite = Math.max(1, nombre(quantites.get(cle) ?? 1));
    try { await changer(c, Number(bouton.dataset.sens), quantite); } catch (erreur) { await charger(); throw erreur; }
  });
  if (bouton.dataset.reserve) essayer(async () => {
    await appel('PUT', `/api/mobs/${encodeURIComponent(c.fiche.id)}/reserve`, { reserve: bouton.dataset.reserve === '1' });
    await charger();
  });
});
$('combat-armures').addEventListener('click', event => {
  const { armure } = event.target.dataset;
  const id = event.target.closest('[data-id]')?.dataset.id;
  if (armure && id) essayer(async () => { await appel('POST', `/api/session/player/${encodeURIComponent(id)}/armure`, { action: armure }); await charger(); });
});
$('combat-seuils').addEventListener('click', event => {
  const { mob } = event.target.dataset;
  if (!mob) return;
  ouvrirPage('mob-management');
  document.querySelector(`#active-mobs-list [data-id="${CSS.escape(mob)}"] [data-a="edit"]`)?.click();
});
$('combat-journal').addEventListener('click', event => {
  const { annuler } = event.target.dataset;
  if (annuler) essayer(() => appel('POST', `/api/journal/${encodeURIComponent(annuler)}/annuler`));
});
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
  } catch (erreur) { $('ajout-statut').textContent = erreur.message; }
};
$('combat-ajouter').addEventListener('click', () => {
  $('ajout-statut').textContent = '';
  dessinerBestiaire().catch(erreur => { $('ajout-statut').textContent = erreur.message; });
  $('ajout-adversaire').showModal();
  $('ajout-nom').focus();
});
$('ajout-fermer').addEventListener('click', () => $('ajout-adversaire').close());
$('ajout-rapide').addEventListener('submit', event => {
  event.preventDefault();
  const pv = nombre($('ajout-pv').value), mana = nombre($('ajout-mana').value);
  ajouter(() => appel('POST', '/api/mobs', { nom: $('ajout-nom').value.trim(), hp: { max: pv, current: pv }, mana: { max: mana, current: mana } }))();
});
$('ajout-bestiaire').addEventListener('click', event => {
  const { modele } = event.target.dataset;
  if (modele) ajouter(() => appel('POST', `/api/mob-templates/${encodeURIComponent(modele)}/spawn`))();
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
// Campement.
// ---------------------------------------------------------------------------
let camp = null;
function dessinerCampement(c) {
  camp = c;
  $('camp-lieu').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.principal === '1') === c.principal)));
  const cases = (groupe, liste) => liste.map(a => `<label class="camp-case"><input type="checkbox" data-groupe="${groupe}" value="${a.id}" ${a.enPlace ? 'checked' : ''}>
    <span><b>${e(a.nom)}</b>${a.classe ? `${e(a.classe)} : ` : ''}${e(a.effet)}</span><span class="camp-prix">${a.prix} PO</span></label>`).join('');
  const suivant = c.niveaux[c.confiance], precedent = c.niveaux[c.confiance - 2];
  $('camp-contenu').innerHTML = `
    <div><h3>Améliorations communes</h3>${cases('communes', c.ameliorations.communes)}
      <h3>Améliorations de classe</h3><p class="doux">Actives seulement au camp principal.</p>${cases('classes', c.ameliorations.classes) || '<p class="combat-vide">Aucune pour les classes du groupe.</p>'}</div>
    <div><h3>Confiance du groupe</h3>${c.niveaux.map(n => `<div class="camp-rang${n.atteint ? '' : ' a-venir'}${n.actuel ? ' actuel' : ''}"><b class="camp-chiffre">${n.chiffre}</b><div><b>${e(n.nom)}</b>
        ${n.choix.length ? `<div class="camp-choix">${n.choix.map(x => `<button type="button" data-niveau="${n.niveau}" data-choix="${x.id}" aria-pressed="${x.pris}" ${n.atteint ? '' : 'disabled'}>${e(x.nom)}<small>${e(x.effet)}</small></button>`).join('')}</div>`
          : '<span class="doux">Pas encore d\'amélioration de groupe</span>'}</div></div>`).join('')}
      <div class="camp-niveaux">${suivant ? `<button type="button" data-confiance="${suivant.niveau}">Passer au niveau ${suivant.chiffre}</button>` : ''}
        ${precedent ? `<button type="button" data-confiance="${precedent.niveau}">Revenir au niveau ${precedent.chiffre}</button>` : ''}</div></div>
    <div><h3>Au prochain réveil</h3>${c.reveil.map(r => `<p class="camp-reveil"><b>${e(r.texte)}</b><span class="doux">${e(r.source)}</span></p>`).join('')}
      <p class="camp-repos">Repos courts pris : <b>${c.reposCourts} sur ${c.reposCourtsMax}</b></p>
      <p class="doux">Le repos long applique les PV, le mana, les PV bonus et l'intoxication. Le reste est à appliquer à la main.</p></div>`;
}
const regler = partiel => essayer(async () => dessinerCampement(await appel('PUT', '/api/campement', partiel)));
$('camp-lieu').addEventListener('click', event => { const { principal } = event.target.dataset; if (principal) regler({ principal: principal === '1' }); });
$('camp-contenu').addEventListener('change', event => {
  const { groupe } = event.target.dataset;
  if (!groupe) return;
  const autres = camp[groupe].filter(id => id !== event.target.value);
  regler({ [groupe]: event.target.checked ? [...autres, event.target.value] : autres });
});
$('camp-contenu').addEventListener('click', event => {
  const { confiance, choix, niveau } = event.target.dataset;
  if (confiance) regler({ confiance: Number(confiance) });
  if (choix) regler({ choix: { ...camp.choix, [niveau]: camp.choix[niveau] === choix ? null : choix } });
});
const chargerCampement = async () => dessinerCampement(await appel('GET', '/api/campement'));

// ---------------------------------------------------------------------------
// Chargement : une lecture par rafale d'évènements ; la dernière gagne.
// ---------------------------------------------------------------------------
let numero = 0, minuterie = null;
async function charger() {
  const moi = ++numero;
  const [j, m, p, o, s, l] = await Promise.all(['/api/session/players', '/api/mobs', '/api/presents', '/api/initiative', '/api/stress', '/api/journal'].map(route => appel('GET', route)));
  if (moi !== numero) return;
  [joueurs, creatures, presents, maximumTele, ordre, stress, journal] = [j, m, p.presents, p.maximum, o, s, l];
  dessinerCombat();
  dessinerArmures();
  dessinerJournal();
  dessinerPresents();
}
const planifier = () => { clearTimeout(minuterie); minuterie = setTimeout(() => charger().catch(() => {}), 120); };
['connect', 'mobUpdated', 'sessionUpdated', 'sessionPlayerUpdate', 'playerUpdate', 'initiativeUpdated', 'stressUpdated', 'presentsUpdated'].forEach(nom => socket.on(nom, planifier));
['connect', 'campementUpdated', 'playerUpdate'].forEach(nom => socket.on(nom, () => chargerCampement().catch(() => {})));
['connect', 'teleUpdated'].forEach(nom => socket.on(nom, () => chargerTele().catch(() => {})));
essayer(() => Promise.all([charger(), chargerCampement(), chargerTele()]));
