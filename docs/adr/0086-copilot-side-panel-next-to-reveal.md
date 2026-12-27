# 0086. Le panneau copilote : à côté de la conversation Reveal, la fiche du fan d'abord, le brouillon de l'agent ensuite, et c'est le chatteur qui envoie

Statut : accepted (« ok 0086 » de Charles le 08/11/2026, 17 h 11, fil « Concevoir la fiche fan remplie par l'IA », avec sa demande que le panneau aide le chatteur sans le remplacer ni lui faire perdre de temps, § 10 ; demande de Charles du 08/11/2026, 16 h 37, fil « Bilan projet » : « il manque le panneau copilote de l'extension et la note du fan partagée » ; numéro attribué par le coordinateur)
Date : 2026-11-08
Précise : l'ADR 0025 (le chatteur chatte dans Reveal, pendant son shift), l'ADR 0019 (taux en réel), l'ADR 0066 § 7 (l'extension lit avec la session du CRM, écrit avec la liaison par personne) et l'ADR 0085 (fiche du fan). Reprend les fiches `PROPOSED-copilot-extension.md` et `PROPOSED-copilot-api.md` du 17/10, qui deviennent des fiches à numéroter. Ne remplace rien.

## Contexte

Le 17/10, Charles a placé le copilote dans l'extension, à côté de Reveal : le chatteur voit le brouillon de l'agent et choisit Envoyer, Retoucher ou Refuser (revue 08). Deux fiches l'ont décrit, côté API et côté extension, sans ADR ni code. Le 27/10, l'ADR 0025 a fixé que le chatteur chatte dans Reveal avec son propre compte membre, et que Nirvana ne lui ouvre une créatrice que pendant son shift. Le 08/11, l'ADR 0085 a fait de la fiche du fan ce que l'IA remplit et que le chatteur corrige, et l'a placée dans ce panneau.

Ce qui manque pour coder : où vit le panneau, qui envoie le message, comment on sait ce qui est vraiment parti, ce qu'il montre et dans quel ordre, et comment il s'allume par créatrice.

Ce qui bloque tout, quel que soit le choix : Impera ne lit pas encore la conversation Reveal (capture, `docs/runbooks/reveal-capture-express.md`). Sans elle, le panneau ne sait ni quelle conversation est ouverte, ni ce que le fan a écrit.

## Décision

1. **Le panneau latéral de l'extension Impera, rien dans la page Reveal.** Un clic sur l'icône Impera ouvre, sur le côté droit de la fenêtre, le panneau de l'extension (`side_panel`, Chrome et Edge, comme les extensions de Claude ou de ChatGPT), qui reste ouvert pendant que le chatteur écrit dans Reveal. Le popup de l'icône (ADR 0066) reste pour la connexion et les raccourcis : il se ferme au premier clic dans la page, il ne peut pas porter le copilote. Aucun style ni élément n'est injecté dans la page Reveal ; le script de contenu ne fait que lire quelle conversation est ouverte et, au geste du chatteur, écrire dans le champ de saisie. Si le navigateur n'offre pas de panneau latéral, l'extension ouvre la même page dans une petite fenêtre à côté.

2. **Il suit la conversation ouverte.** Quand le chatteur change de conversation dans Reveal, le panneau change de fan, d'après l'adresse ou ce que la capture montre. Une conversation qu'Impera ne connaît pas encore affiche « Impera n'a pas encore lu cette conversation ».

3. **Ce qu'il montre, de haut en bas.**
   1. **Où on en est**, en une ligne : la phase (on fait connaissance, ça chauffe, client), la note de désir en mots (neutre, joueur, chaud), et en rouge une limite qui interdit la vente (ventes gelées, âge contesté, ne pas contacter), en ambre une limite qui la retient (fragile, plafond).
   2. **La fiche du fan** (ADR 0085) : la tête lue chez Reveal (dépenses, dernier achat, scripts déjà envoyés), puis les trois groupes, avec la source et l'âge de chaque valeur, et la correction en un geste.
   3. **Le brouillon de l'agent**, quand la créatrice a le brouillon allumé (§ 6) : ses bulles, et les trois gestes.
   Le panneau garde la fiche visible quand il n'y a pas de brouillon : c'est la note du fan partagée, utile même quand l'agent ne propose rien.

