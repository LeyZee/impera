# 0101. Une vente donnée, entière ou partagée, au chatteur qui a été décisif

Statut : accepted (« ok 0101 » de Charles le 13/11/2026, 0 h 07 ; amendement « partager une vente » accepté par « ok phrases 0101 » le 13/11/2026, 0 h 57 ; demande de Charles du 11/11/2026, 18 h 25, fil Équipe ; « oui vas y » du 12/11/2026, 23 h 40 ; numéro attribué par le coordinateur ; relu par Bilan le 12/11, ses quatre précisions reprises)
Date : 2026-11-12
Amende : 0050 § 5 (une décision donne la vente à l'auteur Reveal ou à personne) et la phrase « Never another member » de la décision sur une vente (CRM-03 lot b3).
Précise : 0025 (marge d'accès), 0043 § 7 (un chatteur ne voit jamais les chiffres d'un autre), 0092 § 1 (valeur d'un chatteur et de l'agent).

## Contexte

Charles, le 11/11 : une vente revient par défaut au chatteur qui a envoyé le média payant avec son prix, même s'il est parti depuis. Mais si un autre chatteur, ou l'IA, a été décisif ensuite (il a fait la relation, il a convaincu le fan de payer), la vente lui revient. Une vente qui revient à l'IA ne revient à personne.

Reveal donne déjà le premier cas : un PPV va au chatteur qui l'a envoyé, un pourboire ou un message payant au dernier membre qui a écrit au fan avant le paiement. Le valideur sait aussi le troisième : « Écarter » met la vente à personne. Le deuxième n'existe pas. Une décision compte la vente pour le membre que le lien donne, ou pour personne, jamais pour un autre membre. Aujourd'hui, un manager qui veut récompenser le chatteur décisif doit passer par une prime à la main, qui ne suit ni les paliers ni les remboursements.

L'API ne dit pas qui parlait au fan au moment de l'achat : une vente ne porte ni conversation ni message (0050, Conséquences). Le seul fait sûr est le planning : qui était en poste sur ce compte à l'instant de la vente.

## Décision

1. **« Donner à … »**, une décision de plus sur une vente, à côté de « Compter » et « Écarter ». Elle donne la vente à un autre membre, entière, ou partagée avec son auteur (règles 11 à 17). Elle vaut pour un PPV, un pourboire ou un message payant dont l'auteur Reveal est un membre ou l'agent : une vente envoyée par l'agent peut donc être donnée au chatteur qui a convaincu ensuite (la règle 8 ne vaut que pour une vente qui reste à l'IA). Les ventes sans chatteur (abonnements, Mass DM, liens de paiement) restent à personne.
2. **Seulement à un membre en poste à l'instant de la vente**, sur ce compte, marge d'accès comprise (0025), et autre que l'auteur. C'est lui qui avait le fan quand il a payé. La liste du choix ne propose que ces membres ; s'il n'y en a aucun, « Donner à … » n'apparaît pas.
3. **Décidée par le valideur** (le propriétaire ou un manager actif), jamais si l'un des deux membres est lui-même. **La note est obligatoire** : pourquoi ce membre a été décisif (500 caractères au plus).
4. **Tant qu'aucune clôture n'a compté la vente.** Elle se reprend ou se change comme les autres décisions (« Retirer la décision »). Une vente qu'une clôture a comptée ne bouge plus. Elle est refusée aussi quand le membre qui la recevrait est parti et que son relevé final est validé (ADR 0072), comme une vente en attente d'un membre parti.
5. **Elle compte pour le membre qui la reçoit**, à son taux, dans la quinzaine de la vente. Si cette quinzaine est clôturée, ce qui n'arrive qu'à une vente qu'aucune clôture n'a comptée, donc en attente (règle 4), elle compte dans la première quinzaine non clôturée, comme une vente en attente comptée (0050 § 5), et entre dans les paliers de cette quinzaine-là. Ses remboursements suivent la décision **par la vente d'origine**, jamais par leur propre `chatterId` : l'auteur ne paie jamais le remboursement d'une vente donnée. Elle compte dans le net de l'équipe comme toute vente d'un membre.
6. **Les deux membres la voient sur leur relevé**, avec la note : l'auteur lit « Donnée à <prénom> », le receveur « Reçue de <prénom> ». Ils ne voient rien d'autre l'un de l'autre, ni total ni classement (0043 § 7).
7. **Un chatteur ne réclame pas une vente dans Impera** (remplacée par l’amendement du 26/11, règles 18 à 22) : il ne voit pas les ventes des autres (0043 § 7). Il le dit à son manager. L'auteur peut déjà signaler « ce n'est pas ma vente » sur son relevé, et le valideur y répond par « Donner à … ».
8. **L'IA décisive.** « Écarter » demande sa raison : « l'IA a été décisive » ou « autre raison ». La première compte la vente pour l'agent dans le Dashboard (« Qui a vendu », valeur de l'agent de 0092 § 1), jamais en paie : l'IA n'est personne.
9. **Une seule lecture de l'attribution.** À qui revient une vente (l'auteur, le receveur d'un « Donner à … », l'agent quand l'IA a été décisive, ou personne) vient d'une seule lecture, exportée par la paie, que lisent la paie, « Qui a vendu » et la valeur d'un chatteur (0092 § 1). Le Dashboard et la paie ne peuvent donc pas diverger. Le registre des ventes (0078) reste tel qu'il est lu : brut, jamais réécrit.
10. **Rien ne s'efface** : chaque décision s'ajoute à l'historique de la vente (déjà le cas), et le journal garde qui a décidé, le membre qui reçoit et la note. Le propriétaire voit qui a donné quoi, à qui et pourquoi.

