# 2026-12-24 — Lire les paires à l'aveugle depuis une session cloud — ci
Fait : `blind-pairs.yml` écrit la page et sa clé, toujours chiffrées avec age, dans le journal du run au lieu d'un artefact : une session cloud n'atteint pas l'hôte des artefacts de GitHub.
Pas fait : rien d'autre. Premier essai lancé (Mistral 5 Flash contre Nano) : 11 réponses sur 11 pour chacun, 0,06 € ; ses textes restent à lire.
Décisions : aucune ADR.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : `pnpm check`, chiffrement et déchiffrement essayés en local.