4. **C'est le chatteur qui envoie, dans Reveal.**
   - **Envoyer** (`a`) : l'extension place le texte dans le champ de saisie de Reveal, bulle par bulle ; le chatteur relit et appuie lui-même sur Envoyer dans Reveal. Si le champ ne se laisse pas écrire, le texte part dans le presse-papiers avec « Colle dans Reveal ».
   - **Retoucher** (`e`) : il modifie dans le panneau, puis même chemin qu'Envoyer.
   - **Refuser** (`r`) : une raison de la liste fermée du playground et une note facultative ; rien n'est placé, il écrit sa propre réponse.
   L'extension ne clique jamais sur Envoyer à sa place, et la garde d'écriture du connecteur (ADR 0018 § 3) reste fermée. Le message part sous le compte membre du chatteur : pour Reveal, pour la paie et pour la relecture de ses messages (ADR 0052), c'est son message, comme le veut l'ADR 0025 (une vente revient au membre qui tenait la conversation).

5. **Ce qui est parti fait foi, pas le clic.** Quand le connecteur lit le message sortant, l'API le rapproche du brouillon de cette conversation : identique, c'est un brouillon validé ; différent, c'est un brouillon corrigé, avec le texte réellement envoyé ; rien dans les 15 minutes, le brouillon expire. Le panneau ne dit « Envoyé » qu'après ce rapprochement. Chaque verdict écrit une note de calibrage `live` dans la même transaction (taux en réel, ADR 0019). Un message rapproché d'un brouillon ne met pas la conversation en main humaine (ADR 0025) ; un message qui ne ressemble à aucun brouillon, si.

