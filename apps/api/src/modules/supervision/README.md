# Module `supervision`

**Rôle.** Approbation des drafts, prise en main humaine, notifications (dashboard SSE, Web Push), interrupteurs d'arrêt, journal des décisions.

**Peut dépendre de.** conversations, fans ; payroll par un port branché par le composition root (`UsdRateView`, le dernier taux du dollar)

**Règles propres.** Propriétaire de `notifications` et `kill_switches`. Les décisions d'approbation sont des événements du journal des conversations (`draft_approved`, `draft_rejected`), pas une table. Réagit aux événements de l'outbox `domain_events` (`draft_created`) au lieu d'être appelé par `conversations`.

## Structure

- `domain/` : types, règles pures, machines d'état. Zéro I/O, zéro import de framework.
- `application/` : cas d'usage (commandes, requêtes, handlers de jobs). Orchestrent le domaine et les ports.
- `infra/` : implémentations (Drizzle, HTTP Fastify, jobs Graphile, clients externes).
- `index.ts` : **seule** porte d'entrée publique du module. Tout ce qui n'y est pas exporté est privé.

Voir `docs/architecture/modules.md` pour les règles communes et `docs/playbooks/add-a-module.md` pour en créer un.

## Tableau de bord

`GET /v1/dashboard` (`infra/http/dashboard-routes.ts`) lit ses agrégats dans une transaction tenant (`infra/views/dashboard-reader.ts`) ; le domaine (`domain/dashboard.ts`) en fait l'écran.

- **« À traiter » sur Arrêt** (choix de Charles, 28/10) : la liste garde toujours les lignes graves, les causes de passation qui touchent à la sécurité (`minor`, `non_consent`, `distress`, ensemble `GRAVE` de `todos`). Les autres lignes (brouillon à valider, envoi échoué, autres passations, « Sans réponse ») sont cachées tant que l'interrupteur de la créatrice ou l'interrupteur général est levé, et reviennent avec l'agent. Le filet « Sans réponse » se tait aussi quand Reveal n'est pas lu.
- **Meilleurs fans en euros** (choix de Charles, 28/10) : ce que chaque fan a payé sur la période, ventes en euros et en dollars. Ses dollars sont convertis au dernier taux BCE connu, celui de la paie (ADR 0033), lu par le port `UsdRateView` que le composition root branche sur `payroll.latestRate`, sous le contexte membre de qui lit le Dashboard. La conversion et le classement sont dans le domaine (`domain/fan-ranking.ts`) : sur le total de la période du fan, le tout et la part de l'agent arrondis une fois chacun, au centime le plus proche, le demi-centime s'éloignant de zéro, comme la paie, en entiers (`bigint`), jamais en flottants ; à égalité, l'ordre des identifiants. Sans taux connu, les dollars ne comptent pas : un fan qui n'a payé qu'en dollars sort du classement. `usdSales` dit à l'écran s'il y a eu une vente en dollars sur la période et le jour du taux, pour sa phrase discrète sous la liste. C'est un classement, jamais un versement.

## Chiffres de l'agence pour un autre module

`reads.agencyInsights(reader, period, creatorId?)` (`index.ts`) rend les chiffres de l'écran Agence (ADR 0078) par la fonction même de `GET /v1/dashboard/agency` (`application/agency-reads.ts`, `readAgencyInsights`) : le propriétaire, un manager actif pour les créatrices de sa liste, `null` pour une créatrice, un chatteur, un compte dont la portée est la sienne ou une créatrice hors de la liste. La liste vient de qui appelle, lue par `resolveActor` comme la session de l'écran. Lu par le MCP (`stats_get`), qui en retire les parts et les vendeurs.

## Lyah aujourd'hui

`GET /v1/dashboard/lyah`, au propriétaire seul (`LyahTodaySchema`) : la nuit de Lyah, toutes créatrices additionnées, pour la carte « Lyah aujourd'hui » du Dashboard qui mène à l'écran Lyah. La nuit va de 18 h, heure de l'agence, à maintenant (`domain/lyah-today.ts`, `lyahNight`). Une créatrice à la fois dans son tenant (`infra/views/lyah-today-reader.ts`, une requête) : les conversations où Lyah a écrit, ses messages payants achetés (datés de l'envoi, comme les meilleurs fans du Dashboard ; les dollars au dernier taux saisi), les fans « Sans réponse » depuis plus de 30 minutes sans rien en cours, et le coût exact de ses appels IA (`llm_calls.cost_micro_usd`, converti au taux du budget). Cinq voyants : Répond (ambre s'il y a un fan qui attend), Vend, Rentable (l'état du plafond IA du jour), et Plaît et Sûre marqués « pas encore mesurés » (`available: false`) tant que le serveur ne les calcule pas. La phrase d'en-tête et l'état sont choisis par le domaine, jamais par l'écran. Lecture seule, aucun message ni fan.

