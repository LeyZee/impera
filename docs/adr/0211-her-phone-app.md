# 0211. L'appli de la modèle au téléphone : quatre pages et « + », une chose à la fois

Statut : accepted (« Ok maquette, code-la », Charles, 24/12/2026, 23 h 19 heure de Paris ; numéro provisoire, à confirmer à la fusion)
Date : 2026-12-24
Précise : l'ADR 0042 § 8 (son espace), la navigation validée le 06/12 (Contenu était un onglet), l'ADR 0055 § 8 et l'ADR 0163 § 5 (Contenu et son coffre).

## Contexte

Son espace reprenait au téléphone la mise en page du CRM. La même demande de l'agence apparaissait à plusieurs endroits, certaines pages faisaient près de trois écrans, et rien ne glissait ni ne se refermait comme dans une application. Charles veut « une vraie application sur téléphone », où elle a envie de se promener.

## Décision

1. **Sous 820 px, et pour elle seule**, ses pages sont celles de `apps/web/src/her-phone/`. Au-dessus, rien ne change. Les règles métier, les lectures et les envois restent ceux des écrans d'ordinateur : seul l'écran diffère.
2. **Sa barre** : Aujourd'hui, Semaine, **+**, Gains, Moi. « + » n'est pas une page : il ouvre ce que l'agence attend et de quoi envoyer autre chose, par-dessus la page où elle est. L'onglet s'appelle Gains sur tous les écrans, ex Chiffres.
3. **Un fait, un endroit.** Ce qui l'attend est dans « Pour toi » (Aujourd'hui), une carte à la fois : le retard, puis qui attend sa réponse, puis le jour. « Mes contenus », dans Moi, ne montre que ce qui est parti de chez elle.
4. **Une page s'ouvre par-dessus et se referme** : bouton retour, nom de la page au centre, sans onglets. `PageHeader` le fait seul dans son appli (`useHerApp`). Une fenêtre est une feuille qui monte du bas et se tire vers le bas.
5. **Les gestes sont un raccourci, jamais le seul chemin** : pousser une ligne vers la droite la coche, son bouton aussi. Les mouvements s'éteignent si le téléphone demande moins d'animations.
6. **Premier lancement, une chose par écran** : dans le navigateur, mettre Impera sur le téléphone et l'ouvrir depuis son icône ; puis l'ouverture par le visage ou le doigt ; puis les notifications. Chaque écran a « Plus tard ». Tant qu'elle n'a pas fini, l'accueil n'est pas marqué vu : l'appli installée le reprend.
7. **Jetons propres à son téléphone** : arrondis plus grands et boutons en pilule, posés sur `:root[data-app='creator']`. Aucun autre rôle ne les reçoit.

## Conséquences

- L'appli n'est pas sur l'App Store : elle s'installe depuis le navigateur. Un iPhone ne donne les notifications qu'à l'icône.
- Un nouvel écran pour elle se regarde aux deux largeurs. Une nouvelle chose à faire devient une carte de `her-phone/today/cards.ts`, jamais une section de plus.
