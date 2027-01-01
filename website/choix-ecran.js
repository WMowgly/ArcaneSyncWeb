// choix-ecran.js
// ---------------------------------------------------------------------------
// Sélecteur « 🖥️ Écran : Carte | Tableau blanc » (V2.4).
//
// Le MJ choisit ce qu'affiche l'Écran partagé depuis la page MJ, la carte MJ
// ou le tableau blanc (MJ) : un seul composant, un seul comportement.
//
//   ArcaneChoixEcran.monter(conteneur, socket)
//     conteneur : élément vide qui reçoit le sélecteur ;
//     socket    : connexion Socket.IO de la page (suivi des choix faits
//                 depuis un autre poste ou une autre page).
//
// Les requêtes passent par le fetch de mj-code.js (code MJ ajouté).
// ---------------------------------------------------------------------------
(function () {
  'use strict';

  const STYLE = `
    .choix-ecran {
      display: inline-flex; align-items: center; white-space: nowrap;
      border: 1px solid var(--bord); border-radius: 6px; overflow: hidden; background: var(--panneau);
      font-family: var(--police); font-size: 15px;
    }
    .choix-ecran span { padding: 0 9px; font-weight: 600; color: var(--encre-douce); }
    .choix-ecran button {
      min-height: 0; margin: 0; padding: 6px 11px; border: 0; border-left: 1px solid var(--bord); border-radius: 0;
      background: transparent; color: var(--encre-douce); font: inherit; cursor: pointer;
    }
    .choix-ecran button:hover { background: var(--actif); }
    .choix-ecran button[aria-pressed="true"] { background: var(--accent); color: var(--sur-accent); font-weight: 600; }
    .choix-ecran button.choix-rideau { border-left-width: 3px; }
    .choix-ecran button.choix-rideau[aria-pressed="true"] { background: var(--encre); color: var(--parchemin); }
    .choix-ecran button.choix-rideau-message { padding: 6px 9px; }
    /* V2.6 — Menu du message du rideau (posé sur la page, sous le bouton ✎). */
    .rideau-menu {
      position: fixed; z-index: 1000; width: min(330px, calc(100vw - 16px)); box-sizing: border-box;
      padding: 12px 14px 14px; border: 1px solid var(--bord); border-top: 3px solid var(--titre); border-radius: 0 0 8px 8px; background: var(--panneau);
      box-shadow: var(--ombre); color: var(--encre);
      font: 15px var(--police); text-align: left;
    }
    .rideau-menu[hidden] { display: none; }
    .rideau-menu strong { display: block; margin-bottom: 6px; color: var(--encre-douce); }
    .rideau-modeles { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; margin-bottom: 8px; }
    .rideau-menu button {
      min-height: 0; margin: 0; padding: 5px 9px; border: 1px solid var(--bord-clair); border-radius: 6px; background: var(--panneau);
      color: var(--encre); font: inherit; text-align: left; white-space: normal; cursor: pointer; box-shadow: none;
    }
    .rideau-menu button:hover { background: var(--actif); }
    .rideau-menu button[aria-pressed="true"] { border-color: var(--bord); background: var(--actif); font-weight: 600; }
    .rideau-menu input {
      width: 100%; box-sizing: border-box; margin: 0 0 8px; padding: 6px 8px;
      border: 1px solid var(--bord); border-radius: 6px; font: inherit; background: var(--champ);
    }
    .rideau-menu-actions { display: flex; flex-wrap: wrap; gap: 6px; justify-content: flex-end; }
    .rideau-menu-actions button { text-align: center; }
    .rideau-menu-actions button.principal { background: var(--accent); border-color: var(--bord); color: var(--sur-accent); font-weight: 600; }`;

  // Messages tout prêts ('' : message par défaut de l'Écran).
  const MESSAGE_PAR_DEFAUT = 'La partie reprend dans un instant…';
  const MODELES = [
    '',
    '☕ Petite pause — on reprend dans 10 minutes',
    '🍽️ Pause repas — à tout à l\'heure !',
    '🎲 Le MJ prépare la suite…',
    '🏁 Fin de la séance — merci à tous !'
  ];

  // outils-communs.js est chargé par les trois pages MJ ; repli au cas où.
  const echapper = valeur => (window.ArcaneOutils
    ? window.ArcaneOutils.echapper(valeur)
    : String(valeur ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`));

  function injecterStyle() {
    if (document.getElementById('style-choix-ecran')) return;
    const style = document.createElement('style');
    style.id = 'style-choix-ecran';
    style.textContent = STYLE;
    document.head.appendChild(style);
  }

  function monter(conteneur, socket) {
    if (!conteneur) return;
    injecterStyle();
    conteneur.classList.add('choix-ecran');
    conteneur.setAttribute('role', 'group');
    conteneur.setAttribute('aria-label', "Affichage de l'Écran partagé");
    conteneur.title = "Ce qu'affiche l'Écran partagé";
    conteneur.innerHTML = `<span>Écran</span>
      <button type="button" data-ecran-vue="carte" aria-pressed="false">Carte</button>
      <button type="button" data-ecran-vue="tableau" aria-pressed="false">Tableau blanc</button>
      <button type="button" class="choix-rideau" data-ecran-rideau aria-pressed="false">Rideau</button>
      <button type="button" class="choix-rideau-message" data-ecran-rideau-message aria-haspopup="dialog" aria-expanded="false"
        title="Choisir le message affiché sur le rideau">✎</button>`;

    const afficher = vue => conteneur.querySelectorAll('[data-ecran-vue]')
      .forEach(bouton => bouton.setAttribute('aria-pressed', String(bouton.dataset.ecranVue === vue)));

    // V2.4 — Rideau : l'Écran masque tout tant qu'il est baissé.
    // V2.6 — Son message se choisit avec ✎ (modèles ou texte libre).
    const boutonRideau = conteneur.querySelector('[data-ecran-rideau]');
    let rideauBaisse = false;
    let messageRideau = '';
    const afficherRideau = (baisse, message) => {
      if (typeof baisse === 'boolean') rideauBaisse = baisse;
      if (typeof message === 'string') messageRideau = message;
      boutonRideau.setAttribute('aria-pressed', String(rideauBaisse));
      boutonRideau.textContent = rideauBaisse ? 'Rideau baissé' : 'Rideau';
      boutonRideau.title = `${rideauBaisse ? 'Lever' : 'Baisser'} le rideau : l'Écran n'affiche plus rien `
        + `(préparation d'une carte, créatures à placer). Message : « ${messageRideau || MESSAGE_PAR_DEFAUT} »`;
    };

    if (socket && typeof socket.on === 'function') {
      socket.on('ecranVue', ({ vue } = {}) => afficher(vue));
      socket.on('ecranReglages', (reglages = {}) => afficherRideau(reglages.rideau, reglages.rideauMessage));
    }
    fetch('/api/ecran').then(r => r.json()).then(etat => { afficher(etat.vue); afficherRideau(etat.rideau, etat.rideauMessage); }).catch(() => {});

    async function envoyerReglages(corps) {
      const reponse = await fetch('/api/ecran', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(corps)
      });
      const resultat = await reponse.json();
      if (!reponse.ok) throw new Error(resultat.message || `Erreur HTTP ${reponse.status}`);
      afficherRideau(resultat.rideau, resultat.rideauMessage);
      return resultat;
    }

    // --- Menu du message du rideau ---------------------------------------------
    const boutonMessage = conteneur.querySelector('[data-ecran-rideau-message]');
    const menu = document.createElement('div');
    menu.className = 'rideau-menu';
    menu.hidden = true;
    menu.setAttribute('role', 'dialog');
    menu.setAttribute('aria-label', 'Message du rideau');
    menu.innerHTML = `<strong>Message du rideau</strong>
      <div class="rideau-modeles">${MODELES.map((modele, i) => `<button type="button" data-modele="${i}">${
        echapper(modele || `${MESSAGE_PAR_DEFAUT} (par défaut)`)}</button>`).join('')}</div>
      <input type="text" maxlength="120" placeholder="Ou votre propre message…" aria-label="Message du rideau">
      <div class="rideau-menu-actions">
        <button type="button" data-menu="annuler">Annuler</button>
        <button type="button" data-menu="enregistrer">Enregistrer</button>
        <button type="button" data-menu="baisser" class="principal">Enregistrer et baisser</button>
      </div>`;
    document.body.appendChild(menu);
    const champ = menu.querySelector('input');
    const marquerModele = () => menu.querySelectorAll('[data-modele]').forEach(bouton =>
      bouton.setAttribute('aria-pressed', String(MODELES[bouton.dataset.modele] === champ.value.trim())));

    const fermerMenu = () => { menu.hidden = true; boutonMessage.setAttribute('aria-expanded', 'false'); };
    const ouvrirMenu = () => {
      champ.value = messageRideau;
      marquerModele();
      menu.querySelector('[data-menu="baisser"]').hidden = rideauBaisse;
      const r = boutonMessage.getBoundingClientRect();
      menu.hidden = false;
      menu.style.top = `${Math.round(r.bottom + 6)}px`;
      menu.style.left = `${Math.round(Math.max(8, Math.min(r.right - menu.offsetWidth, innerWidth - menu.offsetWidth - 8)))}px`;
      boutonMessage.setAttribute('aria-expanded', 'true');
      champ.focus();
    };
    boutonMessage.addEventListener('click', () => (menu.hidden ? ouvrirMenu() : fermerMenu()));
    menu.querySelectorAll('[data-modele]').forEach(bouton => bouton.addEventListener('click', () => {
      champ.value = MODELES[bouton.dataset.modele];
      marquerModele();
    }));
    champ.addEventListener('input', marquerModele);
    menu.addEventListener('click', async event => {
      const action = event.target.closest('[data-menu]')?.dataset.menu;
      if (!action) return;
      if (action === 'annuler') return fermerMenu();
      try {
        await envoyerReglages({ rideauMessage: champ.value, ...(action === 'baisser' ? { rideau: true } : {}) });
        fermerMenu();
      } catch (erreur) {
        alert(`Impossible d'enregistrer le message du rideau : ${erreur.message}`);
      }
    });
    champ.addEventListener('keydown', event => {
      if (event.key === 'Enter') menu.querySelector(rideauBaisse ? '[data-menu="enregistrer"]' : '[data-menu="baisser"]').click();
    });
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && !menu.hidden) fermerMenu(); });
    document.addEventListener('pointerdown', event => {
      if (!menu.hidden && !menu.contains(event.target) && !boutonMessage.contains(event.target)) fermerMenu();
    });

    boutonRideau.addEventListener('click', async () => {
      try {
        await envoyerReglages({ rideau: !rideauBaisse });
      } catch (erreur) {
        alert(`Impossible de changer le rideau de l'Écran : ${erreur.message}`);
      }
    });

    conteneur.querySelectorAll('[data-ecran-vue]').forEach(bouton => {
      bouton.addEventListener('click', async () => {
        // La vue et le rideau sont indépendants : on peut préparer l'autre vue
        // rideau baissé.
        try {
          const reponse = await fetch('/api/ecran', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ vue: bouton.dataset.ecranVue })
          });
          const resultat = await reponse.json();
          if (!reponse.ok) throw new Error(resultat.message || `Erreur HTTP ${reponse.status}`);
          afficher(resultat.vue);
          afficherRideau(resultat.rideau, resultat.rideauMessage);
        } catch (erreur) {
          alert(`Impossible de changer l'affichage de l'Écran : ${erreur.message}`);
        }
      });
    });
  }

  window.ArcaneChoixEcran = Object.freeze({ monter });
})();
