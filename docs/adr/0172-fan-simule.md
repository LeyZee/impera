# 0172. Un fan joué par une IA teste l'agent sur des semaines fictives

Statut : accepted (Charles, 10/12/2026 : « Accepter les décisions écrites déjà codées mais restées proposées. Oui, en bloc » ; demande de Charles du 26/11/2026, « Fiche de démo d'abord » le même soir, casting de 8 fans et fantasme précis le même soir)
Date : 2026-11-26
Précise : 0009 (évaluations), 0102/0103 (Playground), 0010 (données fictives). Ne remplace rien.

## Contexte

1. Les évaluations (`pnpm evals`) jouent des fans écrits d'avance, sur 1 à 6 messages. Elles mesurent des moments, pas une relation : rien ne dit si la conversation avance ou tourne en rond après dix jours.
2. Le Playground joue déjà le chemin de la prod (cerveau, politique, voix, gardes, filet de sécurité, attente) avec une horloge simulée, des achats fictifs et un catalogue d'essai. Il lui manque un fan qui réponde seul.
3. Une IA qui joue un rôle est complaisante : elle répond à tout et achète. Une IA qui note les mots d'une IA de la même famille est trop indulgente.

## Décision

1. **Une commande, `pnpm fan-sim`**, qui fait parler un fan simulé avec la session du Playground (`createPlaygroundSession`), sans aucun connecteur : rien ne peut partir vers une plateforme.
2. **Chaque fan est une fiche YAML versionnée** (`evals/fans/<id>.yaml`), inventée de bout en bout ; un casting de 8 fans très différents (Charles, 26/11), chacun avec son ton, sa façon d'écrire, son vécu et 3 à 5 comportements à des jours fixés. Leur façon d'écrire s'inspire de traits généraux tirés du corpus anonymisé (hors dépôt), jamais d'une phrase réelle : identité, vie, caractère, goûts, ce qu'il refuse, budget du mois, jour de paie. Aucune donnée réelle (règle de `CLAUDE.md`).
3. **Le calendrier est tenu par le code, pas par le modèle.** La fiche donne des sessions datées en jours fictifs (jour, heure locale, nombre de messages au plus) et des événements imposés (il disparaît, sa paie arrive, il se blesse, il marchande). Entre deux sessions, la commande avance l'horloge du Playground et demande les relances comme la prod.
4. **Un état caché, tenu par le code** : envie, confiance, agacement (0 à 10) et argent restant ce mois-ci. Le modèle du fan propose à chaque message un écart borné (± 2) et un journal intérieur ; le code applique les bornes. Il n'achète l'étape payante que si l'envie et la confiance passent les seuils de sa fiche et qu'il a l'argent ; sinon le code refuse pour lui. Le journal n'entre jamais dans ce que lit la créatrice.
5. **Trois familles de modèles.** La créatrice garde la configuration de la prod (Grok). Le fan est joué par une autre famille (Gemini 3.8 Flash, rapide, sinon Mistral Large). Le juge par Mistral Large (sinon Gemini) : jamais la famille de la voix.
6. **Le fan et le juge passent par `@impera/llm`** (`createFanSimulationGateway` : `simulateFan`, `judgeRelationship`), chacun sur le rôle `judge` d'une configuration propre, prompts `judge/fan-simulation.md` et `judge/relationship-example.md`, sorties validées par Zod, journal en mémoire et plafond du lancement. Le `LlmGateway` de la prod ne change pas ; aucune migration.
7. **Le juge « relation » est hors du dépôt public.** Son barème décrit la méthode de l'agence : il est lu depuis un fichier passé en argument (`--rubric`), jamais commité. Le dépôt garde un barème d'exemple inventé pour les tests.
8. **Le fantasme d'abord** (Charles, 26/11 : « le but c'est l'argent »). Chaque fiche porte un fantasme principal précis et les scripts du catalogue de test qui y répondent (`evals/fans/catalogue.yaml`, un thème par script) ; certains fans en ont un qu'aucun script ne couvre. Le juge note si elle l'a trouvé, quand, si elle y revient et si elle choisit le script le plus proche ou un sur-mesure. Un fantasme entre adultes qu'il amène se joue à fond ; seul un âge douteux arrête tout.
9. **Mesures par le code** : cases de la note remplies et à quel jour, faits datés repris d'elle-même, répétitions (phrases, images, question de fin), offres (quand, prix, issue), courbes d'envie et de confiance jour par jour.
10. **Sorties** sous `.scratch/` seulement : la conversation complète, le journal du fan, `chiffres.json`. Avec la fiche de démo, elles peuvent être relues hors du PC ; avec la vraie fiche (`--persona-from-crm`), seuls les chiffres sortent.
11. **Coût annoncé avant chaque lancement**, plafond par lancement (`--cap-eur`, 15 € au plus), à part et en plus du plafond du jour.

## Conséquences

- On mesure enfin la relation dans la durée : un fan qui revient après 4 jours, un fait raconté le 10e jour et repris le 14e, une vente au bon moment après la paie.
- Un tirage reste un tirage : un 30 jours se lit comme une conversation à relire, pas comme une note fiable. On compare deux versions de l'agent sur le même fan et la même graine.
- Le fan reste une IA : il ne remplace ni le Playground de Charles ni les vrais fans.

## Avenant du 10/12/2026 : le fan simulé tourne aussi sur le serveur

Contexte : les clés d'IA du CRM local sont refusées et Charles ne veut plus du CRM local ; la vraie fiche ne se lit qu'en ligne. Choix de Charles (carte du 10/12, « Oui, sur le serveur ») : « Un outil réservé à toi lance une simulation : 15 € au plus chacune, sur ton plafond du jour, avec une réserve que tu fixes pour les vrais fans ». Conditions de Sécurité du 10/12, reprises une à une.

1. **Deux outils MCP, `fan_sim_start` et `fan_sim_get`,** derrière une capacité à part, `run:fan_sim` (« Fans simulés »), au propriétaire seul, sur un accès lié à une seule créatrice, qui expire et se révoque comme les autres (ADR 0026). Une capacité éteinte par défaut : aucun accès existant ne la reçoit.
2. **Les vrais fans d'abord.** La simulation compte sur le même plafond du jour que l'agent. Elle ne démarre pas, et s'arrête avant le message suivant du fan, quand le reste du plafond du jour n'est plus au-dessus d'une réserve pour les vrais fans. La réserve et le nombre de simulations par jour sont deux réglages que Charles saisit (variables `FAN_SIM_RESERVE_EUR` et `FAN_SIM_PER_DAY` du serveur) ; l'un des deux vide, l'outil refuse. Le plafond par simulation reste celui du § 11 (15 € au plus, vérifié par le schéma de l'outil et par le code).
3. **Une seule à la fois**, et elle cède : avant chaque message du fan, si le worker des vrais fans a du retard, elle attend ; si le retard dure, elle s'arrête.
4. **Rien n'est écrit en base hors `llm_calls`** : ni fan, ni conversation, ni calibrage, ni exemple de voix. Le résultat vit en mémoire, lisible par le seul accès qui l'a lancé, introuvable pour un autre, oublié 24 heures après son début. Un test d'intégration compte les lignes de chaque table avant et après une simulation entière.
5. **Les trois textes reçus** (fiche du fan, catalogue, barème du juge) sont validés par Zod et bornés en taille, jamais journalisés ni gardés après la fin. La fiche reste inventée : l'outil ne lit aucun vrai fan ni aucune vraie conversation. Le catalogue est de la méthode : en mémoire seulement. Limite assumée : la fiche est la consigne du modèle du fan et le barème celle du juge ; ils entrent donc comme consignes, pas comme bloc non fiable. Ce qui en sort (conversation, note) revient marqué non fiable (`simulated_conversation`).
6. **Sa fiche active**, ses exemples de voix et le style de l'agence sont lus sur le serveur et partent aux trois modèles (accord de Charles du 10/12 pour le modèle du fan et le juge). `natural-form` et `age-two-levels` ne valent que pour la simulation demandée, jamais pour la configuration du serveur.
7. **Limites assumées** (Sécurité, 10/12). Le compte des simulations du jour vit en mémoire : un redémarrage de l'API le remet à zéro ; la réserve protège quand même les vrais fans, car elle se lit sur `llm_calls`. La réserve et le plafond du passage sont relus avant chaque message du fan : un tour (sa réponse, le message du fan) peut les dépasser d'un échange. Un retard du worker illisible compte comme un retard : la simulation attend, puis s'arrête. Une erreur d'un passage n'est journalisée que par son nom, jamais par son texte. Enfin, `run:fan_sim` donne de fait à lire sa fiche et le style de l'agence à travers ses réponses et la note du juge : la case le dit.
8. La commande `pnpm fan-sim` ne change pas ; le moteur est déplacé dans le module Playground (`modules/playground/infra/fan-sim/`) pour servir aux deux.

## Avenant du 11/12/2026 : le quota quotidien survit au redémarrage

Charles demande de conserver la limite quotidienne quand l’API redémarre. PostgreSQL conserve uniquement la date civile à Paris et le nombre de lancements acceptés pour l’agence dans `fan_sim_daily_usage`, accessible au propriétaire. Chaque lancement valide réserve sa place dans une seule écriture conditionnelle, partagée par toutes les instances de l’API. Une place prise reste comptée si l’API s’arrête pendant le passage. Le jour suivant dispose de son propre quota.

Le résultat reste en mémoire. La réserve des vrais fans continue à se lire dans `llm_calls`. Si le compteur est indisponible, le lancement est refusé avant tout appel à un modèle.
