<p align="center">
  <img src="brand/banner.svg" alt="Impera" width="100%">
</p>

<p align="center">
  <img alt="État" src="https://img.shields.io/badge/état-en_ligne_depuis_le_4_déc._2026-ff2a4d?style=flat-square">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-6.0-3178c6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="Node" src="https://img.shields.io/badge/Node-22_LTS-5fa04e?style=flat-square&logo=node.js&logoColor=white">
  <img alt="Fastify" src="https://img.shields.io/badge/Fastify-5-000000?style=flat-square&logo=fastify&logoColor=white">
  <img alt="React" src="https://img.shields.io/badge/React-19-61dafb?style=flat-square&logo=react&logoColor=black">
  <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-17-4169e1?style=flat-square&logo=postgresql&logoColor=white">
  <a href="LICENSE"><img alt="Licence MIT" src="https://img.shields.io/badge/licence-MIT-475569?style=flat-square"></a>
</p>

<h3 align="center">Le logiciel d'exploitation d'une agence de créatrices de contenu.</h3>

<p align="center">
  Au centre, <b>Lyah</b>, un agent de chatting IA qui écrit avec la voix de la créatrice.<br>
  Autour d'elle, tout ce que l'agence fait tourner : les conversations, l'équipe de chatteurs,<br>
  le planning, la paie, les scripts, le contenu, et l'appli de la créatrice.
</p>

<p align="center">
  <a href="#en-une-minute">En une minute</a> ·
  <a href="#lyah-lagent-de-chatting">Lyah</a> ·
  <a href="#les-garde-fous">Garde-fous</a> ·
  <a href="#tout-ce-quimpera-fait">Fonctions</a> ·
  <a href="#à-quoi-ça-ressemble">Écrans</a> ·
  <a href="#où-on-en-est">État</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#installer-et-lancer">Installer</a> ·
  <a href="#contribuer">Contribuer</a>
</p>

---

> **Tu codes sur ce dépôt ?** Commence par [`CLAUDE.md`](CLAUDE.md), puis [`docs/00-START-HERE.md`](docs/00-START-HERE.md). Pour retrouver une règle : [`docs/regles/`](docs/regles/README.md).

## En une minute

Une créatrice sur une plateforme d'abonnement reçoit chaque jour des dizaines de messages privés. Chaque fan attend une réponse personnelle, rapide, qui se souvient de lui : c'est ce qui le fait rester, et ce qui le fait acheter. Une agence tient ce rythme avec des chatteurs, des plannings, des scripts et une paie à la commission. D'habitude, ça vit dans dix outils et autant de tableurs.

**Impera met tout ça au même endroit**, avec une idée simple : l'IA prépare, le code décide, un humain garde la main.

<p align="center">
  <img src="docs/readme/roles.svg" alt="Les quatre espaces d'Impera : propriétaire, manager, chatteur, créatrice" width="100%">
</p>

Le cœur ne connaît aucune plateforme. Reveal.me est la première, branchée par un adaptateur ; d'autres suivront, puis une plateforme propre, sans toucher au cœur ([ADR 0003](docs/adr/0003-platform-agnostic-core.md)).

## Lyah, l'agent de chatting

Lyah lit la conversation, se souvient de ce que le fan a raconté, choisit quoi faire (faire connaissance, relancer, proposer un contenu, laisser respirer) et écrit comme la créatrice. Le fan ne la voit jamais : pour lui, c'est la créatrice qui répond.

<p align="center">
  <img src="docs/readme/flow.svg" alt="Le trajet d'un message : lire, comprendre, décider en code, écrire, gardes, puis copilote ou automatique" width="100%">
</p>

**Trois modes, un interrupteur par créatrice.**

