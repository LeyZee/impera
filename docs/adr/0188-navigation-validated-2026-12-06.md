# 0188. La navigation validée le 06/12 : une entrée par question, un nom par chose

Statut : proposed (arborescence validée par Charles le 06/12/2026 à 12 h 55 UTC, noms à 13 h 08 UTC, OK Design sur la v2)
Date : 2026-12-06
Précise : l'ADR 0024 (rôles et navigation), l'ADR 0134 (navigation par geste), l'ADR 0149 § 2 (Trafic), l'ADR 0181 (Publications).
Numéro à confirmer par Bilan.

## Contexte

La refonte « Nuit pro » (ADR 0179) a fait sortir un défaut de fond : des entrées du menu répondaient à la même question (Entraîner, Trafic, Publications), d'autres portaient le nom de leur premier sous-onglet (« À répondre »), et un même mot désignait plusieurs choses (quatre « Alertes », deux « Semaine »). Un fil dédié a repensé la navigation rôle par rôle ; Charles a validé l'arborescence puis les noms.

## Décision

### 1. Les règles

1. Chaque entrée répond à une question que le rôle se pose ; deux entrées qui répondent à la même question fusionnent.
2. Ce qu'on regarde tous les jours passe devant, ce qu'on règle une fois va à la fin.
3. Deux niveaux au plus sous le menu. Une action n'est jamais un onglet : c'est un bouton.
4. Un nom par chose, le même dans le menu, le titre et l'onglet du navigateur ; un mot ne désigne qu'une chose (glossaire).
5. Un réglage vit dans Réglages, un suivi dans sa section.

### 2. Les menus (`packages/contracts/src/rails.ts`)

- Propriétaire : Dashboard · *Chatting* Lyah, Messages · *Agence* Créatrices, Diffusion, Équipe, Paie · Réglages. Téléphone : Dashboard, Lyah, Messages, Créatrices, Plus.
- Manager actif : Dashboard, Messages, Lyah, Équipe, Créatrices, Paie, Moi. Il n'a plus les liens (ex Trafic).
- Chatteur : Aujourd'hui, Messages, Planning, Commissions, Moi.
- Créatrice : Aujourd'hui, Semaine, Contenu, Chiffres, Moi.

### 3. Ce qui bouge dans cette première étape

- **Lyah** (`/lyah`) remplace Entraîner : À relire (ex Corrections), Playground, Coût (ex Réglages › Consommation IA). Le manager n'y a que le Playground (ADR 0092 § 8). Aperçu viendra en tête avec sa maquette.
- **Messages** est le nom de Suivi pour tous les rôles : À répondre · Toutes · Alertes. L'adresse `/suivi` est gardée.
- **Diffusion** est le nom de Publications : À publier · Calendrier · Liens (ex section Trafic) ; « Essayer un post » (ex Entraîner › Post du canal) est un bouton. Les adresses `/publications/…` sont gardées.
- **Semaine** (`/semaine`, ex Agenda) et **Chiffres** (`/chiffres`, ex Ventes) chez la créatrice.
- Chaque entrée a son icône : Lyah ses étincelles, Semaine une liste cochée, Chiffres une courbe qui monte. Créatrices prend le buste au chignon choisi par Charles (PR #1203, qui l'emporte à la fusion) ; le popup de l'extension suivra.
- Toute ancienne adresse mène à la nouvelle, la recherche gardée (`/entrainer/…`, `/trafic`, `/agenda`, `/ventes`, `/reglages/consommation-ia`) : un lien partagé ou une notification déjà envoyée continue de marcher.

### 4. Ce qui suit, dans les lots de la refonte

Équipe (Rapports d'abord, bouton « Annoncer », Comptes Reveal vers Réglages), Paie (Objectifs vers Réglages, bouton « Exporter »), Moi (Compte pour tous), Réglages (« Qui prévenir », « Modèles et budget », « Assistants connectés »), la fiche créatrice en sept onglets (Aperçu, Fans, Lyah, Contenu, Semaine, Persona, Compte), le bouton « Déposer » de la créatrice et le bouton « ? » à la place des sous-onglets Aide. Trois écrans neufs ont chacun leur maquette avant le code : le Dashboard du manager, la fiche › Aperçu, Lyah › Aperçu.

## Conséquences

- Les serveurs ne changent pas : les liens qu'ils envoient (`/agenda`, `/ventes`) passent par les redirections.
- Les tests du menu (`rails.test.ts`, `nav.test.ts`, `AppShell.test.tsx`) fixent l'ordre et les noms ; le glossaire porte les nouveaux mots et ceux à ne plus utiliser.
- Références : la proposition et l'audit des noms du fil navigation (dossier du projet, hors dépôt).
