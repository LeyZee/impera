# Fiches de tâches

Une fiche = une session Opus 5.5 = une branche `task/<id>-<slug>` = une PR. Une session ne touche pas à ce qui n'est pas dans sa fiche ; si elle découvre un besoin, elle crée une nouvelle fiche `proposed` (`PROPOSED-<slug>.md`) et le note dans son entrée de journal.

## Format

```
# <ID> <Titre>
Statut : proposed | todo | in_progress | blocked | done
Phase : n
Dépend de : <IDs>
Branche : task/<id>-<slug>

## Objectif (1 phrase)
## Contexte à lire (fichiers précis)
## À faire (liste vérifiable)
## Critères d'acceptation (tests, commandes, comportements observables)
## Hors périmètre
## Notes de session (rempli par la session : décisions, surprises, fiches créées)
```

## Statuts

- `proposed` : écrite par une session, pas encore acceptée par Charles ; pas d'ID, pas dans l'index.
- `todo` : prête à être prise.
- `in_progress` : une session y travaille (une seule à la fois ; le nom de la branche est dans la fiche).
- `blocked` : attend Charles ou une autre fiche ; la raison est dans la fiche.
- `done` : PR fusionnée, critères vérifiés, LOG mis à jour.

## Index

| ID | Titre | Phase | Statut | Dépend de |
|---|---|---|---|---|
| P0-01 | Outillage du monorepo | 0 | done | — |
| P0-02 | Contrats partagés : identifiants, argent, événements, jobs | 0 | done | P0-01 |
| P0-03 | Base de données : schéma noyau, migrations, RLS, `withTenant` | 0 | done | P0-02 |
| P0-04 | Serveur Fastify et worker Graphile, composition root, santé | 0 | done | P0-03 |
| P0-05 | Module `conversations` : ingestion, journal, projections | 0 | todo | P0-04 |
| P0-06 | Module `connectors` : port, `FakeConnector`, test de contrat, poller | 0 | todo | P0-05 |
| P0-07a | Authentification du dashboard, rôles, CSRF, page de connexion | 0 | done | P0-04 |
| P0-07b | CI, scripts ops, bout en bout phase 0 | 0 | todo | P0-06, P0-07a |
| P0-08 | Schéma de persona calqué sur OnlyChat | 0 | done | P0-01 |
| P1-01 | Extension : enregistreur d'API | 1 | todo | P0-01 |
| P1-02 | Analyse de l'API Reveal et FakeReveal | 1 | done | P1-01 ou capture HAR |
| P1-03 | Décision B/C et spécification du connecteur Reveal | 1 | done | P1-02 |
| P2-01 | Capture de la session Reveal et vérifications V1, V2 | 2 | done | P1-03 |
| P2-02 | `RevealApiConnector` en lecture | 2 | done | P2-01 (V1 réussie) |
| P2-03 | `RevealApiConnector` : envois et note client | 2 | done | P2-02 |
| P2-04 | Réconciliation Reveal : envois perdus, ventes, historique | 2 | todo | P2-02 |
| P2-05 | Runbooks Reveal testés sur le compte de test | 2 | todo | P2-03 |
| P2-06 | Déploiement du connecteur Reveal | 2 | todo | P2-05 |
| P3-01 | Passerelle LLM multi-fournisseurs, Grok 4.7 et playground en terminal | 3 | in_progress | P0-01 |
| P3-02 | Mémoire par fan : coder le module `fans` | 3 | todo | P0-03, P0-05, P0-08, P1-02 |
| P3-03 | Connecter Grok, Gemini et ElevenLabs depuis le dashboard | 3 | todo | P0-03, P0-04, P0-07a, P3-01, D-01 |
| P6-01 | Catalogue tarifé : index des scripts Reveal, de leurs étapes et de leurs bundles | 6 | todo | P3-02, P1-02, P1-03 |
| P6-02 | Après une offre : refus, achat, aide au paiement, relances de vente | 6 | todo | P6-01, P3-10 |
| P3-04 | Vision des médias et protection contre les pièges | 3 | in_progress | P3-01 |
| P3-05 | Boucle de calibrage dans le playground | 3 | in_progress | P3-04 |
| P3-07 | Notifications Telegram : bots, groupes, routage, page Réglages › Telegram | 3 | done (remplacée par ADR 0176, TG-01) | P0-05, P0-07b, P3-03 |
| P3-08 | Recette du copilote dans Suivi, de bout en bout, avec FakeReveal | 3 | todo | PROPOSED-reveal-connector, PROPOSED-copilot-api, clé xAI |
| P3-09 | Curseur de sexualisation, minimum de KYC et âge confirmé | 3 | done | P3-02 |
| P3-10 | Relances : un fan n'est jamais laissé sans réponse | 3 | done | P0-05, P3-02 |
| P3-11 | Réponse différée après « attends, je reviens » | 3 | done | P3-10 |
| P3-12 | Note de désir : la tension sexuelle de chaque fan, et ne vendre que quand elle est haute | 3 | todo | P3-09, P3-02 |
| P3-13 | Gardes de voix : didascalies, média annoncé, mots de rencontre, fausse urgence, répétitions | 3 | todo | — |
| P3-14 | Heures d'activité de l'agent, par créatrice | 3 | todo | P3-10, P3-11, EQ-02 |
| P4-01 | Alertes personnalisées, demandes de service et historique des alertes | 4 | todo | P3-07 |
| P5-01 | Persona par blocs, compteur de complétion et infos à collecter | 5 | todo | P0-08, P3-02 |
| H-01 | Première session d'hygiène | 0 | todo | P0-07b |
| D-01 | Design system « Liquid Glass » | 4 | in_progress | P0-01 |
| D-02 | Recette design et navigation de l'interface web | 4 | in_progress | D-01 |
| D-03 | Peaufiner les écrans du chatteur | 4 | in_progress | D-01, D-02 |
| EQ-01 | Équipe : membres, pays, commission, paramètres de paie des plateformes | équipe | in_progress | ADR 0023, ADR 0024 ; écrans : EQ-11 |
| EQ-02 | Planning des shifts et « qui est en poste » | équipe | in_progress | EQ-01 |
| EQ-03 | Rapport de fin de shift dans Impera | équipe | in_progress | EQ-02 |
| EQ-04 | Moteur de paie : calcul pur, périodes, verrou | équipe | in_progress | EQ-01, EQ-03 |
| EQ-05 | Paie : écrans de validation, de paiement et commissions du chatteur | équipe | done | EQ-04, EQ-11 |
| EQ-06 | Factures des prestataires : autofacturation, avoirs, export comptable | équipe | done | EQ-04, EQ-05 |
| EQ-07 | Import de l'historique d'Imperium (optionnel) | équipe | blocked (pas de base d'Imperium) | EQ-01 à EQ-06 |
| EQ-08 | Mode hybride : passage à l'humain pour vendre, routage et attribution | 3-4 | blocked (capture Reveal, clés) | EQ-02, P6-01 |
| EQ-09 | PWA de la créatrice : routine, revenus, qui est en poste | 5 | done (remplacée par CR-01 à CR-07, ADR 0042) | EQ-01, EQ-02, EQ-04 |
| EQ-10 | Connexion et premier accès du chatteur | équipe | todo | EQ-01, EQ-11 |
| EQ-11 | Shell par rôle : rail, barre du téléphone et gardes de route | équipe | todo | ADR 0024, EQ-01 (`/v1/me`) |
| EQ-12 | Annonces, prise de poste et notifications de l'équipe, sans Telegram | équipe | todo | CR-01, EQ-02, CR-13, EQ-10, EQ-11 |
| EQ-13 | Accès d'un chatteur borné à son shift | équipe | in_progress | ADR 0025, EQ-01, EQ-02, filtre des conversations routées |
| EQ-14 | Gestes de la fiche d'un membre et départ | équipe | in_progress | EQ-01 (gestes) ; EQ-02, EQ-04 à EQ-06 (départ) |
| EQ-15 | Double authentification pour le propriétaire et les managers | équipe | todo | EQ-01, EQ-10, EQ-11 |
| EQ-16 | S'entraîner : les recrues s'exercent contre des fans simulés | équipe | blocked (clés, comme le playground) | EQ-10, EQ-11, P3-01, P3-05 |
| EQ-17 | Mise en service de la paie : sauvegardes, comptable, paie à blanc | équipe | in_progress | EQ-04 à EQ-06, EQ-15, déploiement |
| EQ-18 | Journal : qui a fait quoi, lisible par le propriétaire | équipe | in_progress | EQ-11 |
| EQ-19 | « Voir comme » : l'écran exact d'un chatteur, en lecture seule | équipe | todo | EQ-10, EQ-11, EQ-15, EQ-18 |
| EQ-20 | Inviter un chatteur depuis Reveal : la part d'Équipe de l'ADR 0076 | équipe | in_progress | ADR 0076, la route et la migration de Bilan, l'écran d'Extension |
| EQ-21 | Rappel du rapport de fin de shift sur le téléphone du chatteur | équipe | in_progress | ADR 0077, CR-01, EQ-03 |
| EQ-22 | Donner ou partager une vente avec le chatteur qui a été décisif | équipe | in_progress | ADR 0101, CRM-03, CRM-05 |
| EQ-23 | Retour de fin de shift et suivi de ses incidents | équipe | in_review | ADR 0050 § 10, EQ-03, CR-01 |
| EQ-24 | « Où te verser » : où un membre reçoit ses virements | équipe | in_review | ADR 0165, EQ-05, EQ-15, CR-01 |
| EQ-25 | « J'ai été décisif sur une vente » : le chatteur signale son shift, le manager répond | équipe | in_review | ADR 0101 §§ 18 à 22, EQ-22 |
| EQ-26 | Dispos hebdomadaires, et qui est dispo sur chaque place libre | équipe | in_review | ADR 0171, EQ-02 |
| EQ-27 | Retour de fin de shift léger | équipe | in_review | ADR 0170, EQ-23 |
| EQ-28 | Mon bilan : cartes de faute, niveaux, contestation | équipe | in_review | ADR 0170, EQ-27 |
| EQ-29 | L'échantillon de la semaine dans « Mon bilan » | équipe | in_review | ADR 0170 § 33, EQ-28 |
| EQ-30 | Les repères du chatteur et le nouvel écran « Mon bilan » | équipe | in_progress | ADR 0170 §§ 40 à 48, EQ-28, EQ-29 |
| CR-01 | Socle de l'application installable : manifeste, service worker, notifications, clés d'accès | espaces | todo | ADR 0042, EQ-11 |
| CR-02 | Accès de la créatrice : invitation, son compte en lecture, rien de l'équipe | espaces | todo | CR-01, ADR 0042, EQ-11 |
| CR-03 | Ventes saisies par le chatteur et rapport de fin de shift qui les reprend | espaces | blocked (pas construite pour Reveal avant une autre plateforme : ADR 0050 § 10, recommandation acceptée par Charles le 02/11/2026) | EQ-03, EQ-04, CR-01 (téléphone) |
| CR-04 | Gains et ventes de la créatrice, au jour le jour | espaces | in_progress | CR-02, CR-03 ou CRM-04, EQ-01 (paramètres de plateforme) |
| CR-05 | Agenda de la créatrice : créneaux, tâches, routine, suggestions et disponibilités | espaces | todo | CR-01, CR-02, CR-12 (couche des shifts) |
| CR-06 | Dépôt de contenu : feed et Mass DM, depuis le téléphone | espaces | in_progress (lot a fait) | CR-02, ADR 0030 (médiathèque), le stockage objet de production (ADR 0027, 0037) |
| CR-07 | Topo de la semaine : faits calculés, suggestions rédigées, relues par l'agence | espaces | blocked (clé xAI) | CR-04, CR-05, CR-06, la passerelle LLM (P3-01) et la clé du fournisseur |
| CR-08 | Feed et stories Reveal : la semaine préparée, validée puis publiée seule, avec droit de retrait | espaces | todo (lot a) | CR-06, ADR 0136, ADR 0145, la garde d'écriture (ADR 0018) |
| CR-09 | Contrôle du rapport de fin de shift et validation automatique par les ventes de Reveal | espaces | todo (total inhabituel) ; blocked (signaux par vente, rapprochement) | EQ-03 ; CR-03 pour les signaux par vente ; CRM-01 et CRM-03 pour le rapprochement |
| CR-10 | Retours de l'IA aux chatteurs, chaque semaine, sans effet sur la paie | espaces | blocked (lecture des messages de Reveal avec leur auteur, clé du fournisseur) | le connecteur Reveal (messages et auteur), la passerelle LLM, la rubrique des évaluations |
| CR-11 | Mass DM automatiques : annonce après chaque publication, réveil, et jamais un fan submergé | espaces | todo (lot a) | CR-06, CR-08 lot b, ADR 0137, ADR 0145 |
| CR-12 | Calendrier des shifts pour toute l'équipe et la créatrice : lecture, vue Mois, lien de calendrier | espaces | todo | EQ-02, CR-02 |
| CR-13 | Poser et déplacer les shifts au doigt : glisser-déposer, ajout en masse, semaine en modèle, suggestion | espaces | todo | CR-12 |
| CR-14 | Créneaux datés, places et fans confiés : le modèle de données de l'ADR 0049 | espaces | done | EQ-02, CR-12 |
| CR-15 | Qui sont tes fans : les chiffres de sa base, tirés de leurs faits déclarés | espaces | todo | CR-02, ADR 0074 |
| CR-16 | La semaine de la créatrice : deux jours de tournage, une livraison le dimanche, un agenda que le code remplit | espaces | in_progress (lot 1 en PR) | CR-05, CR-06, SC-02, ADR 0140 |
| CR-17 | Coffre Impera : ce qu'elle dépose, compté par usage, ouvert en grand et décrit | espaces | in_progress (vue en PR ; « À remplacer » à suivre) | CR-06, ADR 0159, ADR 0161, ADR 0162 |
| COF-01 | Un média offert n'est jamais revendu, un média de script n'est jamais gratuit | coffre (ADR 0145 § 2) | done | synchro du coffre, scripts natifs et préparés |
| COF-02 | « À refaire » sur un dépôt : la demande se rouvre avec la phrase de l'agence | coffre (trou 7 du 21/11) | in_progress | CR-06, ADR 0055 |
| SC-01 | Structures de script et cartons : l'atelier de l'agence | scripts | done | ADR 0056, la persona |
| SC-02 | « Ton prochain script » : la créatrice tourne et dépose carton par carton | scripts | todo | SC-01, CR-06, CR-05 |
| SC-03 | Dossier de script rangé dans l'ordre, et export ZIP | scripts | todo | SC-02 |
| SC-04 | Descriptions des médias d'un script et validation rapide | scripts | blocked (clé de vision) | SC-02, P3-04 |
| SC-05 | Textes de vente d'un script, proposés par le modèle et validés par l'agence | scripts | blocked (clé xAI, P6-01) | SC-04, P3-01, P3-13 |
| SC-06 | Téléverser un script dans Reveal, dans l'ordre | scripts | blocked (capture Reveal) | SC-03, SC-05 |
| SC-07 | Mode tournage et ordre de tournage sur le téléphone de la créatrice | scripts | todo | SC-02 |
| SC-08 | Photo d'exemple par étape | scripts | todo | SC-03, CR-06 |
| SC-09 | Séries proposées par l'IA | scripts | blocked (clé xAI) | SC-01 |
| SCB-01 | Import et envoi des branches d'un script | scripts | in_progress | SC-04 |
| SCB-04 | Éditeur des scripts à branches | scripts | in_progress | SCB-01 |
| PUB-01 | Connecteur de publication Telegram : le canal d'actualité de la créatrice | publication | in_progress (ADR 0080, lot A1) | CR-06, P3-07 ; vidéo publique Reveal : CR-08 |
| PUB-02 | Connecteur de publication Instagram : Reels, stories, photos, avec l'accord de la créatrice | publication | in_progress (lot a fait, éteint ; essai réel : compte pro, appli Meta) | PUB-01, CR-08 |
| PUB-03 | Légende Instagram : la fenêtre visible avant « … plus », vérifiée pour le modèle, montrée à tous | publication | blocked (PUB-02) | PUB-02, ADR 0082 |
| PUB-04 | Écran Publications : tous les réseaux au même endroit | publication | in_progress (lot 1 en PR, ADR 0181) | PUB-01 ; CR-08, PUB-02, ADR 0177 |
| MCP-PUB | Publication par un agent externe : préparer, puis publier dans un plafond | MCP | blocked (lot a du MCP) | PROPOSED-mcp-read, PUB-01, PUB-02 |
| VEI-01 | Signaux de tendance et idées de contenu : la base, les filtres, le lien collé | veille | todo | ADR 0060, CR-05, CR-06 |
| VEI-02 | Capture passive dans l'extension, page « Veille » et écran « Idées du jour » | veille | done | VEI-01 |
| VEI-03 | Le job du matin : signaux de Grok et idées du jour | veille | blocked (clé xAI) | VEI-01, P3-01 |
| VEI-04 | Profil de contenu : ce qui marche chez elle et ce qu'elle sait faire | veille | blocked (clé de vision) | VEI-01, CR-06 |
| VEI-05 | Statistiques du compte de la créatrice comme signaux | veille | blocked (INS-01) | INS-01, VEI-04 |
| VEI-06 | Comptes de référence par Business Discovery | veille | blocked (compte pro et page Facebook de l'agence, revue Meta) | VEI-01 |
| VEI-07 | Relevés de l'extension devenus signaux, sur la médiane du compte, et l'écart visible par l'agence | veille | todo | VEI-01, VEI-02, ADR 0082 |
| VEI-08 | Fiche reel : la créatrice tourne un reel depuis un dessin, l'agence l'écrit avec des compteurs | veille | done | VEI-01, ADR 0082 |
| ACC-01 | Accueils du chatteur et de la modèle, chacun bâti sur ce qu'il fait | espaces | in progress | ADR 0153, ADR 0124, ADR 0140 |
| INS-01 | Instagram en lecture seule : branchement, relevés des médias et des stories | Instagram (ADR 0120) | in progress (lot a ; essai réel : compte pro, appli Meta) | ADR 0120, ADR 0057 |
| INS-02 | Connecteur de liens en lecture seule : clics par endroit et par heure | Instagram (ADR 0120) | in progress (lots a et b) | ADR 0120, ADR 0080 |
| INS-03 | « Mes liens » chez la créatrice : ses liens de redirection, leur phrase d'usage, un bouton Copier | Instagram (ADR 0121) | done | ADR 0121, ADR 0120 § 3 |
| INS-04 | Commentaires Instagram : une réponse dans sa voix, entraînée au Playground, les commentaires hostiles masqués | Instagram (ADR 0122) | in progress (lot a ; essai réel : compte pro, appli Meta, mot de Charles) | ADR 0122, INS-01 |
| INS-05 | « À décider » : les cartes de décision de la créatrice | Instagram (ADR 0164) | in progress (lot a fusionné, lots b1 et b2) |
| CRM-01 | Connecter la clé Reveal et lire les ventes | API CRM | done | ADR 0050 fusionnée ; une clé créée par Charles pour la recette réelle seulement |
| CRM-02 | Prouver la fiabilité sur une quinzaine passée | API CRM | in-progress | CRM-01 ; l'export du dashboard est facultatif depuis CRM-14 |
| CRM-03 | Paie sur les ventes lues, téléphone du chatteur et mini feedback | API CRM | todo | CRM-01, l'accord de Charles après CRM-02, CR-01 (téléphone) |
| CRM-04 | Ventes en direct : alertes Telegram, bilan et revenus de la créatrice | API CRM | todo | CRM-01 |
| CRM-05 | Ventes hors shift, écarts d'assignation et performance des chatteurs | API CRM | in progress | CRM-01, CRM-03 pour les ventes en attente |
| CRM-06 | CA de l'agent et achats dans la mémoire du fan | API CRM | todo | CRM-01, CRM-02 pour le CA de l'agent ; la capture Reveal pour la mémoire |
| CRM-07 | Importer les créatrices depuis Reveal, après revue du propriétaire | API CRM | todo | CRM-01 |
| CRM-08 | Revue de l'équipe Reveal : l'écran (ADR 0076) | API CRM | done | CRM-01, routes de Bilan (#626, #643), EQ-20 |
| CRM-14 | Vérification de fiabilité sur deux sources : l'export devient facultatif | API CRM | done | CRM-02, ADR 0050 § 8 amendé le 11/11/2026 |
| DSH-01 | Le Dashboard de l'agence : insights des ventes | API CRM | done (lots A et B) | CRM-01, ADR 0078 |
| DSH-02 | Le Dashboard de l'agence : l'argent sur des tuiles séparées, et la TVA des virements | API CRM | done | DSH-01, ADR 0106 |
| DSH-03 | La part de l'agence lue chez Reveal, le pourcentage facultatif | API CRM | review | CR-04, CRM-04 d3, ADR 0054 amendée le 14/11 |
| DSH-04 | Le Dashboard de l'agence par jour, semaine, mois ou période choisie, la comparaison choisie, la courbe au survol | API CRM | done | DSH-01, ADR 0146 |
| DSH-05 | Le Dashboard de l'agence en couleurs : l'agence en bleu, la courbe selon la tendance, une petite courbe sous Net | API CRM | done | DSH-04, ADR 0106 avenant du 17/11 |
| DSH-06 | Le Dashboard de l'agence ne conclut pas sur trop peu de ventes | Web | review | DSH-01, DSH-04, ADR 0092 § 5 |
| DSH-07 | Le Dashboard de l'agence liste les remboursements un par un | API CRM | in-progress | DSH-06, ADR 0092 § 4 |
| DSH-08 | Le Dashboard de l'agence suit les objectifs mensuels par créatrice | API CRM | in-progress | DSH-07, ADR 0092 § 6 |
| DSH-09 | Le pilotage de l'agence : objectif du jour, trafic, gros fans, IA | API CRM | in-progress | DSH-08, ADR 0092 (avenant du 21/11/2026) |
| DSH-10 | Le Dashboard du propriétaire : l'argent d'abord, le reste replié | Web | review | DSH-09, ADR 0092 (avenant du 27/11/2026) |
| OPS-01 | Mise en production : images, limiteur partagé, runbook | exploitation | done | ADR 0027 |
| OPS-02 | Export quotidien chiffré de la base, hors de Neon | exploitation | in_progress | OPS-01, ADR 0028 |
| OPS-03 | Les deux tests instables de la CI | exploitation | done | OPS-01 |
| OPS-04 | Plantage journalisé, repli d'écriture épinglé, prix relus | exploitation | done | — |
| OPS-05 | Les évaluations lisent la clé posée dans le CRM | exploitation | done | ADR 0016, P3-03 |
| OPS-06 | Grok 4.7 réfléchit moins longtemps que ses délais | exploitation | done | ADR 0009, OPS-05 |
| OPS-07 | Le juge des évaluations lit le moment que l'agent a vu | exploitation | done | ADR 0009, OPS-06 |
| OPS-08 | La consommation IA et les crédits prépayés dans le CRM | exploitation | done | ADR 0091 |
| OPS-09 | Un fournisseur d'IA payé par l'abonnement, alerte au quota épuisé | exploitation | in_progress | OPS-08, ADR 0091 § 6 |
| OPS-10 | Les images Docker ne se disputent plus le cache pnpm | exploitation | done | OPS-03 |
| OPS-11 | Les évaluations tirent trois fois et passent sur la persona en vigueur | exploitation | in_progress | OPS-07 |
| OPS-12 | Le premier relevé répond aux messages frais | exploitation | done | P2-02 |
| OPS-13 | L'essai de restauration connaît les rôles de l'ADR 0087 | exploitation | done | SEC-10 |
| OPS-14 | Les lectures de connectors pour le MCP | exploitation | review | MCP lot a |
| OPS-15 | Un appel d'IA lent n'est plus attendu deux minutes | exploitation | done | ADR 0009, OPS-06 |
| OPS-16 | Chaque service d'IA prouvé et suivi : essai réel, santé, ElevenLabs dans la conso | exploitation | in_progress | OPS-08, OPS-09, P3-03, ADR 0091 § 7 |
| OPS-18 | Les erreurs de production arrivent dans Sentry, sans rien de personnel | exploitation | done | OPS-01 |
| OPS-19 | Mise en service sur le VPS Hostinger et la base Supabase | exploitation | in_progress | ADR 0152, OPS-01, OPS-02 |
| EVAL-01 | Des fans simulés testent l'agent sur des semaines fictives | exploitation | in_progress | OPS-11, ADR 0103 |
| OPS-20 | Les tests de la CI en parallèle | exploitation | done | OPS-01 |
| OPS-21 | Le prévisionnel du coût de l'IA | exploitation | review | OPS-08 |
| OPS-22 | Un worker arrêté se voit de l'extérieur, et le compte de l'IA se corrige | exploitation | review | OPS-19 |
| OPS-23 | Le développement, les tests et la sauvegarde sur Postgres 17, la version de la production | exploitation | review | OPS-19 |
| OPS-24 | Rappel quotidien de reconnexion Reveal | exploitation | review | TG-01 |
| OPS-25 | La sauvegarde de la nuit ne vide que nos schémas | exploitation | review | OPS-02 |
| OPS-26 | Stabiliser les tests du planning et du guide de l’extension | exploitation | review | EQ-12, CREA-13 |
| OPS-27 | Connexion et limite des médias en recette | exploitation | review | OPS-26 |
| OPS-28 | Recette commune de Lyah | exploitation | review | OPS-27 |
| SEC-01 | Audit de sécurité : premiers correctifs | exploitation | done | — |
| SEC-02 | Deuxième facteur pour tous les comptes | exploitation | done | ADR 0046, SEC-01 |
| SEC-03 | Limites de connexion par compte et adresse, sessions de 7 jours au plus | exploitation | done | ADR 0046, SEC-02 |
| SEC-04 | Réglages › Sécurité et alertes de sécurité | exploitation | done | ADR 0046, ADR 0020, SEC-02 |
| SEC-05 | Mot de passe oublié (Telegram, puis e-mail) et QR code du deuxième facteur | exploitation | todo | ADR 0068, ADR 0046, ADR 0020 |
| SEC-06 | Durcissement : écoute locale, proxy, chaîne d'approvisionnement | exploitation | done | SEC-01 |
| SEC-07 | Durcissement : liens d'extension, limites par adresse, appels sortants | exploitation | done | SEC-06 |
| SEC-08 | Lien d'extension : mot de passe et code redemandés à la création ; ADR 0087 proposée | exploitation | done | SEC-07, ADR 0046 |
| SEC-09 | Message de fan borné, rythme ralenti passé 60 réponses dans l'heure | exploitation | done | SEC-07 |
| SEC-10 | Rôle de service de la base : l'API et le worker ne se connectent plus en propriétaire (ADR 0087, lot a) | exploitation | done | SEC-08, ADR 0087 |
| SEC-11 | Droits des tables en ajout seul et journaux de la bibliothèque d'authentification alignés sur la doc | exploitation | done | SEC-10 |
| SEC-12 | Une identité de plateforme n'appartient qu'à un compte : la « Sync » d'une autre créatrice est refusée dès la première | exploitation | done | P2-01 |
| SEC-13 | Une « Sync » refusée laisse sa ligne au journal d'audit | exploitation | done | SEC-12 |
| SEC-14 | Un compte propriétaire de secours : deux propriétaires au plus, retrait après 72 h de préavis annulable par le visé (ADR 0096) | exploitation | done | SEC-02, SEC-04, EQ-10, EQ-18 |
| SEC-15 | Primes et ajustements réservés au propriétaire | exploitation | in_progress | EQ-04, EQ-05 |
| SEC-16 | Le rôle de service cesse de grandir : test de plafond par module, puis réduction (ADR 0087, lots b et c) | exploitation | en cours | SEC-10, ADR 0087 |
| SEC-17 | Durée d'une session selon le rôle : propriétaire 48 h sans activité et 7 jours, créatrice 7 jours et 30 jours, les autres 12 h et 7 jours | exploitation | in_progress | ADR 0046, ADR 0160, SEC-03 |
| SEC-18 | Première connexion : même clé après un rechargement, étape reprise, codes de secours et accueil retenus par le serveur | exploitation | done | ADR 0046, recette du 27/11 |
| SEC-19 | Manager borné aux créatrices de sa liste dans les rapports de fin de shift ; malus d'un manager aux chatteurs seuls | exploitation | done | ADR 0081 § 5, décision du 27/11 |
| SEC-20 | Manager borné aux relevés de commissions dont toutes les créatrices sont dans sa liste (lecture, décomptes, validation) | exploitation | review | SEC-19, décision du 03/12 |
| REC-CREA-01 | Bac à sable : grosses requêtes de vision et transcription | recette | done | ADR 0075, recette créatrice du 11/11/2026 |
| ARC-01 | Les sommes et la prévision de quinzaine rendues par le serveur | exploitation | done | ADR 0047 |
| ARC-02 | L'assemblage module par module | exploitation | done | ADR 0047 |
| ARC-03 | Le dossier du prestataire sorti de la paie | exploitation | done | ADR 0047, ADR 0051, ARC-02 |
| ARC-04 | Les frontières vérifiées aussi à l'intérieur d'un module | exploitation | todo | ARC-03 |
| ARC-05 | Les exports du comptable sortis de la paie | exploitation | done | ADR 0047, ADR 0051, ARC-03 |
| ARC-06 | Les factures et avoirs sortis de la paie | exploitation | done | ADR 0047, ADR 0051, ARC-05 |
| ARC-07 | Une table lue par son seul propriétaire, un job par tâche | exploitation | done | ADR 0047, ARC-06 |
| ARC-08 | Ordre des virements écartés du journal et relance d'émission par son index | exploitation | done | ARC-07 |
| ARC-09 | `composeTurn` découpé en étapes nommées, sans rien changer à ce qu'il fait | exploitation | done | — |
| REC-PAIE-01 | Recette paie : compte Reveal d'une vente en attente, comptes retirés et membres partis | exploitation | done | CRM-03, ADR 0076, ADR 0072 |
| PIL-01 | « Mise en route » d'une créatrice et d'un membre, cochée par le serveur | exploitation | done | CRM-07 |
| CHF-01 | Chiffres et jeu du chatteur : ses chiffres, puis un jeu fait de faits réels | équipe | in_progress | ADR 0104, CRM-03, EQ-05 |
| CRB-01 | Trophées et médailles de série de la créatrice | créatrice | review | ADR 0107, CHF-01 |
| AUT-01 | L'agent tient compte des automatisations de Reveal | agent | in_progress | ADR 0110 |
| CRE-05 | « Mot de passe oublié » sans Telegram : le lien que le propriétaire crée | exploitation | done | SEC-05, EQ-10, CR-02, ADR 0068 |
| FNW-01 | L'agent écrit le prénom du membre et le canevas de la note client | connectors | in_progress | ADR 0117 |
| IA-01 | L'IA d'une créatrice : interrupteur avec pause, heures en frise, exceptions datées, vue agence | agent | in_progress | ADR 0148, P3-14 |
| BIO-01 | L'IA connaît la bio de la créatrice sur la plateforme | agent | done | ADR 0154 |
| TG-01 | Telegram pour les canaux seulement : les alertes passent par les notifications d'Impera | exploitation | in_progress | ADR 0176 |
