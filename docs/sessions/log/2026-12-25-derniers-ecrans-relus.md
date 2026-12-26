# 2026-12-25 — Les quatre derniers écrans de la refonte relus

**Quoi** : Diffusion › Sources, la page d'une sortie et sa programmation, Instagram (Réglages, Moi, retour) et « Son travail dans Reveal », ouverts avec des données inventées, en Nuit et en Jour, à l'ordinateur et au téléphone (360 px), fenêtres et états rares compris. Ils suivent « La réponse d'abord » ; aucun ne demande une nouvelle maquette.

**Écarts corrigés** :

- Sources disait « Instagram n'est pas encore branché » même une fois branché, et promettait un chiffre qui n'existe pas. La carte mène maintenant à Réglages tant qu'il n'est pas branché, et disparaît ensuite. Elle ne s'affiche pas non plus quand le serveur ne sait pas brancher Instagram (« Indisponible » dans Réglages) : le bouton menait à une impasse.
- La fenêtre d'un réseau qui convertit mal écrivait « 84, 1 sur 9 », qui se lit comme un nombre à virgule : « 84, soit 1 sur 9 ». Un ratio ne se coupe plus sur deux lignes.
- L'heure de la dernière lecture d'Instagram s'écrivait « 03 h 00 » : « 3 h », comme ailleurs.
- « Par créatrice » se cassait sur deux lignes au téléphone : sa réponse passe dessous.
- Dashboard du propriétaire et du manager : la carte « Pour creuser » restait avec son seul titre quand aucune analyse n'avait de réponse. Elle n'apparaît plus.

**Preuves** : tests de `SourcesView`, `accountLineOf`, `anySpeaks` et `AgencyPage` ; captures avant et après.

**Reste** : rien.

**Découvertes** :

- « Quel Reel remplit ses pages » n'est calculé nulle part : à faire une fois Instagram branché pour de vrai.
- L'heure s'écrit encore de plusieurs façons ailleurs (« 14:05 », « 08 h 00 ») : une quinzaine d'endroits ont leur propre format au lieu de `clockAt`.