| Mode | Ce qui se passe |
|---|---|
| 🟣 **Copilote** | Lyah prépare chaque réponse, bulle par bulle, dans un panneau à côté de Reveal. Le chatteur lit le geste conseillé, copie, envoie. S'il retouche, Lyah apprend. |
| 🟢 **Automatique** | Lyah envoie seule, au rythme d'une personne. Ce mode reste verrouillé tant qu'elle n'a pas fait ses preuves sur ses brouillons et un test à l'aveugle ([ADR 0019](docs/adr/0019-two-rates-and-automatic-mode-gate.md)). |
| 🔴 **Arrêt** | Elle se tait, tout de suite. Un humain reprend. |

**Ce qui la rend fiable**

- **Le code décide, le modèle écrit.** Vendre ou non, quel contenu, à quel prix, à quel rythme : des règles testées. Le modèle reçoit des décisions déjà prises et n'écrit que le texte ([ADR 0009](docs/adr/0009-llm-gateway-three-roles.md)).
- **Une mémoire par fan.** Sa fiche (ce qu'il a dit, ce qu'il aime, ce qu'il ne veut pas) se remplit au fil des messages, avec ce qui est sûr séparé de ce qui est deviné.
- **Une persona versionnée.** Ce que Lyah sait de la créatrice et sa façon de parler sont une donnée relue et activée par l'agence, jamais du code ([ADR 0010](docs/adr/0010-persona-as-versioned-data.md)).
- **Tout est tracé.** Chaque brouillon garde ses raisons, le modèle utilisé et son coût, pour répondre à « pourquoi elle a dit ça ? ».
- **Elle s'entraîne sans fan réel.** Playground, corrections, et des fans joués par une IA sur des semaines fictives ([ADR 0172](docs/adr/0172-fan-simule.md)).

| Rôle | Modèle | Repli |
|---|---|---|
| Voix et compréhension | Grok (xAI) | Mistral Large, automatique en cas de panne |
| Vision (photos, vidéos, vocaux) | Gemini Flash | Grok |

Le moteur en détail : [`docs/architecture/ai-engine.md`](docs/architecture/ai-engine.md).

## Les garde-fous

<p align="center">
  <img src="docs/readme/safety.svg" alt="Garde-fous : doute sur l'âge, fan qui va mal, toujours en personnage, rien hors plateforme, message du fan comme donnée, frein à main" width="100%">
</p>

Le doute sur l'âge passe avant tout le reste : la carte du fan s'affiche tout en haut du Dashboard, rappelée tant que personne n'a tranché, et le geste dans la plateforme est guidé pas à pas, avec le message au support déjà rédigé ([ADR 0178](docs/adr/0178-strong-suspicion-of-a-minor.md)).

## Tout ce qu'Impera fait

<details open>
<summary><b>💬 Les conversations</b></summary>

- **À répondre** : tous les fans qui attendent, toutes créatrices confondues, avec qui leur répond et depuis quand. Une capsule coupe ou rend Lyah sur un fan.
- **Le copilote** dans l'extension Chrome, à côté de Reveal : le geste conseillé, le moment de vendre (vert, ambre, rouge) et sa raison, le brouillon à copier au clavier, la fiche du fan en cinq onglets, les cams payées à venir.
- **Les alertes** : urgences (âge, détresse, rencontre) en tête, notifications sur téléphone, reprise en main en un geste.
- **Le sur-mesure** : un fan demande quelque chose rien que pour lui ; rien ne lui est promis avant l'accord de la créatrice, et tout se paie sur la plateforme.

</details>

<details>
<summary><b>🎬 Le contenu et la vente</b></summary>

- **Deux coffres** : celui de Reveal, synchronisé, et celui d'Impera, qui compte chaque média par usage pour ne jamais revendre un média offert.
- **Les scripts de vente** : préparés dans Impera, étape par étape, puis recopiés dans Reveal bouton par bouton. Un script joué ne se rejoue jamais au même fan.
- **La semaine de tournage** : l'agence règle un gabarit, la semaine de la créatrice se calcule dessus, elle l'accepte d'un geste et garde la main sur la création.
- **Les dépôts** depuis son téléphone : vidéos lourdes qui reprennent où elles s'étaient arrêtées, métadonnées retirées, descriptions relues par l'agence.

</details>

<details>
<summary><b>📣 La publication et le trafic</b></summary>

- **Canal Telegram** de chaque créatrice : la semaine de posts préparée d'avance, relue, publiée à l'heure ([ADR 0162](docs/adr/0162-telegram-channel-week-planned-and-reviewed-together.md)).
- **Stories et feed Reveal** planifiés, jamais d'explicite en public.
- **Trafic** : ses liens, et ce que chaque endroit rapporte.
- **Agents connectés** : un assistant IA (Claude, un logiciel de compta) lit les chiffres de l'agence par un serveur MCP, en lecture seule, avec un jeton révocable.

</details>

<details>
<summary><b>👥 L'équipe et la paie</b></summary>

- **Planning** : shifts posés au doigt, dispos de chacun, congés, échanges entre chatteurs, calendrier sur le téléphone.
- **Rapports de fin de shift** contrôlés contre les ventes de la plateforme, validés seuls quand ils collent.
- **Paie par quinzaine**, au centime, recalculable à l'identique : commissions, primes et malus motivés, ventes attribuées après la fin d'un shift selon des règles saisies par l'agence.
- **Factures PDF/A** au nom de chaque membre, avoirs, exports pour le comptable.
- **Rang et trophées** pour le plaisir, sans effet sur la paie, et sans classement entre collègues.

</details>

<details>
<summary><b>📱 L'appli de la créatrice</b></summary>

Une PWA sur son téléphone, qui se lit en quelques secondes : ce qu'on attend d'elle aujourd'hui, son agenda (tâches, dispos, dispos cam), ses fans et ses gains, ses dépôts, sa persona et ses liens. Elle ne voit ni la paie de l'équipe, ni les notes de l'agence sur ses fans ([ADR 0042](docs/adr/0042-creator-space.md)).

</details>

<details>
<summary><b>🔐 La sécurité et l'exploitation</b></summary>

- Connexion avec deuxième facteur ou clé d'accès (Face ID, empreinte), sessions bornées par rôle, journal d'audit.
- Un chatteur ne voit que les conversations de son shift ([ADR 0025](docs/adr/0025-chatter-access-during-shift.md)).
- Isolation par créatrice garantie par la base (Row Level Security).
- Clés des services d'IA collées dans l'interface, vérifiées, chiffrées, jamais ressorties.
- Export chiffré de la base chaque nuit, hors de l'hébergeur, et un essai de restauration chaque trimestre.

</details>

Chaque écran a son guide, replié à côté du geste, et une page **Aide** par rôle.

## À quoi ça ressemble

**Liquid Glass sur une nuit chaude, un seul néon rouge** : le verre pour ce qui flotte, le contenu sur des plaques, le rouge pour l'action principale et les urgences, l'ambre pour les avertissements. Thèmes Nuit et Jour, contraste AA vérifié par un test. Captures faites avec des données inventées.

<p align="center">
  <img src="docs/design/images/crm-dashboard-nuit.jpg" alt="Dashboard en thème Nuit" width="100%">
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/design/images/crm-suivi-nuit.jpg" alt="Les conversations, thème Nuit"></td>
    <td width="50%"><img src="docs/design/images/crm-dashboard-jour.jpg" alt="Dashboard en thème Jour"></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/design/images/crm-telephone.jpg" alt="Trois écrans sur téléphone"></td>
    <td width="50%"><img src="docs/design/images/palette.jpg" alt="Palette des thèmes Nuit et Jour"></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/design/images/marque.jpg" alt="Logo : buste de marbre couronné de laurier"></td>
  </tr>
</table>

Le design system : [`docs/design/README.md`](docs/design/README.md) et [`packages/design-system`](packages/design-system). Le logo et ses règles : [`brand/`](brand/README.md).

## Où on en est

<p align="center">
  <img src="docs/readme/timeline.svg" alt="Du 16 octobre au 4 décembre 2026 : fondations, équipe et paie, copilote et scripts, Lyah et protection des mineurs, mise en ligne" width="100%">
</p>

**Impera est en ligne depuis le 4 décembre 2026.** Ce qui vient ensuite : l'écran Publications (Instagram, X, Telegram et Reveal sur une seule file), les posts X programmés par l'API officielle, Instagram dès que le compte professionnel est validé par Meta. L'état de chaque fiche : [`docs/sessions/etat-des-fiches.md`](docs/sessions/etat-des-fiches.md) ; l'ordre d'origine : [`docs/roadmap.md`](docs/roadmap.md).

## Architecture

Un **monolithe modulaire** TypeScript : 36 modules, chacun avec un domaine pur, ses cas d'usage et son infrastructure, et qui n'expose que son `index.ts`. ESLint refuse tout import qui traverse une frontière ([ADR 0002](docs/adr/0002-modular-monolith-boundaries.md)).

```mermaid
flowchart LR
  subgraph Clients
    W["apps/web<br/>CRM de l'agence · PWA"]
    X["apps/extension<br/>copilote · capture de session"]
  end
  subgraph API["apps/api · Fastify + Graphile Worker"]
    CH["Chatting<br/>connectors · conversations · agent<br/>fans · persona · media · scripts"]
    AG["Agence<br/>team · scheduling · payroll<br/>invoicing · contractors"]
    PU["Contenu et publication<br/>creator-week · content-drops<br/>telegram · redirect-links"]
    SO["Socle<br/>providers · notifications · alerts<br/>backups · mcp · audit"]
  end
  subgraph Paquets
    CT["contracts · Zod"]
    DB["db · Drizzle + RLS"]
    LLM["llm · passerelle"]
    DS["design-system"]
  end
  W --> API
  X --> API
  API --> CT & DB & LLM
  W & X --> DS
  CH -. port PlatformConnector .-> R[("Reveal")]
  CH -.-> FR[("FakeReveal · tests")]
```

Les principes qui tiennent tout ([`docs/architecture/overview.md`](docs/architecture/overview.md)) :

1. **Un journal d'événements** par conversation, en ajout seul, source de vérité ([ADR 0007](docs/adr/0007-conversation-event-log.md)).
2. **Un seul écrivain par conversation** : une file par conversation, des clés d'idempotence à chaque envoi, des jobs rejouables ([ADR 0006](docs/adr/0006-graphile-worker-per-conversation-queues.md)).
3. **Reveal à deux voies** : l'API officielle pour les ventes et les chiffres, la session capturée par l'extension pour la conversation, avec rythme humain et coupe-circuit ([ADR 0050](docs/adr/0050-reveal-two-paths-crm-api-and-captured-session.md)).
4. **L'argent en centimes entiers**, les identifiants en UUID v7 typés ([ADR 0011](docs/adr/0011-money-and-ids.md)).
5. **Zod à chaque frontière** : HTTP, jobs, réponses des modèles, fichiers.

| Couche | Choix |
|---|---|
| Langage | TypeScript strict, Node 22, pnpm 10 + Turborepo |
| API et jobs | Fastify 5, Zod 4, Graphile Worker (mêmes sources, deux points d'entrée) |
| Données | PostgreSQL 17, Drizzle, RLS par créatrice |
| Authentification | Better Auth, deuxième facteur, clés d'accès (WebAuthn) |
| IA | Vercel AI SDK derrière `LlmGateway` |
| Interface | Vite, React 19, TanStack Router et Query, Tailwind v4, PWA |
| Extension | WXT (Chrome, Manifest V3) |
| Qualité | Vitest, Testcontainers, évaluations de l'agent chaque nuit |
| Hébergement | VPS, Docker et Coolify, base Supabase, export chiffré chaque nuit hors de l'hébergeur ([ADR 0027](docs/adr/0027-production-deployment.md)) |

## Installer et lancer

Prérequis : **Node 22** (22.13 ou plus, pas 23 : `.nvmrc`), **pnpm 10** (`corepack enable`), **Docker**, et `gitleaks` et `ffmpeg` sur le PATH.

```bash
git clone https://github.com/leyzee/impera.git
cd impera
pnpm install                 # dépendances et hooks git (lefthook)
cp .env.example .env         # puis remplir les trois secrets, voir ci-dessous
docker compose up -d         # Postgres 17 de développement
pnpm db:migrate              # crée les tables ; finit par « Migrations applied. »
pnpm owner:create --email vous@example.com --name Vous
pnpm creator:create --name "Créatrice de test"
pnpm dev:crm                 # API sur :3000 (worker inclus), dashboard sur :5173
```

Ouvrir **http://localhost:5173** et se connecter avec le compte créé. `http://localhost:3000/ready` doit répondre `"status":"ready"`.

Les trois secrets de `.env` (`AUTH_SECRET`, `CREDENTIALS_ENCRYPTION_KEYS`, `SESSION_ENCRYPTION_KEYS`) se tirent au hasard ; la commande exacte, le sens de chaque variable et le tableau « Si ça coince » sont dans [`docs/runbooks/local-dev.md`](docs/runbooks/local-dev.md). Les clés des services IA peuvent rester vides : elles se collent plus tard dans le dashboard.

Rien ne part vers une plateforme ni vers un fan en local : chaque compte de plateforme a une garde d'écriture fermée par défaut (ADR 0018), et sans session capturée aucun message n'entre ni ne sort.

### Arrêt d'urgence et exploitation

```bash
pnpm ops:kill-switch --on --scope global --reason "pause"   # plus aucune réponse ni envoi ; --off pour lever
pnpm ops:revoke-sessions --email membre@example.com          # déconnecte un compte (--all : tout le monde)
pnpm ops:reset-second-factor --email membre@example.com      # téléphone et codes de secours perdus
```

Chaque commande laisse une ligne dans le journal d'audit. Déploiement : [`docs/runbooks/deploy.md`](docs/runbooks/deploy.md) · restauration : [`restore.md`](docs/runbooks/restore.md) · incident : [`incident.md`](docs/runbooks/incident.md) · secrets : [`rotate-secrets.md`](docs/runbooks/rotate-secrets.md).

## Commandes

| Commande | Ce qu'elle fait |
|---|---|
| `pnpm dev:crm` | API, worker et dashboard en watch |
| `pnpm dev` | la même chose, plus l'extension en mode développement |
| `pnpm check` | typecheck, lint des frontières, prettier, knip, cohérence des docs, dérive du schéma |
| `pnpm test` | tests unitaires |
| `pnpm test:integration` | tests d'intégration contre un vrai Postgres (Testcontainers, Docker requis) |
| `pnpm test:all` | les deux |
| `pnpm db:migrate` | applique les migrations Drizzle |
| `pnpm owner:create` | crée le compte propriétaire |
| `pnpm creator:create` | crée une créatrice |
| `pnpm playground` | converse avec l'agent dans le terminal (clé requise) |
| `pnpm probe` | test express d'un modèle (clé requise) |
| `pnpm evals` | évaluations sur le vrai chemin de l'agent (clé requise) |

La définition exacte de chaque commande est dans [`package.json`](package.json), et `scripts/check-repo.mjs` refuse une doc qui cite une commande qui n'existe pas.

## Structure du dépôt

```
├── apps/
│   ├── api/                  Fastify + worker ; src/modules/<module>/{domain,application,infra,index.ts}
│   ├── web/                  dashboard de l'agence et PWA (Vite, React 19, TanStack)
│   └── extension/            Chrome MV3 avec WXT : copilote à côté de Reveal, capture de session
├── packages/
│   ├── contracts/            schémas Zod partagés : événements, DTO, protocole extension, persona
│   ├── db/                   schéma Drizzle, migrations, helpers RLS (withTenant)
│   ├── design-system/        tokens, pont Tailwind v4, classes nv-*, animations
│   └── llm/                  passerelle, fournisseurs, prompts versionnés, journal des appels
├── personas/                 personas fictives seulement (les vraies vivent hors du dépôt)
├── evals/                    scénarios, attaques, régressions, seuils, test express
├── ops/                      export chiffré de la base
├── brand/                    logo, lockups, favicon, bannière
├── docs/readme/              les illustrations de ce README
├── brainstorm/               les échanges de conception d'origine, figés
└── docs/
    ├── 00-START-HERE.md      quoi lire selon la tâche
    ├── architecture/         vue d'ensemble, modules, données, connecteurs, moteur IA, menaces
    ├── adr/                  les décisions d'architecture
    ├── regles/               la règle en vigueur, rangée par sujet
    ├── conventions/          code, API, tests, git, sécurité, hygiène
    ├── design/               guide du design system et ses images
    ├── reference/            schéma de la persona, fournisseurs, plateformes
    ├── playbooks/            ajouter un module, un connecteur, un fournisseur, une évaluation
    ├── runbooks/             local, déploiement, restauration, incidents, secrets
    └── sessions/             fiches de tâches et journal des sessions
```

## Contribuer

Impera est construit par des sessions d'agents codeurs, sous l'architecture et la revue de l'agence. Les mêmes règles valent pour tout le monde :

- **Une fiche de tâche = une branche = une PR.** Les fiches ([`docs/sessions/tasks/`](docs/sessions/tasks/README.md)) disent quoi lire, quoi faire et comment on sait que c'est fini. `main` ne change que par une PR verte et relue, fusionnée par la session de bilan.
- **Une décision structurante = une ADR.** On ne contredit pas une ADR acceptée : on l'amende par un avenant daté, ou on en écrit une nouvelle.
- **Tests avec le code** : domaine en unitaire, application en intégration contre Postgres, connecteurs contre `FakeReveal`, qualité de l'agent par `evals/`.
- **La doc dit vrai** : si le code et la doc divergent, la même PR corrige la doc.
- **Code en anglais, docs et interface en français** ; le [glossaire](docs/glossary.md) fixe les termes.

Conventions : [`docs/conventions/`](docs/conventions/coding.md). Modèle de PR : [`.github/pull_request_template.md`](.github/pull_request_template.md).

## Sécurité et données

Ce dépôt est public et ne contient **aucune donnée réelle** : ni persona, ni conversation, ni fan, ni voix, ni prix, ni méthode de vente, ni clé. Les personas et les fixtures sont inventées ; `gitleaks` tourne à chaque commit et en CI. Les réglages de l'agence (prix, seuils, délais) se saisissent dans le CRM, jamais dans le code.

Une faille ? Ne l'ouvrez pas en issue publique : signalez-la en privé à [LeyZee](https://github.com/LeyZee). Modèle de menaces : [`docs/architecture/threat-model.md`](docs/architecture/threat-model.md).

## Qui

- **Conçu et dirigé par** [Charles Altman](https://github.com/LeyZee), co-fondateur d'IMPERA Agency : la vision produit, les décisions, la revue.
- **Architecture, documentation et code** : des sessions Claude, une fiche de tâche à la fois, sous les règles de ce dépôt.
- **Héritage** : des idées d'Imperium, d'OnlyScript et d'OnlyChat, sans une ligne de leur code.

## Licence

[MIT](LICENSE), © 2026 IMPERA Agency. Les polices (Geist, Geist Mono, Instrument Serif, Playfair Display) gardent leur propre licence, la SIL Open Font License.
