// Historique des versions affiché dans le popup « Nouveautés ».
// La clé doit correspondre à APP_VERSION (version.ts). Sans entrée pour la version courante, aucun popup.

const CHANGELOG: Record<string, { type: string; text: string }[]> = {
  '1.11.142': [
    { type:'new', text:"Langue : français ou anglais, au choix dans Réglages › Langue." },
    { type:'new', text:"Synthèse personnalisable : ordre et sections masquées au choix, carte « Dividendes reçus », indépendance financière reliée à la projection, vue « Ma part / Foyer »." },
    { type:'new', text:"Menu Profil (informations personnelles, préférences, profil investisseur), guide de l'application et bouton « ? » sur chaque écran." },
    { type:'new', text:"Comptes automatiques : Kraken et adresse publique sur tous les réseaux EVM, avec un aperçu avant la création." },
    { type:'new', text:"Frontaliers : devise d'affichage CHF, comptes 2e pilier (LPP) et libre passage, versements 3a et rachats rétroactifs." },
    { type:'improve', text:"Écran du compte repensé, PEA jeune et Livret Jeune selon l'âge du titulaire ; la vue en boîtes des comptes est retirée, la liste reste." },
    { type:'new', text:"Simulateur « Acheter ou placer ? », frais et devise de règlement des mouvements, échanges entre cryptos, ordre limite sur un titre non détenu, +/- values en devise du compte." },
    { type:'improve', text:"L'application vous vouvoie, l'assistant donne des constats chiffrés et « DCA » devient « Investissement programmé »." },
    { type:'fix', text:"Confirmation avant toute suppression d'une donnée saisie ; CSV complet (cours saisis à la main, symboles, indice de comparaison) ; projection : les comptes joints comptent pour votre part ; plus aucun nom coupé dans « Où est votre argent »." },
  ],
  '1.11.141': [
    { type:'new', text:"Synthèse : un bouton en haut, à côté du menu, change la forme de la carte « Où est ton argent » : blocs, camembert ou barres. Ton choix est mémorisé." },
  ],
  '1.11.140': [
    { type:'improve', text:"Accueil : les confettis fêtent chaque tranche de 50 000 € de patrimoine net, à partir de 50 000 €." },
    { type:'improve', text:"Le petit secret de Réglages est plus généreux…" },
  ],
  '1.11.139': [
    { type:'new', text:"Accueil : des confettis quand ton patrimoine net franchit un nouveau palier rond (50 000 €, 100 000 €, 150 000 €…). Chaque palier n'est fêté qu'une fois ; rien en mode démo, et le montant reste masqué en mode discret." },
    { type:'new', text:"Un petit secret se cache dans Réglages, à la ligne « Version »…" },
  ],
  '1.11.137': [
    { type:'new', text:"Comptes : regroupement au choix, par type de compte ou par établissement, avec le total de chaque groupe." },
    { type:'improve', text:"Comptes : regroupement et « Tout replier / Tout déplier » sont des boutons en haut de l'écran, à côté de liste / grille." },
  ],
  '1.11.134': [
    { type:'new', text:"Analyse devient Synthèse : une carte « Où est ton argent » en blocs (par classe ou par compte), l'exposition par pays, secteur et devise, et l'écart à tes objectifs d'allocation avec le montant à renforcer ou alléger." },
    { type:'new', text:"Objectifs de patrimoine et projection à 1, 3, 5, 10, 15 et 20 ans : ensemble dans la Synthèse, dans une section repliée." },
    { type:'new', text:"Alertes de prix : la devise est affichée, et tu peux créer une alerte sur un titre que tu ne détiens pas (il est ajouté à tes titres suivis)." },
    { type:'new', text:"Le balayage gauche / droite suit l'ordre des écrans de la barre du bas." },
    { type:'new', text:"Livret A et LDDS affichent les mêmes informations : le taux (réglementé si tu n'en as pas saisi) et les intérêts estimés par an." },
    { type:'fix', text:"Les écrans sont à jour après une modification (compte, position, bien, crédit, DCA), y compris en revenant en arrière." },
    { type:'fix', text:"Non synchro : choisir le vrai titre met tout de suite le cours et l'écran à jour." },
    { type:'fix', text:"Accueil, « À surveiller » : en mode discret, les montants masqués s'affichent correctement." },
  ],
  '1.11.133': [
    { type:'new', text:"Comptes : un bouton « Tout replier / Tout déplier » pour fermer ou ouvrir tous les groupes d'un coup." },
  ],
  '1.11.132': [
    { type:'new', text:"Comptes : les comptes courants et les livrets sont maintenant deux sections séparées (même séparation dans le choix du type de compte)." },
    { type:'improve', text:"Mise à jour de l'application : un message « Mise à jour en cours… » s'affiche quand elle redémarre toute seule au lancement, puis « Mise à jour effectuée »." },
  ],
  '1.11.129': [
    { type:'fix', text:"Ajout d'un titre : un guillemet tapé dans le champ ticker ne perturbe plus la liste de suggestions." },
  ],
  '1.11.128': [
    { type:'new', text:"Accueil : l'évolution du patrimoine net (comptes, immobilier, crédits) sur 1M, 3M, 6M, 1A, depuis le 1er janvier ou depuis le début, avec ce qui explique la variation (apports, performance, capital remboursé, immobilier). La même courbe est dans l'Analyse." },
    { type:'new', text:"Comptes regroupés par catégorie (Bourse et crypto, Assurance-vie et retraite, Livrets et comptes courants), avec leur total ; chaque groupe se replie." },
    { type:'new', text:"Immo & crédits : un seul module pour les biens, leurs crédits et les autres crédits. Prêt in fine possible pour chaque crédit." },
    { type:'new', text:"Import / export CSV complet : comptes, achats, ventes, dividendes, apports, retraits, intérêts, régularisations, biens et crédits. Un fichier exporté se réimporte tel quel ; les lignes déjà présentes sont ignorées." },
    { type:'new', text:"Comptes : un apport, un retrait, des intérêts ou une régularisation déjà saisis se modifient d'un toucher sur la ligne." },
    { type:'new', text:"Ordres : les échéances DCA à valider s'y affichent et se valident sur place (la pastille les compte)." },
    { type:'improve', text:"Fenêtres de saisie : fermer (fond, ✕, retour ou Échap) après avoir commencé à saisir demande confirmation avant de perdre la saisie." },
    { type:'improve', text:"DCA : l'apport d'une échéance est toujours proposé ; il n'est pas coché d'office sur un compte qui a des achats mais aucun apport (son solde baisserait des achats précédents)." },
    { type:'improve', text:"Import CSV : les règles du compte ne bloquent plus l'import ; un titre non conforme est importé, puis signalé dans « À surveiller »." },
    { type:'fix', text:"Performance d'un compte : une régularisation des liquidités n'est plus comptée comme un apport (son écart fait partie du gain ou de la perte)." },
  ],
  '1.11.127': [
    { type:'new', text:"Crypto : suivre une adresse publique (self-custody) en lecture seule : Bitcoin, Ethereum et réseaux EVM, Solana. Le solde vient de la blockchain ; un compte suivi par une adresse n'est jamais proposé comme destination d'un import CSV ni d'un DCA." },
  ],
  '1.11.126': [
    { type:'new', text:"DCA : plusieurs DCA en parallèle, un compte par ligne, saisie dynamique et bouton « C'est fait » pour valider une échéance." },
    { type:'new', text:"Cours : l'application cherche la cotation des titres non synchronisés (valable partout dans l'app)." },
    { type:'new', text:"Positions soldées : masquées, historique conservé ; racheter un titre soldé reprend la position." },
    { type:'fix', text:"Fenêtres : elles tiennent dans l'écran et défilent, même avec le clavier ouvert." },
  ],
  '1.11.125': [
    { type:'fix', text:"Changer le type d'un compte : un type impossible pour ce compte est grisé avec sa raison (ex. un compte-titres avec des actions ne peut pas devenir un Livret A ; un seul Livret A par personne). Les autres types restent accessibles ; un compte vide peut prendre n'importe quel type. Les fenêtres de création et de modification d'un compte défilent au doigt." },
  ],
  '1.11.124': [
    { type:'new', text:"Comptes liés à un service : un compte eToro peut être mis à jour automatiquement en lecture seule (solde, positions, copies de traders). Lien « Mettre à jour via un service » à la création du compte ; la clé reste sur l'appareil." },
    { type:'fix', text:"Un compte lié ne peut plus être modifié à la main (mouvements, ordres, import CSV, titres) : la prochaine synchro aurait effacé la saisie. « Supprimer tous les comptes » et la restauration d'une sauvegarde effacent aussi les clés devenues inutiles." },
  ],
  '1.11.123': [
    { type:'fix', text:"Actualisation des cours : les symboles spéciaux (indices comme ^FCHI, devises comme EURUSD=X) sont maintenant correctement transmis au service de cours." },
  ],
  '1.11.122': [
    { type:'fix', text:"Graphiques : si l'application se lance dans une fenêtre pas encore dimensionnée, la courbe ne devient plus invisible (largeur minimale garantie)." },
  ],
  '1.11.121': [
    { type:'fix', text:"Date du jour : un nouvel ordre ou un import CSV sans date prend maintenant la date locale (avant, la veille juste après minuit)." },
    { type:'fix', text:"Si le stockage de l'appareil est plein, un message prévient que les comptes ne sont pas enregistrés (avant, rien n'était signalé)." },
  ],
  '1.11.120': [
    { type:'fix', text:"Sécurité : ticker, type, pays, secteur et clés API sont maintenant échappés à l'affichage (un fichier CSV ou une sauvegarde piégés ne peuvent plus injecter de code)." },
  ],
  '1.11.119': [
    { type:'new', text:"Nouveau type de compte : « Compte épargne Suisse » (solde, taux, versements, retraits, intérêts ; CHF proposé par défaut, compte joint possible)." },
  ],
  '1.11.118': [
    { type:'fix', text:"Réglages : pastille de couleur et nom du thème alignés à gauche." },
  ],
  '1.11.117': [
    { type:'fix', text:"Réglages : pastilles de thème plus grandes (2 par ligne), le nom ne dépasse plus." },
  ],
  '1.11.116': [
    { type:'fix', text:"Réglages : les pastilles de thème ont toutes la même taille." },
  ],
  '1.11.115': [
    { type:'fix', text:"Modification d'un compte : la fenêtre de choix du type s'ouvrait derrière la fenêtre de modification, impossible de sélectionner un type." },
    { type:'new', text:"Nouveau type de compte : « Compte courant » (solde, versements, retraits, intérêts ; compte joint possible)." },
  ],
  '1.11.114': [
    { type:'new', text:"Sauvegarde complète (Réglages) : tous les modules, dans le dossier de votre choix, restauration d'un fichier et rappel si la dernière sauvegarde a plus de 10 jours. Date de la dernière sauvegarde dans le menu ☰." },
    { type:'new', text:"Accueil : camembert des grandes classes d'actifs (dont « Fonds euros », distincte de la Bourse), lignes cliquables (Comptes, Immobilier, Crédits) et bloc « À surveiller » : alertes, ordres, échéances, sauvegarde, positions non synchronisées, jalons fiscaux." },
    { type:'new', text:"Crédits : plusieurs crédits par bien immobilier (assurance en €/mois), module « Crédits » pour les autres crédits, simulation de remboursement anticipé et comparaison « rembourser ou placer »." },
    { type:'new', text:"Quotes-parts : part d'un compte joint (compte-titres, assurance-vie) et part d'un bien (propriété et dette séparées) ; les totaux comptent votre part." },
    { type:'new', text:"Enveloppes fiscales dans le compte : 5 ans du PEA, 8 ans de l'assurance-vie, plafonds des PEA et livrets." },
    { type:'new', text:"Livrets et épargne logement simplifiés : solde, taux, intérêts estimés, versements, retraits et intérêts ; plafond respecté à la date du versement." },
    { type:'new', text:"Types de comptes en trois catégories colorées ; chaque compte est représenté par la pastille de son type. Un seul PEA, Livret A… par personne. Nom proposé si vide." },
    { type:'new', text:"Comptes dont le type n'est plus proposé (SCPI, métaux précieux, compte à terme, compte courant, type libre) : rien ne change tout seul ; un bandeau et « À surveiller » proposent de choisir un nouveau type ou de garder l'ancien." },
    { type:'new', text:"Analyse : projection du patrimoine (1 à 20 ans). Thèmes Sable, Émeraude & or et Graphite. Non synchro : positions au cours trop ancien et cours saisi à la main." },
    { type:'fix', text:"Modules titrés par leur nom avec la barre du bas partout ; écrans Compte, Ordres, positions et liste des comptes allégés ; plus de « -0,00 % » ; YTD « — » sans cours au 31/12 ; noms longs entiers ; messages longs sur plusieurs lignes ; Analyse affichée même si le patrimoine net est négatif." },
  ],
  '1.11.113': [
    { type:'new', text:"Ordres et alertes (menu ☰ ou barre du bas) : ordres limites en cours avec confirmation d'exécution (ajoute le mouvement au compte) et alertes de prix, séparés entre mode démo et réel, avec pastille de compteur." },
    { type:'new', text:"Immobilier : biens (résidence principale, secondaire, locatif), valeur estimée, crédit, tableau d'amortissement. Le patrimoine net de l'Accueil et de l'Analyse intègre l'immobilier ; la carte « Comptes financiers » ne montre plus le patrimoine net." },
    { type:'new', text:"Comptes : liquidités par devise, apports et retraits dans leur devise, régularisation des liquidités, performance YTD / historique pondérée des flux et comparaison à un indice. Date d'ouverture du compte." },
    { type:'new', text:"DCA : saisie de la répartition en % ou en montants, résolution des ISIN et projection du patrimoine à 1 à 20 ans." },
    { type:'new', text:"Règles par type de compte : devise imposée (PEA, Livret A, Pilier 3a…) et types d'actifs autorisés (PEA : actions européennes et ETF, pas de crypto…)." },
    { type:'fix', text:"Fiche titre : bouton « Ajouter un mouvement » et contrôle des ventes (aucune vente ne peut dépasser la quantité détenue à sa date, à l'ajout, la modification et la suppression)." },
  ],
  '1.11.105': [
    { type:'fix', text:"Barre du bas qui disparaissait ou ne répondait plus après une mise à jour : l'appli supporte maintenant un mélange ancien/nouveau fichiers servi par le cache (barre par défaut dans la page, éléments du menu recréés si absents, reconstruction de la barre au retour dans l'appli)." },
  ],
  '1.11.104': [
    { type:'fix', text:"Un écran ajouté en raccourci dans la barre du bas (DCA, Assistant, Réglages) garde maintenant la barre visible et utilisable quand on est dessus ; avant, elle disparaissait." },
  ],
  '1.11.103': [
    { type:'fix', text:"Détail d'un compte en devise étrangère : le solde s'affiche dans la devise du compte, avec la contre-valeur en devise de référence en dessous (et la ligne titres / liquidités dans la devise du compte)." },
  ],
  '1.11.101': [
    { type:'fix', text:"« Rechercher une mise à jour » ne recharge plus l'appli quand elle est déjà à jour : il affiche « Déjà à jour » et ne recharge que si une version plus récente existe." },
  ],
  '1.11.100': [
    { type:'new', text:"Réglages → À propos → « Rechercher une mise à jour » : compare avec la dernière version en ligne, vide le cache de l'appli et la recharge en une fois, sans avoir à la redémarrer plusieurs fois. Les données (comptes, réglages, DCA) sont conservées." },
  ],
  '1.11.99': [
    { type:'fix', text:"DCA : le dernier plan peut maintenant être supprimé (✕ dans l'historique des stratégies, avec confirmation). Les objectifs sont conservés." },
  ],
  '1.11.98': [
    { type:'fix', text:"Le DCA & objectifs est maintenant séparé entre mode démo et mode réel (comme les comptes) : la bascule dans Réglages charge le DCA du bon mode. Un DCA déjà saisi est conservé dans le mode actif. L'export JSON inclut le DCA du mode réel." },
  ],
  '1.11.97': [
    { type:'new', text:"DCA & objectifs (menu ☰ → Écrans) : plan d'investissement programmé (budget mensuel, jour d'échéance, répartition en % entre titres), cumul théorique, prochaine répartition avec nombre de parts estimé, projection sur 12 échéances et historique des changements de stratégie. Objectifs de capital (cible, date, rendement hypothétique) avec projection et versement mensuel nécessaire. Tout est théorique et stocké sur l'appareil." },
  ],
  '1.11.96': [
    { type:'new', text:"Menu ☰ en haut à droite : confidentialité, actualisation des cours, assistant IA, réglages et accès à tous les écrans. La barre du haut ne garde que ☰ (et la confidentialité sur l'accueil), le badge d'alertes de l'assistant est repris sur ☰." },
    { type:'new', text:"Barre du bas personnalisable : menu ☰ → « Personnaliser la barre du bas » pour choisir 3 à 5 raccourcis (écrans ou actions comme Actualiser / Masquer) et les réordonner." },
  ],
  '1.11.95': [
    { type:'fix', text:"Le bouton retour Android depuis un compte revient désormais toujours à la liste des comptes, même si la pile de navigation est incomplète." },
  ],
  '1.11.94': [
    { type:'fix',     text:"Tirer pour actualiser sur l'écran d'un compte titres appliquait une simulation de cours aléatoire (biaisée à la hausse) au lieu de récupérer les vrais cours — le solde augmentait à chaque tirage jusqu'à un rafraîchissement depuis l'accueil. Le geste récupère désormais les cours réels, comme le bouton ↻ de l'accueil." },
  ],
  '1.11.93': [
    { type:'fix',     text:"Modifier un titre : le ticker n'était pas modifiable (champ verrouillé) — impossible de corriger une erreur de saisie sans supprimer puis recréer la ligne. Il est désormais éditable, avec vérification qu'il n'existe pas déjà dans le compte." },
  ],
  '1.11.89': [
    { type:'fix',     text:"Graphiques de répartition (Analyse) : une part minuscule ou nulle (ex. compte sans titres) pouvait faire passer tout le donut d'une seule couleur au lieu d'afficher les vraies proportions." },
    { type:'improve', text:"Vue grille des comptes : cartes réalignées sur le style de la liste (même icône, même infos — nombre de valeurs et barre de répartition inclus), juste réparties sur 2 colonnes." },
  ],
  '1.11.88': [
    { type:'fix',     text:"Drapeaux de compte : Windows n'a pas de police couleur pour les émoji drapeau et affichait 2 lettres (« FR ») au lieu du drapeau. Ils s'affichent désormais comme une vraie image, partout où l'icône d'un compte apparaît." },
  ],
  '1.11.87': [
    { type:'new',     text:"Établissement bancaire (optionnel) sur un compte, renseignable à la création comme dans « Modifier » — affiché sous le nom du compte et sur l'écran du compte." },
    { type:'new',     text:"Vue en grille pour l'écran Comptes : bouton en haut pour basculer entre liste et grille à 2 colonnes. Le glisser-déposer pour réorganiser reste disponible en vue liste." },
    { type:'new',     text:"Icônes de compte : 12 nouveaux drapeaux de pays dans le sélecteur (Suisse, Royaume-Uni, Allemagne, Espagne, Italie, Portugal, Luxembourg, Belgique, Pays-Bas, Canada, Japon, Chine)." },
    { type:'new',     text:"Analyse : nouvelle répartition par type de compte (PEA, Assurance-Vie, PER…), en plus des répartitions par type d'actif, géographie et secteur." },
    { type:'new',     text:"Type de compte « Pilier 3a » (prévoyance retraite suisse) ajouté à la liste." },
    { type:'fix',     text:"Ajouter/Modifier un compte : le champ « Préciser le type » restait visible même pour un type de la liste (pas seulement pour « Autre… »)." },
  ],
  '1.10.86': [
    { type:'new',     text:"Choix de l'icône d'un compte dans une grille d'emojis (48 propositions) à la création comme dans « Modifier » — plus besoin d'aller chercher le clavier emoji. La saisie libre reste possible pour coller n'importe quel autre emoji." },
    { type:'new',     text:"Réorganisation des comptes : maintenez un compte appuyé, la carte se décolle et suit votre doigt ; relâchez à la bonne place et l'ordre est enregistré. Il s'applique aussi au tableau de bord." },
    { type:'new',     text:"Confidentialité : l'écran se masque quand l'application passe en arrière-plan, pour que les montants n'apparaissent pas dans l'aperçu du sélecteur d'applications. Réglages → Sécurité → « Masquer en arrière-plan ». Selon l'appareil, Android peut photographier la fenêtre avant le masquage : le journal de diagnostic (Réglages → Débogage) indique ce qui s'est réellement passé." },
    { type:'fix',     text:"Déplacer un compte ne déclenche plus le « tirer pour actualiser » : un geste qui démarre sur une carte n'arme plus le rafraîchissement." },
    { type:'new',     text:"Masquer après inactivité (Réglages → Sécurité) : au bout du délai choisi, l'écran se voile de lui-même pendant que l'application est encore ouverte — un toucher le retire. C'est le seul masquage qu'Android ne peut pas prendre de vitesse, l'aperçu du sélecteur d'applications montrant alors le voile et non les montants." },
    { type:'improve', text:"Le numéro de version reprend celui du cache de l'application (1.10.86 = cache v86) et Réglages → À propos indique le cache réellement utilisé : on voit d'un coup d'œil si une ancienne version est encore servie." },
  ],
  '1.9.0': [
    { type:'new',     text:"Code oublié : Réglages → Sécurité propose « Réinitialiser le code ». Après vérification de votre empreinte ou de votre visage, un nouveau code est tiré au hasard et affiché une seule fois — notez-le. Disponible uniquement application déverrouillée et biométrie activée." },
    { type:'fix',     text:'Apports et retraits pris en compte dans le solde : un compte vaut désormais ses titres PLUS ses liquidités non investies (apports − retraits − achats + ventes + dividendes). Le détail « titres / liquidités » s\'affiche sur l\'écran du compte.' },
    { type:'new',     text:"Relevé des mouvements sur l'écran d'un compte : achats, ventes, dividendes et apports/retraits réunis par ordre chronologique, sous le portefeuille. On ne voyait jusqu'ici que les positions." },
    { type:'new',     text:'Liste des apports/retraits enregistrés, avec suppression, directement dans la fenêtre « Apports / Retraits ».' },
    { type:'new',     text:'Type de compte : choix dans une liste (PEA, CTO, assurance-vie, PER, livrets, SCPI, crypto…) ou saisie libre, et surtout modifiable après coup via « Modifier ».' },
    { type:'improve', text:'« Modifier le compte » permet aussi de changer l\'icône. Le type du compte est rappelé sous son nom.' },
    { type:'improve', text:'La performance d\'un compte est calculée sur les titres seuls : les liquidités ne la diluent plus.' },
  ],
  '1.8.0': [
    { type:'new',     text:'Verrouillage de l\'application : un code à 6 chiffres peut désormais être exigé à l\'ouverture. Activation dans Réglages → Sécurité.' },
    { type:'new',     text:'Déverrouillage par empreinte ou reconnaissance faciale (biométrie du téléphone), avec le code en secours.' },
    { type:'new',     text:'Re-verrouillage automatique au retour depuis l\'arrière-plan : immédiat, après 1 min ou après 5 min, au choix.' },
    { type:'improve', text:'Sécurité : le code n\'est jamais enregistré tel quel, et les essais répétés sont temporairement bloqués après 5 erreurs.' },
  ],
  '1.7.1': [
    { type:'fix',     text:'Apports/retraits : un cashflow ajouté n\'était pas sauvegardé et disparaissait au rechargement.' },
    { type:'fix',     text:'Import CSV en mode démo : l\'import basculait silencieusement en mode réel et pouvait écraser vos vraies données. L\'import reste désormais dans le mode courant.' },
    { type:'fix',     text:'Ajouter un ordre : le patrimoine total restait faux jusqu\'à la prochaine actualisation (valeur convertie non recalculée).' },
    { type:'fix',     text:'Écran Analyse : le total et les répartitions mélangeaient les devises (USD comptés comme EUR) ; poids des lignes corrigé de la même façon.' },
    { type:'fix',     text:'Cours toujours frais : le service worker servait les prix du refresh précédent (cache supprimé pour les appels externes).' },
    { type:'fix',     text:'Devises : taux JPY hors-ligne corrigé (était inversé) ; les devises inhabituelles (CAD, AUD…) sont désormais récupérées automatiquement au lieu d\'être comptées à parité avec l\'euro.' },
    { type:'fix',     text:'Historique : les clôtures étaient enregistrées à la veille (décalage de fuseau horaire) — graphiques, marqueurs d\'achats/ventes et backfill du patrimoine réalignés.' },
    { type:'fix',     text:'Mode confidentialité : les montants restaient visibles sur la carte Évolution, l\'écran Analyse, les mouvements d\'un titre et la recherche.' },
    { type:'fix',     text:'Bascule démo → réel : la watchlist et les objectifs du mode démo ne fuient plus dans le mode réel.' },
    { type:'fix',     text:'Cryptos en liste de suivi (sans position) : leurs cours sont désormais actualisés.' },
    { type:'improve', text:'Écran titre : la tuile "Effet change" (valeur non calculable, toujours trompeuse) est remplacée par le P&L latent converti dans la devise de l\'appli.' },
    { type:'improve', text:'Robustesse : pull-to-refresh ne se déclenche plus en double, spinners ne restent plus bloqués après une erreur, protections contre les % infinis/NaN, noms et recherches avec caractères spéciaux affichés sans casser la page.' },
  ],
  '1.7.0': [
    { type:'new',     text:'Évolution du patrimoine : la courbe du dashboard est désormais réelle — reconstituée à partir de vos cours historiques et de vos transactions, puis enregistrée chaque jour. Indicateur "● réel / ○ estimé" comme sur les graphiques de titres.' },
    { type:'improve', text:'Assistant IA : une pastille rouge sur l\'icône ✨ indique le nombre de points importants détectés, recalculée après chaque actualisation des cours.' },
  ],
  '1.6.0': [
    { type:'new',     text:'Titres hors base reconnus automatiquement (ex: HOOD, AMD…) : saisissez un ticker absent de la liste et l\'appli récupère en ligne son nom, sa devise et son prix. Les cours et l\'historique de ces titres se mettent désormais à jour comme les autres.' },
  ],
  '1.5.0': [
    { type:'new',     text:'Assistant IA : nouveau menu (icône ✨ en haut) qui analyse automatiquement vos comptes et titres et propose des recommandations — concentration, diversification, exposition devise, performances, allocation vs objectifs, liquidités, watchlist. Analyse 100 % locale, aucune donnée envoyée. Activable/masquable dans Réglages.' },
  ],
  '1.4.1': [
    { type:'new',     text:'Bouton plein écran en bas à droite de chaque graphique (évolution du patrimoine, titre détenu, titre suivi) : affichage agrandi avec passage en paysage sur Android' },
  ],
  '1.4.0': [
    { type:'new',     text:'Reprise d\'historique réel : bouton sur l\'écran d\'un titre détenu ET d\'un titre suivi pour récupérer les vrais cours passés (Yahoo Finance / CoinGecko) au lieu de la courbe estimée' },
    { type:'improve', text:'Titres suivis : les performances (YTD, 1M, 3M, 6M, 52 sem.) deviennent réelles une fois l\'historique repris' },
    { type:'improve', text:'Graphiques titre & suivi : indicateur "● réel / ○ estimé" selon la source des données' },
  ],
  '1.3.0': [
    { type:'fix',     text:'Renommage de compte : le bouton Enregistrer ne fonctionnait pas (id transmis après nullification)' },
    { type:'fix',     text:'Crypto : prix affichés dans la bonne devise (USD) et non en EUR' },
    { type:'fix',     text:'Graphique crypto : dates correctes, plus de projections dans le futur' },
    { type:'fix',     text:'Performance portefeuille : NaN corrigé pour les comptes sans historique de P&L' },
    { type:'fix',     text:'Mode démo : modifications et créations sauvegardées correctement' },
    { type:'new',     text:'Devise du compte : choisir à la création et modifier via "Modifier le compte"' },
    { type:'new',     text:'Modifier un titre existant : nom, type, devise, pays, secteur et cours actuel' },
    { type:'new',     text:'Sélecteur de période sur le graphique titre : 1M / 3M / 6M / 1A / MAX' },
    { type:'new',     text:'Saisie d\'un code ISIN pour rechercher et ajouter un titre' },
    { type:'new',     text:'20+ nouveaux tickers : BABA, TSM, SHOP, PLTR, ARM, COIN, UBER, SPOT, DOGE, ADA, AVAX…' },
    { type:'new',     text:'Mode démo ↔ réel : deux fichiers de sauvegarde indépendants, bascule sans perte de données' },
    { type:'new',     text:'Bouton "Réinitialiser les données démo" dans les Réglages' },
    { type:'improve', text:'Synthèse des comptes : performance all-time (P&L / investi) au lieu du daily' },
    { type:'improve', text:'Synthèse des comptes : montant affiché dans la devise du compte' },
    { type:'improve', text:'Tooltips des graphiques masqués en mode confidentialité' },
    { type:'improve', text:'Autocomplete ticker disponible également dans la watchlist' },
  ],
  '1.2.0': [
    { type:'fix',     text:'Devise correcte pour les titres en USD affichés dans un compte EUR' },
    { type:'fix',     text:'P&L total juste pour les comptes avec plusieurs devises' },
    { type:'fix',     text:'Bouton Retour Android ne ferme plus accidentellement l\'appli' },
    { type:'new',     text:'Taux de change en direct via Yahoo Finance' },
    { type:'new',     text:'Cours de change consultables depuis les Réglages' },
    { type:'new',     text:'Compatibilité PC : survol, touche Échap, fenêtre centrée' },
    { type:'improve', text:'Taux de change mémorisés entre les sessions' },
    { type:'improve', text:'Modal des cours adapté à la devise principale de l\'appli' },
  ]
};
