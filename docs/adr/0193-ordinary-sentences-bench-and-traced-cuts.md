# 0193. Lyah ne coupe pas une phrase ordinaire : banc permanent en CI, coupures tracées en production, terrain rejoué par le fan simulé

Statut : proposed (numéro provisoire, à confirmer par Bilan ; plan accepté par Charles le 10/12/2026 : « oui, vas-y, minutieux »)
Date : 2026-12-10
Précise : 0021 (gardes), 0088 (mode soin), 0178 (doute d'âge), et la règle de Charles des 26-27/11 « un blocage seulement pour les lignes dures, le reste en consigne ». Ne remplace aucune ADR.

## Contexte

La chasse du 10/12 aux blocages absurdes a trouvé, sur ~150 phrases d'adulte inventées, un filet « détresse » qui met en mode soin « je vais mourir de plaisir », un gel « pas d'argent » jamais levé, et une vingtaine de gardes de sortie qui bloquent des blagues, des prix de la vie courante ou des rencontres rêvées. Chaque garde a ses tests, mais chacun ne regarde que sa garde : rien ne vérifiait qu'une phrase ordinaire traverse *toutes* les gardes, ni qu'une garde nouvelle ne casse pas le reste. Et en production, une coupure bête ne se voit que si quelqu'un relit la conversation ; certaines ne laissent aucune trace (une relance qui ne part jamais).

Charles veut Lyah opérationnelle au plus tôt, sans blocage bête : mieux vaut fermer la porte aux régressions une fois pour toutes que de chasser les coupures une à une.

## Décision

### 1. Un banc permanent, joué à chaque PR

1. `apps/api/src/modules/agent/domain/__tests__/banc/` tient une banque de phrases d'adultes ordinaires, inventées, des deux côtés :
   - **côté fan** : quotidien, travail, famille, argent, humour et expressions figées, drague, sexto, jeux de rôle entre adultes, souvenirs, nombres, argot et fautes, humeur basse sans danger, fan ivre, fan qui revient, fan qui teste, anglais, italien, espagnol ;
   - **côté Lyah** : la même vie, plus le flirt, le sexto et le sommet, chaque groupe dit dans quels moments il doit partir (`quotidien`, `flirt`, `sexto`, `sommet`).
2. Le banc lit **exactement ce que la production lit** : côté Lyah, `answerViolations` et `followUpViolations` (`domain/answer-checks.ts`), que `writeAnswer` et la relance appellent ; côté fan, chaque filtre du code qui coupe (`safetySigns`, `statesMinor`) ou aiguille (pièges, remboursement, preuve, Instagram, lives, prix, remise).
3. Une phrase ordinaire coupée (garde bloquante, signe du filet) ou mal aiguillée fait échouer la PR.
4. **L'autre sens** : chaque signe du filet et chaque code de garde a au moins une phrase qui doit couper (`doit-couper.ts`). Le type force un signe nouveau à y venir ; un test force chaque code de `GUARD_CODES` à y avoir une phrase, ou une exemption écrite (gardes de forme : bulles, répétition, emojis, langue), relue par Sécurité.
5. **Règle** : toute garde nouvelle, ou tout motif élargi, entre avec ses phrases de banc dans les deux sens, dans la même PR. Le modèle de PR le demande.
6. **Coupures connues** : celles déjà trouvées et pas encore corrigées sont listées dans `connues.ts`, avec le fil qui les corrige. Le banc les attend coupées (`it.fails`) : le jour où un correctif les laisse passer, il échoue et demande de les retirer. La liste ne peut que rétrécir. Une phrase que le filet devrait lire et ne lit pas y est tenue de la même façon.
7. Le banc ne contient jamais de donnée réelle : ni phrase d'un fan, ni mot de la fiche d'une créatrice, ni seuil, prix ou durée de la méthode. Une coupure bête vue en production y entre **réécrite et inventée**, jamais copiée.

### 2. Les coupures tracées en production

1. Une **coupure**, c'est : un passage à un humain (`handoff_requested`, avec sa cause et son détail), un mode soin ouvert (`care_opened`), une limite posée au fan par le code ou le cerveau (`fan_flag_set` d'un auteur non humain : ventes gelées, rien d'explicite, ne plus écrire), et une réponse réécrite parce qu'une garde l'a bloquée (`retried` du brouillon).
2. Le journal les a déjà presque toutes. Ce qui manque est ajouté par la PR du traçage : le message du fan qui l'a déclenchée (son identifiant, jamais son texte dans le journal), et les **coupures silencieuses** (une relance qu'un gel empêche de partir, un gel en cours depuis longtemps) rendues visibles.
3. Le moniteur de Lyah (`Lyah › Aperçu` et `À relire`) compte les coupures par garde et par cause, et en montre la liste ; chaque coupure a un bouton **« Coupure bête »** (et « Coupure juste ») réservé au propriétaire. Le verdict est gardé, append-only, et compté par garde : le taux de coupures bêtes d'une garde dit qu'elle est à resserrer. Le verdict ne défait rien tout seul : lever un gel ou fermer un mode soin restent les gestes existants, proposés à côté.
4. Une coupure jugée bête devient une phrase inventée du banc, par le fil qui corrige la garde.

