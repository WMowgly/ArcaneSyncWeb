// outils-communs.js
// ---------------------------------------------------------------------------
// Petites fonctions partagées par toutes les pages (V2.3), et le thème de
// l'interface avec son menu Options (V2.7).
//
// L'échappement HTML était recopié à l'identique dans une dizaine de pages.
// Il est défini ici une fois ; chaque page garde son nom habituel (escapeHtml,
// echapper...) qui délègue à cette fonction.
//
// À charger AVANT les scripts de la page (balise dans <head>).
// ---------------------------------------------------------------------------
window.ArcaneOutils = Object.freeze({
  /** Texte -> HTML sûr : & < > " ' sont échappés ; null / undefined -> ''. */
  echapper(valeur) {
    return String(valeur ?? '').replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  },

  /** V2.8 — Le serveur annonce la version de ses pages à chaque connexion : si elle a
      changé depuis la dernière vue par cet onglet, la page se recharge, mais jamais
      pendant une saisie ni sous une feuille ouverte. */
  suivreVersion(socket) {
    const CLE = 'arcanesync.version';
    socket.on('version_pages', version => {
      let connue = null;
      try { connue = sessionStorage.getItem(CLE); sessionStorage.setItem(CLE, version); } catch (_) { return; }
      if (!connue || connue === version) return;
      const recharger = () => document.activeElement?.matches('input, textarea, select') || document.querySelector('dialog[open]')
        ? setTimeout(recharger, 2000) : location.reload();
      recharger();
    });
  },

  /** V2.8 — Pictogramme (pictos.svg), décoratif : le texte à côté porte le sens. */
  picto(nom, classe = '') {
    return `<svg class="picto ${classe}" aria-hidden="true"><use href="pictos.svg#${nom}"/></svg>`;
  },

  /**
   * V2.8 — Maximum en jeu (PV, mana) : celui de la fiche, baissé tant que le
   * groupe est en « Pression ». Même règle que stress.js, côté serveur.
   */
  maximumEnJeu(ressource, max, stress) {
    const base = Math.max(0, Number(max) || 0);
    return Math.max(ressource === 'hp' ? Math.min(1, base) : 0, base - (stress?.reductions?.[ressource] || 0));
  },

  /**
   * V2.8 — Dégâts (négatif) ou soin : la vie bonus part avant les vrais PV.
   * Affichage immédiat seulement ; le serveur applique la même règle
   * (appliquerVariations, etat-personnage.js) et fait foi.
   */
  varier({ actuel, max, bonus = 0 }, variation) {
    const absorbe = variation < 0 ? Math.min(bonus, -variation) : 0;
    return { actuel: Math.max(0, Math.min(max, actuel + variation + absorbe)), bonus: bonus - absorbe };
  },

  /** Jauge graduée tous les 10 (jauges.css) ; `classe` : 'hp', 'mana', 'verticale'. */
  jauge({ actuel, max, bonus = 0, classe = '' }) {
    const part = max > 0 ? Math.min(100, actuel / max * 100) : 0;
    const pas = points => `${points > 10 ? 1000 / points : 200}%`;   // 10 ou moins : aucun trait
    return `<span class="jauge ${classe}" aria-hidden="true"><span style="--max:${Math.max(1, max)};--part:${part}%;--pas:${pas(max)}"><i></i></span>${
      bonus > 0 ? `<span class="jauge-bonus" style="--bonus:${bonus};--pas:${pas(bonus)}"></span>` : ''}</span>`;
  },

  /**
   * V2.4 — Créatures d'une rencontre déployée, regroupées (carte MJ, tableau
   * blanc). `rencontreDe(element)` renvoie le lien { nom, deploiement, le }
   * ou null. Résultat : les éléments sans rencontre (dans l'ordre reçu) et
   * un sous-groupe par déploiement, du plus ancien au plus récent, nommé
   * comme la rencontre (« Embuscade », puis « Embuscade #2 » si elle a été
   * déployée deux fois).
   */
  regrouperParRencontre(liste, rencontreDe) {
    const libres = [];
    const parDeploiement = new Map();
    liste.forEach(element => {
      const lien = rencontreDe(element);
      if (!lien || !lien.deploiement) { libres.push(element); return; }
      if (!parDeploiement.has(lien.deploiement)) {
        parDeploiement.set(lien.deploiement, { cle: lien.deploiement, nom: lien.nom || 'Rencontre', le: lien.le || '', liste: [] });
      }
      parDeploiement.get(lien.deploiement).liste.push(element);
    });
    const vus = new Map();
    const groupes = [...parDeploiement.values()]
      .sort((a, b) => a.le.localeCompare(b.le))
      .map(groupe => {
        const rang = (vus.get(groupe.nom) || 0) + 1;
        vus.set(groupe.nom, rang);
        return { cle: groupe.cle, titre: rang > 1 ? `${groupe.nom} #${rang}` : groupe.nom, liste: groupe.liste };
      });
    return { libres, groupes };
  },

  /** V2.7 — Thèmes de l'interface (couleurs : themes.css). */
  THEMES: Object.freeze([['parchemin', 'Parchemin'], ['nuit', 'Nuit'], ['divin', 'Divin'], ['steampunk', 'Steampunk']]),

  /** Applique un thème à la page ('parchemin' : thème par défaut). */
  appliquerTheme(theme, racine = document.documentElement) {
    if (theme && theme !== 'parchemin') racine.dataset.theme = theme;
    else delete racine.dataset.theme;
  },

  /** V2.8 — Les quatre thèmes, en boutons : celui de cet appareil, gardé dans ce navigateur. */
  choixTheme(conteneur) {
    const PASTILLES = { parchemin: '#f4ede0', nuit: '#17130f', divin: '#ffffff', steampunk: '#8c5a2b' };
    let actuel = 'parchemin';
    try { actuel = localStorage.getItem('arcanesync-theme') || 'parchemin'; } catch (_) { /* stockage indisponible */ }
    conteneur.innerHTML = this.THEMES.map(([id, nom]) => `<button type="button" data-theme-choix="${id}" aria-pressed="${id === actuel}">
      <span class="pastille" style="background:${PASTILLES[id]}"></span>${nom}</button>`).join('');
    conteneur.addEventListener('click', event => {
      const theme = event.target.closest('[data-theme-choix]')?.dataset.themeChoix;
      if (!theme) return;
      this.appliquerTheme(theme);
      try { localStorage.setItem('arcanesync-theme', theme); } catch (_) { /* stockage indisponible */ }
      conteneur.querySelectorAll('[data-theme-choix]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.themeChoix === theme)));
    });
  },

  /**
   * V2.7 — Menu Options dans `conteneur` : thème de cet appareil (gardé
   * dans ce navigateur) et, pour le MJ, thème de la télé (`themeTele`, V2.8)
   * et de l'Écran (`themeEcran`).
   */
  monterOptions(conteneur, { themeEcran = false, themeTele = false } = {}) {
    if (!conteneur) return;
    const O = window.ArcaneOutils;
    if (!document.getElementById('style-options')) {
      const style = document.createElement('style');
      style.id = 'style-options';
      style.textContent = `
        .options-bouton { white-space: nowrap; }
        .options-panneau { position: fixed; z-index: 1000; width: min(310px, calc(100vw - 24px)); max-height: calc(100dvh - 16px); overflow-y: auto; padding: 14px 16px 16px;
          border: 1px solid var(--bord); border-top: 3px solid var(--titre); border-radius: 0 0 8px 8px; background: var(--panneau); color: var(--encre);
          box-shadow: var(--ombre); font: 15px var(--police); text-align: left; }
        .options-panneau[hidden] { display: none; }
        .options-panneau strong { display: block; margin: 0 0 8px; }
        .options-panneau .options-themes { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 14px; }
        .options-panneau button { margin: 0; padding: 6px 9px; font: 600 15px var(--police); text-align: left; }
        .options-panneau button[aria-pressed="true"] { border-color: var(--titre); background: var(--actif); box-shadow: inset 0 0 0 1px var(--titre); }
        .options-panneau .pastille { display: inline-block; width: 13px; height: 13px; margin-right: 7px; border-radius: 50%;
          vertical-align: -1px; border: 1px solid rgba(0, 0, 0, .35); }
        .options-panneau select { width: 100%; font: inherit; }`;
      document.head.appendChild(style);
    }
    const bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.className = 'options-bouton avec-picto';
    bouton.innerHTML = `${O.picto('options')}Options`;
    bouton.setAttribute('aria-expanded', 'false');
    const panneau = document.createElement('div');
    panneau.className = 'options-panneau';
    panneau.hidden = true;
    panneau.setAttribute('role', 'dialog');
    panneau.setAttribute('aria-label', 'Options');
    panneau.innerHTML = `<strong>Thème de cet appareil</strong>
      <div class="options-themes"></div>
      ${themeTele ? `<strong>Thème de la télé</strong>
        <select data-theme-tele aria-label="Thème de la télé">${O.THEMES.map(([id, nom]) => `<option value="${id}">${nom}</option>`).join('')}</select>` : ''}
      ${themeEcran ? `<strong>Thème de l'Écran</strong>
        <select data-theme-ecran aria-label="Thème de l'Écran">${O.THEMES.map(([id, nom]) => `<option value="${id}">${nom}</option>`).join('')}</select>` : ''}`;
    // Le panneau est posé sur la page elle-même : dans la barre de navigation
    // (position collante), il passait sous le sommaire de la page MJ.
    conteneur.append(bouton);
    document.body.append(panneau);

    O.choixTheme(panneau.querySelector('.options-themes'));
    const selectTele = panneau.querySelector('[data-theme-tele]');
    if (selectTele) {
      fetch('/api/tele').then(r => r.json()).then(etat => { selectTele.value = etat.theme; }).catch(() => {});
      selectTele.addEventListener('change', async () => {
        const reponse = await fetch('/api/tele', {
          method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ theme: selectTele.value })
        }).catch(() => null);
        if (!reponse?.ok) alert('Impossible de changer le thème de la télé.');
      });
    }
    const selectEcran = panneau.querySelector('[data-theme-ecran]');
    if (selectEcran) {
      fetch('/api/ecran').then(r => r.json()).then(etat => { selectEcran.value = etat.theme || 'parchemin'; }).catch(() => {});
      selectEcran.addEventListener('change', async () => {
        const reponse = await fetch('/api/ecran', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ theme: selectEcran.value })
        }).catch(() => null);
        if (!reponse?.ok) alert("Impossible de changer le thème de l'Écran.");
      });
    }
    bouton.addEventListener('click', () => {
      panneau.hidden = !panneau.hidden;
      bouton.setAttribute('aria-expanded', String(!panneau.hidden));
      if (panneau.hidden) return;
      // Sous le bouton, aligné à droite, sans sortir de l'écran.
      const r = bouton.getBoundingClientRect();
      panneau.style.top = `${Math.round(Math.max(8, Math.min(r.bottom + 6, innerHeight - panneau.offsetHeight - 8)))}px`;
      panneau.style.left = `${Math.round(Math.max(8, Math.min(r.right - panneau.offsetWidth, innerWidth - panneau.offsetWidth - 8)))}px`;
    });
    document.addEventListener('pointerdown', event => {
      if (!panneau.hidden && !panneau.contains(event.target) && !bouton.contains(event.target)) {
        panneau.hidden = true;
        bouton.setAttribute('aria-expanded', 'false');
      }
    });
  }
});

// V2.7 — Thème choisi sur cet appareil, appliqué dès le chargement (sans flash).
try { window.ArcaneOutils.appliquerTheme(localStorage.getItem('arcanesync-theme')); } catch (_) { /* stockage indisponible */ }

// V2.8 — Pictogrammes posés dans la page : <h2 data-picto="armes">Armes</h2>.
document.addEventListener('DOMContentLoaded', () => document.querySelectorAll('[data-picto]').forEach(element =>
  element.insertAdjacentHTML('afterbegin', window.ArcaneOutils.picto(element.dataset.picto, 'devant'))));