## Lyah › Aperçu

`GET /v1/lyah/overview?period=night|week|month`, au propriétaire seul (`LyahOverviewSchema`) : l'écran Lyah › Aperçu (« ok maquette moniteur », 06/12/2026). `summary` est le calcul de « Lyah aujourd'hui » sur la période (cette nuit, les 7 ou les 30 dernières nuits), sa phrase parle de la période. En plus (`infra/views/lyah-overview-reader.ts`, plusieurs lectures dans la même transaction de tenant par créatrice) : les 14 dernières nuits (30 sur le mois) avec ventes des messages payants de Lyah, coût IA et nuit où le plafond a coupé (un passage de main de cause `budget`), coupées en SQL à 18 h dans le fuseau de l'agence comme `lyahNight` ; les causes de passage de main ; Lyah face aux personnes (conversations et ventes par auteur) ; les appels IA des 24 dernières heures, échecs et repli compris ; une ligne par créatrice ; et `responders`, qui répond maintenant aux fans qui ont écrit sur la période (`responderOf` de `packages/contracts`, audit des workflows point 8) : Lyah, Lyah propose, un chatteur ou personne, d'après l'état, le mode, la main tenue (comme `holderFor`), le fan muet (`ageMutedOf`) et l'état de l'agent de la créatrice (`creatorAgentStatus`, la lecture de sa carte). Lecture seule.

## Mise en route (plan de pilotage W1)

`GET /v1/dashboard/setup/creators`, au propriétaire seul, et `GET /v1/dashboard/setup/members`, au propriétaire et à un manager actif qui n'y lit que les chatteurs, sans leur facturation (« ok manager mise en route », 12/11) : chaque étape est cochée par le serveur d'après la base (`domain/setup.ts`, règles pures et testées), jamais par un clic. La lecture (`infra/views/setup-reader.ts`) passe par la connexion admin, comme les comptes de Réglages › Sécurité : son compte à elle, les mots de passe, les passkeys et les liens d'extension sont hors de portée du rôle applicatif. Lecture seule, aucun message ni fan.

- **Créatrice** : compte plateforme relié, persona active, au moins un script que l'agent peut proposer le jour et un la nuit (les nôtres, reconnus dans Reveal et encore actifs là-bas, ADR 0161 ; « jour et nuit » compte des deux côtés ; la note dit combien de chaque), sa grille sur mesure enregistrée (ADR 0159 § C), pourcentage de l'agence en vigueur, accès (invitation ouverte ; « en attente » tant que son lien vit ; à refaire, et dit, quand il a expiré sans être ouvert), règles de paie sur chacun de ses comptes, groupe Telegram qui reçoit ses alertes urgentes (couverture du module `telegram`, branchée par le composition root), heures de l'agent (les heures par défaut comptent comme faites et le disent), un shift non annulé qui finit dans les 14 derniers jours ou après, mode de l'agent hors Arrêt, dernière vérification de fiabilité de sa plateforme propre et faite sur des jours où son compte existait.
- **Membre** (pas parti) : invitation ouverte (mot de passe choisi ; expirée sans être ouverte, à refaire), double authentification (code ou passkey), et pour un chatteur seulement extension reliée, compte chatteur de la plateforme relié, créatrices confiées (les archivées ne comptent pas), un shift posé (sur une créatrice non archivée). Un manager n'a que l'invitation, la double authentification et ses créatrices. Tout membre payé (un chatteur ; un manager dont un taux ou une part du net de l'équipe est en vigueur) a en dernier « Sa facturation » : ce qui empêcherait sa première facture de partir aujourd’hui, la raison même que donnerait la validation du 16, ou, sous un régime à convention, son versement sans l’attestation de résidence de l’année (`invoicing` › `invoiceGaps`, toutes les raisons à la fois, branché par le composition root, supervision ne lit aucune table de facturation).
