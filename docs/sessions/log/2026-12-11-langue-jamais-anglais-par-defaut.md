# 2026-12-11 — Jamais l'anglais par défaut — agent

Fait : avenant à l'ADR 0168 sur le choix de Charles (carte du 11/12). Un premier message illisible (charabia) ou dans une langue que sa fiche ne parle pas, sans langue qu'ils parlent déjà, reçoit sa réponse dans la première langue de sa fiche, plus en anglais (`decideLanguage`). Même règle pour un message sans ses mots (`languageWithout`). Tests : L3 (arabe en premier) passe au français, charabia et russe sans historique en français, une fiche qui commence par l'anglais garde l'anglais ; scénario `langue-l3-arabic-first` réécrit en français.

Pas fait : rien.

Décisions : `humanOnly` inchangé (langue inconnue ou hors couverture : un humain valide).

Découvertes : aucune.

Candidats à suppression : aucun.

Vérifié : tests unitaires de l'API (521 fichiers) ; `pnpm check` au pré-push.
