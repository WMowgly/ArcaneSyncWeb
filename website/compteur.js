// compteur.js
// ---------------------------------------------------------------------------
// V2.8 — PV et mana réglés en direct, partout de la même façon : − et + d'un
// point (rester appuyé défile), ou la valeur tapée dans la case. Dans la case,
// « -12 » ou « +5 » compte comme des dégâts ou un soin.
//
// Les appuis rapprochés partent en un seul envoi : une ligne au journal, et la
// vie bonus retirée en premier (ArcaneOutils.varier, etat-personnage.js).
//
// La page donne :
//   lire(cle, ressource)            -> { actuel, max, bonus }
//   envoyer(cle, ressource, envoi)  -> { variation }, { current } ou { bonus }
//   afficher(element, valeurs)      facultatif : redessine après un appui
// `cle` : le [data-cle] qui contient le compteur ; `ressource` : 'hp', 'mana'.
// ---------------------------------------------------------------------------
window.ArcaneCompteur = (() => {
  const DELAI_ENVOI = 450, DELAI_DEFILE = 420, PAS_DEFILE = 85;
  const attente = new Map();        // « cle|ressource » -> { variation, minuterie, envoyer }
  let appui = null;                 // bouton tenu enfoncé
  let differe = null;               // redessin reporté à la fin de l'appui
  let remplacement = false;         // la zone est en train d'être refaite
  let ignorerClic = false;          // le clic qui suit un appui maintenu
  const e = valeur => ArcaneOutils.echapper(valeur);
  const NOMS = { hp: 'PV', mana: 'mana' };

  /** Valeurs à montrer : celles de la page, plus les appuis pas encore envoyés. */
  function enJeu(cle, ressource, valeurs) {
    const v = attente.get(`${cle}|${ressource}`)?.variation || 0;
    return v ? { ...valeurs, ...ArcaneOutils.varier(valeurs, v) } : { bonus: 0, ...valeurs };
  }

  function html({ cle, ressource, nom = '', ...valeurs }) {
    const { actuel, max, bonus } = enJeu(cle, ressource, valeurs);
    const libelle = NOMS[ressource], qui = nom ? ` de ${e(nom)}` : '';
    const bouton = (pas, picto, classe) => `<button type="button" class="${classe}" data-pas="${pas}" aria-label="${pas > 0 ? 'Ajouter' : 'Retirer'} 1 : ${libelle}${qui}">${ArcaneOutils.picto(picto)}</button>`;
    return `<div class="compteur ${ressource}${ressource === 'hp' && max && actuel / max < .35 ? ' bas' : ''}" data-ressource="${ressource}">
      <span class="compteur-nom" title="${libelle}">${ArcaneOutils.picto(ressource === 'hp' ? 'pv' : 'mana')}</span>
      ${bouton(-1, 'retirer', 'gm-moins')}
      <span class="compteur-valeur"><input type="text" inputmode="numeric" autocomplete="off" data-champ="current" value="${actuel}" aria-label="${libelle}${qui}" title="Taper la valeur, ou -12 pour des dégâts">${
  ressource === 'hp' ? `<span class="vie-bonus"${bonus ? '' : ' hidden'}>+<input type="text" inputmode="numeric" autocomplete="off" data-champ="bonus" value="${bonus}" aria-label="Vie bonus${qui}"></span>` : ''}<span class="compteur-max">/${max}</span></span>
      ${bouton(1, 'ajouter', 'gm-plus')}
      ${ArcaneOutils.jauge({ actuel, max, bonus, classe: ressource })}</div>`;
  }

  /** Met à jour un compteur déjà dessiné, sans toucher aux boutons (l'un d'eux est peut-être tenu). */
  function majCompteur(element, { actuel, max, bonus = 0 }) {
    element.querySelector('[data-champ="current"]').value = actuel;
    const vie = element.querySelector('.vie-bonus');
    if (vie) { vie.hidden = !bonus; vie.querySelector('input').value = bonus; }
    element.classList.toggle('bas', element.dataset.ressource === 'hp' && max > 0 && actuel / max < .35);
    element.querySelector('.jauge').outerHTML = ArcaneOutils.jauge({ actuel, max, bonus, classe: element.dataset.ressource });
  }

  function partir(id) {
    const a = attente.get(id);
    if (!a) return;
    clearTimeout(a.minuterie);
    attente.delete(id);
    if (a.variation) a.envoyer(a.variation);
  }

  function relacher() {
    if (!appui) return;
    clearTimeout(appui.minuterie);
    const { defile, lieu } = appui;
    appui = null;
    if (defile) { ignorerClic = true; partir(lieu.id); }
    if (differe) { const suite = differe; differe = null; suite(); }
  }
  ['pointerup', 'pointercancel', 'blur'].forEach(nom => window.addEventListener(nom, relacher));

  function brancher(racine, { lire, envoyer, afficher = majCompteur }) {
    const situer = cible => {
      const element = cible.closest('[data-ressource]');
      const cle = cible.closest('[data-cle]')?.dataset.cle || '';
      return { element, cle, ressource: element.dataset.ressource, id: `${cle}|${element.dataset.ressource}` };
    };
    const avancer = (lieu, pas) => {
      const avant = enJeu(lieu.cle, lieu.ressource, lire(lieu.cle, lieu.ressource));
      const apres = ArcaneOutils.varier(avant, pas);
      if (apres.actuel === avant.actuel && apres.bonus === avant.bonus) return;
      const a = attente.get(lieu.id) || { variation: 0 };
      clearTimeout(a.minuterie);
      a.variation += pas;
      a.envoyer = variation => envoyer(lieu.cle, lieu.ressource, { variation });
      if (!appui) a.minuterie = setTimeout(() => partir(lieu.id), DELAI_ENVOI);
      attente.set(lieu.id, a);
      afficher(lieu.element, { max: avant.max, ...apres });
    };
    racine.addEventListener('pointerdown', event => {
      const bouton = event.target.closest('[data-pas]');
      if (!bouton || event.button > 0) return;
      ignorerClic = false;
      const lieu = situer(bouton);
      const defiler = () => {
        if (!appui) return;
        appui.defile = true;
        avancer(lieu, Number(bouton.dataset.pas));
        appui.minuterie = setTimeout(defiler, PAS_DEFILE);
      };
      appui = { lieu, defile: false, minuterie: setTimeout(defiler, DELAI_DEFILE) };
    });
    racine.addEventListener('contextmenu', event => { if (event.target.closest('[data-pas]')) event.preventDefault(); });
    racine.addEventListener('click', event => {
      const bouton = event.target.closest('[data-pas]');
      if (!bouton) return;
      event.stopPropagation();
      if (ignorerClic) { ignorerClic = false; return; }
      avancer(situer(bouton), Number(bouton.dataset.pas));
    });

    // Valeur tapée : enregistrée avec Entrée ou en quittant la case.
    racine.addEventListener('focusin', event => { if (event.target.matches('[data-champ]')) event.target.select(); });
    racine.addEventListener('keydown', event => {
      if (!event.target.matches('[data-champ]')) return;
      if (event.key === 'Enter') event.target.blur();
      if (event.key === 'Escape') { event.target.value = event.target.defaultValue; event.target.blur(); }
    });
    racine.addEventListener('focusout', event => {
      const champ = event.target;
      if (remplacement || !champ.matches?.('[data-champ]')) return;
      const lieu = situer(champ);
      partir(lieu.id);
      const texte = champ.value.trim().replace('−', '-');
      const valeurs = lire(lieu.cle, lieu.ressource);
      const avant = champ.dataset.champ === 'bonus' ? valeurs.bonus : valeurs.actuel;
      if (!/^[+-]?\d{1,4}$/.test(texte) || texte === String(avant)) { afficher(lieu.element, valeurs); return; }
      const n = Number(texte);
      if (champ.dataset.champ === 'bonus') envoyer(lieu.cle, lieu.ressource, { bonus: Math.max(0, n) });
      else if (/^[+-]/.test(texte)) envoyer(lieu.cle, lieu.ressource, { variation: n });
      else envoyer(lieu.cle, lieu.ressource, { current: Math.min(valeurs.max, n) });
    });
  }

  /**
   * Refait une zone sans gêner : la case en cours de saisie garde son texte et
   * le curseur, et rien ne bouge tant qu'un bouton est tenu.
   */
  function redessiner(zone, dessiner) {
    if (appui) { differe = () => redessiner(zone, dessiner); return; }
    const actif = zone.contains(document.activeElement) && document.activeElement.matches('[data-champ]') ? document.activeElement : null;
    const garde = actif && { cle: actif.closest('[data-cle]')?.dataset.cle, ressource: actif.closest('[data-ressource]').dataset.ressource, champ: actif.dataset.champ, texte: actif.value, modifie: actif.value !== actif.defaultValue };
    remplacement = true;
    try { dessiner(); } finally { remplacement = false; }
    if (!garde) return;
    const champ = zone.querySelector(`[data-cle="${CSS.escape(garde.cle || '')}"] [data-ressource="${garde.ressource}"] [data-champ="${garde.champ}"]`);
    if (!champ) return;
    champ.focus({ preventScroll: true });
    if (garde.modifie) { champ.value = garde.texte; champ.setSelectionRange(garde.texte.length, garde.texte.length); }
  }

  /** Corps à envoyer au serveur pour `envoi` (personnage ou créature). */
  const corps = (ressource, envoi) => (envoi.bonus !== undefined ? { bonus_vie: envoi.bonus } : { [ressource]: envoi });
  /** Fiche après `envoi`, affichée avant la réponse du serveur. */
  function appliquer(fiche, ressource, envoi, { actuel, max, bonus }) {
    if (envoi.bonus !== undefined) { fiche.bonus_vie = envoi.bonus; return; }
    const apres = envoi.variation !== undefined ? ArcaneOutils.varier({ actuel, max, bonus }, envoi.variation) : { actuel: envoi.current, bonus };
    fiche[ressource] = { ...fiche[ressource], current: apres.actuel };
    if (ressource === 'hp') fiche.bonus_vie = apres.bonus;
  }

  // Un appui pas encore envoyé part quand même si on quitte la page.
  window.addEventListener('pagehide', () => [...attente.keys()].forEach(partir));

  return Object.freeze({ enJeu, html, brancher, redessiner, corps, appliquer });
})();
