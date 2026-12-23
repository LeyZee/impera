# 2026-12-23 — OPS-19, connexions des compteurs de débit

Fait — L’API prépare au plus deux connexions avec une lecture sans écriture et les conserve entre deux séries de requêtes. Le budget, les délais, la séparation des comptes et les règles de refus restent inchangés.

Tests — Réserve bornée, démarrage dégradé, diagnostic sans paramètres, contrôle des compteurs sur PostgreSQL et tests existants de séparation des clients.

Découvertes — Une erreur sans code du pilote ne permettait pas de distinguer un problème de connexion d’une annulation SQL. La cause des anciens avertissements reste une hypothèse.
