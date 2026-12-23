# Comment marche Reveal, d'après son guide

Lecture complète du guide public de Reveal le 24 décembre 2026 : 137 fiches en français, lues deux fois, captures comprises. Le guide du dashboard affiche cette même page publique dans un cadre ; il ne montre rien de plus une fois connecté.

Cette page est descriptive : elle dit ce que la plateforme fait, jamais ce qu'Impera doit en faire (les ADR décident). Elle ne contient ni donnée de compte, ni règle de l'agence. Les prix cités sont ceux que Reveal publie. Pour le trafic réseau, voir `reveal-api-observed.md` ; pour ce que le connecteur doit savoir faire, `reveal-connector-inventory.md`.

## Lire cette page

Chaque fait porte le numéro de sa fiche dans l'ordre de la page du guide (F1 à F137). « Capture » : vu sur une image du guide, pas écrit dans son texte. Une ligne qui dit « à vérifier » n'est pas dans le guide. Les fiches datées récentes l'emportent sur les anciennes : quand deux fiches se contredisent, c'est dit.

## 1. Visibilité : comment Reveal choisit qui montrer

- **Discover** : classement à 70 % sur l'acquisition (les fans que la créatrice amène par son propre lien) et 30 % sur le chiffre d'affaires récent. Un fan amené ne compte que s'il revient sur Reveal ou achète (F70).
- **Feed public et feed vidéo** : même classement, l'acquisition extérieure d'abord, puis le chiffre d'affaires ; la conversion ne fait que départager (F78). Chaque tranche de 10 fans amenés en 30 jours donne +10 % de mise en avant, plafonnée à +50 % à partir de 50 fans (F85).
- Le classement est le même pour tous les fans, il n'est pas personnalisé (F78).
- Une place sur cinq du feed vidéo est réservée aux créatrices qui n'amènent encore personne de l'extérieur (F78).
- Les publications récentes passent devant (F77) ; les vidéos déjà vues par un fan passent en dernier pour lui (F76).
- **Posts publics** : ce sont eux qui alimentent le feed public. Le dashboard affiche une carte de rappel quand une créatrice n'en a publié aucun dans le mois (F10).
- Une bannière dit à la créatrice si elle est mise en avant gratuitement dans le Discover, avec sa position (F10). L'agence a un onglet Discover avec la place de chacune de ses modèles et un bouton pour la booster (F136).
- **« Grâce à Reveal »** : pastille sur Statistiques, Profil et Publications ; ce que la plateforme a apporté depuis l'inscription, réparti entre feed photos, feed vidéo, Discover et Mes copines (F89).
- **Visibilité sur la plateforme** : réglage de la section Informations. Coupé, le profil n'apparaît plus ; c'est la première chose à vérifier quand un fan ne trouve pas la créatrice (F2, F75).

## 2. Boost (mise en avant payée)

| Boost | Durée ou surface | Places et prix affichés |
|---|---|---|
| Mégaboost Feed | 24 h sur la page d'accueil | 3 places : 75, 50, 30 € |
| Discover | profil mis en avant dans le Discover (durée non dite) | 5 places : 50, 40, 30, 25, 20 € |
| Stories | stories visibles par tous les fans de la plateforme (durée non dite) | 5 places : 30, 25, 20, 15, 10 € |

- Prix de la fiche F1. Capture : le paiement ajoute la TVA (50 € HT font 60 € TTC).
- Selon Reveal, le Mégaboost Feed est celui qui rapporte le plus pour son prix, puis Discover, puis Stories ; c'est la conversation derrière qui le rend rentable (F54). Contenu conseillé : sensuel sans trop dévoiler (F55).
- Pour un fan connecté, les boosts feed passent en premier, puis un tous les cinq écrans (F78).
- Photo refusée par le filtre du feed vidéo : Reveal affiche la dernière photo publique acceptée (F84).
- **Boost story un jour sans story : l'argent est perdu.** Rappel dans le dashboard, puis push la veille à 18 h (F102).
- Paiement par carte, par solde validé ou par solde en attente ; agence et modèle peuvent partager, chacune choisit pour sa part. Payé par solde, le montant est retenu sur un prochain virement (F116).
- Les informations de facturation sont nécessaires avant d'acheter, pas l'IBAN (F1).

