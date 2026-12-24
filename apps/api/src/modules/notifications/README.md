# Module `notifications`

**Rôle.** Les notifications push de l'application installée (CR-01, ADR 0042 § 7), pour tous les rôles. Le module fait trois choses. Il garde la clé du serveur. Il enregistre les appareils de chaque compte et ses réglages. Il chiffre et livre un message à chacun d'eux. Ce qui doit sonner, et quand, se décide dans `domain/policy.ts` : heures calmes, plafond quotidien, ventes groupées en rafale. Seuls le début de son propre shift (`own_shift_start`) et le premier rappel du rapport du shift qui vient de finir (`own_shift_end`, ADR 0077) passent les heures calmes, sans compter dans le plafond : un seul ensemble, `PASSES_QUIET_HOURS`, lu par les deux règles. Un message ne porte jamais le nom d'un fan ni ce qu'il a écrit (ADR 0020).

**Peut dépendre de.** aucun module métier (feuille). Les modules qui notifient (EQ-12, CR-04, CR-13, les rappels de son agenda, CR-05, et ceux du rapport de fin de shift, ADR 0077) reçoivent `deliver` ou `notify` par le composition root.

**Part de l'agence** (PAY-04, ADR 0054 §§ 2 et 5). `scheduling.check_agency_shares` appelle `notify` avec le motif `agency_share` pour chaque compte propriétaire et chaque alerte de part publiée (migration 0220 : le motif entre dans la contrainte de `notification_deliveries`). Règles ordinaires : heures calmes et plafond quotidien. Le message ne porte ni montant ni part, seulement la créatrice, la plateforme et la quinzaine.

**Vente de la créatrice** (CRM-04 lot d2, ADR 0042 § 7). Le registre des ventes met en file `notifications.creator_sale` dans la transaction qui publie `sale_detected`, une fois par vente fraîche. Le job relit l'événement par le rôle admin et n'en garde que la clé de la ligne, sa part (`creatorMinor`, le `modelRevenue` de Reveal) et sa devise ; le vendeur n'en sort jamais. Il prévient chacun de ses comptes (rôle `creator`, lié à sa seule créatrice) dans le fuseau de sa créatrice, sous les règles d'une vente : « Nouvelle vente », « 12,40 € pour toi », qui ouvre `/ventes`. Jamais le fan, le chatteur, l'agent ni le prix payé. Un remboursement ou une vente lue tard ne publient rien, donc ne préviennent personne. Lu, jamais écrit : `domain_events`, `creators`, `user`.

**Alertes de l'agence** (ADR 0176 § 3, 27/11/2026). Le module `alerts` appelle `notify` pour chaque propriétaire avec `agency_urgent` (alerte de sécurité, quota IA épuisé) ou `agency_alert` (le reste de ce que les groupes Telegram entendaient), clé = l'événement ou son fil. `agency_urgent` passe les heures calmes et le plafond du jour, comme `safety_alert` ; `agency_alert` passe hors plafond et attend la fin des heures calmes, comme `creator_alert`. La migration du 27/11 ajoute les deux motifs à la contrainte de `notifications`. La relance de sécurité (`alerts.remind_safety`) réutilise `safety_alert`.

**Ce que l'agence lui demande** (trou 9 du 21/11, ADR 0150 § 16 ter). Toutes les cinq minutes, `notifications.creator_notices` relit par le rôle admin la dernière demi-heure, pour les créatrices non archivées : les demandes de contenu encore ouvertes (de l'agence, du stock, d'une idée, ou le script de la cadence), les propositions de l'agence pour son agenda encore sans réponse (pas celles de l'IA, ni les cadres de sa semaine), sa semaine validée par le propriétaire, et la commande d'un fan (vidéo, photo, cam) prête pour sa réponse, à l'état « Attend sa réponse » (audit des workflows du 06/12, point 1). Chacune est dite une fois à chacun de ses comptes, en raison `decision` (gardée la nuit, dans le plafond du jour), sur la sorte qu'elle peut couper : « Demandes de l'agence » (`agency_request`), ou « Ta semaine à valider » (`week_to_validate`) pour la semaine ; la commande d'un fan est une demande (`agency_request`). L'écran verrouillé dit quoi faire et pour quand (« Nouvelle demande de l'agence », « À déposer pour jeudi 3 décembre. »), jamais le texte de la demande ni le titre de la proposition ; pour une commande, ni le nom du fan, ni ce qu'il demande, ni un montant (« Une commande d'un fan t'attend »). Il ouvre `/contenu`, `/agenda`, `/agenda?vue=semaine` ou `/agenda/commandes`. **Rappel avant la cam** (Charles, « ok maquette rappel cam », 18/12/2026). Le même job lit aussi ses cams payées (`deposit_paid`, avec un créneau) qui commencent après la fenêtre. Si le moment « début moins son « Rappel avant la cam » » (grille en vigueur, `delays.camReminderMinutes`) tombe dans la fenêtre et que la cam a été payée avant ce moment, ses comptes sont prévenus une fois par créneau (clé `cam_reminder:<commande>:<début>`), donc une cam déplacée est rappelée de nouveau. La raison `own_cam_start` passe les heures calmes et le plafond, comme le début de son propre shift, parce qu'une cam a souvent lieu la nuit. Le texte reste générique : « Ta cam commence bientôt », sans pseudo, ni heure, ni montant. Il ouvre `/agenda/commandes`, où la phrase du haut donne l'heure de la cam du jour. Sans minutes saisies, aucun rappel. Jamais pour un fan dont l'âge est en doute réel, signalé (« Bloquer et signaler ») ou à « Ne plus lui écrire » ; un signal faible seul garde le rappel (Sécurité, #1309). Lu, jamais écrit : `content_requests`, `creator_suggestions`, `creator_weeks`, `custom_orders`, `custom_price_grids`, `creators`, `user`.

**Payé, et à refaire** (audit des workflows du 24/12/2026). Le même job la prévient quand un fan a payé sa commande (`order_paid` : la vidéo est à faire, ou la cam est prise) et quand l'agence lui redemande un dépôt (`drop_redo` ; le dépôt d'une commande ouvre Commandes de fans, pas Contenu). Mêmes règles : ni nom de fan, ni montant, ni le mot de l'agence sur l'écran verrouillé.

