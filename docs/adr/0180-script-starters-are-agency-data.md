# 0180. Les structures de départ sont une donnée de l'agence, en base, jamais dans le dépôt

Statut : accepted (décision de Charles du 04/12/2026, 13 h 40, relayée dans le fil « Retirer le prénom de la créatrice du dépôt » : « Oui, vas-y, tu peux faire ça » ; le code reste public et la méthode sort du code pour vivre en base)
Date : 2026-12-04
Remplace : l'ADR 0064 § 4 (la structure de départ livrée dans le dépôt, choix du 03/11/2026, 12 h 51).
Précise : la règle 8 bis de `CLAUDE.md` (rien de la méthode de vente dans le dépôt public).

## Contexte

L'ADR 0064 § 4 livrait dans le dépôt une structure de départ : ses noms d'étapes, leur ordre, ses ponts, ses nombres de médias et ses durées. Le 03/11, le dépôt public le permettait parce qu'une structure n'est ni une donnée de fan ni une donnée de créatrice. L'avenant du 27/11 (règle 8 bis) a fermé cette porte : une structure est la méthode de l'agence. La grande recette du 04/12 l'a relevé, et Charles a tranché : le code reste public, la méthode vit en base.

## Décision

1. **Une structure de départ est une structure de la bibliothèque de l'agence**, marquée par le propriétaire : la colonne `script_structures.starter` (migration 0305), fausse par défaut. Rien n'est semé depuis le dépôt.
2. **Le propriétaire la marque dans l'atelier**, sur une structure déjà enregistrée : l'interrupteur « Structure de départ » à côté d'« Enregistrer », enregistré tout de suite et journalisé (`script_structure.starter`). Un opérateur la voit, ne la marque pas.
3. **`GET /v1/script-structures/starters` lit la base sous la session du membre** (RLS de la bibliothèque, jamais le rôle de service) : les structures marquées, non archivées, les plus récentes d'abord. Aucune marquée : une liste vide, et l'écran ne montre pas le bloc « Pour démarrer ».
4. **Jamais une structure gardée pour une créatrice** : son corps irait à tout membre qui lit la liste. La marque est refusée (`script_structure_starter_reserved_invalid`), la liste les écarte, et réserver une structure de départ lui retire la marque.
5. **Dupliquer reste un `POST` ordinaire** du corps sous un nouvel identifiant : la copie n'est pas une structure de départ.
6. **Le dépôt ne garde qu'une structure inventée pour les tests** (`EXAMPLE_SCRIPT_STRUCTURE`) : noms neutres, nombres inventés, aucun outil nommé.
7. **Rien n'est perdu** : la structure de l'ancien fichier est gardée hors dépôt, dans le dossier privé du projet, pour être ressaisie à l'écran si la bibliothèque de production ne la porte pas déjà, puis marquée.

## Conséquences

- La structure de départ change sans développeur, comme toute structure.
- L'historique git garde l'ancien texte : assumé, le dépôt passe en privé le 15/12.
- Une agence neuve n'a aucune structure de départ tant que son propriétaire n'en a pas marqué une.
