document.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(window.location.search);

  // Page intégrée dans l'Écran partagé : pas de barre de navigation.
  if (params.get('embed') === '1') return;

  // -------------------------------------------------------------------------
  // Interface courante : MJ, Joueur ou Écran.
  //
  // La page ouverte fait foi quand elle appartient à une seule interface
  // (une page MJ affiche toujours la barre MJ). Pour les pages partagées
  // (création de personnage, tableau blanc sans contexte), on reprend le
  // choix fait sur l'accueil, mémorisé dans ce navigateur.
  // -------------------------------------------------------------------------
  const avecCarte = window.ArcaneFonctions?.carteEtTableau !== false;   // fonctions.js
  const page = window.location.pathname.split('/').pop() || 'index.html';
  const playerId = params.get('PlayerId');
  const PAGES_MJ = ['mj.html', 'map.html', 'modification.html'];
  const PAGES_JOUEUR = ['selecte_player.html', 'interface_jeu.html', 'fiche_perso.html'];

  let choixMemorise = null;
  try { choixMemorise = localStorage.getItem('arcanesync-interface'); } catch (_) {}

  let iface;
  if (PAGES_MJ.includes(page) || (page === 'tableau.html' && params.get('role') === 'mj')) iface = 'mj';
  else if (PAGES_JOUEUR.includes(page) || playerId) iface = 'joueur';
  else iface = ['mj', 'joueur', ...(avecCarte ? ['ecran'] : [])].includes(choixMemorise) ? choixMemorise : 'joueur';

  try { localStorage.setItem('arcanesync-interface', iface); } catch (_) {}

  const id = playerId ? encodeURIComponent(playerId) : '';
  const LIENS = {
    mj: [
      ['index.html', 'Accueil', 'accueil'],
      ['mj.html', 'MJ', 'combat'],
      ['map.html', 'Carte (MJ)'],
      ['tableau.html?role=mj', 'Tableau blanc'],
      ['modification.html', 'Données de jeu', 'sorts']
    ],
    // Joueur : choix du personnage tant qu'aucun n'est ouvert ; ensuite,
    // uniquement les menus de CE personnage.
    joueur: playerId
      ? [
          ['index.html', 'Accueil', 'accueil'],
          [`interface_jeu.html?PlayerId=${id}`, 'Jeu', 'armes'],
          [`fiche_perso.html?PlayerId=${id}`, 'Fiche', 'fiche'],
          [`tableau.html?role=player&PlayerId=${id}`, 'Tableau blanc']
        ]
      : [
          ['index.html', 'Accueil', 'accueil'],
          ['selecte_player.html', 'Personnages', 'personnage'],
          ['create_player.html', 'Créer un personnage', 'ajouter']
        ],
    ecran: [
      ['index.html', 'Accueil', 'accueil'],
      ['ecran.html', 'Écran']
    ]
  };

  const PAGES_CARTE = ['map.html', 'tableau.html', 'ecran.html'];
  const liens = LIENS[iface]
    .filter(([href]) => avecCarte || !PAGES_CARTE.includes(href.split('?')[0]))
    .map(([href, libelle, picto]) => {
      const actif = href.split('?')[0] === page ? ' class="actif" aria-current="page"' : '';
      return `<a href="${href}"${actif}>${picto && window.ArcaneOutils ? window.ArcaneOutils.picto(picto, 'devant') : ''}${libelle}</a>`;
    })
    .join('');

  const navbar = document.createElement('div');
  navbar.className = 'navbar-container';
  navbar.innerHTML = `
    <div class="navbar">
      <button type="button" class="navbar-toggle" id="js-navbar-toggle" aria-label="Menu" aria-controls="js-menu" aria-expanded="false">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
      </button>
      <nav class="navbar-links" id="js-menu" data-interface="${iface}" aria-label="Menu">${liens}</nav>
      <div class="navbar-options" id="js-options"></div>
    </div>
  `;
  document.body.insertBefore(navbar, document.body.firstChild);
  // Thème de cet appareil ; le MJ règle aussi celui de la télé (et de l'Écran).
  window.ArcaneOutils?.monterOptions(document.getElementById('js-options'), { themeTele: iface === 'mj', themeEcran: iface === 'mj' && avecCarte });

  // Petit écran : le bouton déplie les liens sous la barre (styles : style.css).
  const bouton = document.getElementById('js-navbar-toggle');
  bouton.addEventListener('click', () => {
    bouton.setAttribute('aria-expanded', String(document.getElementById('js-menu').classList.toggle('active')));
  });
});
