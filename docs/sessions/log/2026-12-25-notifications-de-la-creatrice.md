# 2026-12-25 — Les notifications et le matin de la créatrice (ADR 0202 et 0042 § 7, avenants)

**Quoi** : sa carte « Hier » et sa notification du matin ; la première vente du jour sonne, les autres tiennent dans un bandeau muet ; sa page Notifications (pause, ventes, matin, discrétion) ; sa liste avec les mots envoyés, les ventes d'un jour sur une ligne ; le chiffre sur l'icône.

**Preuves** : tests du domaine, des routes et des tâches (Postgres), des écrans et du service worker ; écrans relus à 390, 360 et 1 440 px, Nuit et Jour, sur des données inventées.

**À relire par Sécurité** : un accès de plus par le rôle de service (`modules/morning-brief`, plafond de 307 à 308), la tâche du matin listant les comptes des créatrices, identifiants seuls, en lecture.

**Reste** : le regroupement des demandes en un moment du jour, les textes « payé », « annulé », « pour ce soir », les réponses aux stories et l'absence, après les chantiers en cours. Rien n'a été essayé sur un vrai iPhone : à vérifier, un bandeau remplacé y reste-t-il muet.

**Découvertes** : aucune.
