<p align="center">
  <img src="brand/banner.svg" alt="Impera" width="100%">
</p>

<h3 align="center">Le logiciel qui fait tourner une agence de créatrices de contenu.</h3>

<p align="center">
  Les conversations, l'équipe, le contenu et la paie au même endroit.<br>
  Et <b>Lyah</b>, un agent IA qui prépare les réponses dans la voix de la créatrice.
</p>

<p align="center"><sub><b>In English:</b> the CRM of a content creator agency: chats, team, content and payroll in one place.</sub></p>

<p align="center">
  <img alt="En production depuis le 4 décembre 2026" src="https://img.shields.io/badge/en_production-depuis_le_4_décembre_2026-e5173f?style=flat-square">
  <img alt="TypeScript 6" src="https://img.shields.io/badge/TypeScript-6-475569?style=flat-square">
  <a href="LICENSE"><img alt="Licence MIT" src="https://img.shields.io/badge/licence-MIT-475569?style=flat-square"></a>
</p>

<p align="center">
  <a href="#en-une-minute">En une minute</a> ·
  <a href="#les-écrans">Les écrans</a> ·
  <a href="#lyah">Lyah</a> ·
  <a href="#où-on-en-est">Où on en est</a> ·
  <a href="#toutes-les-fonctions">Fonctions</a> ·
  <a href="#sous-le-capot">Sous le capot</a> ·
  <a href="#installer">Installer</a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/ecrans/dashboard-nuit.webp">
  <img src="docs/readme/ecrans/dashboard-jour.webp" alt="Le Dashboard du propriétaire : le chiffre du mois et sa courbe, puis ce qui l'attend" width="100%">
</picture>

<p align="center"><sub>Le Dashboard du propriétaire. Toutes les captures de cette page montrent une démonstration : créatrices, fans et ventes sont inventés.</sub></p>

## En une minute

Sur **Reveal.me**, des fans s'abonnent à une créatrice, lui écrivent et achètent ses contenus. Chacun attend une réponse personnelle, rapide, qui se souvient de lui. Une agence tient ce rythme avec des chatteurs, des plannings, des scripts et une paie à la commission, d'habitude répartis entre dix outils.

Impera les réunit autour d'une règle : **l'IA prépare, le code décide, un humain garde la main.**

| Rôle | Ce qu'il fait dans Impera, et son menu |
|---|---|
| **Propriétaire** | Voit l'argent d'abord, puis ce qui l'attend. Règle Lyah, les accès et les clés.<br><sub>Dashboard · Lyah · Messages · Créatrices · Diffusion · Équipe · Paie · Réglages</sub> |
| **Manager** | Construit le planning, contrôle les rapports, prépare la paie.<br><sub>Dashboard · Messages · Lyah · Équipe · Créatrices · Paie · Moi</sub> |
| **Chatteur** | Tient les conversations de ses créatrices pendant son shift et suit ses commissions.<br><sub>Aujourd'hui · Messages · Planning · Commissions · Moi</sub> |
| **Créatrice** | Voit sa journée, dépose ses contenus, suit ses gains. Sur son téléphone.<br><sub>Aujourd'hui · Semaine · + · Gains · Moi</sub> |

Le rôle choisit le menu, et le serveur vérifie les droits à chaque demande : un écran caché n'est jamais la seule protection.

## Les écrans

### Répondre aux fans

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/ecrans/messages-nuit.webp">
  <img src="docs/readme/ecrans/messages-jour.webp" alt="L'écran Messages : la liste des fans, la conversation et la fiche du fan" width="100%">
</picture>

**Messages** met les fans qui attendent à gauche, la conversation au centre, et ce qu'on sait du fan à droite.

<table>
  <tr>
    <td width="36%">
      <picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/ecrans/panneau-nuit.webp"><img src="docs/readme/ecrans/panneau-jour.webp" alt="Le panneau copilote : la fiche du fan, la réponse de la créatrice et le brouillon de Lyah"></picture>
    </td>
    <td width="64%" valign="middle">
      <b>Le copilote, sans quitter Reveal</b><br><br>
      L'<b>extension Chrome</b> ouvre ce panneau à côté de la conversation. Le chatteur y retrouve la même fiche du fan que dans Messages, le geste conseillé et le brouillon de Lyah. C'est toujours lui qui envoie.<br><br>
      <kbd>A</kbd> copier le brouillon<br>
      <kbd>E</kbd> le retoucher<br>
      <kbd>R</kbd> le refuser<br>
      <kbd>D</kbd> demander à la créatrice<br><br>
      <b>Demander</b> cherche d'abord si elle a déjà répondu. Sinon la question part sur son téléphone, et sa réponse sert à toute l'équipe.
    </td>
  </tr>
