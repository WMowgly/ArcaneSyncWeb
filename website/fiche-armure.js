// fiche-armure.js
// ---------------------------------------------------------------------------
// V2.8 — Les trois états d'une armure sur la fiche et à la création : dessin,
// effet et durabilité, remplie avec celle du livre (4 ou 7 points selon le type)
// et modifiable à la main. Les calculs sont dans armures.js.
//
//   ArcaneFicheArmure.creer({ conteneur, type, max, actuel, enPartie })
//     champs `type`, `max`, `actuel` : ceux de la page, tenus à jour ici.
//     → { afficher(paliers) après le chargement, rafraichir(), paliers() }
// ---------------------------------------------------------------------------
(function () {
  const A = window.ArcaneArmures;
  const entier = champ => Math.max(0, parseInt(champ.value, 10) || 0);

  function creer({ conteneur, type, max, actuel, enPartie = false }) {
    let bonus = [0, 0, 0];   // écart de chaque état avec la durabilité du livre
    const armure = () => ({ type: type.value, paliers: bonus, durabilite: { max: entier(max), current: entier(actuel) } });

    /** Écrit la durabilité dans les champs de la page, qui l'enregistre. */
    function ecrire(durabilite) {
      if (!durabilite) return;
      max.value = durabilite.max ?? 0;
      actuel.value = durabilite.current ?? 0;
      actuel.dispatchEvent(new Event('input', { bubbles: true }));
    }

    function dessiner() {
      const etat = A.etat(armure());
      if (!etat.usure) {
        conteneur.innerHTML = etat.categorie === 'legere'
          ? `<article class="palier-fiche actuel">${A.dessin(armure(), 0)}<div><h3>Parfait état</h3><p>Une armure légère ne s'use pas : elle reste toujours dans cet état.</p></div></article>`
          : '<p class="note-etat-partie">Choisis un type d\'armure pour voir ses états.</p>';
        return;
      }
      conteneur.innerHTML = etat.paliers.map((p, i) => `<article class="palier-fiche" data-palier="${i}">
          ${A.dessin(armure(), i)}
          <div><h3 class="ton-${A.STADES[i].ton}">${p.nom}</h3><p>${p.effet}</p>
            <div class="palier-compte"><label>Durabilité <input type="number" min="1" max="99" value="${p.taille}" data-durabilite="${i}"></label></div>
            ${enPartie ? '<p class="palier-reste" data-reste></p><button type="button" data-passer>Mettre dans cet état</button>' : ''}</div>
        </article>`).join('');
      rafraichir();
    }

    /** Met à jour les nombres sans toucher au champ en cours de saisie. */
    function rafraichir() {
      const etat = A.etat(armure());
      const cartes = [...conteneur.querySelectorAll('[data-palier]')];
      if (cartes.length !== etat.paliers.length) { if (etat.paliers.length || cartes.length) dessiner(); return; }
      cartes.forEach((carte, i) => {
        const p = etat.paliers[i], ici = enPartie && etat.stade === i;
        carte.classList.toggle('actuel', ici);
        const champ = carte.querySelector('[data-durabilite]');
        if (champ !== document.activeElement) champ.value = p.taille;
        if (!enPartie) return;
        carte.querySelector('[data-reste]').textContent = ici ? `État actuel, il reste ${p.reste}/${p.taille}` : etat.stade > i ? 'État dépassé' : '';
        carte.querySelector('[data-passer]').hidden = ici;
      });
    }

    // À la sortie du champ, pas à chaque chiffre : « 12 » ne passe pas par « 1 ».
    conteneur.addEventListener('change', evenement => {
      const champ = evenement.target.closest('[data-durabilite]');
      if (!champ) return;
      const i = champ.dataset.durabilite, palier = A.etat(armure()).paliers[i];
      champ.value = Math.min(99, Math.max(1, parseInt(champ.value, 10) || palier.taille));
      const voulu = [...bonus];
      voulu[i] = champ.value - palier.base;
      const suite = A.avecBonus(armure(), voulu);
      bonus = suite.paliers;
      ecrire(suite.durabilite);
      rafraichir();
    });
    conteneur.addEventListener('click', evenement => {
      const carte = evenement.target.closest('[data-passer]')?.closest('[data-palier]');
      if (!carte) return;
      const tailles = A.etat(armure()).paliers.map(p => p.taille);
      ecrire({ max: entier(max), current: tailles.slice(Number(carte.dataset.palier)).reduce((a, b) => a + b, 0) });
      rafraichir();
    });
    // Changer de type donne une armure neuve, avec la durabilité du livre.
    type.addEventListener('change', () => {
      const base = A.DURABILITE[A.categorie({ type: type.value })] || 0;
      bonus = [0, 0, 0];
      ecrire({ max: base, current: base });
      dessiner();
    });
    actuel.addEventListener('input', rafraichir);

    return {
      afficher(paliers) { bonus = A.bonusPaliers({ paliers }); dessiner(); },
      rafraichir,
      paliers: () => bonus
    };
  }

  window.ArcaneFicheArmure = Object.freeze({ creer });
})();
