<p align="center">
  <img src="brand/banner.svg" alt="Impera" width="100%">
</p>

<p align="center">
  <img alt="État" src="https://img.shields.io/badge/état-en_production-ff2a4d?style=flat-square">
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
  <a href="#une-journée-avec-impera">Une journée</a> ·
  <a href="#lyah-lagent-de-chatting">Lyah</a> ·
  <a href="#le-copilote-lextension-chrome">Copilote</a> ·
  <a href="#les-garde-fous">Garde-fous</a> ·
  <a href="#tout-ce-quimpera-fait">Fonctions</a> ·
  <a href="#à-quoi-ça-ressemble">Écrans</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#installer-et-lancer">Installer</a>
</p>

---

### Par où commencer ?

| Tu es… | Lis d'abord | Puis |
|---|---|---|
| 👋 **De passage**, tu découvres le projet | [En une minute](#en-une-minute) | [Les garde-fous](#les-garde-fous), [les écrans](#à-quoi-ça-ressemble) |
| 💼 **À l'agence** (manager, chatteur, créatrice) | [Une journée avec Impera](#une-journée-avec-impera) | [Tout ce qu'Impera fait](#tout-ce-quimpera-fait), et la page **Aide** de ton rôle dans l'app |
| 🛠️ **Développeur** | [Installer et lancer](#installer-et-lancer) | [`CLAUDE.md`](CLAUDE.md), [`docs/00-START-HERE.md`](docs/00-START-HERE.md), [l'architecture](#architecture) |

## En une minute

**Reveal.me** est une plateforme d'abonnement : des fans s'abonnent à une créatrice, échangent avec elle par messages privés et y achètent des contenus. Chaque fan attend une réponse personnelle, rapide, qui se souvient de lui : c'est ce qui le fait rester, et ce qui le fait acheter. Une agence tient ce rythme avec des **chatteurs**, des plannings, des scripts de vente et une paie à la commission. D'habitude, tout ça vit dans dix outils et autant de tableurs.

**Impera met tout ça au même endroit**, avec une idée simple : **l'IA prépare, le code décide, un humain garde la main.** L'IA, c'est **Lyah** : elle lit chaque conversation et propose la réponse, dans la voix de la créatrice. Les règles (vendre ou non, à quel moment, ce qui est interdit) sont du code testé, pas des consignes données au modèle.

<p align="center">
  <img src="docs/readme/roles.svg" alt="Les quatre espaces d'Impera : propriétaire, manager, chatteur, créatrice" width="100%">
</p>

**Qui voit quoi.** Le rôle décide du menu, et le serveur des droits : un écran caché n'est jamais la seule protection.

| | 👑 Propriétaire | 📅 Manager | 💬 Chatteur | 📱 Créatrice |
|---|:---:|:---:|:---:|:---:|
| Les conversations | toutes | toutes | ses créatrices, pendant son shift | les siennes, en lecture |
| La fiche d'un fan | ✓ | ✓ | pendant son shift | sans les notes de l'agence |
| L'argent de l'agence | ✓ | ✓ | ✗ | ✗ |
| La paie | toute l'équipe | toute l'équipe | sa commission | sa part |
| La persona de la créatrice | relit et active | ✗ | ✗ | la sienne |
| Réglages, clés, coût de l'IA | ✓ | ✗ | ✗ | ✗ |

Un cinquième menu, **opérateur**, donne le Dashboard, les conversations et les créatrices d'une liste fermée. Le cœur ne connaît aucune plateforme : Reveal.me est la première, branchée par un adaptateur ; d'autres suivront, puis une plateforme propre, sans toucher au cœur ([ADR 0003](docs/adr/0003-platform-agnostic-core.md)).

## Une journée avec Impera

<p align="center">
  <img src="docs/readme/day.svg" alt="Une journée avec Impera : ce que font la créatrice, le manager, le chatteur, Lyah et le propriétaire avant, pendant et après le shift, puis chaque quinzaine" width="100%">
</p>

Un **shift** est un créneau où un chatteur tient les conversations d'une ou plusieurs créatrices. Le planning les répartit, le copilote les outille, le **rapport de fin de shift** les clôt, et la paie se calcule par **quinzaine**, au centime, à partir des ventes que la plateforme a vraiment enregistrées.

## Lyah, l'agent de chatting

Lyah lit la conversation, se souvient de ce que le fan a raconté, choisit quoi faire (faire connaissance, relancer, proposer un contenu, laisser respirer) et écrit comme la créatrice. Le fan ne la voit jamais : pour lui, c'est la créatrice qui répond.

<p align="center">
  <img src="docs/readme/flow.svg" alt="Le trajet d'un message : lire, comprendre, décider en code, écrire, gardes, puis copilote ou automatique" width="100%">
</p>

**Trois modes, réglés par créatrice** (Créatrices › sa fiche › Lyah). Sur un fan précis, une capsule dans les conversations coupe ou rend Lyah, quel que soit le mode.

```mermaid
stateDiagram-v2
  direction LR
  Arret: 🔴 Arrêt
  Copilote: 🟣 Copilote
  Auto: 🟢 Automatique
  Arret --> Copilote: le propriétaire l'allume
  Copilote --> Auto: preuves faites sur ses brouillons<br/>et test à l'aveugle réussi
  Auto --> Copilote: à tout moment
  Copilote --> Arret: à tout moment
  Auto --> Arret: frein à main
```

| Mode | Ce qui se passe |
|---|---|
| 🟣 **Copilote** | Lyah prépare chaque réponse, bulle par bulle, dans un panneau à côté de Reveal. Le chatteur lit le geste conseillé, copie, envoie lui-même. S'il retouche, Lyah apprend. |
| 🟢 **Automatique** | Lyah envoie seule, au rythme d'une personne. Ce mode reste verrouillé tant qu'elle n'a pas fait ses preuves ([ADR 0019](docs/adr/0019-two-rates-and-automatic-mode-gate.md)). |
| 🔴 **Arrêt** | Elle se tait, tout de suite. Un humain reprend. |

**Ce qui la rend fiable**

- **Le code décide, le modèle écrit.** Vendre ou non, quel contenu, à quel prix, à quel rythme : des règles testées. Le modèle reçoit des décisions déjà prises et n'écrit que le texte ([ADR 0009](docs/adr/0009-llm-gateway-three-roles.md)).
- **Une mémoire par fan.** Sa fiche (ce qu'il a dit, ce qu'il aime, ce qu'il ne veut pas) se remplit au fil des messages, avec ce qui est sûr séparé de ce qui est deviné.
- **Une persona versionnée.** Ce que Lyah sait de la créatrice et sa façon de parler sont une donnée relue et activée par l'agence, jamais du code ([ADR 0010](docs/adr/0010-persona-as-versioned-data.md)). Sans persona active, Lyah n'écrit rien.
- **Tout est tracé.** Chaque brouillon garde ses raisons, le modèle utilisé et son coût, pour répondre à « pourquoi elle a dit ça ? ».
- **Elle s'entraîne sans fan réel.** Le Playground (Entraîner › Chatting), les corrections des managers, et des fans joués par une IA sur des semaines fictives ([ADR 0172](docs/adr/0172-fan-simule.md), proposée).

| Rôle | Modèle | Repli |
|---|---|---|
| Voix et compréhension | Grok (xAI) | Mistral Large, automatique en cas de panne |
| Vision (photos, vidéos, vocaux) | Gemini Flash | Grok |
| Juge des évaluations | Grok | — |

Le moteur en détail : [`docs/architecture/ai-engine.md`](docs/architecture/ai-engine.md).

## Le copilote, l'extension Chrome

Le chatteur travaille dans Reveal, comme avant. L'extension Impera ouvre à côté un **panneau latéral** qui suit la conversation qu'il regarde ([ADR 0086](docs/adr/0086-copilot-side-panel-next-to-reveal.md)).

<p align="center">
  <img src="docs/readme/extension.svg" alt="Le copilote : à gauche la conversation Reveal, à droite le panneau Impera avec le fan, le geste conseillé, le brouillon de Lyah, les touches A, E, R et la fiche du fan" width="100%">
</p>

- **Ce qu'elle montre** : le fan en un coup d'œil, le geste conseillé (vert : bon moment ; ambre : on attend ; rouge : on ne vend rien), le brouillon de Lyah, où en est la vente, la fiche du fan en cinq onglets, les cams payées à venir.
- **Ce qu'elle fait** : `A` copie le brouillon bulle par bulle pour Reveal, `E` le retouche, `R` le refuse avec une raison. Ce que le chatteur envoie dans les minutes qui suivent compte comme validé ou corrigé, et nourrit Lyah.
- **Ce qu'elle ne fait jamais seule** : cliquer « Envoyer » en copilote. Elle transmet aussi à Impera la session Reveal du compte, chiffrée, pour lire les messages ; aucun envoi ne part sans la garde d'écriture du compte ouverte exprès ([ADR 0018](docs/adr/0018-extended-connector-port.md)).

## Les garde-fous

<p align="center">
  <img src="docs/readme/safety.svg" alt="Garde-fous : doute sur l'âge, fan qui va mal, toujours en personnage, rien hors plateforme, message du fan comme donnée, frein à main" width="100%">
</p>

- **Le doute sur l'âge passe avant tout.** La coupure est **automatique et immédiate** : plus aucun message, ni de Lyah ni d'un chatteur. Ensuite seulement, un humain tranche depuis une carte en haut du Dashboard, rappelée tant que personne n'a décidé, avec le geste dans la plateforme guidé pas à pas ([ADR 0178](docs/adr/0178-strong-suspicion-of-a-minor.md), proposée et codée).
- **Toujours en personnage.** Aucun réglage ni aucun prompt ne fait dire à Lyah qu'elle est une IA : c'est une garde du code, `ai_disclosure` ([ADR 0021](docs/adr/0021-stay-in-character-fixed-in-code.md)).
- **Un plafond de dépense d'IA par jour**, réglé par le propriétaire (Réglages › Consommation IA) : atteint, Lyah passe la main au lieu d'écrire.
- **Un arrêt d'urgence** global, par créatrice ou par conversation, en une commande.

## Tout ce qu'Impera fait

Les noms en **gras** sont ceux des écrans.

### 💬 Les conversations

| Besoin | Où dans Impera | Pour qui |
|---|---|---|
| Voir tous les fans qui attendent, et qui leur répond | **À répondre** (**Suivi** pour le chatteur) › Conversations, Fans, Alertes | agence, chatteur |
| Répondre avec Lyah, à côté de Reveal | le **copilote** de l'extension | chatteur |
| Couper ou rendre Lyah sur un fan | la capsule de la conversation | agence |
| Être prévenu d'une urgence (âge, détresse, rencontre) | **Alertes**, notifications sur téléphone, reprise en main en un geste | agence, chatteur |
| Répondre à une demande sur mesure | Créatrices › sa fiche › **Scripts › Sur mesure** : rien n'est promis avant son accord, tout se paie sur la plateforme | propriétaire |
| Signaler un doute sur l'âge d'un fan | Suivi › sa conversation | chatteur |

### 🎬 Le contenu et la vente

| Besoin | Où dans Impera | Pour qui |
|---|---|---|
| Tout savoir d'une créatrice | **Créatrices** › sa fiche : Fans, Tournage, Persona, Lyah, Médias, Scripts, Agenda, Alertes, Compte | propriétaire (manager : une partie) |
| Retrouver un média et savoir s'il a déjà servi | **Médias** : Coffre Reveal, Dépôts, Coffre Impera, qui compte chaque usage pour ne jamais revendre un média offert | agence |
| Préparer un script de vente | **Scripts** : préparé dans Impera, étape par étape, recopié dans Reveal bouton par bouton ; jamais rejoué au même fan | agence |
| Planifier le tournage | **Tournage** : un gabarit de l'agence, une semaine calculée dessus, acceptée d'un geste par la créatrice | agence, créatrice |
| Trouver quoi tourner | sa fiche › **Agenda › Idées du jour**, tirées des tendances | agence |
| Mettre une nouvelle créatrice en route | **Mise en route**, douze étapes cochées une à une | propriétaire |

### 📣 La publication et le trafic

| Besoin | Où dans Impera | Pour qui |
|---|---|---|
| Publier sur le canal Telegram de la créatrice | la semaine de posts préparée d'avance, relue, publiée à l'heure ([ADR 0162](docs/adr/0162-telegram-channel-week-planned-and-reviewed-together.md)) | agence |
| Publier sur Reveal | stories et feed planifiés, jamais d'explicite en public | agence |
| Écrire la légende d'un Reel | trois légendes proposées à partir de la vidéo déposée ; elle choisit d'un geste | créatrice |
| Savoir ce que rapporte chaque lien | **Trafic** | propriétaire, manager |
| Brancher un assistant IA externe | **Réglages › Agents connectés** : un serveur MCP qui lit (chiffres, conversations, équipe, paie, selon les droits du jeton) et, si l'interrupteur est allumé, freine l'agent ou propose une tâche ; révocable | propriétaire |

### 👥 L'équipe et la paie

| Besoin | Où dans Impera | Pour qui |
|---|---|---|
| Construire le planning | **Équipe › Planning** sur les **dispos** de chacun ; congés, échanges de shifts, calendrier sur le téléphone | manager |
| Contrôler les rapports de fin de shift | **Équipe › Rapports** : comparés aux ventes de la plateforme, validés seuls quand ils collent | manager |
| Parler à toute l'équipe | **Équipe › Annonces** | manager |
| Payer chacun, au centime | **Paie › Quinzaine** : commissions, **Primes et malus** motivés, **Objectifs**, ventes attribuées après un shift selon les règles saisies par l'agence | propriétaire, manager |
| Facturer et transmettre au comptable | **Paie › Factures** (PDF/A, avoirs) et **Exports** (FEC, DAS2) | propriétaire |
| Motiver sans comparer | rang et **trophées**, pour le plaisir, sans effet sur la paie ni classement entre collègues | chatteur |

### 📱 L'appli de la créatrice

Une **PWA** (une page web qui s'installe sur l'écran d'accueil comme une appli) sur son téléphone, qui se lit en quelques secondes ([ADR 0042](docs/adr/0042-creator-space.md)) :

| Écran | Ce qu'elle y fait |
|---|---|
| **Aujourd'hui** | ce qu'on attend d'elle, trois choses au plus ; prévenir l'agence d'une absence ; lui écrire |
| **Agenda** | ses tâches et leurs rappels, ses dispos, ses dispos cam, sa semaine de tournage à accepter |
| **Ventes** | sa part et ses fans, leur conversation en lecture seule |
| **Contenu** | ses dépôts : vidéos lourdes qui reprennent où elles s'étaient arrêtées, métadonnées retirées |
| **Moi** | sa persona, ses liens, ses factures, sa sécurité |

### 🔐 La sécurité et l'exploitation

| Sujet | Ce qu'Impera fait |
|---|---|
| Connexion | deuxième facteur ou clé d'accès (Face ID, empreinte), sessions bornées par rôle, journal d'audit |
| Cloisonnement | un chatteur ne voit que les conversations de son shift ([ADR 0025](docs/adr/0025-chatter-access-during-shift.md)) ; chaque créatrice est isolée par la base elle-même (Row Level Security) |
| Clés des services d'IA | collées dans **Réglages › Modèles IA**, vérifiées, chiffrées, jamais ressorties ; coût suivi dans **Consommation IA** |
| Sauvegardes | export chiffré de la base chaque nuit, hors de l'hébergeur ; essai de restauration chaque trimestre (**Réglages › Sauvegardes**) |

Chaque écran a son guide, replié à côté du geste, et une page **Aide** par rôle.

<details>
<summary><b>📖 Petit glossaire</b> (le complet : <a href="docs/glossary.md"><code>docs/glossary.md</code></a>)</summary>

| Terme | En clair |
|---|---|
| **Créatrice** | la personne dont l'agence gère le compte ; on dit aussi « modèle » |
| **Fan** | un abonné de la créatrice sur la plateforme |
| **Chatteur** | membre de l'équipe qui tient les conversations pendant un shift |
| **Shift** | un créneau de travail sur une ou plusieurs créatrices |
| **Quinzaine** | la période de paie, du 1er au 15 et du 16 à la fin du mois |
| **Persona** | la fiche de la créatrice que Lyah lit pour parler comme elle : une donnée versionnée, relue, activée |
| **Brouillon** | la réponse que Lyah propose, en une ou plusieurs bulles |
| **Geste conseillé** | ce que le code recommande de faire maintenant, avec sa raison |
| **Garde** | une règle du code qui relit chaque réponse et peut la bloquer |
| **Garde d'écriture** | l'interrupteur, fermé par défaut, sans lequel rien ne part vers une plateforme |
| **Coffre** | la bibliothèque de médias : celui de Reveal, et celui d'Impera qui compte les usages |
| **Script de vente** | un enchaînement d'étapes préparé d'avance, avec ses médias |
| **Sur mesure** | un contenu fait pour un seul fan, accepté par la créatrice avant toute promesse |
| **Mode soin** | quand un fan va mal : plus rien à vendre, un humain relit chaque réponse |
| **Test à l'aveugle** | des juges comparent les réponses de Lyah et d'un humain sans savoir qui a écrit quoi |
| **ADR** | une décision d'architecture écrite, numérotée, dans [`docs/adr/`](docs/adr/README.md) |
| **MCP** | un protocole qui laisse un assistant IA externe lire des données, et freiner l'agent quand on l'y autorise |

</details>

## À quoi ça ressemble

**Nuit pro : plat, net, un seul néon rouge** : des cartes sobres sur PC, le verre gardé pour la barre du téléphone et ce qui flotte, le rouge pour l'action principale et les urgences, l'ambre pour les avertissements. Thèmes Nuit et Jour, contraste AA vérifié par un test. **Toutes les captures sont faites dans le bac à sable, avec des données inventées** : créatrices, fans et ventes de démonstration.

<p align="center">
  <img src="docs/readme/ecrans/dashboard-argent-nuit.jpg" alt="Dashboard du propriétaire : le chiffre du mois et sa courbe, ce qui l'attend, l'état de Lyah et les créatrices" width="100%"><br>
  <sub><b>Dashboard</b> · le propriétaire voit l'argent d'abord, puis ce qui l'attend.</sub>
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/readme/ecrans/conversation-nuit.jpg" alt="Une conversation avec le brouillon de Lyah et la fiche du fan, thème Nuit"><br><sub><b>Messages</b> · la conversation, le brouillon de Lyah à valider, et ce qu'on sait du fan.</sub></td>
    <td width="50%"><img src="docs/readme/ecrans/conversation-jour.jpg" alt="La même vue en thème Jour"><br><sub>La même vue en thème <b>Jour</b>.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/readme/ecrans/planning-nuit.jpg" alt="Le planning de la semaine, shifts par créatrice"><br><sub><b>Équipe › Planning</b> · la semaine, créatrice par créatrice, et les places à pourvoir.</sub></td>
    <td width="50%"><img src="docs/readme/ecrans/entrainer-nuit.jpg" alt="Le playground : parler à la persona comme un fan"><br><sub><b>Lyah › Playground</b> · parler à la persona comme un fan, sans que rien parte.</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/readme/ecrans/creatrices-nuit.jpg" alt="La liste des créatrices avec l'état de Lyah et la mise en route"><br><sub><b>Créatrices</b> · chacune d'un coup d'œil : l'état de Lyah, le chiffre, la mise en route.</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td width="33%" align="center"><img src="docs/readme/ecrans/chatteur-telephone-nuit.jpg" alt="Accueil du chatteur sur téléphone" width="260"><br><sub><b>Chatteur</b> · son prochain shift et ce qu'il lui reste à faire.</sub></td>
    <td width="33%" align="center"><img src="docs/readme/ecrans/creatrice-journee-nuit.jpg" alt="Aujourd'hui, l'accueil de la créatrice" width="260"><br><sub><b>Créatrice</b> · sa journée, et l'agence à un geste.</sub></td>
    <td width="33%" align="center"><img src="docs/readme/ecrans/creatrice-agenda-jour.jpg" alt="La semaine de la créatrice, thème Jour" width="260"><br><sub><b>Créatrice</b> · sa semaine, en thème Jour.</sub></td>
  </tr>
</table>

Le design system : [`docs/design/README.md`](docs/design/README.md) et [`packages/design-system`](packages/design-system). Le logo et ses règles : [`brand/`](brand/README.md).

## Où on en est

<p align="center">
  <img src="docs/readme/timeline.svg" alt="Du 16 octobre au 4 décembre 2026 : fondations, équipe et paie, copilote et scripts, Lyah et protection des mineurs, mise en ligne" width="100%">
</p>

**Impera tourne en production depuis le 4 décembre 2026.** Ce qui vient ensuite :

- 🗂️ **Publications** : Instagram, X, Telegram et Reveal sur une seule file à valider (maquette validée).
- 𝕏 **Posts X programmés**, par l'API officielle seulement.
- 📸 **Instagram** (stories, reels, statistiques) dès que le compte professionnel est validé par Meta.
- 🎯 **Lyah**, plus fine sur le désir et le bon moment, éprouvée sur des fans simulés avant les vrais.

L'état de chaque fiche de tâche : [`docs/sessions/etat-des-fiches.md`](docs/sessions/etat-des-fiches.md) ; l'ordre d'origine : [`docs/roadmap.md`](docs/roadmap.md).

## Architecture

Un **monolithe modulaire** TypeScript : une seule application, découpée en 36 modules qui ne se parlent que par leur porte d'entrée (`index.ts`). Chaque module a un **domaine** pur (les règles, sans base ni réseau), ses **cas d'usage**, et son **infrastructure** (base, HTTP, jobs). ESLint refuse tout import qui traverse une frontière ([ADR 0002](docs/adr/0002-modular-monolith-boundaries.md)).

Le schéma ci-dessous se lit de gauche à droite : les deux clients (le CRM web et l'extension) parlent à l'API, qui regroupe les modules par famille et s'appuie sur quatre paquets partagés. Reveal n'est branché que par un port ; les tests utilisent son double, FakeReveal.

```mermaid
flowchart LR
  subgraph Clients
    W["apps/web<br/>CRM de l'agence · PWA"]
    X["apps/extension<br/>copilote · capture de session"]
  end
  subgraph API["apps/api · Fastify + Graphile Worker"]
    CH["Chatting<br/>connectors · conversations · agent<br/>fans · persona · media · scripts"]
    AG["Agence<br/>team · scheduling · payroll<br/>invoicing · contractors · accounting"]
    PU["Contenu et publication<br/>creator-week · content-drops<br/>telegram · instagram-captions · redirect-links"]
    SO["Socle<br/>providers · ai-budget · notifications<br/>alerts · backups · mcp · audit"]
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

**Où vit chaque étape du trajet d'un message**

| Étape | Où dans le code |
|---|---|
| Le message arrive | `modules/connectors` (adaptateur Reveal) puis `modules/conversations` (journal d'événements) |
| Lire et comprendre | `packages/llm` (passerelle, médias décrits), `modules/agent/infra/compose-brain.ts` |
| Décider | `modules/agent/domain/` : une fonction pure par sujet (`policy.ts`, `turn-sale.ts`, `turn-moment.ts`…) et `infra/compose-decision.ts` |
| Écrire | `modules/agent/infra/compose-voice.ts`, avec la persona active (`modules/persona`) |
| Garder | `modules/agent/domain/guards.ts`, rejouées à la validation |
| Proposer, valider, envoyer | `modules/conversations`, le panneau `apps/extension/src/entrypoints/sidepanel` |

Les principes qui tiennent tout ([`docs/architecture/overview.md`](docs/architecture/overview.md)) :

1. **Un journal d'événements** par conversation, en ajout seul, source de vérité ([ADR 0007](docs/adr/0007-conversation-event-log.md)).
2. **Un seul écrivain par conversation** : une file par conversation, des clés d'idempotence à chaque envoi (un envoi rejoué ne part pas deux fois), des jobs rejouables ([ADR 0006](docs/adr/0006-graphile-worker-per-conversation-queues.md)).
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
| Hébergement | VPS, Docker et Coolify, base Supabase, export chiffré chaque nuit hors de l'hébergeur ([ADR 0027](docs/adr/0027-production-deployment.md), lieu : [ADR 0152](docs/adr/0152-hosting-hostinger-vps-and-supabase.md)) |

## Installer et lancer

Prérequis : **Node 22** (22.13 ou plus, pas 23 : `.nvmrc`), **pnpm 10** (`corepack enable`), **Docker**, et `gitleaks` et `ffmpeg` sur le PATH. Compter une dizaine de minutes.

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

Ouvrir **http://localhost:5173** et se connecter avec le compte créé : on arrive sur le Dashboard. `http://localhost:3000/ready` doit répondre `"status":"ready"`.

Les trois secrets de `.env` (`AUTH_SECRET`, `CREDENTIALS_ENCRYPTION_KEYS`, `SESSION_ENCRYPTION_KEYS`) se tirent au hasard ; la commande exacte, le sens de chaque variable et le tableau « Si ça coince » sont dans [`docs/runbooks/local-dev.md`](docs/runbooks/local-dev.md). Les clés des services IA peuvent rester vides : elles se collent plus tard dans le dashboard.

**L'extension** : `pnpm dev` lance la même chose plus l'extension en mode développement ; WXT ouvre un Chrome où elle est déjà chargée.

**Tout voir sans aucune clé** : le **bac à sable** simule Reveal et les services d'IA sur ta machine (`pnpm sandbox:world`), avec un bandeau ambre « rien n'est réel » sur chaque écran. Il refuse de démarrer hors développement ([ADR 0075](docs/adr/0075-recette-sandbox-simulated-reveal-and-ai.md), mode d'emploi : [`docs/recette/bac-a-sable.md`](docs/recette/bac-a-sable.md)).

Rien ne part vers une plateforme ni vers un fan en local : chaque compte de plateforme a une garde d'écriture fermée par défaut ([ADR 0018](docs/adr/0018-extended-connector-port.md)), et sans session capturée aucun message n'entre ni ne sort.

**En production**, l'arrêt d'urgence tient en une commande : `pnpm ops:kill-switch --on --scope global --reason "pause"` (`--off` pour lever). Les autres gestes d'exploitation sont dans les runbooks : [déploiement](docs/runbooks/deploy.md), [restauration](docs/runbooks/restore.md), [incident](docs/runbooks/incident.md), [secrets](docs/runbooks/rotate-secrets.md).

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
| `pnpm sandbox:world` | lance le faux monde du bac à sable (Reveal et IA simulés) |
| `pnpm persona:validate` | vérifie un fichier de persona |
| `pnpm playground` | converse avec l'agent dans le terminal (clé requise) |
| `pnpm fan-sim` | fait jouer des fans par une IA contre Lyah (clé requise) |
| `pnpm probe` | test express d'un modèle (clé requise) |
| `pnpm evals` | évaluations sur le vrai chemin de l'agent (clé requise) |

La définition exacte de chaque commande est dans [`package.json`](package.json), et `scripts/check-repo.mjs` refuse une doc qui cite une commande qui n'existe pas.

<details>
<summary><b>🗂️ Structure du dépôt</b></summary>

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
├── scripts/                  vérifications du dépôt
├── brand/                    logo, lockups, favicon, bannière
├── brainstorm/               les échanges de conception d'origine, figés
└── docs/
    ├── 00-START-HERE.md      quoi lire selon la tâche
    ├── architecture/         vue d'ensemble, modules, données, connecteurs, moteur IA, menaces
    ├── adr/                  les décisions d'architecture
    ├── regles/               la règle en vigueur, rangée par sujet
    ├── conventions/          code, API, tests, git, sécurité, hygiène
    ├── design/               guide du design system et ses images
    ├── readme/               les illustrations et captures de ce README
    ├── recette/              bac à sable et parcours de recette
    ├── reference/            schéma de la persona, fournisseurs, plateformes
    ├── playbooks/            ajouter un module, un connecteur, un fournisseur, une évaluation
    ├── runbooks/             local, déploiement, restauration, incidents, secrets
    └── sessions/             fiches de tâches et journal des sessions
```

</details>

## Contribuer

Impera est construit par des sessions d'agents codeurs, sous l'architecture et la revue de l'agence. Les mêmes règles valent pour tout le monde :

- **Une fiche de tâche = une branche = une PR.** Les fiches ([`docs/sessions/tasks/`](docs/sessions/tasks/README.md)) disent quoi lire, quoi faire et comment on sait que c'est fini. `main` ne change que par une PR verte et relue, fusionnée par la session de bilan.
- **Une décision structurante = une ADR.** On ne contredit pas une ADR acceptée : on l'amende par un avenant daté, ou on en écrit une nouvelle.
- **Tests avec le code** : domaine en unitaire, application en intégration contre Postgres, connecteurs contre `FakeReveal`, qualité de l'agent par `evals/`.
- **La doc dit vrai** : si le code et la doc divergent, la même PR corrige la doc.
- **Code en anglais, docs et interface en français** ; le [glossaire](docs/glossary.md) fixe les termes.

Conventions : [`docs/conventions/`](docs/conventions/coding.md). Modèle de PR : [`.github/pull_request_template.md`](.github/pull_request_template.md).

## Sécurité et données

Ce dépôt est public. La règle : **aucune donnée réelle ni rien de la méthode de l'agence n'y entre**, ni persona, ni conversation, ni fan, ni voix, ni prix, ni seuil, ni clé. Les personas, les fixtures et les captures sont inventées ; `gitleaks` tourne à chaque commit et en CI. Les réglages de l'agence (prix, seuils, délais) se saisissent dans le CRM, jamais dans le code.

Une faille ? Ne l'ouvrez pas en issue publique : signalez-la en privé à [LeyZee](https://github.com/LeyZee). Modèle de menaces : [`docs/architecture/threat-model.md`](docs/architecture/threat-model.md).

## Qui

- **Conçu et dirigé par** [Charles Altman](https://github.com/LeyZee), co-fondateur d'IMPERA Agency : la vision produit, les décisions, la revue.
- **Architecture, documentation et code** : des sessions Claude, une fiche de tâche à la fois, sous les règles de ce dépôt.

## Licence

[MIT](LICENSE), © 2026 IMPERA Agency. Les polices (Geist, Geist Mono, Instrument Serif, Playfair Display) gardent leur propre licence, la SIL Open Font License.
