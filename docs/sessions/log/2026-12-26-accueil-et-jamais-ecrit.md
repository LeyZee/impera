# 2026-12-26 — L'accueil écrit dans Reveal depuis Impera, et la liste « Jamais écrit » — review
Fait : sur « L'arrivée d'un fan », les trois messages de bienvenue sont lus dans Reveal avec la clé d'agence, comparés à ceux d'Impera, remplacés, coupés ou remis d'un geste du propriétaire, puis relus. Dans Messages, un choix « Jamais écrit » liste les abonnés qui n'ont ni écrit ni touché une phrase, chez l'agence et chez le chatteur en poste ; partir leur écrire prend la main, lue ou laissée ensuite. Tout contre le faux Reveal.
Pas fait : écouter un vocal dans le choix du média ; envoyer au coffre de Reveal un vocal déposé dans Impera ; relire l'accueil à heure fixe (il l'est à l'ouverture de la page et à chaque geste) ; prendre la vraie date d'abonnement dans le taux d'arrivée.
Décisions : ADR 0214 (numéro provisoire). `REVEAL_WELCOME_WRITES` éteint au départ.
Découvertes : la documentation du bot ne donne pas les champs d'un abonné ; une forme inattendue est refusée entière et l'écran dit que Reveal n'a pas répondu.
Candidats à suppression : aucun.
Vérifié : domaine, routes et base en tests (faux Reveal, Postgres), écrans en tests et à l'œil contre les maquettes validées, Nuit et Jour, PC, 390 et 320 px. Rien d'écrit ni lu dans le vrai Reveal.
