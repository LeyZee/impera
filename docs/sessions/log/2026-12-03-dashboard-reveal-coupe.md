# 2026-12-03 — Dashboard du propriétaire : la lecture de Reveal coupée en tête — review

- **Fiche** : DSH-10 (suite du lot 1, fusionné en #1082), demande de Design après le voyant de lecture de Reveal (#1091).
- **Fait** : `RevealCutCard` dans « À toi » du Dashboard de l'agence : quand la lecture de Reveal de la créatrice suivie est coupée (hors Arrêt), la même phrase et le même geste que son Dashboard (`heroState`), en rouge, au-dessus de l'argent. Le geste n'est montré qu'au propriétaire.
- **Tests** : `AgencyPage.test.tsx` (coupée : alerte, geste, avant l'argent ; lue : rien).
- **Reste** : rien.
- **Découvertes** : aucune.