## 3. Publications, feed vidéo, stories

- **Publications** : filtres Tous, Photos, Vidéos, Archivé ; nombre de likes ; bouton Mass DM depuis la page (F5). Ordre des photos réglable, la première est la couverture (F94).
- **Calendrier** : posts, vidéos du fil et stories, programmés et publiés, avec « Programmer » depuis un jour (F99).
- **Feed vidéo** (onglet « Pour toi » côté fan) : 3 vidéos par jour et par modèle, publiques, verticales, sages (lingerie acceptée, nu refusé par un contrôle automatique) ; en ligne en moins d'une heure ; jamais de contenu payant (F77). Une vidéo publiée là n'apparaît plus sur le profil (F76).
- Un visiteur sans compte arrive directement sur ce feed : 5 vidéos, puis une invitation à créer un compte, répétée toutes les 5 vidéos (F76, F115).
- **Stories** : privées (abonnés) ou publiques ; onglets En ligne, Planifiées, Archives ; temps restant affiché (F3). Capture : 24 heures en ligne, texte court, nombre de vues.
- **Réponse à une story** : elle arrive dans la conversation avec la story, comme un message gratuit. Un non-abonné peut répondre : on lui propose de s'abonner et sa réponse part s'il le fait dans la foulée (F86).
- Tout envoi programmé (Mass DM, story, post, code promo) est à l'heure de France, en 24 h (F3, F5, F35, F131).

## 4. Profil et abonnements

- Profil public : couverture, photo, badge, compteurs, bio (F4). Bannière conseillée : 2600 × 650 px (F4).
- **Message d'accueil ou d'engagement** : phrase affichée aux non-abonnés à côté du bouton « S'abonner », par exemple un cadeau contre un abonnement immédiat (F4, F49). C'est un texte du profil : rien ne part dans la conversation.
- Le lien partagé montre la photo et le nom (F115).
- **Mes copines** : jusqu'à 6 modèles de la même agence sous la bio. À sens unique. Chaque apparition a son lien de suivi « Copine de @pseudo » (F93).
- **Abonnements** : mensuel, 3 mois, 6 mois, annuel, chacun activable avec son prix TTC ; un tarif réduit ne vaut que pour le premier paiement (F11). Un abonnement gratuit peut être réservé aux cartes bancaires vérifiées (F12).
- **Note de la modèle pour les chatteurs** : affichée sous le bloc Notes de chaque conversation (F2).

## 5. Messagerie

- Filtres : Tous, Épinglé, En ligne, Priorité, Non lu, ou par liste (F46). Tris : « En attente d'abord » (le plus ancien fan sans réponse en haut) et « Plus gros dépensiers » (F133). Mention « À répondre » ; ✓✓ bleu quand le fan a vu (F92).
- **Fiche du fan** : dépenses par nature et total, dernier paiement, achat le plus élevé, statut et renouvellement de l'abonnement, prénom, notes (F46) ; taux d'achat des PPV, type de média acheté, prix le plus haut et le plus bas, historique payant et gratuit (F47).
- **Canevas** des notes : modifiable par admin et manager, ne s'applique qu'aux notes encore vides (F46). **Notes d'équipe** : une par modèle, écrite par les managers, lue par les chatteurs (F107).
- **Boîtes de chatting** : 1 à 10 par modèle. Changer leur nombre redistribue presque toutes les conversations, et une boîte sans chatteur n'est vue par personne (F124).
- **Épingle « Moi »** : visible des managers. Option d'agence, décochée par défaut : les ventes d'un fan épinglé vont au chatteur qui l'a épinglé, même si un collègue envoie le média. Il doit avoir écrit au fan dans les 7 jours, Mass DM exclus ; le premier épinglé gagne ; ne vaut que pour l'avenir (F125).
- **Changer de chatteur** : admin et managers peuvent donner une vente à un autre membre, avec trace (F120).
- Boutons « nouveaux abonnés » et « ventes de PPV » ; « Copier dans le chat » pour reprendre un PPV non acheté (F109).
- « / » charge un script ou un GIF favori ; il part au deuxième Entrée (F106). 20 émojis favoris (F108).
- Traduction automatique des messages dans une autre langue que celle de l'agence (F104).
- Bloquer un fan : connecté, il voit une page indisponible ; déconnecté ou sur un autre compte, il voit le profil comme un visiteur (F91). Exclure des Mass DM est une action distincte (F46).
- **Médias entrants** : l'envoi de photos et vidéos par les fans s'autorise, gratuit ou payant (F48).