6. **Deux interrupteurs par créatrice, dans Créatrices › (elle) › Agent** (un seul depuis l'amendement du 10/12/2026, § 17). « Fiche du fan dans l'extension » (allumé par défaut dès que le lot (a) de l'ADR 0085 est livré) et « Brouillons de l'agent dans l'extension » (éteint par défaut). On peut donc donner la fiche aux chatteurs sans leur imposer les brouillons d'un agent pas encore entraîné. Les deux ne changent rien au mode de l'agent (Automatique, Copilote, Arrêt), qui reste le bouton unique du CRM (ADR 0019).

7. **Seulement pendant le shift.** Le panneau ne montre une créatrice qu'à un chatteur en poste sur elle, marge comprise, par la même garde du serveur (`shiftCreatorIds`, ADR 0025). Hors shift : « Tu n'es pas en poste sur cette créatrice. » Le propriétaire et un manager actif ne sont pas bornés. Chaque fiche ouverte entre au journal d'audit, sans son contenu (ADR 0025). La créatrice n'a pas de panneau (ADR 0063).

8. **Qui est là, et comment il écrit.** Le panneau lit la personne avec la session du CRM (ADR 0066 § 2). Les écritures (verdict, correction de la fiche) passent par la liaison par personne de l'extension (ADR 0066 § 7, VEI-01), élargie à ces deux envois ; jamais par le cookie du CRM, jamais avec une clé IA dans l'extension. Rejouer un verdict ne crée rien (clé d'idempotence par brouillon).

9. **Le brouillon arrive vite ou s'efface.** Le panneau lit le brouillon toutes les 5 secondes tant qu'il est visible, sans flux ouvert. Pendant que l'agent écrit, il affiche « L'agent écrit… ». Un brouillon dépassé par un nouveau message du fan est retiré et refait. Si le délai entre le message du fan et le brouillon dépasse 30 secondes en médiane sur une journée, le Dashboard le dit au propriétaire : un chatteur n'attend pas.

10. **Un copilote qui fait gagner du temps, jamais qui en coûte.** Le chatteur passe d'une conversation à l'autre en quelques secondes ; le panneau le suit à ce rythme. En règles vérifiables :
    - **Lisible en trois secondes** : la ligne « où on en est » et l'essentiel de la fiche (prénom, âge, ville, ce qui l'excite, ce qu'il ne veut pas, la dernière chose qu'il a racontée) tiennent sans défiler sur un écran de portable ; le reste de la fiche est replié par groupe, ouvert d'un geste, et le panneau garde ce choix.
    - **Zéro geste pour suivre** : changer de conversation dans Reveal change le fan en moins d'une seconde, sans clic dans le panneau.
    - **Un geste pour envoyer** : `a` place le texte dans le champ de Reveal et y remet le curseur ; il ne reste au chatteur qu'à appuyer sur Entrée. Aucune fenêtre de confirmation, aucune modale sur les trois gestes. Les raccourcis marchent dès que le panneau a le focus, et le panneau ne prend jamais le focus de Reveal tout seul.
    - **Rien ne bouge sous ses yeux** : une valeur nouvelle de la fiche s'ajoute sans décaler ce qu'il lit, avec une marque discrète « nouveau » ; un brouillon qui arrive ne pousse pas la fiche.
    - **Aucun bruit** : ni son, ni notification, ni badge clignotant ; le rouge est réservé à une limite qui interdit la vente.
    - **Mesuré** : le Dashboard montre, par chatteur, le temps entre le message du fan et sa réponse, avec et sans le panneau. Si le panneau ne le rend pas plus rapide au bout de deux semaines d'usage, on le reprend avant d'allumer les brouillons.
    - **Vu avant fusion** : les captures du panneau (Nuit et Jour) passent devant Charles, et un chatteur l'essaie sur le bac à sable avant la première créatrice réelle.

## Lots

- (a) API : contrat `copilot.ts` (brouillon en attente, verdict), routes `GET /v1/copilot/conversations/:platformConversationId/draft` et `POST /v1/copilot/drafts/:draftId/verdict`, rapprochement du message sortant, note `live` (migration à demander : `draft_id`, `source`), les deux interrupteurs. Fil Bilan pour les routes et la migration, fil Agent pour le rapprochement.
- (b) Extension : le panneau latéral, le suivi de la conversation ouverte, la fiche (lot (d) de l'ADR 0085), puis le brouillon et ses gestes, contre `FakeReveal`. Fil Extension. Captures Nuit et Jour, PC.
- (c) Le délai du brouillon au Dashboard. Fil Agent.
Tout passe d'abord dans le bac à sable (ADR 0075) ; aucun envoi à un vrai fan.

## Conséquences

Positives :
- La fiche du fan arrive chez le chatteur sans attendre que l'agent soit bon : c'est le premier gain réel.
- Aucune écriture vers Reveal n'est ouverte : le chatteur reste l'auteur, la paie et la relecture ne changent pas.
- Le taux en réel se mesure sur ce qui est parti, pas sur un clic.

Négatives, à surveiller :
- **Rien ne marche sur Reveal avant la capture** : ni le suivi de la conversation, ni le rapprochement, ni le champ de saisie.
- Un chatteur peut coller sans lire. Le message est le sien, relu comme les autres (ADR 0052) ; la formation le dit.
- Écrire dans le champ de Reveal dépend de sa page : un changement chez eux peut casser le placement. Le repli du presse-papiers reste.
- Un brouillon lent fait taper le chatteur lui-même, et le taux en réel ne bouge pas. Le délai est montré au propriétaire (§ 9).
- Le panneau latéral d'Edge est à vérifier sur le PC de Charles avant le lot (b).

## Amendement du 16/11/2026 : le brouillon passe au-dessus de la fiche (accepté, choix « Brouillon en haut » de Charles sur carte, 16/11/2026 à 17 h 19)

Demande de Charles du 16/11/2026, 16 h 56 : que le chatteur voie en un coup d'œil ce qu'il lui faut, sans chercher ni lire. La forme vient de Design et de l'ADR 0141 § D.

11. **Le § 3 change d'ordre.** De haut en bas : une bande d'état d'une ligne (le fan, puis au plus trois pastilles : l'arrêt ou la précaution, puis le désir) ; le cœur (quoi faire, son pourquoi, le brouillon et ses trois gestes) ; la vente en une ligne ; la fiche en bref, réduite à ce qui est su ; ce qui reste à découvrir et les groupes repliés. Sans brouillon, le cœur dit quoi faire ou ce qui coupe, et la fiche reste visible dessous.
12. **Le § 10 « un brouillon qui arrive ne pousse pas la fiche » devient : un brouillon qui arrive ne déplace ni la bande ni le bouton « Copier pour Reveal ».** Pendant que l'agent écrit, le cœur garde la hauteur d'un brouillon court ; un brouillon long défile dans le cœur, qui ne dépasse pas 60 % du panneau. Seul le cœur se rafraîchit à un nouveau message du fan ; la fiche ne bouge pas sous les yeux du chatteur.

## Amendement du 21/11/2026 : la fiche et la vente en onglets sous le brouillon (accepté, choix « C, onglets » de Charles sur carte, 21/11/2026 à 18 h 53)

Demande de Charles du 21/11/2026, 16 h 01 : le copilote se lisait mal, « on doit vraiment plisser les yeux », et ses fantasmes se perdaient entre les catégories. Trois pistes lui ont été montrées avant/après, en Nuit et en Jour ; il a choisi les onglets, avec les corrections de Design.

13. **Sous le cœur, des onglets au lieu des plis** (le § 11 change d'ordre une seconde fois, le § 14 de l'ADR 0141 aussi) : « L'essentiel » (prénom, âge, ville, ses fantasmes, ce qui se passe dans sa vie, puis ce qui reste à découvrir), « Lui », « Elle, vue par lui », « Intime » et « Vente » quand une vente court. Un onglet se lit à son icône et à son compte ; seul l'onglet ouvert dit son mot. Un seul onglet est montré à la fois, ouvert d'un clic ou des touches 1 à 5. Un point ambre dit où attend une valeur à vérifier.
14. **Ce qu'il ne veut pas est épinglé en ambre au-dessus de chaque onglet**, avec ses mots et ce qui attend une vérification. Il reste lu quand son âge est contesté.
15. **Une valeur courte (vingt caractères au plus) est une pastille teintée de la couleur de son groupe ; une valeur plus longue est une puce de la même couleur**, à la taille du texte courant. La source d'une valeur n'est plus dite, sauf « deviné », en pointillé.
16. **Le § 10 « le panneau garde ce choix » devient : le panneau ouvre chaque conversation sur « L'essentiel ».** L'onglet choisi tient pour la conversation en cours, comme l'était le détail de la vente.

## Amendement du 10/12/2026 : plus d'interrupteur « Brouillons » (accepté, Charles 10/12/2026 à 19 h 43, point 17 de l'audit des workflows du 06/12)

Constat de l'audit : éteint par défaut, l'interrupteur « Brouillons de l'agent dans l'extension » cachait au chatteur le brouillon, mais aussi la jauge, « C'est le moment », le prix de l'étape et « Ensuite », qui viennent avec lui. Il ne coupait aucun coût d'IA : en Copilote, le brouillon est écrit de toute façon et attendait dans Suivi. Charles : « je veux bien qu'on le supprime s'il ne sert plus à rien ».

17. **Le § 6 garde un seul interrupteur, « Fiche du fan dans l'extension ».** En Copilote, le brouillon de l'agent est toujours dans le panneau du chatteur en poste ; le mode de l'agent (Automatique, Copilote, Arrêt, ADR 0019) reste le seul bouton qui décide si l'agent écrit. L'ancienne valeur rangée dans ses réglages est ignorée à la lecture et disparaît à la prochaine écriture de l'interrupteur ; aucune migration. L'état `off` du panneau et le statut `drafts_off` du Dashboard disparaissent.
18. **Un brouillon, un endroit par rôle** (à venir, maquette d'abord) : le chatteur décide le brouillon dans l'extension, le propriétaire et le manager dans Suivi.

## Amendement du 23/12/2026 : après un refus, Lyah repropose dès que le chatteur a répondu (accepté, choix « Dès que le chatteur lui a répondu » de Charles sur carte, 23/12/2026)

La recette de bout en bout a montré qu'un brouillon refusé laissait la conversation aux humains jusqu'à « Rendre la main » : le chatteur répondait lui-même, le fan écrivait de nouveau, et le panneau ne proposait plus rien.

- En Copilote, quand le chatteur refuse un brouillon puis répond au fan dans Reveal, la conversation revient à Lyah : le prochain message du fan reçoit un brouillon. Rien ne part pour autant, le chatteur décide toujours.
- Restent aux humains jusqu'à « Rendre la main » : une prise en main, une passation, une conversation confiée à quelqu'un, le mode soin et le mode Automatique.
- Un brouillon collé puis retouché en autant de bulles ou plus attend un court silence avant d'être jugé, pour que toute la réponse du chatteur soit gardée comme correction, pas seulement ses premières bulles.

## Amendement du 24/12/2026 : un en-tête qui reste, une chose à faire, sa fiche dessous (accepté, « ok maquette, code les deux » de Charles sur carte, 24/12/2026)

Le panneau reprend le langage des autres écrans du CRM : tout à plat, des mots plutôt que des pastilles et des icônes, une seule chose en grand. Cet amendement change ce qui se voit, aucune règle de sécurité ; il vaut aussi pour l'ADR 0141 § 4, § 4 bis, § 11, § 12 et § 14.

- **L'en-tête ne défile jamais** : son nom et son rang, ce qu'il a dépensé, ce qui interdit en rouge, ce qui retient et « Il ne veut pas » en ambre, puis son désir. Une coupure est nommée là, une seule fois ; le geste dit ce qu'il reste à faire (« Refuse ce brouillon », « Prends soin de lui »).
- **Son désir** : une jauge en encre, un trait où l'on peut vendre, et des mots. Plus de flamme, d'étincelles ni de crans. Toujours aucun chiffre, et rien sous une coupure ni pendant un doute sur son âge.
- **Le moment de vendre** se dit une fois, à côté de la jauge ; ses conditions sont dans l'onglet Vente. Sans jauge, il reste sous le geste.
- **Un seul bouton plein**, « Copier pour Reveal ». Si la copie rate, « Réessayer » recopie la même bulle.
- **Les onglets sont écrits en toutes lettres** ; leur touche se lit au survol. « À découvrir » et « Doute sur son âge » sont pliés en bas, quel que soit l'onglet.
- **Un signe faible sur son âge** (le serveur coupe la vente) se dit « Reste neutre avec lui » : le brouillon reste au chatteur, la vente et l'intime sont coupés. Un vrai doute ne laisse que le refus.
- **Aucun texte à copier dès que le serveur ou le panneau l'interdit** : les boutons ne contredisent plus la phrase au-dessus d'eux.

## Amendement du 24/12/2026 : « Demander », toujours dans l'en-tête (accepté, « ok maquette accès, code-la » de Charles sur carte, 24/12/2026 à 20 h 21)

Le chatteur demande à la modèle depuis le panneau, sans quitter Reveal (ADR 0210).

- **Le bouton est au bout de la ligne de son nom** : il ne défile jamais, ne change pas de mots et reste neutre, « Copier pour Reveal » garde le seul néon. Touche D. Dans un panneau étroit, c'est l'indication de la touche qui part, pas le visage de la modèle.
- **Le volet prend la place du panneau** et s'ouvre sur la recherche, la même que dans le CRM. Échap revient en arrière, puis ferme. Une autre conversation le ferme ; un CRM qui ne répond pas une fois ne lui prend pas ce qu'il écrit.
- **Sa réponse se pose au-dessus du brouillon**, avec qui avait demandé et ce qu'on avait dit au fan. Quand elle a défilé, un point vert sur le bouton y ramène. Une réponse « pour l'équipe » ne se copie jamais.
- **Lire passe par la session du CRM, agir par le lien de l'extension**, envoyé par le service worker : deux portes, une pour demander, une pour les autres gestes, avec les droits et les refus du CRM, relus à chaque geste.

## Amendement du 25/12/2026 : une seule fiche du fan, au-dessus du brouillon (accepté, « ok maquette » de Charles sur carte, 25/12/2026)

Charles : « ça manque de clarté sur les notes clients, par rapport au prénom, métier, passion […] est-ce que c'est assez facile de s'y retrouver ? ». Le chatteur lit désormais la même fiche, avec les mêmes mots et dans le même ordre, dans Messages et dans le panneau. Cet amendement revient sur « Brouillon en haut » (16/11), sur les cinq onglets et sur l'en-tête qui ne défile jamais (24/12).

- **La fiche est au-dessus du brouillon** : prénom, âge et ville, l'argent, le désir, puis « Il ne veut pas », métier, passions, situation, ce qu'il vit en ce moment et ses fantasmes. Le reste est sous « Toute sa fiche ». Ce que l'équipe a écrit est à part, sous « Notes ».
- **Un seul modèle** : `fanSheetOf` et `planFanForm` (`packages/contracts/src/fan-sheet.ts`) disent quoi montrer et quoi écrire ; les deux écrans ne font que dessiner, avec la brique `nv-fan` du design system.
- **Les cinq onglets et les touches 1 à 5 disparaissent.** La vente et le doute sur son âge sont deux plis sous le geste. Le geste reste toujours visible au bas de la fenêtre ; dans une fenêtre trop basse pour les deux, il défile avec la fiche.
- **Sa ligne de nom ne défile jamais**, avec « Demander » au bout. L'argent, les refus et le désir défilent avec la fiche. La réponse de la modèle vient juste sous son nom, avant la fiche et le brouillon ; « Il ne veut pas » la suit, avant l'argent, pour rester lisible dans une fenêtre basse.
- **Le panneau écrit la fiche** (§ 8 : la fiche était en lecture seule). « Corriger » et « Ajouter une note » passent par la liaison de la personne, jamais par la session du CRM : `PUT /v1/fans/extension/:id/card/:field` et `POST /v1/fans/extension/:id/card/notes`. Le serveur refait tous les contrôles de Messages (droit d'écrire à ce fan, en poste, valeurs bornées) et signe du nom de la personne liée. L'âge ne se corrige pas dans le panneau, et le serveur le refuse par cette porte (`fan_card_field_forbidden`) : il pèse sur ce que Lyah s'autorise, c'est un geste du CRM.
- **Tant qu'il écrit, aucune lettre n'est un geste**, où que soit le curseur ; seule Échap agit. Ce qu'il n'a pas fini est gardé s'il change de fan, dans la mémoire du panneau seulement.
- **Garder, Remplacer** : son choix s'affiche tout de suite et part huit secondes après, le temps d'« Annuler ».
- **Effacer « Il ne veut pas »** demande un second oui, parce que Lyah s'y appuie ; l'historique garde qui l'a fait.

## Alternatives rejetées

- **Un bouton qui envoie par le membre « bot »** : il faut ouvrir l'écriture sur un vrai compte, le message ne porte plus le nom du chatteur, et la paie doit alors trancher qui a vendu. Possible plus tard, par une ADR, quand l'agent écrira seul.
- **Un panneau injecté dans la page Reveal** : fragile, et contraire à la règle de l'extension (rien de stylé dans Reveal).
- **Valider dans le CRM (Suivi) puis copier dans Reveal** : deux onglets, et le chatteur perd la conversation des yeux.
- **Allumer les brouillons pour tout le monde d'un coup** : un agent pas encore entraîné ralentirait les chatteurs ; l'interrupteur par créatrice laisse commencer par la fiche.
- **Dire « Envoyé » au clic** : le taux compterait des messages jamais partis ou retouchés ensuite dans Reveal.
