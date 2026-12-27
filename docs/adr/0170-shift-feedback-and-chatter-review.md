# 0170. Les retours de shift servent à l'IA, et l'IA relit les shifts des chatteurs pour un bilan de coach

Statut : accepted (« ok relecture des shifts » de Charles, 26/11/2026, après le brainstorm du même jour). Amendée le 26/11/2026 (§§ 20 à 25 : le retour léger, « ok rapport léger » de Charles ; §§ 26 à 32 : la carte de faute et les niveaux, « ok maquette bilan » de Charles). Avenants du 04/12/2026 (§§ 33 à 39 : l'échantillon de la semaine) et du 10/12/2026 (§§ 40 à 48 : repères, omissions, couverture, forme du bilan, « ok plan bilan » de Charles)
Date : 2026-11-26
Précise : 0050 § 10 (le mini feedback), 0042 § 5 (les remontées lues par le topo de la créatrice), 0102 (la banque d'exemples), 0109 (la fiche du fan écrite depuis l'extension), 0025 (le chatteur chatte dans Reveal). Ne remplace rien.

## Contexte

1. Le retour de fin de shift (commentaire, incident, remontées) prévient le propriétaire d'un incident et s'arrête là : l'agent qui parle aux fans n'en apprend rien.
2. Les chatteurs écrivent aux fans dans Reveal avec leur propre compte membre (ADR 0025). Impera lit ces conversations, mais personne ne relit ce qu'ils écrivent : le propriétaire n'a pas le temps, et il n'y a pas encore de manager.
3. Sur chaque message côté créatrice, Reveal donne le nom du membre de l'équipe qui l'a écrit (`authorMessage.displayName`, lu par le connecteur). Impera ne le garde pas : un message humain est seulement `author = 'human'`.
4. Le dépôt est public. La méthode de chatting de l'agence, sa grille de relecture et ses règles de vente n'y entrent pas.

## Décision

### A. Les retours de shift

1. **Le code apporte les chiffres, le chatteur apporte le pourquoi.** Le panneau de retour affiche en lecture seule les ventes du shift, les brouillons de l'agent corrigés ou jetés et les passations. Quand il a corrigé beaucoup de brouillons, une question à choix fermés demande pourquoi.
2. **« Lier à un fan »** sur une remontée : le fan est choisi dans la liste de son shift, jamais tapé. Deux catégories de remontée en plus : l'agent, une idée. « Rien à signaler » reste en un geste.
3. **Tri automatique** de chaque retour en cases fermées (un fan, la créatrice, l'agent, l'outil, l'équipe), par la passerelle LLM avec un schéma de sortie Zod. Le texte du chatteur est une donnée non fiable, dans un bloc délimité (règle 4 de `CLAUDE.md`) ; il n'entre jamais tel quel dans un prompt de conversation.
4. **Ce qui touche un fan** entre tout de suite dans sa fiche, marqué « par un chatteur », avec le droit d'écriture du chatteur pendant son shift (ADR 0109).
5. **Ce qui touche la créatrice ou l'agent** devient une proposition d'ajustement (un réglage, un script, une consigne, un exemple), avec ses preuves, que le propriétaire applique ou ignore. Un retour ne change jamais seul un prompt ni une règle de code. Seul le propriétaire valide un réglage de vente ; un manager peut traiter un manque de contenu.
6. **Remontées.** L'urgent sonne tout de suite (incident, sécurité d'un fan). Un même sujet signalé par deux chatteurs, ou trois fois en sept jours, remonte sans attendre. Le reste va dans le point du lundi. Il n'y a pas de résumé quotidien.

### B. L'agent relit les shifts des chatteurs

7. **Auteur de chaque message.** Impera garde le nom du membre Reveal sur chaque message humain et le rattache au chatteur relié (ADR 0050 § 5). Un nom inconnu, ou porté par deux membres, rend le message « non attribué » : il n'est jamais compté contre personne.
8. **Trois couches.**
   - Les gardes du code, rejouées sur chaque message humain : sans appel au modèle, objectives.
   - Une relecture par le modèle de chaque conversation du shift, contre la grille de l'agence et la fiche courte de la persona.
   - Le bilan, écrit seulement à partir de ces relectures et des chiffres calculés par le code. Un chiffre que le modèle écrirait sans l'avoir reçu est refusé.
9. **La grille vit en base, pas dans le dépôt.** Une remarque cite sa règle par un code générique (par exemple `rule.example_1`). Le libellé lisible et la règle elle-même sont saisis hors dépôt, en base. Les tests utilisent des règles et des phrases inventées.
10. **Jugé sur les règles, jamais sur le style.** Un chatteur n'est jamais comparé à ce que l'agent aurait écrit, ni aux autres chatteurs. La forme de ses messages ne compte jamais dans un dossier : elle peut seulement apparaître comme un conseil.
11. **Ventes faites et manquées.** Une occasion manquée n'est relevée que là où des signaux lus par le code montrent qu'une vente était possible. Chaque remarque cite la règle qui la fonde.
12. **Le bilan.** C'est une page dans l'espace du chatteur, lue le même jour que le propriétaire. Il y trouve :
    - ses chiffres face à sa période précédente ;
    - au plus trois points à travailler, chacun avec l'extrait de conversation redessiné depuis la base (jamais une capture, pseudos masqués), la phrase en cause, une note pédagogique et une réponse possible à la place ;
    - ce qui est bien fait ;
    - ses progrès.

    Aucun compliment n'est forcé : un bilan sans rien de bon le dit.
13. **Rythme.** Un nouveau chatteur a deux semaines d'accompagnement, avec un court bilan après chaque shift. Ensuite, un bilan par semaine.
14. **Contester.** Le chatteur conteste un point en une ligne, et le manager tranche. Un point contesté ne compte pas tant qu'il n'est pas tranché.
15. **Dossier « à examiner ».** Il s'ouvre tout de suite pour une fraude ou un problème de sécurité. Pour une autre faute, il s'ouvre quand la même revient trois fois en deux semaines après avoir été expliquée dans un bilan. Pendant l'accompagnement, seuls la fraude et la sécurité en ouvrent un. L'agent ne pose jamais de malus : un humain décide (le malus est permis au manager).
16. **Primes.** Quand un chatteur n'a rien à se faire reprocher et dépasse les attentes, l'agent propose une prime au propriétaire, avec ses preuves. Le propriétaire décide seul.
17. **Exemples.** Une réponse de chatteur qui apprend vraiment quelque chose peut être proposée comme exemple. Le propriétaire la valide avant qu'elle entre dans la banque de la créatrice (ADR 0102) ou dans les guides. Elle reste anonyme pour les autres chatteurs.
18. **Transparence.** Les chatteurs sont prévenus, dans leur contrat et dans l'app, que leurs conversations avec les fans sont relues, pour le suivi et pour les aider. Rien d'autre n'est relu : ni le temps d'inactivité, ni les clics. La commission n'apparaît jamais dans l'extension.
19. **Tout est relu**, pas un échantillon.

## Conséquences

- Positives : le chatteur reçoit un retour régulier, précis et vérifiable. Le propriétaire ne lit plus que ce qui demande son attention. L'agent apprend des retours par la fiche du fan et par des ajustements validés, jamais en silence.
- Négatives : une dépense de modèle par shift. Elle est estimée à environ 2 centimes par conversation, soit environ 50 centimes pour un shift de 30 conversations, plus environ 15 centimes par bilan hebdomadaire. Elle sera mesurée sur un premier shift réel et annoncée avant le premier passage. Le module `agent` lira des conversations écrites par des humains, sans y répondre.
- À surveiller :
  - Un bilan trop sévère ou trop générique. Les contestations tranchées en faveur du chatteur servent de mesure.
  - Un nom de membre Reveal changé en cours de période : les messages concernés passent en « non attribué ».

## Mise en œuvre

- Migration 0272 : le nom du membre Reveal sur le message humain et son rattachement au chatteur.
- Migration 0273 : les relectures, les bilans, les dossiers et les contestations, en FORCE RLS, `REVOKE ALL`, `GRANT` explicites, `impera_service` en SELECT seul.
- Les jobs passent par des tâches nommées sous `withTenantJob`. Aucun plafond nouveau du rôle de service sans l'accord de la relecture de sécurité.
- Les écrans (bilan du chatteur, propositions du lundi) attendent le feu vert du propriétaire sur maquette.

## Alternatives rejetées

- **Comparer le chatteur à la réponse de l'agent** : ça impose un style. Chaque chatteur garde sa manière d'écrire.
- **Relire un échantillon** : moins cher, mais injuste, parce qu'une faute dépend alors du tirage.
- **Des captures d'écran des conversations** : ce sont des images de données réelles à stocker et à protéger, alors que l'extrait redessiné depuis la base suffit.
- **Laisser l'agent poser le malus** : refusé, un humain décide toujours.
- **Mettre la grille dans les prompts versionnés** : le dépôt est public.

## Amendement du 26/11/2026 : le retour léger

Charles a validé la maquette le 26/11, puis demandé un retour obligatoire qui ne s'accumule pas et ne contraint pas trop (« ok rapport léger », 26/11/2026). Il a choisi sur carte, le même jour, que le rapport avec montant n'est pas concerné. Cet amendement précise le § A et l'ADR 0050 § 10 : le mini feedback n'était jusqu'ici ni demandé ni rappelé.

20. **Il ne sert qu'à ce qu'Impera ne voit pas** : ce qui s'est passé hors du chat, un souci de la plateforme, l'agent qui déraille, une idée. Les chiffres du shift sont lus par le code et montrés en lecture seule (§ 1) ; la qualité vient de la relecture (§ B).
21. **Trente secondes au plus.** Tout est pré-rempli. « Rien à signaler » se fait en un geste, les catégories et les fans se choisissent, le texte libre est facultatif.
22. **Demandé à la prise de poste.** « Je prends mon poste » est refusé tant que le retour du shift précédent manque (`shift_check_in_feedback_due_conflict`, avec le shift en cause), et l'écran l'ouvre tout de suite. Le retour reste possible dès 30 minutes avant la fin du shift.
23. **Un seul retour en attente.** Seul le dernier shift ouvert d'un membre prend un retour. Dès qu'un shift plus récent ouvre le sien, le précédent expire : il est refusé (`shift_feedback_expired_conflict`), compté « sans retour » dans Équipe › Rapports pour le propriétaire et les managers, et ne se rattrape jamais. Rien ne s'enlève de la paie.
24. **Le rapport avec montant ne change pas.** Sur un compte dont la paie lit les rapports (source « déclarée »), le rapport de fin de shift garde son bouton et ses deux rappels (ADR 0077) : la paie le lit, il n'expire pas.
25. **Lier à un fan** écrit la phrase dans sa fiche comme la note de « Rendre la main » (fait `operator_note`, avec son auteur), par la tâche des conversations, une fois par remontée.

## Amendement du 26/11/2026 : la carte de faute et les niveaux

Le 26/11 au soir, Charles a lu les vraies conversations de ses chatteurs analysées par Impera. Il a demandé un bilan qui relève tout ce qui nuit à l'achat ou à la relation, avec un retour constructif, et un ton plus ferme sur ce qui se répète ou qui est grave (« il faut vraiment coder ça »). Il a choisi sur carte d'afficher le manque à gagner en euros au chatteur, puis d'être alerté dès la première fois pour une sortie de plateforme. Il a validé la maquette (« ok maquette bilan ») et le catalogue des fautes avec leurs niveaux le même soir. Cet amendement précise les §§ 11, 12 et 15.

26. **Une carte par faute.** Elle montre, dans cet ordre : son niveau, ce qu'elle a coûté, l'extrait redessiné, ce que le fan a ressenti à ce moment-là, « comment tu aurais pu la mener » en deux ou trois messages réécrits dans la voix de la créatrice, et la règle. Un point bien fait montre ce qu'il a rapporté, au même endroit. Les messages réécrits ne recopient jamais ceux du fan.
27. **Le manque à gagner est montré en euros au chatteur**, sur chaque carte et en total du shift ou de la semaine. Il est calculé par le code au prix de l'étape suivante du script en cours, jamais écrit par le modèle. Quand il ne se chiffre pas (une promesse faite au nom de la créatrice), la carte dit ce qui est en jeu à la place. La commission n'apparaît jamais.
28. **Quatre niveaux, fixés par le code de la faute.** Chaque faute a un code neutre. Son libellé et son niveau sont saisis hors dépôt, en base, comme la grille (§ 9). Le modèle ne choisit pas le niveau, et un niveau peut dépendre d'un fait lu par le code.
    - 0 : un conseil, jamais compté.
    - A : la règle du § 15. La première fois, une explication. Ensuite, un rappel ferme. À trois fois en deux semaines après l'explication, un dossier.
    - B : une remarque ferme dès la première fois. Un dossier à la deuxième fois en deux semaines.
    - C : un dossier pour le propriétaire dès la première fois, comme une fraude ou un problème de sécurité.
29. **Le compteur est celui du code.** Une occurrence ne compte qu'une fois la faute expliquée au chatteur dans un bilan. Une occurrence contestée ne compte pas tant qu'elle n'est pas tranchée. Pendant les deux semaines d'accompagnement, seul le niveau C ouvre un dossier.
30. **Le ton suit le niveau et le compteur**, jamais le prompt : gris pour une explication, ambre pour un rappel ferme, rouge pour une faute grave.
31. **Rythme.** Le bilan hebdomadaire relit toutes les conversations de la semaine (§ 19). Pendant l'accompagnement, un court bilan suit chaque shift.
32. **Partage du travail.** Le module `agent` relit les conversations et produit les remarques par occurrence, avec le code de la faute. Le module `team` garde les niveaux, compte les occurrences, ouvre les dossiers, reçoit les contestations et rend « Mon bilan ». Il lit les remarques par l'`index.ts` de l'agent.

## Avenant du 27/11/2026 : la sortie de plateforme épargne ses propres comptes

Décision de Charles (27/11, méthode § 10.27 Q3, amendement de la faute de sortie de plateforme). Quand la relecture des chatteurs relèvera cette faute, elle épargnera deux cas : un chatteur qui demande le pseudo Instagram d'un fan pour une cam déjà payée ; un chatteur qui donne à un fan qui le demande le compte Instagram de la créatrice (wishlist, cam) ou son TikTok (lives), comparé exactement aux pseudos saisis dans sa fiche (avenant de l'ADR 0143 § 9). Le reste ne change pas : Snap, un appel, un paiement hors Reveal, tout autre compte, alerte dès la première fois. Au 27/11, aucune relecture ne produit encore de remarque dans le code (`ShiftRemarkSource` vide) et la grille des fautes vit en base (§ 9) : la règle s'appliquera au module qui les produira. La garde des approbations, elle, applique déjà la même exception aux messages des chatteurs.

