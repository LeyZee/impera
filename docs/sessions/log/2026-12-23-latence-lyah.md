# 2026-12-23 — Accélérer les réponses de Lyah, partie sans coût — done
Fait : délais du cerveau et de la voix à 60 s avant le repli Mistral ; clé de cache xAI par rôle et consigne, une autre pour la deuxième demande ; `meta.latencyMs` et le temps affiché au playground comptent l'attente réelle (deuxième demande, relances, réécriture, deuxième lecture) ; le playground retrouve la réponse quand le proxy coupe sa requête à 90 s (`isWriting` dans l'état).
Pas fait : file prioritaire de xAI et réflexion courte de Mistral (essai payant, accord de Charles attendu) ; un seul appel pour les tours simples.
Décisions : aucune ADR ; l'ADR 0009 ne fixe pas la valeur des délais. La deuxième demande reste à 22 s (choix de Charles du 16/11).
Découvertes : journal de production du 23/12, 19 réponses du playground : médiane 56 s, de 29 à 172 s, 3 au-delà de 90 s ; Grok écrit environ 60 jetons par seconde contre 90 le 11/12 ; 4 réponses sur 19 réécrites après une garde (25 à 40 s de plus). `mistral-large-4` accepte `low` depuis le 29/10, réfléchit au maximum par défaut, et notre version du SDK ne sait pas envoyer `low`.
Candidats à suppression : aucun.
Vérifié : voir la PR.
