# 2026-12-24 — Recette : les jours des sorties, « Tes premiers messages »

**Quoi** : les écrans de #1415 et #1407 rejoués dans la démo inventée. Jours et heures : fenêtre du propriétaire, erreurs de saisie, séance demandée, lecture du manager, refus au chatteur et à la créatrice. Premiers messages : lecture, « Je dirais autrement », vocal déposé, « J'ai tout relu », texte changé qui redemande.

**Défauts corrigés** :

- Une séance déjà demandée se redemandait : la ligne disait toujours « aucune séance prête » et la créatrice recevait deux fois la même demande. Le serveur répond `session_asked` tant qu'une demande de séance est ouverte pour un jour à venir avant la sortie ; la ligne dit « séance demandée pour mardi », sans bouton. Une demande dont le jour est passé se refait.
- Avec plusieurs créatrices, chaque « Demander une séance » portait le même nom pour un lecteur d'écran : il dit maintenant à qui.
- Après « Demander », le dépôt d'un vocal et « J'ai tout relu », le bouton disparaît et le clavier se perdait : il va au message qui répond.

**Preuves** : tests de `releases` (API, CRM, Postgres), de « Tes premiers messages », et la démo.

**Reste** : rien sur ce lot.

**Découvertes** : aucune.