**Ce qui change pour l'équipe** (EQ-12, audit des workflows du 24/12/2026). Chaque minute, `notifications.team_notices` relit par le rôle admin la dernière demi-heure et prévient la personne suivante, une fois par fait :

- à un membre : son shift qui commence (`own_shift_start`), son planning changé (un seul message par rafale, une minute après la dernière écriture), un shift régulier donné ou arrêté, un échange proposé, répondu ou annulé, son congé répondu, son rapport renvoyé, sa vente signalée tranchée, une annonce ;
- au propriétaire et aux managers qui suivent la créatrice : son absence (et son retour), ce qu'elle ne fait plus, son dépôt et sa correction de persona (un message par jour et par créatrice), ce qu'elle a déposé pour la commande d'un fan (`order_drop`, un message par dépôt : quelqu'un l'attend), sa demande refusée, un congé demandé, une vente signalée par un chatteur.

Le planning se lit dans le journal d'audit, où `scheduling` garde l'état d'avant (`before`) : un shift déplacé puis remis à sa place ne sonne pas. Personne n'est prévenu de son propre geste. Le texte est générique : ni montant, ni mot écrit par quelqu'un. Aucune écriture hors de `notification_deliveries`. Les lignes « À toi » du Dashboard tiennent le même fait jusqu'à ce qu'il soit réglé.

**Bilan de la semaine** (ADR 0194 § 1). Une fois la semaine figée, `weekly_review.compute` prévient chaque propriétaire par `alerts.createOwnersNotify` (motif `agency_alert`, clé `weekly_review:<lundi>`) : « Ta semaine est prête », sans corps, qui ouvre `/`. Jamais un chiffre ni un nom.

**Question de la créatrice** (ADR 0164 § 9). `creator-decisions` appelle `notify` avec le motif `decision` quand une question l'attend sur sa carte « À décider » : chacun de ses comptes, une fois par question (`decision:<genre>:<sujet>`), « Une question pour toi » avec la question elle-même, qui ouvre `/aujourdhui`. Règles ordinaires : heures calmes et plafond quotidien.

**Tables possédées** (migration `push_notifications`) :

- `push_server_keys`. La paire VAPID du serveur, créée au premier usage sous un verrou consultatif, sans aucune saisie (ADR 0016). La clé privée est scellée avec `CREDENTIALS_ENCRYPTION_KEYS` (contexte `push:vapid`). La table est hors RLS et retirée au rôle applicatif.
- `push_subscriptions`. Un appareil par ligne, sous RLS forcée (`own_rows`) : chacun ne lit que les siens. L'enregistrement passe par le rôle admin, avec le compte pris dans la session : un appareil qui a servi à un autre compte passe ainsi à celui-ci (téléphone partagé). Un compte qui connaîtrait l'adresse d'abonnement d'un autre pourrait donc prendre son appareil ; cette adresse est une URL imprévisible donnée par le service push du navigateur, jamais montrée ni renvoyée par l'API, et le risque est jugé faible (relecture de #407).
- `notification_preferences`. Heures calmes et plafond, sous RLS forcée. Sans ligne, les réglages par défaut s'appliquent (22 h – 8 h, 6 par jour).

**Routes** (montées sous `/v1`, contrat `packages/contracts/src/notifications.ts`, tous les rôles, chacun pour lui-même) :

- `GET /notifications/push-key` : la clé publique, lue par la page avant de demander l'autorisation.
- `PUT /notifications/subscriptions` (204) : enregistre l'appareil. L'adresse doit être celle d'un service push connu (`isPushServiceUrl`) : le serveur n'appelle jamais une adresse choisie par un client.
- `DELETE /notifications/subscriptions` (204) : oublie l'appareil, avant une déconnexion ou depuis Moi.
- `GET` et `PUT /notifications/preferences`.
- `GET /notifications/inbox` : « Tes notifications » (trou 9 de l'audit du 21/11), les 7 derniers jours du compte, 60 lignes au plus, sonnées ou gardées sans sonner (`quiet`). Lue même sans clé de chiffrement : une notification est enregistrée même sans appareil. Le récapitulatif de fin d'heures calmes ouvre `/notifications`.
- `POST /notifications/test` : sonne tout de suite sur chaque appareil du compte. Sans appareil, 404 `push_subscription_not_found`.

Sans `CREDENTIALS_ENCRYPTION_KEYS`, toutes les routes répondent 503 `service_unavailable`, et `deliver` est `null`.

## Structure

- `domain/` : `policy.ts` (règles pures, testées) et les ports.
- `application/devices.ts` : abonnement, réglages, livraison, test.
- `domain/creator-sale.ts` et `application/creator-sale.ts` : le texte de la vente et le job qui prévient ses comptes ; `infra/db/creator-sales.ts` lit la vente et ses comptes.
- `infra/web-push.ts` : RFC 8291 et RFC 8292 sur `node:crypto`, sans dépendance. Le test rejoue l'exemple de l'annexe A de la RFC 8291 octet pour octet.
- `infra/push-sender.ts` : l'envoi HTTP (10 s au plus, TTL 24 h). Un 404 ou un 410 retire l'appareil.
- `infra/db/`, `infra/http/`.