## Amendement du 13/11/2026 : partager une vente (accepté, « ok phrases 0101 »)

Demande de Charles du 13/11/2026, 0 h 07 : pouvoir trancher une dispute entre deux chatteurs en partageant une vente, 50/50 ou un autre pourcentage, par un manager ou par lui.

11. **« Donner à … » propose « Toute la vente » (par défaut) ou « Partager ».** « Partager » propose 50/50 en un geste, ou un autre partage par pas de 10 % (de 90/10 à 10/90) sur une seule barre.
12. **Entre deux personnes, jamais trois** : l'auteur Reveal et un membre en poste à l'instant de la vente (règle 2). Une vente de l'agent ne se partage pas : elle se donne entière ou reste à l'IA.
13. **Chacun compte sa part du net**, à son taux et dans ses paliers (sa part, jamais la vente entière). La part du receveur se calcule une seule fois, arrondie au centime, et l'auteur reçoit le reste : la somme des parts redonne toujours le net de la vente au centime (test d'invariant sur des montants impairs, de 10 % à 90 %).
14. **Un remboursement, même partiel, se partage avec les mêmes parts**, par la vente d'origine (règle 5), avec la même méthode : part du receveur arrondie, reste à l'auteur. Si la quinzaine de l'un est déjà clôturée, sa part du remboursement suit la règle existante (première quinzaine non clôturée), indépendamment de l'autre.
15. **Les deux voient « Partagée avec <prénom> : 60 % »** et la note sur leur relevé. Les règles 3, 4, 6 et 10 valent pour un partage comme pour un don entier.
16. **Le Dashboard répartit le chiffre selon les parts** (règle 9). En nombre de ventes, elle compte une fois, pour le membre qui a la plus grande part (l'auteur à 50/50) : le nombre de ventes de l'équipe reste celui de Reveal.
17. **Surveillance** : le propriétaire voit le nombre de partages par manager et par mois. Le risque d'un partage par réflexe (« couper la poire en deux ») est la raison du défaut « Toute la vente ».

Le registre des ventes (0078) n'est jamais touché : le partage ne vit que dans la décision. La vérification à deux sources (0050 § 8) et 0084, qui comparent le registre brut aux statistiques de Reveal, ne bougent donc pas. Dans l'export comptable, une vente reste une ligne avec sa référence Reveal, et les parts sont des sous-lignes qui renvoient à elle : l'export ne compte jamais deux ventes.

Coût : une vente partagée s'inscrit sur deux relevés. Le registre des ventes d'une clôture (`pay_period_sales`, une ligne par vente aujourd'hui) prend donc une ligne par membre, avec sa part : sa clé change dans la migration 0175 (une migration nouvelle, rien de réécrit). Les remboursements après clôture se retirent de chacun selon sa part. La PR de 0101 grossit d'environ moitié.

Cet amendement remplace l'alternative d'abord rejetée « Partager une vente entre deux chatteurs ».

## Amendement du 26/11/2026 : « J'ai été décisif sur une vente » (trou 15, proposé)

Charles a validé les 18 trous de l'application le 21/11/2026 à 15 h 52 (recette du 21/11, `trous-beants/RAPPORT.md`, trou 15). Sa correction : « « J'ai été décisif sur une vente » qui arrive dans Ventes en attente du manager ». Elle remplace la règle 7 et l'alternative rejetée « Laisser le chatteur réclamer une vente ». Ce que cette alternative craignait reste exclu : le chatteur ne voit toujours aucune vente d'un autre (0043 § 7).

18. **Le chatteur signale, il ne choisit pas de vente.** Depuis Commissions, « J'ai été décisif sur une vente » lui fait choisir **un de ses shifts** des 15 derniers jours, dans une quinzaine encore ouverte, et écrire une note obligatoire : le fan, ce qui s'est passé (500 caractères au plus). On ne lui montre aucune vente, aucun montant, aucun auteur. Le texte de la note est une donnée, jamais une instruction, et il n'entre dans aucun prompt.
19. **Il arrive dans « Ventes en attente »** du propriétaire et des managers actifs : un panneau « Signalements de chatteurs », juste au-dessus, avec le prénom, le shift (créatrice, compte, jour, heures) et la note. « Voir les ventes de ce shift » ouvre le panneau « Donner une vente » sur ce jour, où chaque vente porte son compte. Le valideur répond par « Donner à … » (règles 1 à 17, inchangées) puis « Réglé », ou par « Pas retenu » avec un mot obligatoire. Un valideur ne traite jamais un signalement qui le concerne lui-même (règle 3).
20. **Le chatteur suit son signalement** : « En attente », « Réglé » (la vente apparaît alors « Reçue de … » sur son relevé, par la règle 6) ou « Pas retenu » avec le mot du valideur. Il peut le retirer tant qu'il est en attente. Rien ne s'efface : le journal garde la création, la réponse et le retrait.
21. **Bornes** : au plus 3 signalements en attente par membre, et un seul par shift. Un shift dont la quinzaine est clôturée n'en reçoit plus. Le nombre de signalements en attente s'affiche en tête de leur panneau, à côté du compteur de « Ventes en attente ». Une notification sur le téléphone, sans la note, viendra avec les notifications de la paie.
22. **Rien n'est automatique** : un signalement ne donne jamais une vente à lui seul, et il ne change ni la paie, ni le Dashboard, ni « Qui a vendu ». Seul « Donner à … » le fait.

## Amendement du 03/12/2026 : le PPV débloqué après le shift de son envoyeur (accepté)

Charles, le 03/12/2026 à 19 h 28 et 19 h 30 (fil « Attribuer les PPV vendus après le shift ») : « un PPV envoyé par un chatter mais débloqué qu'après la fin de son shift, il compte pour lui […] sinon il arrête de vendre en fin de shift », sauf si un autre chatteur, ou l'IA, a été décisif ensuite. Il retient la proposition du coordinateur : une fenêtre glissante plutôt que « le jour même ou la veille », et « décisif » mesurable (« On part là-dessus »). Il rappelle la ligne dure : « On relance jamais un script qui a déjà été joué » (ADR 0098 § 1, ADR 0128 §§ 6 à 9 : seule une autre variante de teasing, à un fan qui n'a acheté aucune étape payante). Jusqu'ici, la règle 2 et 0050 § 5 regardaient l'heure de l'**achat** : un PPV acheté après le shift de son envoyeur partait « à décider » (`off_shift`), et le valideur tranchait vente par vente.

23. **Le PPV revient à son envoyeur** quand il est acheté après son shift, si toutes ces conditions tiennent : c'est un PPV (`ppv`) dont l'auteur Reveal est un membre ; le message payant qui l'a porté est retrouvé, **un seul**, dans la conversation de ce fan sur ce compte, au même prix et dans la même devise, envoyé dans la **fenêtre après l'envoi** avant l'achat ; un shift de l'envoyeur sur ce compte couvrait l'envoi (marge d'accès comprise, 0025). La vente compte alors pour lui comme une vente faite en poste (règle 5, paliers, remboursements).
24. **Décisif = a relancé ce PPV, et le fan a acheté peu après.** Si l'IA a relancé **ce message payant précisément** (règle 27) et que le fan l'achète dans la **fenêtre de relance décisive** qui suit, la vente va à l'IA, donc à personne en paie (règle 8) : « ça ne lui revient pas au chatteur ». Un simple message de l'IA, sans relance de ce PPV, ne lui prend rien.
25. **Un humain a écrit après la fin du shift : le valideur tranche.** Impera ne sait pas quel membre a écrit un message dans Reveal, ni s'il relançait ce PPV. Si un message d'un humain part dans cette conversation après la fin du shift de l'envoyeur (marge comprise) et dans la fenêtre de relance décisive avant l'achat, la vente reste « à décider » avec ce motif (`late_unlock_contested`) : « Compter » pour l'envoyeur, « Donner à … » l'autre chatteur, en entier ou partagée (règles 1 à 17), ou « Écarter ». Il en va de même si l'IA et un humain ont tous deux relancé, ou si la fenêtre de relance n'est pas saisie.
26. **Les deux fenêtres sont des réglages de Charles**, saisis dans Réglages › Paie, jamais écrits dans le code (règle 8 bis de `CLAUDE.md`). Sans fenêtre après l'envoi, la règle 23 est éteinte et tout reste comme avant (« à décider »). Les changer recalcule les quinzaines ouvertes ; une quinzaine clôturée ne bouge pas (0032). Dans le doute (aucun message payant retrouvé, deux possibles, envoi hors shift), la vente reste « à décider » : le code ne paie jamais par supposition.
27. **L'IA peut relancer un PPV hors script** envoyé récemment à ce fan et pas acheté, quand elle écrit elle-même au fan (mode automatique ; en copilote, c'est le chatteur qui envoie, et son message compte comme celui d'un humain) : un mot qui le lui rappelle, jamais un rabais (le prix ne baisse jamais), jamais un nouveau média. La relance est inscrite sur son brouillon (le message payant relancé), c'est elle que lit la règle 24. **Ligne dure, vérifiée par le code** : jamais un PPV qui appartient à un script (étape d'un déroulé, média d'une étape d'un script de son catalogue, envoi de l'historique des scripts de Reveal). Un script envoyé est brûlé ; seul ADR 0128 le rejoue, par une autre variante de teasing, à un fan qui n'a rien acheté. Dans le doute sur l'appartenance à un script, pas de relance.
28. **Rien ne change** pour une vente faite en poste, pour un pourboire ou un message payant (Reveal les donne au dernier qui a écrit), pour les décisions du valideur (elles passent toujours avant la règle 23 : il peut « Écarter », « Donner à … » ou, sur une vente donnée à l'IA par la règle 24, « Compter » pour l'envoyeur), ni pour une quinzaine clôturée.

## Amendement du 24/12/2026 : la vente d'un Mass DM n'est à personne (accepté)

Reveal attribue maintenant une vente de Mass DM au membre qui a créé la campagne. Charles, le 24/12/2026 : « Non, à personne ».

29. **Une vente de Mass DM ne compte pour aucun chatteur**, quel que soit son auteur chez Reveal, et ne part jamais « à décider ». Son remboursement la suit. Une quinzaine clôturée ne bouge pas (0032).
30. **Le valideur garde la main** : « Donner une vente » montre ces ventes au jour choisi, même sans autre membre en poste ; il peut « Compter » pour l'auteur ou « Donner à … ».

*(Avenant du 25/12/2026 : le § 29 vaut partout où Impera nomme un vendeur, pas seulement en paie : « Qui a vendu » du Dashboard, les écrans de Lyah, le récapitulatif du soir et l'alerte de vente disent « sans chatteur ». La vérification avec Reveal compare toujours les chiffres bruts, et les décisions du valideur restent dans la paie.)*

## Amendement du 26/12/2026 : d'où vient une vente (« ok maquette » du 26/12)

Pour trancher un signalement, le valideur ouvrait Reveal et relisait la conversation. Charles a validé le 26/12/2026 la fenêtre qui lui donne les faits, à côté de « Donner à … ».

31. **« D'où elle vient » montre des faits, jamais un verdict** : qui a écrit au fan dans les 24 heures avant l'achat, le message payant envoyé au même prix avant l'achat, l'achat, et qui était en poste. Elle s'ouvre depuis une vente de « Ventes en attente » ou de « Donner une vente ». Rien n'est décidé, compté ni enregistré par elle : les gestes restent ceux des règles 1 à 30.
32. **Un nom n'est donné que s'il est sûr.** L'auteur d'un message vient des liens de noms du propriétaire (0170 § 7), que lui seul lit : un manager lit « L'équipe », car ces auteurs réunis peuvent être plusieurs. Pour un PPV dont un seul message porte le prix, un auteur inconnu est celui que Reveal donne à la vente (règle 23), pour un manager aussi : les ventes de la quinzaine lui nomment déjà ce membre. Entre plusieurs messages au même prix, le dernier est montré, avec leur nombre, sans nom deviné. L'auteur d'un Mass DM n'est jamais dit.
33. **Ce qui manque est dit** : message introuvable, conversation que Impera n'a pas lue. La recherche du message s'arrête à 31 jours. Ces bornes sont celles d'une lecture, pas des règles de paie (la règle 26 garde ses réglages).
34. **Un manager ne lit un fan que chez une créatrice de sa liste** (`user.creator_ids`). Ailleurs, la fenêtre dit qu'elle lui est fermée et ne nomme pas non plus qui était en poste. Un chatteur n'y a pas accès, et rien ne change chez lui (règle 18). Aucun texte de message ne sort de la conversation.
35. **Le rapprochement est au prix, comme la règle 23.** Si l'export de Reveal remplit un jour le numéro de la vente sur le message (`saleId`, vide dans l'échantillon du 24/12), il le remplacera ici.

## Conséquences

- Positives : la règle de Charles est entière dans la paie ; un manager n'a plus besoin d'une prime à la main, et une vente donnée suit paliers et remboursements.
- Négatives : la paie devient discutable sur ces ventes (« c'est moi qui l'ai convaincu »). La règle 2, la note obligatoire et la visibilité des deux côtés sont là pour ça. Une migration (0175) : la décision gagne `give`, le membre qui reçoit et sa part (en points de base, 10 000 pour toute la vente), « Écarter » gagne sa raison, et le registre d'une clôture prend une ligne par membre.
- À surveiller : le nombre de ventes données par mois et par manager, visible du propriétaire. Si un membre en reçoit souvent d'un même auteur, c'est à regarder.
- Sans effet sur la vérification à deux sources (0050 § 8) ni sur 0084 : elle compare des totaux par compte et par jour, et une vente donnée ne change pas de compte.

## Alternatives rejetées

- **Laisser le chatteur réclamer une vente** : il faudrait lui montrer les ventes des autres (contraire à 0043 § 7), et chaque réclamation devient un conflit à arbitrer.
- **Donner à n'importe quel membre, même pas en poste** : impossible à vérifier, ouvre la porte aux arrangements.
- **Une prime à la main** (aujourd'hui) : ne suit ni les paliers ni les remboursements, et ne laisse pas de trace sur la vente.
