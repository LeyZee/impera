# 2026-12-23 — Recette de bout en bout de toute l'app — done
Fait : chaque fonction jouée à la main sur une démo inventée (CRM, espace de la créatrice, vraie extension dans Chromium face à un faux Reveal), les défauts trouvés corrigés avec leur test :
- copilote : après un brouillon refusé, Lyah repropose dès que le chatteur a répondu (ADR 0086, amendement du 23/12) ; une réponse retouchée en plus de bulles est gardée entière ; file « Ensuite » et touche N ; mots de la popup ; avertissement de la première synchronisation même quand le CRM connaît déjà la créatrice ;
- paie : records et trophées au net de la TVA lue par la plateforme, comme le relevé ; numéro de téléphone lu par deux, le chiffre seul en premier ;
- demandes à la créatrice : un script « Jour et nuit » n'est plus dit « à tourner de jour », le résumé suit la demande tout de suite ;
- alertes et persona : une liste de mots collée, ou tapée sur un téléphone, devient un mot par virgule (elle faisait un seul mot qui ne sonnait jamais) ;
- « Commandes de fans » garde l'onglet Semaine allumé ; « 5 foiss » ; « Rien de demandé » au-dessus d'une tâche acceptée ; « Rien à recopier » au-dessus d'un script à recopier.
- mots : « cam » partout au lieu de « visio » ; TVA relue affichée à une décimale (20 %), calcul inchangé ; un collage refusé pour plusieurs raisons les nomme toutes.
Pas fait : vrai Reveal, vraies clés d'IA, Instagram, poste du chatteur. Le tri des tests et le ménage du dossier partagé ont leurs propres fils.
Décisions : aucune nouvelle ADR ; amendement de l'ADR 0086 (choix de Charles du 23/12).
Découvertes : une cam payée sans dispo libre n'a pas d'endroit où noter l'heure convenue ; la liste des fans dit « Lyah, un chatteur valide » pour un fan en sourdine ; un script déposé par la créatrice n'apparaît que sous « À copier dans Reveal ».
Candidats à suppression : aucun.
Vérifié : pnpm check, tests unitaires, intégration touchée et balayages d'isolation (détail dans la PR), hygiène.
