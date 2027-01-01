// jets.js
// ---------------------------------------------------------------------------
// V2.8 — Jets de dés : liste de la table (Interface de Jeu, page MJ) et
// fenêtre de jet du joueur. Les règles sont appliquées par le serveur
// (des.js, stress.js) ; cette page n'affiche le seuil que pour information.
//
// À charger après outils-communs.js, avec jets.css.
// ---------------------------------------------------------------------------
window.ArcaneJets = (() => {
  const e = ArcaneOutils.echapper;
  const STATS = [
    ['force', 'Force'], ['dexterite', 'Dextérité'], ['magie', 'Magie'], ['constitution', 'Constitution'],
    ['charisme', 'Charisme'], ['perception', 'Perception'], ['chance', 'Chance'], ['intelligence', 'Intelligence']
  ];
  const nomStat = cle => STATS.find(([c]) => c === cle)?.[1] || '';
  const ISSUES = {
    'reussite-critique': ['Réussite critique', 'reussite critique'], reussite: ['Réussite', 'reussite'],
    echec: ['Échec', 'echec'], 'echec-critique': ['Échec critique', 'echec critique']
  };
  const ETATS_AGONIE = { stabilise: 'Stabilisé', mort: 'Mort' };
  const estReussite = issue => issue === 'reussite' || issue === 'reussite-critique';
  const signe = n => `${n < 0 ? '−' : '+'} ${Math.abs(n)}`;

  const etiquetteIssue = issue => (ISSUES[issue] ? `<span class="jet-issue ${ISSUES[issue][1]}">${ISSUES[issue][0]}</span>` : '');

  /** « seuil 65, soit 60 + 10 − 5 de stress » ; vide si le seuil n'est pas transmis. */
  function detailSeuil(jet) {
    if (jet.seuil === undefined) return '';
    const calcul = [jet.valeur, jet.modificateur ? signe(jet.modificateur) : '', jet.stress ? `− ${jet.stress} de stress` : ''].filter(v => v !== '' && v !== undefined);
    return calcul.length > 1 ? `seuil ${jet.seuil}, soit ${calcul.join(' ')}` : `seuil ${jet.seuil}`;
  }

  /**
   * Règle de 1 à 100 : la zone réussie, ce que le stress ou un malus en a
   * retiré (hachuré), les critiques aux deux bouts, et le dé une fois lancé.
   */
  function regle({ seuil, valeur = seuil, resultat, issue }) {
    const borner = n => Math.max(5, Math.min(95, Number(n) || 0));
    const reussi = borner(seuil);
    const perdu = Math.max(0, borner(valeur) - reussi);
    const texte = `Réussite de 1 à ${reussi}${resultat === undefined ? '' : `, dé à ${resultat}`}`;
    return `<div class="jet-regle" role="img" aria-label="${texte}">
      <div class="jet-piste"><span class="zone" style="width:${reussi}%"></span>
        ${perdu ? `<span class="perdu" style="left:${reussi}%;width:${perdu}%"></span>` : ''}
        <span class="bout bon"></span><span class="bout mauvais"></span></div>
      ${resultat === undefined ? '' : `<span class="de ${estReussite(issue) ? 'reussite' : 'echec'}" style="left:${resultat - 0.5}%"></span>`}
      <div class="jet-graduations"><span>1</span><span>100</span></div></div>`;
  }

  function detailDes(jet) {
    const des = (jet.des || []).map(d => `${d.valeurs.length}d${d.faces} : ${d.valeurs.join(', ')}`).join(' ; ');
    return [jet.formule, jet.maximum ? 'dégâts maximum' : des].filter(Boolean).join(' → ');
  }

  /** Une ligne de la liste. `complement(jet)` : HTML ajouté par la page MJ. */
  function ligne(jet, complement) {
    const heure = new Date(jet.le).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const stat = nomStat(jet.stat);
    const titre = jet.libelle ? `${jet.libelle}${stat ? ` (${stat})` : jet.type === 'degats' ? ', dégâts' : ''}` : stat || (jet.type === 'degats' ? 'Dés' : 'Jet');
    const details = jet.type === 'degats' ? [detailDes(jet)] : [
      detailSeuil(jet),
      jet.mode === 'avantage' ? `avantage : ${jet.tirages.join(' et ')}` : jet.mode === 'desavantage' ? `désavantage : ${jet.tirages.join(' et ')}` : '',
      jet.sansJet ? 'sans jet' : '',
      jet.mana?.cout ? `${jet.mana.depense} mana` : '',
      ETATS_AGONIE[jet.etat] || ''
    ];
    if (jet.saisi) details.push('vrais dés');
    const detail = details.filter(Boolean).map(d => `<span>${e(d)}</span>`).join('');
    return `<li class="${jet.cache ? 'jet-cache' : ''}" data-jet="${e(jet.id)}"><time>${heure}</time>
      <span class="jet-texte"><strong>${e(jet.auteur?.nom)}</strong> ${e(titre)}${jet.cache ? ' 🙈 caché' : ''}
        ${detail ? `<span class="jet-detail">${detail}</span>` : ''}</span>
      <span class="jet-resultat">${e(jet.type === 'degats' ? jet.total : jet.resultat ?? '')}</span><span class="jet-verdict">${etiquetteIssue(jet.issue)}</span>
      ${complement ? complement(jet) : ''}</li>`;
  }

  /** Du plus récent au plus ancien. */
  function afficher(element, jets, { nombre = 30, complement } = {}) {
    element.innerHTML = jets.length
      ? jets.slice(-nombre).reverse().map(jet => ligne(jet, complement)).join('')
      : '<li class="jets-vide">Aucun jet pour l\'instant.</li>';
  }

  async function envoyer(methode, route, corps) {
    let reponse;
    try {
      reponse = await fetch(route, { method: methode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps || {}) });
    } catch (_) { throw new Error('Le serveur ne répond pas.'); }
    const donnees = await reponse.json().catch(() => ({}));
    if (!reponse.ok) throw new Error(donnees.message || `Erreur HTTP ${reponse.status}`);
    return donnees;
  }

  const lancer = corps => envoyer('POST', '/api/jets', corps).then(r => r.jet);

  // -----------------------------------------------------------------
  // Fenêtre de jet du joueur.
  //
  // `contexte()` donne l'état courant : { playerId, stats, mana, stress,
  // jeton }. `demande` : { type, titre, stat, choixStat, libelle, formule,
  // sort, cout, note, maximum }.
  // -----------------------------------------------------------------
  function creerFenetre(contexte) {
    const fenetre = document.createElement('dialog');
    fenetre.className = 'jet-fenetre';
    fenetre.setAttribute('aria-labelledby', 'jet-titre');
    document.body.appendChild(fenetre);
    let demande = null;
    const $ = nom => fenetre.querySelector(`[data-j="${nom}"]`);
    const entier = nom => Math.round(Number($(nom)?.value)) || 0;

    const surD100 = () => demande.type !== 'degats' && demande.type !== 'agonie';

    function cadre(contenu) {
      fenetre.innerHTML = `<h2 id="jet-titre">${e(demande.titre)}</h2>
        <button type="button" class="jet-fermer" data-j="fermer" aria-label="Fermer">×</button>${contenu}
        <p class="jet-erreur" data-j="erreur" role="alert"></p>`;
      $('fermer').addEventListener('click', () => fenetre.close());
    }

    const vraisDes = (champs, libelle) => `<details class="jet-vrais-des"><summary>J'ai lancé de vrais dés</summary>
      <div>${champs}<button type="button" data-j="valider">${libelle}</button></div></details>`;

    function afficherFormulaire() {
      const { jeton } = contexte();
      if (demande.type === 'agonie') {
        cadre(`<p class="jet-seuil"><strong>50</strong> ou moins</p>${regle({ seuil: 50 })}
          <p class="jet-note">Jet neutre : ni modificateur, ni stress. Un critique compte double.</p>
          <button type="button" class="jet-principal" data-j="lancer">🎲 Lancer le dé d'agonie</button>
          ${vraisDes('<input type="number" data-j="de1" min="1" max="100" inputmode="numeric" aria-label="Résultat du dé">', 'Valider')}`);
      } else if (demande.type === 'degats') {
        cadre(`<label>Dés à lancer <input type="text" data-j="formule" maxlength="60" value="${e(demande.formule)}"></label>
          <p class="jet-note">Ajoutez ici vos dés de maîtrise et vos bonus, par exemple 1d8 + 1d6 + 2.</p>
          <label class="case"><input type="checkbox" data-j="maximum" ${demande.maximum ? 'checked' : ''}> Réussite critique : dégâts maximum</label>
          <button type="button" class="jet-principal" data-j="lancer">🎲 Lancer les dégâts</button>
          ${vraisDes('<input type="number" data-j="total" min="0" max="9999" inputmode="numeric" aria-label="Total des dés">', 'Valider le total')}
          <p class="jet-note">Le MJ applique ensuite les dégâts à la cible.</p>`);
      } else {
        cadre(`${demande.choixStat ? `<label>Caractéristique <select data-j="stat">${STATS.map(([cle, nom]) =>
            `<option value="${cle}" ${cle === demande.stat ? 'selected' : ''}>${nom}</option>`).join('')}</select></label>` : ''}
          <div data-j="zone-jet">
            <div data-j="seuil"></div>
            <label>Modificateur <span class="jet-pas"><button type="button" data-pas="-5" aria-label="Retirer 5">−5</button>
              <input type="number" data-j="modificateur" min="-100" max="100" step="5" value="0">
              <button type="button" data-pas="5" aria-label="Ajouter 5">+5</button></span></label>
            <label>Situation <select data-j="situation"><option value="normale">Normale</option><option value="avantage">Avantage</option>
              <option value="desavantage">Désavantage</option></select></label>
            ${jeton.impose ? '<p class="jet-alerte">Le MJ utilise votre désavantage sur ce jet.</p>' : ''}
            ${jeton.avantage ? `<label class="case"><input type="checkbox" data-j="utiliser"> Utiliser mon avantage${jeton.impose ? ' pour l\'annuler' : ''}</label>` : ''}
          </div>
          ${demande.type === 'sort' ? `<label>Coût en mana <input type="number" data-j="cout" min="0" max="999" value="${Number(demande.cout) || 0}"></label>
            <p class="jet-note">${demande.note ? `${e(demande.note)} ` : ''}Si le sort rate, la moitié du mana est dépensée.</p>
            <label class="case"><input type="checkbox" data-j="sansjet"> Ce sort touche sans jet</label>` : ''}
          <button type="button" class="jet-principal" data-j="lancer">🎲 Lancer 1d100</button>
          <div data-j="zone-vrais"></div>`);
        $('zone-vrais').innerHTML = vraisDes(`<input type="number" data-j="de1" min="1" max="100" inputmode="numeric" aria-label="Premier dé">
          <input type="number" data-j="de2" min="1" max="100" inputmode="numeric" aria-label="Second dé">`, 'Valider');
        fenetre.querySelectorAll('input, select').forEach(champ => champ.addEventListener('input', actualiser));
        fenetre.querySelectorAll('[data-pas]').forEach(bouton => bouton.addEventListener('click', () => {
          $('modificateur').value = Math.max(-100, Math.min(100, entier('modificateur') + Number(bouton.dataset.pas)));
          actualiser();
        }));
        actualiser();
      }
      $('lancer').addEventListener('click', () => envoyerJet(false));
      $('valider').addEventListener('click', () => envoyerJet(true));
      fenetre.querySelectorAll('.jet-vrais-des input').forEach(champ =>
        champ.addEventListener('keydown', event => { if (event.key === 'Enter') envoyerJet(true); }));
    }

    const deuxDes = () => {
      const { jeton } = contexte();
      const situation = $('situation').value;
      return (situation === 'avantage' || Boolean($('utiliser')?.checked)) !== (situation === 'desavantage' || jeton.impose);
    };

    function actualiser() {
      const { stats, stress } = contexte();
      const stat = $('stat')?.value || demande.stat;
      const valeur = Number(stats?.[stat]) || 0;
      const modificateur = entier('modificateur');
      const malus = stress?.malus || 0;
      const calcul = [`${nomStat(stat)} ${valeur}`, modificateur ? signe(modificateur) : '', malus ? `− ${malus} de stress` : ''].filter(Boolean).join(' ');
      const seuil = Math.max(0, valeur + modificateur - malus);
      $('seuil').innerHTML = `<p class="jet-seuil"><strong>${seuil}</strong> ou moins <small>${e(calcul)}</small></p>${regle({ seuil, valeur })}`;
      $('de2').hidden = !deuxDes();
      const sansJet = Boolean($('sansjet')?.checked);
      $('zone-jet').hidden = sansJet;
      $('zone-vrais').hidden = sansJet;
      $('lancer').textContent = sansJet ? '✨ Lancer le sort' : deuxDes() ? '🎲 Lancer deux d100' : '🎲 Lancer 1d100';
    }

    function corpsDuJet(vrais) {
      const corps = { type: demande.type, playerId: contexte().playerId, libelle: demande.libelle || '' };
      const lire = nom => {
        const n = Number($(nom).value);
        if ($(nom).value === '' || !Number.isInteger(n)) throw new Error('Saisissez le résultat de vos dés.');
        return n;
      };
      if (demande.type === 'degats') {
        corps.formule = $('formule').value;
        if (vrais) corps.total = lire('total');
        else corps.maximum = $('maximum').checked;
        return corps;
      }
      if (surD100()) {
        corps.stat = $('stat')?.value || demande.stat;
        corps.modificateur = entier('modificateur');
        corps.situation = $('situation').value;
        corps.utiliserAvantage = Boolean($('utiliser')?.checked);
        if (demande.type === 'attaque') corps.formule = demande.formule || '';
        if (demande.type === 'sort') {
          corps.sort = demande.sort;
          corps.cout = entier('cout');
          corps.sansJet = $('sansjet').checked;
        }
      }
      if (vrais) corps.valeurs = surD100() && deuxDes() ? [lire('de1'), lire('de2')] : [lire('de1')];
      return corps;
    }

    async function envoyerJet(vrais) {
      const boutons = [$('lancer'), $('valider')];
      $('erreur').textContent = '';
      try {
        const corps = corpsDuJet(vrais);
        boutons.forEach(b => { b.disabled = true; });
        afficherResultat(await lancer(corps));
      } catch (erreur) {
        boutons.forEach(b => { b.disabled = false; });
        $('erreur').textContent = erreur.message;
      }
    }

    function afficherResultat(jet) {
      const suite = (jet.type === 'attaque' || jet.type === 'sort') && estReussite(jet.issue) && (jet.type === 'attaque' || /\d/.test(jet.formule || ''));
      const nombre = jet.type === 'degats' ? jet.total : jet.resultat;
      const detail = (jet.type === 'degats' ? [detailDes(jet)] : [detailSeuil(jet), jet.tirages?.length > 1 ? `dés : ${jet.tirages.join(' et ')}` : '']).filter(Boolean);
      const gain = jet.issue === 'reussite-critique' && surD100() && !jet.sansJet ? 'Vous gagnez un avantage.'
        : jet.issue === 'echec-critique' && surD100() ? 'Vous recevez un désavantage : le MJ choisira quand l\'utiliser.' : '';
      cadre(`<div class="jet-bilan" role="status">
          ${nombre !== undefined ? `<span class="jet-nombre">${e(nombre)}</span>` : ''}${etiquetteIssue(jet.issue)}
          ${jet.resultat !== undefined && jet.seuil !== undefined ? regle(jet) : ''}
          ${detail.map(d => `<p class="jet-note">${e(d)}</p>`).join('')}
          ${jet.mana?.cout ? `<p>🔷 ${jet.mana.depense} mana dépensé</p>` : ''}
          ${ETATS_AGONIE[jet.etat] ? `<p><strong>${ETATS_AGONIE[jet.etat]}</strong></p>` : ''}
          ${gain ? `<p>${gain}</p>` : ''}</div>
        ${suite ? '<button type="button" class="jet-principal" data-j="suite">🎲 Lancer les dégâts</button>' : ''}`);
      $('suite')?.addEventListener('click', () => ouvrir({
        type: 'degats', titre: `🎲 Dégâts : ${jet.libelle}`, libelle: jet.libelle, formule: jet.formule || '', maximum: jet.issue === 'reussite-critique'
      }));
      ($('suite') || $('fermer')).focus();
    }

    function ouvrir(nouvelle) {
      demande = nouvelle;
      afficherFormulaire();
      if (!fenetre.open) fenetre.showModal();
      $('lancer').focus();
    }

    return { ouvrir, fenetre };
  }

  return { STATS, nomStat, afficher, envoyer, lancer, creerFenetre };
})();