</table>

### Faire tourner l'agence

<table>
  <tr>
    <td width="50%" valign="top">
      <picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/ecrans/planning-nuit.webp"><img src="docs/readme/ecrans/planning-jour.webp" alt="Le planning de la semaine, créatrice par créatrice"></picture>
      <br><b>Équipe › Planning</b><br>Qui tient quelle créatrice, et les créneaux encore vides.
    </td>
    <td width="50%" valign="top">
      <picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/ecrans/sources-nuit.webp"><img src="docs/readme/ecrans/sources-jour.webp" alt="L'écran Sources : d'où viennent les fans"></picture>
      <br><b>Diffusion › Sources</b><br>D'où viennent les fans, et ce que chaque réseau rapporte.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/ecrans/lyah-nuit.webp"><img src="docs/readme/ecrans/lyah-jour.webp" alt="L'aperçu de Lyah : ce qu'elle rapporte et ce qu'il reste à juger"></picture>
      <br><b>Lyah › Aperçu</b><br>Ce qu'elle rapporte, et ce qu'il reste à juger.
    </td>
    <td width="50%" valign="top">
      <picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/ecrans/manager-nuit.webp"><img src="docs/readme/ecrans/manager-jour.webp" alt="Le Dashboard du manager : la journée de l'équipe"></picture>
      <br><b>Dashboard du manager</b><br>La journée de l'équipe, et les trous à combler.
    </td>
  </tr>
</table>

### Sur le téléphone

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/ecrans/telephones-nuit.webp">
  <img src="docs/readme/ecrans/telephones-jour.webp" alt="Trois téléphones : la journée de la créatrice, sa semaine, et la journée du chatteur" width="100%">
</picture>

<p align="center"><sub>À gauche et au centre, l'appli de la créatrice : une chose à la fois, un anneau qui s'allume avec sa semaine, et un « + » pour déposer. À droite, la journée du chatteur.</sub></p>

Rien à télécharger sur un store : c'est une page web qui s'installe sur l'écran d'accueil, avec notifications et connexion par Face ID ou empreinte. L'appli s'ouvre sans attendre le reste : les autres écrans se chargent ensuite, en fond.

## Lyah

Lyah lit la conversation, comprend où en est le fan et écrit la réponse comme la créatrice l'écrirait. Elle n'invente pas les règles : vendre ou non, quoi, quand et à quel prix, c'est du code testé qui le décide avant qu'elle écrive, et du code testé qui relit après.

<picture>
  <source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset="docs/readme/flow-etroit-nuit.svg">
  <source media="(max-width: 767px)" srcset="docs/readme/flow-etroit-jour.svg">
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/flow-nuit.svg">
  <img src="docs/readme/flow-jour.svg" alt="Le trajet d'un message : lire, comprendre, décider, écrire, garder, puis copilote ou automatique" width="100%">
</picture>

| Mode | Ce qui se passe |
|---|---|
| **Arrêt** | Elle se tait. Un humain répond. |
| **Copilote** | Elle prépare, un chatteur relit et envoie. |
| **Automatique** | Elle envoie seule. Le mode reste verrouillé tant qu'elle n'a pas fait ses preuves sur de vrais brouillons et passé un test à l'aveugle ([ADR 0019](docs/adr/0019-two-rates-and-automatic-mode-gate.md)). |

### Les garde-fous

| Garde-fou | Ce que le code garantit |
|---|---|
| **Doute sérieux sur l'âge** | La conversation est coupée tout de suite, pour Lyah comme pour l'équipe. Un humain tranche ensuite ([ADR 0178](docs/adr/0178-strong-suspicion-of-a-minor.md)). |
| **Fan qui va mal** | Plus rien à vendre, et un humain relit chaque réponse avant qu'elle parte. |
| **Message piégé** | Ce qu'écrit un fan est une donnée, jamais une consigne pour l'IA. |
| **Paiement** | Uniquement sur la plateforme, jamais ailleurs. |
| **Personnage** | Lyah reste dans la voix de la créatrice, par une règle du code ([ADR 0021](docs/adr/0021-stay-in-character-fixed-in-code.md)). |
| **Dépense d'IA** | Un plafond par jour, réglé par le propriétaire. |
| **Frein à main** | Arrêt immédiat pour un fan, une créatrice ou toute l'agence. |

