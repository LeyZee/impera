# 2026-12-23 — Lyah prépare sa réponse pendant l'attente — done
Fait : `conversation.respond` part après 15 s de silence au lieu de 45 ; la réponse prête est gardée jusqu'à la fin des 45 s habituelles ; si le fan réécrit, elle est abandonnée dans les 3 s, sans nouvel appel à l'IA, et la réponse suivante part sans l'attendre (`compose-ahead.ts`, `ComposeInput.abandoned`). Rien n'est écrit plus tôt qu'avant.
Pas fait : couper un appel déjà parti chez le fournisseur (il finit seul, journalisé et payé).
Décisions : choix de Charles du 23/12 sur carte. Aucune ADR : l'ADR 0006 (une file par conversation, clé remplacée) est inchangée.
Découvertes : aucune.
Candidats à suppression : aucun.
Vérifié : voir la PR.