## 6. Automatisations

- **Accroches** : juste après l'abonnement, trois phrases prêtes (Flirt, Amical, Personnel), textes modifiables. Celle que le fan choisit part sous son nom. Option : une réponse automatique part sous le nom de la créatrice, 5 secondes à 10 minutes après, sauf si quelqu'un a déjà répondu ou si le fan a écrit son propre texte (F51).
- **Bienvenue** : 1 à 3 messages, chacun avec son délai (jusqu'à 24 h). La suite s'arrête dès que le fan ou la créatrice écrit, ou s'il se désabonne. Rien ne part si le fan écrit en premier ou envoie une accroche. Fenêtre d'accroche fermée sans choix : bienvenue 90 secondes après l'abonnement par défaut (F50, F51). Pièce jointe : un média, ou un vocal du Vault, sans prix (F50).
- **Rappel avant expiration** : nombre de jours avant l'échéance, média possible ; champ vide, éteint (F52).
- **Média entrant** et **message d'engagement** se règlent au même endroit (F48, F49).
- `%NAME%` : le prénom noté dans la conversation ; vide, la balise est retirée, jamais remplacée par le pseudo (F34, F51).

## 7. Mass DM

- Fenêtre en 4 étapes, prix visible avant même le média (F114).
- **Audience** : Abonnés, Anciens abonnés, Listes, cumulables, sans doublon (F34, F135). Exclusion d'une ou plusieurs listes (F34).
- **Filtres** : dépense, pourboires, ancienneté, en ligne, renouvellement coupé. **Exclusions** : ceux à qui on a écrit dans les dernières heures, ceux qui ont déjà le média, ceux qui attendent une réponse (F83).
- **Envoi à la connexion du fan** : à son retour après au moins 30 minutes d'absence, avec un délai (2 à 5 minutes par défaut), une seule fois ou à chaque connexion, arrêtable (F83).
- **Disparition** : sans réponse, réaction ni achat, le message disparaît de la messagerie du fan au bout de 7 jours. Réglage d'agence (admin, manager) pour l'empêcher ; un délai reste possible message par message (F79).
- **Historique** : période, « Avec médias », « Payants », statut, audience, nombre de destinataires, bouton « Renvoyer » (F36, F114). Fans exclus listés (F36).
- Une mention `@pseudo` ou un lien de suivi y marche comme dans un post (F43).
- Les statistiques d'équipe (fans uniques, total de messages) ne comptent pas les Mass DM (F111).

## 8. Listes de fans

- Dynamiques (conditions) ou manuelles (F38). On ajoute ou retire un fan depuis la conversation (F46).
- Modèles : Time waster (abonné depuis X jours et moins de X €), Low, Medium, High spenders, Intéressés (Visiteurs). Les seuils se saisissent (F39).
- **Intéressés (Visiteurs)** : a visité le profil dans les 30 derniers jours sans s'être jamais abonné ; seulement les fans connectés à un compte ; il sort de la liste dès qu'il s'abonne. Utilisable comme audience d'un Mass DM (F37).

## 9. Scripts et séquences

- Un script : nom, texte, médias, prix, GIF éventuel (F40, F41, F118). Capture : une réduction limitée dans le temps peut y être attachée.
- **Dossiers** : le chat propose la suite dans l'ordre ; packs envoyés, achats, taux et chiffre d'affaires par dossier ; « Créer et enchaîner » (F101). La fiche F40 parle encore de tags ; capture : la fenêtre de création montre des dossiers à leur place.
- **Séquence** : suite à embranchements, selon la réponse du fan (F40, F101). Flèches pour naviguer, double-clic pour envoyer, messages déjà envoyés grisés avec leur auteur et leur date (F105, F123).
- **Statistiques à 30 jours** par script, gratuit ou payant : envois, part des conversations qui achètent dans l'heure, montant gagné dans l'heure (F134).
- Supprimé : restaurable 30 jours (F129).

## 10. Vault

- Dossiers verrouillés : Tous les médias, Feed, Mass DM, Message ; dossiers et sous-dossiers libres (F42, F127).
- Dépôt par glisser, envoi en arrière-plan, tri par date, nom, prix, durée (F96).
- **Fiche d'un média** : note, prix suggéré minimum et maximum, tags ; jamais visible des fans ; recherche dans le Vault, la conversation et le Mass DM (F97).
- Ouvert depuis une conversation : médias déjà achetés grisés avec prix et date, vus ou non, rappel à l'envoi (F97).
- Vocaux enregistrables dans le Vault, réutilisables en conversation et en Mass DM (F127).
- **Dossier « Partagé (SFS) »** : importe les médias d'une autre créatrice de l'agence ou d'une agence partenaire (F42, F44).

## 11. Liens

- **Liens de suivi** : un par source ; clics, abonnés gratuits et payants, conversion, chiffre d'affaires, revenu par abonné et par clic, tendance ; affichage TTC ou HT hors commission (F20, F21, F128).
- **SFS** (deux créatrices se citent) : `@pseudo` dans un post ou un Mass DM crée un lien daté chez la créatrice citée ; ou on colle son lien de suivi. Un ancien post ne se mesure qu'une fois réédité (F43). « Effet de tes SFS » est une estimation ; un lien SFS montre souvent 0 clic quand la partenaire cite l'`@` (F95).
- **Lien de paiement** : contenu vendu sans compte Reveal (F13). Unique ou multiple : 10 minutes pour regarder, sur le même téléphone ; accès à vie : retrouvé par e-mail (F14, F16). Après l'achat, le visiteur peut créer un compte rattaché à la créatrice, mais l'achat n'y figure pas (F90). Suivi : clics, ventes, chiffre d'affaires (F15).
- **Réductions et codes promo** : en % ou en €. Un code vaut pour **tous** les médias privés et liens de paiement de la modèle ; avec une réduction déjà posée, le fan paie le plus bas des deux ; le champ n'apparaît au fan que si un code est en cours (F98).

## 12. Boudoir

Boutique du profil : objets ou contenus, photo, description, prix, stock ; onglets Produits, Commandes, Archivés. Une vidéo vendue là n'est pas envoyée seule : quelqu'un doit l'envoyer dans la conversation (F17).

## 13. Statistiques et équipe

- **Quatre montants** : Volume TTC, CA HT (base de la commission), Revenu après commission Reveal (20 % du HT), Revenu agence selon le % de chaque modèle (F32). « CA HT hors commission » = part modèles + part agence (F128). L'affiliation n'est dans aucun des trois montants de l'agence (F32).
- Accueil : jour comparé à hier à la même heure, mois cumulé avec projection, mise à jour en direct (F132). « Jours qui rapportent » (F8), détail par source (F7, F33), nouveaux abonnements (F9, F53), côté modèle 8 chiffres (F6).
- **Fiche d'un chatteur** : CA, délai de réponse médian et part sous 5 minutes, PPV envoyés et débloqués, Golden Ratio, fans uniques, pourboires, ventes ligne par ligne (F31, F120, F121) ; filtrable par modèle, sauf le délai (F117). Le délai ne mesure que la première réponse (F111).
- Heures dans les dates, sur 3 jours au plus, pour suivre un shift (F112). Classements et recherche (F69, F110).
- Un chatteur ne voit par défaut que son CA HT, son montant après commission et son total de messages ; une option lui ouvre toutes ses statistiques (F130).
- **Rôles** : Admin, Manager, Chatter ; colonne « Vu », en rouge après 30 jours (F25).
- Notifications : une vente ouvre la conversation sur le média (F122, F126) ; son de vente et alerte « PPV pas acheté au bout de 5 minutes », à activer sur chaque poste (F103) ; un manager ne reçoit que ses créatrices, sauf réglage (F23).
- Téléphone : listes compactes, recherche (F119).

## 14. Argent

- Validation 15 jours ; virements automatiques le 1er et le 14, seuil 100 € HT (F29, F66). Hors SEPA : 25 € de frais ; banques des Émirats refusées (F30).
- **Demande de remboursement** : l'argent est retiré du solde le temps de la décision ; si elle est annulée, il revient et repart pour 15 jours (F19, F67). Accordé après un virement, il est retiré du virement suivant (F29).
- Sans société ni SIRET renseigné : un reçu, pas une facture (F29). Les coordonnées bancaires ne se changent que par le support, à la demande de la titulaire (F30, F65).
- Le % agence/modèle ne se modifie pas : il faut retirer puis réinviter la modèle (F27). Une modèle accepte, refuse ou quitte librement (F60).
- **Affiliation** : 5 % à vie des ventes d'une modèle parrainée, pris sur la part de Reveal ; continue si elle quitte l'agence (F56). Affichage par mois ou depuis le début ; la fiche côté modèle (F63) ne parle encore que du cumul.
- **TVA** : prélevée sur la vente au fan, quel que soit le statut du vendeur ; la franchise ne dispense pas de déclarer (F45, F71, F72, F73, F82).
- Toutes les nationalités sont acceptées (F74).
- Une transaction détaille TTC, HT, TVA, parts modèle, agence et parrain, frais de paiement, part Reveal (F18).

## 15. Accès extérieurs

- **Clé CRM / API** : créée par un admin ou un manager. Statistiques, ventes une par une, liens de suivi, export des conversations, scripts et séquences ; en direct, sauf les messages comptés toutes les 15 minutes ; l'historique des messages (31 jours) arrive la nuit qui suit la création de la clé ; le net de l'API est la part agence plus la part modèle (F87, F100, F113). F87 annonce 500 appels par jour et par agence ; la documentation technique, plus précise, réserve cette limite aux routes de statistiques. Pour les routes et les bornes, elle fait foi.
- **Applications connectées** : une application extérieure (MyPuls) reçoit l'accès aux créatrices cochées ; admin seul ; coupure à tout moment (F22, F137). Le guide ne dit pas comment une autre application s'inscrit.
- **Chatting délégué** : une agence activée comme prestataire par Reveal reçoit messagerie et Vault, en option Mass DM et publications. Elle ne voit ni statistiques, ni banque, ni tarifs, ni boosts, et ne supprime rien. Mass DM et publication sont réservés à ses admins et managers. Les ventes comptent pour ses chatteurs, l'argent reste à la modèle et à son agence ; le prix se règle entre agences (F28). La fiche dit à la fois qu'on choisit la modèle confiée et que les futures modèles sont comprises : à vérifier avant d'accepter une collaboration.
- **Reveal Insights** : 47 € par mois. Dans chaque conversation : statut de paiement, alertes (discute sans payer, bloqué par d'autres créatrices), activité sur 90 jours, premier et dernier achat, remboursements demandés, pays et TVA. Permet un Mass DM ciblé sur « a déjà payé » ou « jamais payé » (F88).

## 16. Fiches d'usage courant, sans effet sur Impera

Compte et identité : F24, F26, F57, F58, F59, F61, F62, F64, F80, F81. Remboursement à accélérer par le support : F68.