## Où on en est

Au **26 décembre 2026** :

| État | Quoi |
|---|---|
| **En ligne** | Le CRM de l'agence, l'extension copilote, les sources des fans, la publication sur Telegram, la préparation des stories, posts et messages groupés à programmer dans Reveal |
| **Prêt, à mettre en ligne** | L'écran Messages repensé et la fiche du fan unique, « Demander à la modèle » dans le CRM et le copilote, l'appli téléphone de la créatrice et ses notifications, le suivi des commandes de fans, le bilan d'une sortie, l'identité néon et une ouverture plus rapide, une liaison avec Reveal qui se rétablit seule |
| **Codé, pas encore allumé** | Lyah sur les vraies conversations, et sa mémoire longue des fans |
| **En préparation** | La publication automatique sur Instagram, X et Reveal : le serveur sait déjà publier sur Instagram et X, rien ne l'appelle encore |
| **Prévu ensuite** | L'ouverture à d'autres agences, par abonnement et sur invitation dans un premier temps : chacune créera son espace, guidée pas à pas. Pas encore disponible |

Les captures montrent la version prête, donc parfois une longueur d'avance sur la version en ligne.

## Toutes les fonctions

Les noms sont ceux des écrans. <kbd>Ctrl</kbd> <kbd>K</kbd> ouvre n'importe lequel, et chaque rôle a sa page **Aide**.

<details>
<summary><b>Messages et Lyah</b> : répondre, relire, entraîner</summary>

<br>

| Écran | À quoi il sert |
|---|---|
| **Messages › À répondre** | Les fans qui attendent, et qui s'en occupe |
| **Messages › Toutes** | Toutes les conversations, avec recherche et filtres |
| **Messages › Alertes** | Ce qui demande un humain : âge, détresse, rencontre, mots surveillés |
| **Demander à la modèle** | Une question posée une fois à la créatrice, une réponse qui sert à toute l'équipe ([ADR 0210](docs/adr/0210-ask-the-creator-once-for-everybody.md)) |
| **Lyah › À relire** | Ses réponses à juger, pour la corriger |
| **Lyah › Playground** | Lui parler comme un fan, sans que rien parte, et lui faire rejouer les réponses refusées |
| **Lyah › Coût** | Ce que l'IA dépense, par jour et par usage, et ce que coûterait une créatrice de plus |

</details>

<details>
<summary><b>Créatrices</b> : tout savoir d'une personne, sur une seule fiche</summary>

<br>

| Onglet de sa fiche | À quoi il sert |
|---|---|
| **Aperçu** | Comment elle va, en cinq secondes |
| **Fans** | Ses fans, ce qu'ils aiment, ce qu'ils ont acheté |
| **Lyah** | Son mode, ses horaires, ses réglages de vente |
| **Contenu** | Ce qu'elle a déposé, son coffre et ce qui a déjà servi, ses scripts, les commandes de fans suivies jusqu'au paiement |
| **Semaine** | Ses tâches, son tournage, ses idées du jour |
| **Persona** | Qui elle est et comment elle parle : une fiche versionnée, relue puis activée ([ADR 0010](docs/adr/0010-persona-as-versioned-data.md)) |
| **Compte** | Son profil, ses accès, son canal Telegram |

</details>

<details>
<summary><b>Diffusion</b> : publier, et savoir ce que ça rapporte</summary>

<br>

| Écran | À quoi il sert |
|---|---|
| **À publier** | Les posts préparés, à relire avant qu'ils partent. Une « sortie » prépare ensemble une story, un post et un message groupé, à programmer dans Reveal, puis dit ce qu'elle a donné ([ADR 0205](docs/adr/0205-one-release-story-post-mass-dm.md)) |
| **Calendrier** | La semaine de publication, réseau par réseau |
| **Sources** | D'où viennent les fans et ce qu'ils dépensent ([ADR 0206](docs/adr/0206-where-the-fans-come-from.md)) |

</details>

<details>
<summary><b>Équipe et Paie</b> : du planning à la facture</summary>

<br>

