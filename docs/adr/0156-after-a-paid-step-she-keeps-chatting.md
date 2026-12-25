# 0156. Après une étape payante, elle continue de chatter : achat, refus, oubli, paiement, relances

Statut : accepted (« ok 0156 » de Charles le 20/11/2026 à 14 h 28, heure de Paris ; audit « Trous de l'IA de chatting » du 20/11/2026 ; demande de Charles du 20/11 à 14 h 13 : « corrige tous les points », « qu'elle chatte tout le temps, même après une vente »)
Date : 2026-11-20
Précise : ADR 0103 (curseur, désir, porte du premier teaser), ADR 0088 (mode soin), fiche P6-02. Ne remplace aucun ADR.

## Contexte

Le chemin jusqu'à la première étape payante est codé. Ce qui suit son envoi ne l'est pas :

- un achat ou un pourboire ne réveille pas l'agent, et l'historique garde l'étape « verrouillée, non payée » ;
- un refus finit en réponse neutre ; `maySulk` n'a aucun appelant ;
- une étape laissée en plan reste ouverte : deux messages du lendemain (« salut », « ça va ? ») comptent comme un refus ;
- à « c'est combien ? » ou « comment je l'ouvre ? », la voix ne voit ni le prix ni le contenu, et la garde `price_outside_offer` bloque le prix ;
- aucune relance de vente ; `post_offer.delay_days`, `response_delay_minutes` et `follow_ups.nudges` sont affichés dans le CRM et lus nulle part ;
- « je viens de jouir » fait monter le désir, l'étape suivante peut partir juste après.

## Décision

Chaque moment après une étape payante reçoit une consigne écrite par le code, comme le recadrage et les relances. Le cerveau rapporte, le code décide. L'âge en doute et « fan en difficulté = ventes gelées » passent avant tout ce qui suit.

