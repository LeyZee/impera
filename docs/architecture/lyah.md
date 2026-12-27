# Lyah en bref

Ce que fait l'aide à la rédaction, en une page. Le détail est dans [`ai-engine.md`](ai-engine.md).

Lyah lit la conversation, comprend où en est le fan et écrit la réponse comme la créatrice l'écrirait. Elle n'invente pas les règles : vendre ou non, quoi, quand et à quel prix, c'est du code testé qui le décide avant qu'elle écrive, et du code testé qui relit après.

<picture>
  <source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset="../readme/flow-etroit-nuit.svg">
  <source media="(max-width: 767px)" srcset="../readme/flow-etroit-jour.svg">
  <source media="(prefers-color-scheme: dark)" srcset="../readme/flow-nuit.svg">
  <img src="../readme/flow-jour.svg" alt="Le trajet d'un message : lire, comprendre, décider, écrire, garder, puis copilote ou automatique" width="100%">
</picture>

| Mode | Ce qui se passe |
|---|---|
| **Arrêt** | Elle se tait. Un humain répond. |
| **Copilote** | Elle prépare, un chatteur relit et envoie. |
| **Automatique** | Elle envoie seule. Le mode reste verrouillé tant qu'elle n'a pas fait ses preuves sur de vrais brouillons et passé un test à l'aveugle ([ADR 0019](../adr/0019-two-rates-and-automatic-mode-gate.md)). |

## Les garde-fous

| Garde-fou | Ce que le code garantit |
|---|---|
| **Doute sérieux sur l'âge** | La conversation est coupée tout de suite, pour Lyah comme pour l'équipe. Un humain tranche ensuite ([ADR 0178](../adr/0178-strong-suspicion-of-a-minor.md)). |
| **Fan qui va mal** | Plus rien à vendre, et un humain relit chaque réponse avant qu'elle parte. |
| **Message piégé** | Ce qu'écrit un fan est une donnée, jamais une consigne pour l'IA. |
| **Paiement** | Uniquement sur la plateforme, jamais ailleurs. |
| **Personnage** | Lyah reste dans la voix de la créatrice, par une règle du code ([ADR 0021](../adr/0021-stay-in-character-fixed-in-code.md)). |
| **Dépense d'IA** | Un plafond par jour, réglé par le propriétaire. |
| **Frein à main** | Arrêt immédiat pour un fan, une créatrice ou toute l'agence. |

## Ses écrans

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../readme/ecrans/lyah-nuit.webp">
  <img src="../readme/ecrans/lyah-jour.webp" alt="L'aperçu de Lyah : ce qu'elle rapporte et ce qu'il reste à juger" width="70%">
</picture>

| Écran | À quoi il sert |
|---|---|
| **Lyah › Aperçu** | Ce qu'elle rapporte, et ce qu'il reste à juger |
| **Lyah › À relire** | Ses réponses à juger, pour la corriger |
| **Lyah › Playground** | Lui parler comme un fan, sans que rien parte, et lui faire rejouer les réponses refusées |
| **Lyah › Coût** | Ce que l'IA dépense, par jour et par usage, et ce que coûterait une créatrice de plus |
| **Créatrices › Lyah** | Son mode, ses horaires, ses réglages de vente |

Modèles : Grok 4.7 pour comprendre, écrire et juger ; Gemini 3.8 Flash pour les images, vidéos et vocaux ; Mistral Large 4 en secours.