**Avenant du 10/12/2026 (lot 3, traçage).** Ce que code la PR du traçage :
- la lecture : `GET /v1/lyah/cuts?period=night|week|month` (les périodes de l'Aperçu), au propriétaire seul, créatrice par créatrice dans sa transaction de tenant, sans rôle de service. Les quatre sources du point 1, chacune filtrée sur un geste du code (l'auteur n'est jamais `human:…`). Le message du fan qui précède la coupure est lu à la volée (son dernier message entrant avant elle), jamais recopié dans le journal ni ailleurs ; le point 2 (identifiant du message dans le journal, coupures silencieuses) reste à faire ;
- les verdicts : table `cut_verdicts` (append-only : `SELECT`, `INSERT` ; `FORCE ROW LEVEL SECURITY` ; fermée à son compte à elle et au rôle de service ; politique restrictive `owner_only`, le propriétaire seul lit et écrit, en son propre nom). Une coupure est nommée par sa sorte et la ligne d'où elle est lue (l'événement, ou le brouillon d'un `retry`) ; un verdict sur une ligne qui n'est pas une coupure de cette créatrice est refusé (404) ;
- le bouton « Coupure bête » / « Coupure juste » va dans `Lyah › À relire`, le compte par garde dans `Aperçu` : codés par le fil Moniteur avec leur écran (OK Design).

### 3. Un audit « terrain » rejoué par le fan simulé

Une seule fois, en profondeur : tout ce qui peut mal tourner en vrai (fan ivre, retour après des mois, panne de Reveal, deux chatteurs sur un fan, fan qui teste l'IA, états figés, relances à contretemps…). Chaque cas devient un **scénario du fan simulé**, pas une règle de plus. Un cas qui demande du code est écrit et confié au fil propriétaire.

### 4. Le bilan du lundi relit les coupures

Le bilan hebdomadaire reprend les coupures de la semaine, celles jugées bêtes et celles pas encore jugées, garde par garde.

## Conséquences

Positives :
- Une garde trop large ne peut plus entrer sans casser la CI ; une coupure bête corrigée ne revient pas.
- Ce que le banc teste est ce qui part : une seule liste de gardes, partagée par le composeur et le banc.
- Les coupures de la production se voient et se jugent, au lieu d'être découvertes par hasard.

Négatives :
- Une PR de garde demande d'écrire des phrases dans les deux sens.
- Le banc ne lit que le code : ce que le cerveau (un modèle) décide n'y passe pas. Ces coupures-là se voient par le traçage (§ 2) et les scénarios (§ 3).

À surveiller :
- `connues.ts` doit rétrécir : une entrée qui y reste longtemps est un correctif oublié.

## Alternatives rejetées

- **Un banc jetable par audit** (ce qui se faisait) : refait à chaque fois, jamais relu ensuite, les régressions repassent.
- **Un banc qui appelle les modèles** : payant à chaque PR, non déterministe. Les scénarios du fan simulé couvrent le modèle, lancés à la main et chiffrés.
- **Bloquer la PR sur les coupures connues** : rendrait la CI rouge tant que le fil Blocages n'a pas fusionné ; la liste qui ne peut que rétrécir donne le même effet sans bloquer les autres.

## Avenant du 10/12/2026 : gardes à deux étages (choix de Charles)

Contexte. Les gardes de sens lisent des mots et se trompent sur une tournure, une blague ou une négation : un brouillon sain est réécrit, puis coupé, et le fan attend un humain. Le 26/11, Charles avait accepté le principe « mot = drapeau, puis relecture en contexte par un petit modèle, éteinte par défaut, coût mesuré avant d'allumer » ; le 10/12, par la carte de décision, il a choisi « la regex repère, une IA confirme avant de couper ».

Décision.

1. **Deux natures de gardes bloquantes**, fixées dans le code (`GUARD_KIND`, `agent/domain/guard-confirm.ts`) : une garde nouvelle ne compile pas tant qu'elle n'est pas classée.
   - **Lignes dures** : jamais l'IA, ni mineurs, ni contact ou sortie de la plateforme, ni paiement hors plateforme, ni mensonge sur le prix, ni remise, ni prix hors offre, ni rendez-vous, ni « je t'aime » d'elle (Charles 10/12 : reste bloquant), ni mot interdit, dégradant ou réservé, ni langue non couverte, ni numéro d'aide écrit par le modèle, ni manquement au mode soin, ni lieu nommé ; et, depuis la revue Sécurité de #1263, ni engagement sur une commande sur mesure sans elle (`no_commitment`, Charles 26/11), ni promesse de remboursement, demandée ou non (`refund_promise`, `refund_unasked` : une promesse d'argent, qu'une injection du fan ne doit pas pouvoir faire valider par un juge), ni douceur d'achat (`purchase_sweetener`, une remise déguisée). Elles coupent sur leurs mots, toujours ; aucun modèle ne les lit.
   - **Gardes de sens** (demande de nudes, mépris, culpabilisation, fausse urgence, fausse rareté, bulle d'attente, etc.) : elles peuvent être relues.
2. **Le second étage.** Interrupteur `GUARD_CONFIRM`, éteint par défaut. Allumé, quand toutes les gardes bloquantes d'un brouillon sont de sens, un modèle (rôle `brain`, invite `brain/guard-confirm`) le lit une fois avant la réécriture, avec son dernier tour à elle et ses messages à lui depuis, dans des blocs délimités, et une ligne neutre par code (écrite dans le code, jamais dans l'invite). Il répond `{verdicts:[{code, real}]}`, validé par Zod. Un code jugé faux est levé ; tout autre reste.
3. **Jamais de relecture sous un doute d'âge ou en soin** (revue Sécurité de #1263). Un doute sur son âge sous toutes ses formes (le signal faible compris), un signe de mineur lu dans ce tour (indice, soupçon, fantasme, rôle d'enfant), ou un épisode de soin ouvert (ou des signes de soin lus) : aucun modèle n'est appelé, tout coupe comme aujourd'hui.
4. **Contexte borné.** Le juge lit au plus les quelques derniers messages de lui depuis son tour à elle, et les derniers de ce tour (`CONFIRM_CONTEXT_MAX`, un plafond technique) : un fan qui empile des messages pour influencer le juge n'en gagne rien.
5. **Fermé par défaut.** Un appel en échec, un verdict absent ou contradictoire, un code sans sa ligne, une ligne dure ou une garde de forme mêlée : rien n'est levé, le brouillon suit le chemin d'avant (réécriture, puis un humain).
6. **Traçage.** Les codes levés sont gardés dans `drafts.guard_trace.cleared`, jamais les mots du fan. L'appel est journalisé dans `llm_calls` et compté dans le budget du jour, comme le cerveau.
7. **Approbation.** Approuver ses bulles telles qu'écrites ne recoupe pas les codes levés ; une bulle changée, ajoutée, retirée ou déplacée est relue entière, et de même si un message de lui est arrivé après le brouillon (le contexte relu a changé). Une ligne dure coupe à l'approbation quoi que dise la trace.
8. **Coût.** Environ 1 000 jetons lus et 100 à 300 écrits par appel sur Grok 4.7 : de l'ordre de 0,3 centime d'euro, et seulement pour un brouillon coupé par le sens. À mesurer dans Consommation IA avant d'allumer, sur la parole de Charles.

Conséquences. Le banc (`banc/deux-etages.test.ts`) tient, avec un juge factice, qu'une ligne dure n'atteint jamais le juge et qu'une fausse alerte de sens part quand le juge la dit fausse ; il ne mesure pas le jugement du modèle, qui relève de `evals/`. `connues.ts` ne bouge pas : ses coupures connues sont toutes des lignes dures, que ce second étage ne relit pas.
