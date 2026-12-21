# 0200. Compter les écrans que le propriétaire ouvre, pour décider quoi cacher

Statut : proposed (numéro provisoire, à confirmer par Bilan ; demande de Charles le 21/12/2026, avis d'agence, point 2 ; cadre accepté par Sécurité le 21/12/2026)
Date : 2026-12-21
Ne remplace aucune ADR.

## Contexte

L'avis d'agence du 21/12 a constaté que le menu du propriétaire mène à une quarantaine d'écrans, et que personne ne sait lesquels servent. En cacher au jugé ferait perdre un écran utile. Charles a demandé de mesurer deux semaines ce qu'il ouvre vraiment, puis de cacher le reste.

## Décision

1. **Un seul compte est mesuré : celui du propriétaire.** Ni un manager, ni un chatteur, ni une créatrice. En « Voir comme », rien n'est compté : la page n'envoie rien, et le serveur refuse.
2. **Un écran, un jour, un nombre.** La page envoie seulement le motif de la route (`/equipe/membres/$memberId/dossier`), jamais l'adresse réelle, qui pourrait nommer un membre. Le serveur le valide contre une liste fermée (`COUNTED_SCREENS`, dans les contrats) et pose le jour lui-même (UTC). Ni heure, ni durée, ni adresse réseau, ni appareil, ni filtre. Un test demande au routeur tous les écrans que le propriétaire peut ouvrir et échoue si la liste et lui divergent.
3. **Lu par lui seul.** `screen_opens` et `screen_usage_settings` sont en FORCE RLS : chaque compte lit et écrit ses lignes seulement. Le rôle de service n'y a aucun droit, aucun job ne les lit, rien ne part dans un journal ni chez un tiers.
4. **Allumé par défaut, arrêté d'un geste.** L'écran Réglages › Sécurité dit ce qui est compté, montre les écrans ouverts et jamais ouverts, et porte l'interrupteur et « Effacer ce qui a été compté ». Arrêté, la page n'envoie plus et le serveur n'écrit plus.
5. **Soixante jours au plus.** Les jours plus vieux s'effacent quand il ouvre un écran ou lit le compte, dans son propre contexte : pas de job.
6. **Rien ne se cache tout seul.** La liste des écrans jamais ouverts est une aide : Charles choisit. Avant quatorze jours, l'écran dit combien de jours il reste.
7. **Une panne ne se voit pas.** Un envoi qui échoue est perdu, sans message ni nouvel essai : la mesure ne gêne jamais la navigation.

## Conséquences

- Un écran nouveau du propriétaire s'ajoute à `COUNTED_SCREENS` dans la même PR ; le test le demande.
- Les onglets d'une fiche créatrice vivent dans les paramètres de l'adresse : ils ne sont pas distingués, la fiche compte pour l'écran Créatrices.
- Un écran utile une fois par mois (les exports de paie) peut sortir « jamais ouvert » au bout de deux semaines : c'est pourquoi le choix reste à Charles.