| Écran | À quoi il sert |
|---|---|
| **Équipe › Planning** | Les shifts, les disponibilités, les congés et les échanges |
| **Équipe › Rapports** | Les rapports de fin de shift, comparés aux ventes de la plateforme |
| **Équipe › Membres, Comptes Reveal, Annonces** | Les accès de chacun, et un mot à toute l'équipe |
| **Paie › Quinzaine** | Les commissions au centime, avec primes, malus et objectifs |
| **Paie › Factures** | Les factures et les avoirs en PDF |
| **Paie › Exports** | Les fichiers du comptable : FEC, DAS2, archive des PDF |
| **Trophées** du chatteur | Un jeu pour le plaisir, sans effet sur la paie |

</details>

<details>
<summary><b>L'appli de la créatrice</b> : quatre pages et un « + »</summary>

<br>

| Page | Ce qu'elle y fait |
|---|---|
| **Aujourd'hui** | Une chose à faire à la fois, sa part du mois, et qui répond à ses fans |
| **Semaine** | Ses tâches jour par jour, son tournage, ses disponibilités |
| **+** | Déposer une photo, une vidéo ou un vocal, même lourds |
| **Gains** | Le chemin complet de ses ventes, jusqu'à sa part |
| **Moi** | Ce que l'équipe sait d'elle, ses contenus, sa sécurité, et l'heure où son téléphone sonne : ce qui peut attendre tient en une notification |

</details>

<details>
<summary><b>Réglages</b> : les clés, les alertes, la sécurité</summary>

<br>

| Écran | À quoi il sert |
|---|---|
| **Modèles et budget** | Les clés des services d'IA, chiffrées et jamais réaffichées, et le plafond du jour |
| **Plateformes, Bots Telegram** | Les comptes branchés et leur état. La clé Reveal reprend seule après une coupure ([ADR 0213](docs/adr/0213-what-the-agency-key-must-withstand-before-it-sends.md)) |
| **Assistants connectés** | Un assistant IA externe qui lit les chiffres (serveur MCP), révocable à tout moment. Lui laisser freiner Lyah demande un interrupteur, éteint par défaut |
| **Qui prévenir** | Qui reçoit quelle alerte |
| **Règles de paie, Facturation** | Les taux et les mentions, saisis par l'agence |
| **Sauvegardes** | L'export quotidien chiffré, et une alerte s'il manque |
| **Sécurité** | Deuxième facteur, clés d'accès, sessions ouvertes |

</details>

## Sous le capot

Un **monolithe modulaire** en TypeScript : une seule application, une quarantaine de modules qui ne se parlent que par leur porte d'entrée. Le cœur ne connaît aucune plateforme : Reveal y est branché par un adaptateur, d'autres pourront suivre.

```mermaid
flowchart LR
  W["<b>CRM et appli mobile</b><br/>apps/web"] --> A
  X["<b>Extension Chrome</b><br/>apps/extension"] --> A
  A["<b>API et tâches de fond</b><br/>apps/api"] --> D[("<b>PostgreSQL</b><br/>cloisonné par créatrice")]
  A --> L["<b>Modèles d'IA</b><br/>packages/llm"]
  A --> R["<b>Reveal</b><br/>par un adaptateur"]
```

| Couche | Choix |
|---|---|
| Serveur | Node 22, Fastify 5, Graphile Worker, Zod à chaque frontière |
| Données | PostgreSQL 17, Drizzle, Row Level Security |
| Interface | React 19, Vite, TanStack, Tailwind 4, un [design system maison](packages/design-system) |
| Extension | WXT, Manifest V3 |
| Connexion | Better Auth, deuxième facteur, clés d'accès |
| Modèles d'IA | Grok 4.7 pour comprendre, écrire et juger ; Gemini 3.8 Flash pour les images, vidéos et vocaux ; Mistral Large 4 en secours |
| Qualité | Vitest, Testcontainers, et des évaluations de Lyah quand son code change |
| Hébergement | Un serveur, Docker et Coolify, base Supabase ([ADR 0152](docs/adr/0152-hosting-hostinger-vps-and-supabase.md)) |

<details>
<summary><b>Les cinq principes qui tiennent l'ensemble</b></summary>

<br>

1. **Un journal d'événements par conversation**, où l'on ajoute sans jamais réécrire ([ADR 0007](docs/adr/0007-conversation-event-log.md)).
2. **Un seul écrivain à la fois par conversation**, et des envois qu'on peut rejouer sans doublon ([ADR 0006](docs/adr/0006-graphile-worker-per-conversation-queues.md)).
3. **Des frontières vérifiées par la machine** : un module n'entre pas chez un autre, ESLint le refuse ([ADR 0002](docs/adr/0002-modular-monolith-boundaries.md)).
4. **L'argent en centimes entiers**, jamais en nombres à virgule ([ADR 0011](docs/adr/0011-money-and-ids.md)).
5. **Rien ne part vers une plateforme par accident** : l'écriture est fermée par défaut sur chaque compte ([ADR 0018](docs/adr/0018-extended-connector-port.md)).

