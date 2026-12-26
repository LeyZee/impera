# 2026-12-27 — Les mentions de licence des bibliothèques, écrites à la construction

Suite de l'ADR 0214 : qui reçoit le CRM ou l'extension reçoit aussi les licences de ce qu'ils contiennent.

- **Fait** : un greffon Vite partagé (`packages/design-system/src/third-party-notices.ts`) lit ce que la construction embarque et écrit `licences.txt`, servi par le CRM à `/licences.txt` et glissé dans le dossier de l'extension. Bibliothèques, polices, Tailwind, et Lucide pour les icônes redessinées de l'extension. Le fichier ne donne aucune version.
- **Décisions** : aucun écran, aucun lien visible. L'option `build.license` de Vite est écartée : elle oublie les polices et la feuille de style.
- **Corrigé à la relecture** : ouvrir `/licences.txt` avec l'appli installée remplaçait la page gardée hors ligne par ce texte. Le service worker laisse maintenant ce fichier au navigateur. Le fichier s'annonce aussi en UTF-8, sinon ses accents cassent.
- **Pas fait** : le serveur (API) n'est pas distribué, il n'a pas de fichier. À faire s'il est un jour livré à un client.
- **Vérifié** : les deux constructions, et cinq tests sur le greffon.