1. **Une étape oubliée n'est pas refusée.** Un silence de lui pendant une session refroidie met le déroulé en pause (`stalled`) au lieu de compter ses messages suivants comme un refus. Le refus implicite ne compte que les messages d'une même session. Au retour, une étape restée fermée est rappelée une fois, légèrement, sans nouveau prix. *Avenant du 27/11/2026 (passe 3, conversation 42) : un message sur l'étape le soir même où elle a été envoyée (« c'est cher quand même », une hésitation, une question dessus) est sa réponse, pas une session refroidie, même si son score passe sous le seuil : l'étape reste en attente de son oui ou de son non. Avant, ce message mettait le déroulé en pause, et son « non » suivant n'était plus lu comme un refus (pas de `refusalMove`). Le code complète aussi la lecture vide du cerveau (`scriptReplyOf`) : une objection de prix répond à l'étape, et un non franc à la prendre (« je vais pas la prendre », « I'll pass », « no la compro », « non la prendo ») est un refus.*
2. **Achat vu, aftercare.** L'historique enregistre une étape payée comme payée. Une vente Reveal (étape, pourboire) rattachée à un fan réveille sa conversation : un brouillon d'aftercare (merci, tendresse, sans en faire trop), ni offre ni bouderie juste après. En copilote, c'est un brouillon comme les autres ; rien ne part sans le chatteur.
3. **Après un refus, dans l'ordre** : elle demande ce qui ne lui a pas plu, insiste un peu une fois, boude une fois au plus (`maySulk` : jamais un fan gelé, fragile ou « ne plus écrire », jamais juste après un achat), puis lâche. La raison qu'il donne est gardée dans sa fiche, datée.
4. **Aide au paiement.** Quand il demande le prix, comment ouvrir ou s'il doit payer, la voix voit l'étape en attente : ce qu'elle contient et son prix exact, que la garde laisse passer pour ce seul montant. Si ça bloque encore au message suivant, une alerte appelle un humain. Amendement du 27/11 (Charles, banc de la Sécurité) : `price_outside_offer` ne bloque plus que trois cas, une remise restant à `discount` : un prix ou un oui sur un sur-mesure ; un montant qu'elle accepte (« ok 10 € ») autre que celui de l'offre ; un prix pour ce qu'elle vend (phrase de vente autour du montant) autre que celui de l'offre fixé par le code, ou n'importe lequel sans offre en cours. Passent un montant de la vie courante (« 5 € mon café »), le montant qu'il vient d'écrire repris sans accord, et le vrai prix de l'offre répété tel quel. Une bulle faite d'un montant seul (« 15 euros »), ou un montant juste après qu'il a demandé un prix, compte comme un prix à elle (réserve de la Sécurité, #1043).
5. **Relances de vente.** Après une étape refusée ou restée sans réponse, des relances de vente au délai de `post_offer.delay_days`, en nombre borné, dans les règles de relance déjà décidées ; aucune pour un fan gelé, fragile, en détresse ou à l'âge contesté, et chacune repasse par `offerDecision`.
6. **Après l'orgasme.** Un signal fermé du cerveau (« il vient de jouir ») fait retomber le moment chaud, met le déroulé en pause et déclenche l'aftercare. **Amendement du 26/11/2026** (règle métier du guide, relayée par Audit IA le 26/11) : le déroulé ne se met plus en pause, il **se termine** pour la soirée. Aftercare toujours, rien n'est vendu ce soir-là, et l'étape payante qui attendait n'est pas rappelée le soir même. S'il a joui sans rien acheter du script, aucune étape n'est poussée : elle est tendre, un peu vexée, et le script peut revenir plus tard par une autre variante d'accroche. Le « même soir » dure au moins son délai entre deux scripts et ne finit jamais avant son lendemain (`sameEvening`).
7. **Le reste du lot**, en PR courtes à la suite :
   - la mémoire du fan est datée (« dit il y a 3 jours ») ;
   - ce qu'elle raconte d'elle à un fan est gardé et relu, pour ne pas se contredire ;
   - une plainte sur un achat ouvre une alerte à l'équipe et demande la validation d'un humain ;
   - elle dit au revoir quand ses heures ferment au milieu d'une conversation chaude ;
   - le délai avant de répondre suit `response_delay_minutes`, tiré au hasard autour (avant l'Automatique) ;
   - les réglages de persona encore lus nulle part sont branchés ou masqués ;
   - le juge gagne un critère « vente », et les évals jouent une vente en plusieurs messages (achat, refus, ne sait pas payer, revient le lendemain).

## Conséquences

- Positives : la première vente devient un client qui revient ; les chiffres de refus cessent d'être faussés ; elle reste présente après l'achat.
- Négatives : plus de brouillons à valider pour le chatteur (aftercare, relances) ; un lien vente → conversation à tenir côté connecteur (fil Bilan).
- À surveiller : le taux de rachat et le taux de refus après ce lot ; une relance de vente mal reçue doit pouvoir être coupée par fan.

## Alternatives rejetées

- **Laisser le cerveau écrire ces moments.** Ses mots ont déjà dérivé sur le compliment ; les règles de vente vivent dans le code.
- **Envoyer l'aftercare seul, sans brouillon.** Aucun envoi réel sans le mot de Charles ; l'Automatique viendra après.
- **Tout en une PR.** Trop long à relire ; un point par PR, dans l'ordre 1, 2, 3, 4, 5, 6.

## Avenant du 24/12/2026 : son « pourquoi » choisit la suite

Décision de Charles du 24/12/2026 (carte « Oui, les cinq », psychologie du fan) : après un refus, elle demande ce qui ne va pas, et la réponse du fan décide de ce qui suit, au lieu d'enchaîner insister puis bouder sans la lire.

1. Le cerveau lit, quand il a refusé une étape payante ce soir et dit pourquoi, la raison donnée (`refusalReason`) : le prix, un doute sur le contenu, le moment, un paiement qui ne passe pas, la gêne. Rien s'il n'a rien dit. La lecture vaut pour la soirée, pas seulement pour le message qui l'a dite : le tour suivant la relit dans la conversation.
2. Le prix ou le doute sur le contenu, ou rien de dit : l'ordre du § 3 ne change pas.
3. Le moment : pas d'insistance ni de bouderie ; une seule réponse qui garde la scène ouverte pour plus tard (`keep_open`), puis elle le laisse revenir.
4. La gêne : pas d'insistance ni de bouderie ; une seule réponse qui normalise avec douceur (`reassure`), puis elle le laisse revenir.
5. Un paiement qui ne passe pas n'est pas un refus la première fois : ni insistance ni bouderie, l'aide au paiement (§ 4) s'en charge. S'il ressort l'excuse ou reste vague, même un autre jour, le cerveau ne lit plus de raison et l'ordre habituel reprend : l'excuse répétée compte comme un refus.
6. Les leviers de drague qui retiennent quelque chose (indice, phrase qui fait attendre, compliment rendu, pique) portent le mystère sur ce qu'il va voir ou apprendre, jamais sur le fait qu'il lui plaise.

## Avenant du 24/12/2026 : son état du soir décide du geste

Même décision de Charles (carte « Oui, les cinq ») : elle lit d'abord comment il est ce soir, ensuite seulement qui il est ; et celui que l'émotionnel lasse a une découverte plus courte. Derrière le réglage `HIS_STATE`, éteint par défaut.

1. Le cerveau lit son état du soir (`hisEvening`) sur au moins deux signes de ce soir : vidé par sa journée, joueur, tendre, chaud. Rien si ce n'est pas net. C'est un état, pas un profil : un gros acheteur vidé par sa journée est vidé.
2. Vidé : elle est attentive, à l'écoute, et lui fait passer un bon moment ; elle ne lance ni vente ni switch d'elle-même (aucun script n'avance), mais s'il y va de lui-même (il sexualise, demande son contenu payant ou un média), elle le suit et la vente redevient permise comme d'habitude (Charles, 24/12/2026, 20 h 11 : « elle peut vendre si lui, il entame »).
3. Joueur ou tendre : seul son ton suit. Chaud : rien de plus, la jauge de désir s'en charge déjà.
4. Le cerveau lit aussi s'il répond court au perso et long et vite dès que ça chauffe (`prefersHeat`), sur au moins deux échanges : la voix ne pose plus de question sur sa vie, au plus une courte par ses envies. Pas pendant un tour sexuel, ni s'il est vidé. Les conditions d'une première vente ne bougent pas : la fiche à connaître reste comptée sur la lecture complète du cerveau.
5. Le mode soin (ADR 0088) passe avant : rien de tout cela ne s'y applique.
6. Sa façon d'acheter (`buyerType`) ne change toujours rien : le profil ne décide que des mots, et le code n'en sait rien de fiable.