## Avenant du 04/12/2026 : l'échantillon de la semaine

Décision de Charles (04/12/2026, 17 h 13), après le débat sur la méthode du même jour. Il veut que le bilan de la semaine montre au chatteur quelques conversations entières tirées au hasard, jugées par l'agent, avec son feu vert avant. Cet avenant complète les §§ 12, 19 et 31. Il ne revient pas sur l'alternative rejetée « relire un échantillon » : tout reste relu.

33. **Le tirage.** Chaque semaine, pour chaque chatteur, le code tire au hasard un petit nombre de conversations parmi celles où il a assez écrit, en messages qui lui sont attribués (§ 7). Ces deux nombres sont des réglages saisis par le propriétaire, jamais écrits dans le dépôt ; les tests utilisent des valeurs inventées. Les messages non attribués n'entrent pas. Le tirage est gardé avec sa graine pour être rejoué.
34. **Une relecture entière.** L'agent relit chaque conversation tirée et rend ce qui allait et ce qui n'allait pas, chaque point avec ses messages et une autre façon de faire. La sortie est validée par un schéma ; le texte du fan et celui du chatteur sont des données dans un bloc délimité.
35. **Aucune faute en plus.** L'échantillon ne crée ni ne compte aucune occurrence : le compteur reste celui du § 29, nourri par la relecture complète. Un point qui correspond à une faute de la grille renvoie à la remarque existante. Une faute compte donc pareil qu'elle tombe dans le tirage ou non.
36. **Le feu vert du propriétaire.** L'échantillon n'est visible du chatteur qu'après la validation du propriétaire, qui peut retirer un point. Le reste du bilan, cartes de faute comprises, suit le § 12 sans attendre (choix de Charles sur carte, 04/12/2026).
37. **Le coût** est estimé à quelques centimes par conversation tirée. Il est mesuré sur une conversation inventée avant le premier passage réel.
38. **Les écrans** (l'échantillon dans « Mon bilan », la file à valider du propriétaire) attendent le feu vert du propriétaire sur maquette.

## Précisions du 04/12/2026 : l'échantillon tel que le code le tient

Décision de Charles (04/12, méthode § 10.18), maquette validée par Design puis par lui (« ok maquette échantillon »). Ces précisions disent comment le code (EQ-29) tient les §§ 33 à 38, après « ok maquette échantillon » et les relectures de Design et de Sécurité.

39. **Ce que le code tient.**
    - **Tirage par le code.** Chaque semaine, pour chaque chatteur et chaque créatrice, le code tire au hasard des conversations où il a écrit. Combien, et combien de messages attribués font qu'une conversation compte, sont des nombres de la méthode : le propriétaire les saisit dans un réglage, jamais écrits dans le dépôt (règle 8 bis). Tant qu'ils ne sont pas saisis, rien n'est tiré. Le code ne garde qu'une borne technique large. Le tirage est gardé avec sa graine, une fois par semaine ; le rejouer ne crée rien.
    - **Lecture par l'agent.** Le module `agent` lit chaque conversation tirée en entier et rend, par conversation, ce qui est bien fait et ce qui est à revoir : le titre, ce que le fan a ressenti, une autre façon de faire en au plus trois messages, la culpabilisation signalée à part. Sa sortie est vérifiée par le contrat à la frontière ; ses mots sont des données, jamais du texte du dépôt.
    - **Aucune faute comptée.** Un point de l'échantillon ne compte jamais au § 29. Quand il recoupe une remarque du bilan complet, il est montré comme « déjà dans ton bilan », jamais compté deux fois.
    - **Le feu vert du propriétaire.** Le chatteur ne voit rien avant l'OK du propriétaire, qui valide depuis sa file « à valider » ou retire un point, avec une raison facultative que le chatteur ne voit jamais. Un point retiré peut être remis tant que l'échantillon attend. Une fois validé, plus rien ne change.
    - **Expiration.** Un échantillon non validé ne part jamais seul : il expire quand l'échantillon suivant du même chatteur et de la même créatrice arrive, et seul le plus récent se valide.
    - **Droits.** L'application ne crée jamais un échantillon ni un point ; le worker les écrit et ne les change jamais. Le chatteur ne lit que les siens, validés, sans les points retirés ni les raisons ; un manager n'en lit aucun. Les règles sont dans les politiques de la base (migration 0312, numéro provisoire).

## Avenant du 10/12/2026 : le bilan juge aussi ce qui n'a pas été fait

Décision de Charles (« ok plan bilan », 10/12/2026), après une revue. Une lecture du code a montré deux choses. La grille aurait reconnu la plupart des fautes écrites, mais rien ne tourne : aucune remarque n'est produite, l'échantillon n'a pas de lecteur, et l'auteur Reveal de chaque message est lu puis perdu. Une relecture message par message ne voit pas les omissions ; le bilan doit donc aussi juger ce qui n'a pas été fait. Cet avenant précise les §§ 7, 11, 12, 19, 27, 31 et 36. Ses seuils sont des réglages saisis par le propriétaire, jamais écrits dans le dépôt (règle 8 bis) ; les tests utilisent des valeurs inventées.

40. **L'auteur est gardé à l'entrée.** Le nom du membre Reveal que le connecteur lit déjà sur chaque message côté créatrice est stocké avec le message. Il est relié au chatteur selon le § 7. Le bilan sépare quatre origines : le chatteur, l'agent, les automatisations de la plateforme (champ `origin`) et les messages de masse. Un défaut d'un message automatique devient une proposition de réglage pour le propriétaire, jamais une faute du chatteur.
41. **Des repères calculés par le code.** Pour chaque chatteur et chaque créatrice, sur la période, le code calcule des repères sans aucun appel au modèle :
    - la part des fans engagés à qui une offre a été faite ;
    - le délai de réponse médian par tranche horaire ;
    - la part des conversations qui finissent sur un message du fan resté sans réponse ;
    - la part du chiffre faite par ses plus gros payeurs ;
    - les nouveaux acheteurs ;
    - les contenus annoncés et jamais envoyés.

    Chaque repère est comparé à la période précédente du même chatteur, jamais à un autre (§ 10).
42. **Les fautes d'omission.** Certaines fautes de la grille sont calculées par le code sur la période, et non trouvées dans un message. Exemples : un fan laissé sans réponse, un fan engagé jamais sollicité alors que rien ne l'interdisait, une promesse non tenue. Elles suivent les niveaux et le compteur des §§ 28 et 29. Leur code neutre, leur libellé et leur niveau vivent en base, comme le reste de la grille (§ 9).
43. **Le manque à gagner d'une omission** est montré au chatteur en fourchette marquée « estimé ». Le code le calcule à partir de sa part habituelle d'acheteurs et de son panier moyen. Le modèle ne l'écrit jamais. Ce point précise le § 27, qui ne chiffrait que l'étape suivante d'un script.
44. **La couverture et l'attente de la synchro.** Le chatteur écrit dans la plateforme, et ses messages arrivent au fil des synchronisations. Chaque bilan dit donc la part des conversations et des ventes de la période dont Impera a les messages. Il ne part qu'une fois la période synchronisée, ou au bout d'un délai réglé par le propriétaire. Sous un seuil réglé, il est marqué « partiel » : il ne compte alors aucune faute de délai ni d'omission. Pendant l'accompagnement, le court bilan suit le shift dès que ce shift est synchronisé, et non à sa fin (précise le § 31).
45. **La forme du bilan** (précise le § 12), dans cet ordre :
    - une auto-évaluation courte, remplie par le chatteur avant de voir le bilan, puis comparée au bilan ;
    - ce qui est bien fait ;
    - les repères du § 41 ;
    - les fautes de niveau B et C, à part ;
    - un petit nombre d'axes de progrès, réglé par le propriétaire, chacun avec ses cartes de faute (§ 26) et un réflexe « si… alors… » ;
    - quelques objectifs chiffrés tirés des repères ;
    - « ce que je retiens », en quelques phrases écrites par le chatteur ;
    - les objectifs et les phrases du bilan précédent, avec ce qu'ils sont devenus.

    Le reste des cartes va en annexe. Les extraits restent redessinés depuis la base, sans capture (alternative rejetée inchangée).
46. **Le feu vert du propriétaire sur tout le bilan au début.** Pendant une période de rodage dont le propriétaire règle la durée, à partir du premier bilan, aucun point n'arrive au chatteur sans l'OK du propriétaire, cartes de faute comprises. Ensuite, la règle du § 36 revient : seul l'échantillon attend son OK. Ce point précise le § 36 et le choix sur carte du 04/12/2026.
47. **Le coût** de la relecture par le modèle est mesuré sur une conversation inventée, puis annoncé chiffré au propriétaire avant le premier passage réel. Les repères et les fautes d'omission ne coûtent aucun appel au modèle.
48. **Les écrans** (la nouvelle forme de « Mon bilan », l'auto-évaluation, la file de validation du propriétaire) attendent le feu vert du propriétaire sur maquette.

## Précisions du 23/12/2026 : les remarques que le code voit seul

Suite du « ok plan bilan » du 10/12/2026. Ces remarques ne coûtent aucun appel au modèle et n'emploient aucun seuil.

49. **Ce que le code voit dans les messages d'un shift**, sur un message attribué à un seul chatteur (§ 7) : une offre faite alors que la précédente n'était pas ouverte, un média que ce fan avait déjà, et une vente à montrer comme réussite. Un message qui peut être un envoi de masse n'est compté contre personne. Le délai et l'omission attendent les réglages du propriétaire (§§ 42 et 44).
50. **Rien n'est gardé avant la décision.** Une remarque est calculée quand le propriétaire ouvre sa file, dans sa propre transaction, avec un identifiant stable. Une ligne n'entre dans `chatter_remarks` qu'à sa décision, « envoyée » ou « retirée ». La première décision reste, la ligne n'est jamais modifiée. Il n'y a donc ni tâche de fond ni rôle de service.
51. **Le chatteur ne lit que ses remarques envoyées**, et la base le tient (RLS). Ce choix applique le § 46 à toutes les remarques vues par le code, tant que le propriétaire n'a pas réglé la durée du rodage.
52. **Le niveau et les mots d'une faute** (libellé, ce que le fan ressent, l'autre façon de faire) sont saisis par le propriétaire, sous un code neutre. Une faute sans niveau saisi ne peut pas être envoyée ; elle peut être retirée.
53. **Le propriétaire peut écarter un nom d'auteur** : « ce nom n'est personne de l'équipe, ne me le demande plus ». C'est un lien vers « personne » (`none`) : ses messages restent non attribués, aucune remarque n'en sort. Relier ce nom ensuite retire l'écart, « Reprendre » aussi. Il relie, change et écarte ces noms dans Équipe › Comptes Reveal, et décide les remarques une par une dans Équipe › Rapports ; un manager ne voit ni l'un ni l'autre. Le pseudo du fan n'est lu que là, à l'affichage.
54. **Les points envoyés se lisent dans Moi › Mon bilan, quel que soit le moment de l'envoi** : le propriétaire décide souvent après la fin du shift, alors qu'Aujourd'hui ne montre que le shift qui vient de finir. Le chatteur y retrouve ses shifts qui portent au moins un point envoyé, le plus récent ouvert, les autres dans une liste. Un shift ne compte comme lu qu'une fois ouvert (§ 29). Il ne voit que les siens ; ni un manager ni un autre chatteur ne les trouve là. Rouvert, un point garde le ton de sa première lecture : ce qui s'est passé avant l'explication n'est jamais un rappel ferme. Sous le bilan d'une période, ces shifts sont repliés (« Shift par shift ») et ne comptent comme lus qu'à l'ouverture du repli.
