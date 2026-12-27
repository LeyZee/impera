# 2026-12-25 — Audit et recette de tout ce que permet la clé Reveal — review
Fait : chaque route de la clé comparée au code, puis recette de bout en bout sur la démo (ventes, vente tardive, remboursement, webhook signé, statistiques, sources, équipe, prochain virement, vérification au centime, conversations lues par la clé session expirée, script créé puis retiré, clé coupée puis remise, limite d’appels, note du fan lue par Lyah interrupteur allumé et tue interrupteur éteint). Cinq corrections :
- une vente de Mass DM ne nomme plus aucun vendeur hors de la paie non plus : « Qui a vendu », écrans de Lyah, récapitulatif, alerte de vente (ADR 0101 § 29, avenant) ;
- les liens de suivi se lisent encore quand les statistiques par chatteur ont une forme inattendue ;
- dans l'export des conversations, une conversation sans date ou un message sans texte n'arrête plus la lecture de tous les fans ;
- Réglages : la ligne « Lecture des ventes » ne dit plus « chaque minute » quand la réception instantanée est active ;
- bac à sable : Mass DM attribué comme chez Reveal, conversations et source de démo, accès « Export » coupable.
Reste : la preuve sur le vrai Reveal (mêmes numéros de messages par la clé et par la session) se lit dans les journaux du worker après la mise en ligne. Allumer `FAN_PLATFORM_NOTE` attend une passe d’évaluations.
Découvertes : avec un webhook actif, une clé révoquée peut n'être dite qu'une heure après (lecture de rattrapage horaire, voulue par l'ADR 0050 § 3). Un accès « Export des conversations » manquant n'est dit que dans les journaux.
Vérifié : tests unitaires des connecteurs et du bac à sable, tests d'intégration de la clé, `pnpm check`. Rien envoyé ni créé dans le vrai Reveal, données inventées seulement.
