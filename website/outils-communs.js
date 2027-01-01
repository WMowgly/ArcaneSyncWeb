// outils-communs.js
// ---------------------------------------------------------------------------
// Petites fonctions partagées par toutes les pages (V2.3), et le thème de
// l'interface avec son menu ⚙️ Options (V2.7).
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

  /**
   * V2.8 — Maximum en jeu (PV, mana) : celui de la fiche, baissé tant que le
   * groupe est en « Pression ». Même règle que stress.js, côté serveur.
   */
  maximumEnJeu(ressource, max, stress) {
    const base = Math.max(0, Number(max) || 0);
    return Math.max(ressource === 'hp' ? Math.min(1, base) : 0, base - (stress?.reductions?.[ressource] || 0));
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

  /**
   * V2.7 — Menu ⚙️ Options dans `conteneur` : thème de cet appareil (gardé
   * dans ce navigateur) et, pour le MJ (`themeEcran`), thème de l'Écran.
   */
  monterOptions(conteneur, { themeEcran = false } = {}) {
    if (!conteneur) return;
    const O = window.ArcaneOutils;
    if (!document.getElementById('style-options')) {
      const style = document.createElement('style');
      style.id = 'style-options';
      style.textContent = `
        .options-bouton { margin: 0; padding: 4px 10px; border: 1px solid var(--sur-accent); border-radius: 6px;
          background: transparent; color: var(--sur-accent); font: 600 14px 'Segoe UI', system-ui, sans-serif; cursor: pointer; }
        .options-panneau { position: fixed; z-index: 1000; width: min(300px, calc(100vw - 24px)); box-sizing: border-box;
          padding: 12px; border: 1px solid var(--bord); border-radius: 9px; background: var(--panneau); color: var(--encre);
          box-shadow: 0 8px 24px rgba(0, 0, 0, .3); font: 13px 'Segoe UI', system-ui, sans-serif; text-align: left; }
        .options-panneau[hidden] { display: none; }
        .options-panneau strong { display: block; margin: 0 0 6px; }
        .options-panneau .options-themes { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 10px; }
        .options-panneau button { margin: 0; padding: 6px 8px; font: inherit; font-weight: 600; text-align: left; }
        .options-panneau button[aria-pressed="true"] { outline: 2px solid var(--bord); background: var(--actif); }
        .options-panneau .pastille { display: inline-block; width: 12px; height: 12px; margin-right: 6px; border-radius: 50%;
          vertical-align: -1px; border: 1px solid rgba(0, 0, 0, .35); }
        .options-panneau select { width: 100%; padding: 5px; border: 1px solid var(--bord); border-radius: 6px; font: inherit; }`;
      document.head.appendChild(style);
    }
    const PASTILLES = { parchemin: '#fdf6e3', nuit: '#17130e', divin: '#ffffff', steampunk: '#8c5a2b' };
    let actuel = 'parchemin';
    try { actuel = localStorage.getItem('arcanesync-theme') || 'parchemin'; } catch (_) { /* stockage indisponible */ }

    const bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.className = 'options-bouton';
    bouton.textContent = '⚙️ Options';
    bouton.setAttribute('aria-expanded', 'false');
    const panneau = document.createElement('div');
    panneau.className = 'options-panneau';
    panneau.hidden = true;
    panneau.setAttribute('role', 'dialog');
    panneau.setAttribute('aria-label', 'Options');
    panneau.innerHTML = `<strong>Thème de cet appareil</strong>
      <div class="options-themes">${O.THEMES.map(([id, nom]) => `<button type="button" data-theme-choix="${id}" aria-pressed="${id === actuel}">
        <span class="pastille" style="background:${PASTILLES[id]}"></span>${nom}</button>`).join('')}</div>
      ${themeEcran ? `<strong>Thème de l'Écran</strong>
        <select data-theme-ecran aria-label="Thème de l'Écran">${O.THEMES.map(([id, nom]) => `<option value="${id}">${nom}</option>`).join('')}</select>` : ''}`;
    // Le panneau est posé sur la page elle-même : dans la barre de navigation
    // (position collante), il passait sous le sommaire de la page MJ.
    conteneur.append(bouton);
    document.body.append(panneau);

    panneau.querySelectorAll('[data-theme-choix]').forEach(choix => choix.addEventListener('click', () => {
      const theme = choix.dataset.themeChoix;
      O.appliquerTheme(theme);
      try { localStorage.setItem('arcanesync-theme', theme); } catch (_) { /* stockage indisponible */ }
      panneau.querySelectorAll('[data-theme-choix]').forEach(b => b.setAttribute('aria-pressed', String(b === choix)));
    }));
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
      panneau.style.top = `${Math.round(r.bottom + 6)}px`;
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
