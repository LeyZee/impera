# 2026-12-23 — Accélérer les réponses de Lyah, partie sans coût — done
Fait : délais du cerveau et de la voix à 60 s avant le repli Mistral ; clé de cache xAI par rôle et consigne, une autre pour la deuxième demande ; `meta.latencyMs` et le temps affiché au playground comptent l'attente réelle (deuxième demande, relances, réécriture, deuxième lecture) ; le playground retrouve la réponse quand le proxy coupe sa requête à 90 s (`isWriting` dans l'état).
Fait aussi : essai payant sur la persona de démo et des fans inventés (accord de Charles, 3 € au plus, environ 1,80 $ dépensés). File prioritaire de xAI : aucun gain (tour médian 46,9 s contre 47,6 s, 16 tours chacune), écartée. Mistral en `low` : presque autant de jetons qu'en `high`, écarté pour la vitesse.
Pas fait : un seul appel pour les tours simples ; le ton de Mistral, à juger à l'aveugle par Charles.
Décisions : aucune ADR ; l'ADR 0009 ne fixe pas la valeur des délais. La deuxième demande reste à 22 s (choix de Charles du 16/11).
Découvertes : `mistral-large-4` accepte `low` depuis le 29/10, réfléchit au maximum par défaut, et notre version du SDK ne sait pas envoyer `low`.
Candidats à suppression : aucun.
À ne pas refaire : une mesure payante par un workflow poussé sur une branche sans relecture (Sécurité, 23/12) ; elle passe par le job Evals ou par une PR relue avant exécution.
Vérifié : voir la PR.