</details>

<details>
<summary><b>La structure du dépôt</b></summary>

<br>

| Dossier | Ce qu'il contient |
|---|---|
| [`apps/api`](apps/api) | Le serveur et les tâches de fond, un dossier par module |
| [`apps/web`](apps/web) | Le CRM et l'appli mobile |
| [`apps/extension`](apps/extension) | L'extension Chrome |
| [`packages/contracts`](packages/contracts) | Les schémas partagés |
| [`packages/db`](packages/db) | Les tables, les migrations, le cloisonnement |
| [`packages/llm`](packages/llm) | La passerelle vers les modèles d'IA et les prompts |
| [`packages/design-system`](packages/design-system) | Les couleurs, les tailles et les composants |
| [`evals`](evals) | Les scénarios qui notent Lyah |
| [`personas`](personas) | Des personas fictives, pour les tests |
| [`docs`](docs/README.md) | L'architecture, les règles, les décisions, les modes d'emploi |

</details>

**Aller plus loin** : [l'architecture](docs/architecture/overview.md) · [le moteur de Lyah](docs/architecture/ai-engine.md) · [les règles par sujet](docs/regles/README.md) · [les décisions](docs/adr/README.md) · [le glossaire](docs/glossary.md)

## Installer

Il faut **Node 22**, **pnpm 10** (`corepack enable`), **Docker**, et `gitleaks` et `ffmpeg` sur le PATH.

```bash
git clone https://github.com/LeyZee/impera.git && cd impera
pnpm install
cp .env.example .env        # puis y mettre trois secrets, voir le guide
docker compose up -d        # la base de développement
pnpm db:migrate
pnpm owner:create --email vous@example.com --name Vous
pnpm creator:create --name "Créatrice de test"
pnpm dev:crm
```

Le CRM s'ouvre sur **http://localhost:5173**. Le détail, dont les trois secrets à tirer au hasard, est dans [le guide local](docs/runbooks/local-dev.md). Sans aucune clé, le [bac à sable](docs/recette/bac-a-sable.md) simule Reveal et les modèles d'IA.

<details>
<summary><b>Les commandes du quotidien</b></summary>

<br>

| Commande | Ce qu'elle fait |
|---|---|
| `pnpm dev:crm` | Lance l'API, les tâches de fond et le CRM |
| `pnpm dev` | La même chose, plus l'extension |
| `pnpm sandbox:world` | Lance le faux Reveal et les faux modèles d'IA |
| `pnpm check` | Types, frontières, format, code mort, cohérence des docs |
| `pnpm test` | Tests unitaires |
| `pnpm test:integration` | Tests contre un vrai Postgres (Docker) |
| `pnpm evals` | Évalue Lyah sur son vrai chemin (clé requise, payant) |
| `pnpm playground` | Parle à Lyah dans le terminal (clé requise, payant) |

</details>

## Contribuer

Impera est construit par des sessions d'agents codeurs, sous la direction de l'agence. Une session, une branche, une PR : `main` ne change que par une PR verte et relue. Une décision qui structure le projet s'écrit dans une [ADR](docs/adr/README.md). Le code est en anglais, la doc et l'interface en français.

Pour proposer un changement : [le guide de contribution](.github/CONTRIBUTING.md). Pour se repérer : [la documentation](docs/README.md). Un agent codeur commence par [`CLAUDE.md`](CLAUDE.md), puis [`docs/00-START-HERE.md`](docs/00-START-HERE.md).

## Sécurité et données

Ce dépôt est public. La règle : **aucune donnée réelle, aucun secret et rien de la méthode de l'agence n'y entre.** Les prix, les seuils et les délais se saisissent dans le CRM ; les personas, les tests et les captures sont inventés ; `gitleaks` relit chaque commit.

Une faille ? Ne l'ouvrez pas en issue publique : [voici comment la signaler en privé](.github/SECURITY.md).

---

<p align="center">
  Conçu et dirigé par <a href="https://github.com/LeyZee">Charles Altman</a>, IMPERA Agency. Écrit avec Claude.<br>
  <sub><a href="LICENSE">Licence MIT</a>, © 2026 IMPERA Agency. Les polices gardent leur licence, la SIL Open Font License.</sub>
</p>
