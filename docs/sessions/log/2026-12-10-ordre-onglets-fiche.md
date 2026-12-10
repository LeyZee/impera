# 2026-12-10 — Ordre de l'intérieur des onglets de la fiche créatrice — done

Fait : audit des onglets et sous-onglets de la fiche, maquette avant/après validée (« ok maquette onglets »), puis code. Persona ne montre que sa fiche, dans l'ordre du travail (Identité, obligatoires d'abord ; Style de conversation ; Intimité ; Zones interdites ; Relations ; Mode de vie ; Préférences). Lyah réunit les réglages de l'agent (versionnés) et ceux qui s'enregistrent tout de suite (heures, paliers des fans et de rencontre, textes des scripts, copilote) en sept groupes avec un sommaire « Dans cet onglet ». Compte : Profil avec le fuseau, Accès, Part, Fans brûlés, Telegram, « L'archiver » en bas à part. Le réglage des envies se replie sous les envies. « Te prévenir quand » et « Délai avant de répondre », lus par aucun code, ne s'affichent plus. « Ses versions » replie les plus anciennes (trois plus récentes et l'active en vue). Aides sous « Ville » et « Lieu de vie ».
Pas fait : passage aux 7 onglets (lot 4 de la refonte) ; réunion des deux « Zones interdites » (contrat, avis Sécurité) ; suppression réelle des anciennes versions (référencées par brouillons, tests à l'aveugle, calibrage, playground).
Décisions : avenants du 10/12 aux ADR 0079 et 0149.
Découvertes : `behavior.response_delay_minutes` et `notifications` (hors `alert_keywords`) restent dans le schéma sans lecteur ; à retirer du contrat dans un lot à part.
Candidats à suppression : aucun.
Vérifié : pnpm check ✓, tests web ✓ (3 619 + nouveaux).
