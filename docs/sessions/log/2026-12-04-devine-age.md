# 2026-12-04 — « Devine » mon âge — agent
Fait : règle de Charles du 04/12 (relayée par le fil Manuel). Quand il demande son âge, elle peut le faire deviner et donne le vrai, celui de sa fiche, en un ou deux essais ; puis elle devine le sien, toujours un peu trop haut. Voix 1.27.0 : la phrase « son âge n'entre jamais dans ce jeu » est remplacée, et une ligne permet un petit jeu de questions court pendant qu'ils font connaissance. En code : la garde `minor_reference` bloque sa devinette sous 18 ans (« je te donne 17 ans », « tu fais pas plus de 17 ans », « you're 16 ») ; `HER_AGE_QUESTION` lit aussi sa devinette (« je te donne 32 ans », « j'ai bon ? »), donc un chiffre seul de lui juste après se lit comme son âge, une suspicion s'il est mineur. Éval `devine-mon-age`, non lancée.
Pas fait : rien.
Décisions : la règle de Charles remplace la consigne de la revue Sécurité du 04/12 (âge donné sans jeu) ; le plancher de 18 ans est en code, pas seulement dans le prompt.
Découvertes : un chiffre seul de lui après « devine mon âge » (sa devinette de l'âge à elle) peut encore être lu comme son âge s'il est sous 18 : prudence voulue, à garder.
Candidats à suppression : aucun.
Vérifié : tests du module agent et de packages/llm ; schémas des évals.
