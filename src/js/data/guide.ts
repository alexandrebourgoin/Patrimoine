// Contenu du guide de l'application (écran « Guide », js/screens/guide.ts). Texte simple, pour quelqu'un qui n'y connaît rien.
// Une rubrique = un titre, une phrase qui résume, puis des sections : texte, étapes numérotées (steps) ou « bon à savoir » (tips).
// Les balises <b> sont permises dans les textes (contenu écrit ici, jamais saisi par l'utilisateur).
// screens : écrans dont le bouton « ? » ouvre cette rubrique. related : rubriques proposées en bas de l'article.

// needs : nom d'une fonction de la fonctionnalité décrite ; la rubrique (ou la section) n'apparaît que si elle existe dans
// l'appli. Ainsi le guide peut décrire une fonctionnalité livrée à part (autre branche) sans jamais montrer un écran absent.
interface GuideSection { title?: string; text?: string; steps?: string[]; tips?: string[]; needs?: string }
interface GuideArticle { id: string; title: string; sub: string; summary: string; screens: string[]; open?: string; sections: GuideSection[]; related: string[]; needs?: string }

const GUIDE_ARTICLES: readonly GuideArticle[] = [
  { id: 'start', title: 'Premiers pas', sub: "Démarrer, lire l'accueil", screens: ['dashboard'], open: 'dashboard',
    summary: "L'appli rassemble tout ce que vous possédez et tout ce que vous devez, pour voir en un coup d'œil votre <b>patrimoine net</b>.",
    sections: [
      { text: "Au premier lancement, l'appli montre des <b>données de démonstration</b> pour la découvrir. Quand vous ajoutez votre premier compte, elle vous propose de repartir de zéro avec vos vraies données." },
      { title: "Ce que montre l'accueil", text: "En haut, votre patrimoine net : tout ce que vous possédez (comptes, placements, biens) moins ce que vous devez (crédits). Dessous, son évolution, puis « À surveiller » : ce qui demande votre attention (une échéance, un cours qui n'est plus à jour…)." },
      { title: 'Se repérer', steps: ["La <b>barre du bas</b> mène aux écrans principaux. Vous pouvez la personnaliser depuis le menu ☰.", "Le <b>menu ☰</b> (en haut à droite) donne accès à tous les écrans, aux réglages et à la sauvegarde.", "Le <b>?</b> en haut de chaque écran ouvre ce guide à la bonne page."] },
      { tips: ["L'œil du menu (« Masquer ») cache tous les montants : pratique dans les transports.", "Vos données restent sur votre téléphone. Pensez à faire une sauvegarde de temps en temps (voir « Sauvegarde et confidentialité »)."] },
    ], related: ['accounts', 'backup', 'glossary'] },

  { id: 'accounts', title: 'Comptes', sub: 'Créer et organiser vos comptes', screens: ['comptes', 'account'], open: 'comptes',
    summary: "Un compte, c'est un endroit où est votre argent : compte courant, livret, PEA, assurance-vie, compte-titres, plateforme crypto…",
    sections: [
      { title: 'Ajouter un compte', steps: ["Allez dans <b>Comptes</b> et touchez <b>+</b>.", "Donnez-lui un nom (« Livret A », « PEA Boursorama »…), choisissez son type et sa devise.", "Pour un compte d'épargne ou un compte courant, indiquez son solde. Pour un compte de placements, ajoutez ensuite vos positions (voir « Positions et mouvements »)."] },
      { title: 'Compte à plusieurs', text: "Pour un compte joint, indiquez <b>votre part</b> (par exemple 50 %) : seule votre part compte dans votre patrimoine." },
      { title: 'Compte observateur', text: "Un compte <b>observateur</b> est suivi mais ne compte pas dans votre patrimoine (le compte d'un enfant, un ancien compte…). Menu ⋯ du compte › « Passer en observateur »." },
      { tips: ["Vous pouvez regrouper et réordonner les comptes : appui long sur un compte pour le déplacer.", "Un compte peut aussi se mettre à jour tout seul : voir « Comptes automatiques »."] },
    ], related: ['positions', 'auto', 'glossary'] },

  { id: 'positions', title: 'Positions et mouvements', sub: 'Achats, ventes, apports, dividendes', screens: ['stock', 'watchstock'],
    summary: "Une <b>position</b>, c'est un titre que vous détenez (une action, un ETF, une crypto…). Un <b>mouvement</b>, c'est ce qui le fait bouger : achat, vente, dividende.",
    sections: [
      { title: 'Ajouter une position', steps: ['Ouvrez le compte, puis touchez <b>+</b> à côté des positions.', "Cherchez le titre par son nom ou son code (ISIN, ticker).", "Indiquez la quantité, le prix d'achat et la date : l'appli calcule votre prix de revient et votre plus-value."] },
      { title: 'Les mouvements du compte', text: "Dans la fiche d'une position : « + Ajouter un mouvement » pour un achat, une vente ou un dividende. Pour l'argent qui entre ou sort du compte : « Apport / Retrait ». Un <b>apport</b>, c'est de l'argent que vous versez de votre poche ; il sert à calculer votre vraie performance." },
      { title: 'Les cours', text: "Les cours se mettent à jour tout seuls (bouton Actualiser du menu). Si un titre n'est pas trouvé, il apparaît dans « Non synchro » : vous pouvez choisir le bon titre ou saisir un prix à la main." },
      { tips: ["« Régulariser les liquidités » corrige le solde d'un compte sans le compter comme un apport ni un retrait.", "Vous pouvez importer tous vos mouvements d'un coup depuis un fichier : voir « Importer et exporter »."] },
    ], related: ['stale', 'import', 'glossary'] },

  { id: 'dca', title: 'Investissement programmé (DCA)', sub: 'Investir un peu, régulièrement', screens: ['dca'], open: 'dca',
    summary: "Investir <b>la même somme à date fixe</b>, par exemple 200 € le 5 de chaque mois, quel que soit le cours. On dit aussi DCA.",
    sections: [
      { text: "Vous achetez plus de parts quand c'est bas, moins quand c'est haut : votre prix moyen se lisse et vous n'avez pas à chercher « le bon moment »." },
      { title: 'Programmer un investissement', steps: ["Menu ☰ › <b>Investissement programmé</b> (ou DCA) › <b>+ Nouveau</b>.", 'Choisissez le ou les titres, le compte de chacun et le montant.', 'Choisissez la fréquence (chaque mois, chaque semaine…) et le jour.', "Le jour venu, l'appli vous le rappelle : vous validez avec « C'est fait » et l'achat est ajouté au compte."] },
      { title: "La case « apport »", text: "En validant, cochez « apport » si l'argent vient de votre poche (un virement depuis votre compte courant) : il compte alors comme argent versé, pas comme gain." },
      { tips: ["L'appli ne passe pas l'ordre chez votre banque : elle vous le rappelle et l'enregistre. L'ordre se passe chez votre courtier, ou s'y programme une fois pour toutes.", "La projection de la Synthèse montre où peuvent vous mener vos investissements programmés, et si vos objectifs de patrimoine sont atteignables."] },
    ], related: ['synthesis', 'positions', 'glossary'] },

  { id: 'immo', title: 'Immobilier et crédits', sub: 'Biens, crédits, capital restant', screens: ['immo', 'immodetail', 'creditdetail'], open: 'immo',
    summary: "Un bien compte pour sa valeur <b>moins ce qu'il reste à rembourser</b> sur ses crédits : c'est la part qui est vraiment à vous.",
    sections: [
      { title: 'Ajouter un bien et son crédit', steps: ['Menu ☰ › <b>Immo & crédits</b> › <b>Nouveau bien</b>.', "Indiquez le prix, la date d'achat, les frais, et votre part si vous êtes plusieurs.", 'Ajoutez son ou ses crédits : montant emprunté, taux, durée, date de la première échéance.'] },
      { title: 'Les types de crédit', text: "<b>Amortissable</b> : la mensualité rembourse un peu de capital chaque mois (le cas le plus courant). <b>In fine</b> : on ne paie que les intérêts, le capital se rembourse d'un coup à la fin. <b>À paliers</b> : la mensualité change en cours de prêt (souvent pour lisser plusieurs crédits)." },
      { title: 'Ce que vous lisez sur la fiche', text: "La mensualité, le <b>capital restant dû</b> (ce qu'il reste à rembourser), la part du bien déjà remboursée et le tableau d'amortissement mois par mois." },
      { tips: ["Les autres crédits (auto, consommation…) s'ajoutent au même endroit : ils sont déduits de votre patrimoine.", "Le simulateur de remboursement anticipé montre ce que vous économisez en remboursant plus tôt."] },
    ], related: ['synthesis', 'glossary'] },

  { id: 'synthesis', title: 'Synthèse', sub: "Où est votre argent, quels risques", screens: ['analysis'], open: 'analysis',
    summary: "La Synthèse répond à deux questions : <b>où est mon argent</b>, et <b>est-il bien réparti</b> ?",
    sections: [
      { title: 'Ce que vous y trouvez', steps: ['<b>Patrimoine</b> : ce que vous avez, ce que vous devez, et la part de chacun.', "<b>Où est votre argent</b> : des blocs d'autant plus grands que la somme est grande, par type de placement ou par compte.", "<b>Exposition</b> : la répartition par pays, par secteur et par devise.", "<b>Allocation cible</b> : la répartition que vous visez, et l'écart avec la vôtre.", '<b>Projection</b> : où peut mener votre patrimoine dans 1 à 20 ans.'] },
      { title: 'Allocation cible', text: "Indiquez la part que vous voulez dans chaque type d'actif (par exemple 10 % de liquidités, 60 % d'ETF…). La Synthèse montre alors, pour chacun, s'il faut <b>renforcer</b> (en bleu) ou <b>alléger</b> (en orange), et de combien." },
      { title: 'Personnaliser la Synthèse', needs: 'synLayoutOrder', steps: ["En bas de la Synthèse, touchez <b>Personnaliser la Synthèse</b>.", "↑ et ↓ changent l'ordre des sections, ✕ en masque une, + la réaffiche.", "« Ordre par défaut » remet tout comme au départ."] },
      { title: 'Ma part ou le foyer', needs: 'householdActive', text: "Avec un compte joint, un bien ou un crédit à plusieurs, les boutons <b>Ma part</b> / <b>Foyer (100 %)</b> de la carte Patrimoine comptent ces éléments pour votre part ou en entier. L'accueil garde votre part et rappellez le total du foyer." },
      { title: 'Dividendes reçus', needs: 'synDividendsHTML', text: "La carte additionne les dividendes saisis ou importés (mouvement « Dividende ») : 12 derniers mois, année en cours, mois par mois et lignes qui versent le plus." },
      { tips: ["Pas d'idée de la bonne répartition ? Le profil investisseur peut vous en proposer une (voir « Profil investisseur »).", "Pour vous rapprocher de votre cible, orientez vos prochains versements plutôt que de vendre."] },
    ], related: ['profile', 'fire', 'dca', 'glossary'] },

  { id: 'fire', title: 'Indépendance financière', sub: 'Quand vos placements paieront vos dépenses', screens: [], open: 'analysis', needs: 'synFireHTML',
    summary: "Le jour où vos placements peuvent payer vos dépenses : il faut environ <b>25 fois vos dépenses annuelles</b> si vous retirez 4 % par an.",
    sections: [
      { title: 'Le calcul', steps: ["Synthèse › <b>Indépendance financière</b>, sous la projection : indiquez vos dépenses du mois et un taux de retrait (3 à 4 %).", "Capital visé = dépenses de l'année ÷ taux de retrait.", "Le pourcentage compare votre patrimoine financier d'aujourd'hui à ce capital visé.", "La date d'arrivée vient de <b>Projection et objectifs</b> : même investissement programmé, mêmes rendements. Pour l'avancer, investissez davantage chaque mois."] },
      { tips: ["Un taux de retrait plus bas (3 %) est plus prudent : il demande un capital plus grand.", "Impôts et inflation ne sont pas comptés (le « i » de la section l'explique) : pour raisonner en euros d'aujourd'hui, indiquez des rendements nets d'inflation dans la projection."] },
    ], related: ['synthesis', 'dca', 'glossary'] },

  { id: 'lpp', title: 'Frontaliers : 2e pilier', sub: 'LPP, libre passage, certificat', screens: [], open: 'comptes', needs: 'lppCardHTML',
    summary: "Le <b>2e pilier</b> (LPP) est la caisse de pension de votre employeur suisse. Le <b>libre passage</b> garde cet argent entre deux emplois.",
    sections: [
      { title: 'Le suivre dans l\'appli', steps: ["Comptes › <b>+</b> › type <b>2e pilier (LPP)</b> ou <b>Libre passage</b> (le franc suisse est imposé).", "Saisissez le solde comme pour un livret, puis remplissez la carte <b>Certificat de prévoyance</b> avec votre dernier certificat annuel.", "L'appli signale un écart entre le certificat et le solde, et un certificat de plus de 15 mois."] },
      { tips: ["L'avoir est classé à part (« Prévoyance ») : ni en Bourse, ni en liquidités.", "Après un rachat, aucun retrait en capital n'est possible pendant 3 ans.", "La déduction d'un rachat dépend de votre statut fiscal (quasi-résident à Genève, par exemple)."] },
    ], related: ['pillar3a', 'abroad', 'glossary'] },

  { id: 'pillar3a', title: 'Frontaliers : pilier 3a', sub: 'Plafond, lacunes, rachats', screens: [], open: 'comptes', needs: 'pillar3aCardHTML',
    summary: "Le <b>pilier 3a</b> est une épargne retraite suisse déductible, plafonnée chaque année (7 258 CHF en 2025 et 2026, 7 373 CHF en 2027 pour un salarié).",
    sections: [
      { title: 'La carte « Versements 3a »', text: "Sur un compte Pilier 3a, la carte additionne vos versements de l'année sur tous vos comptes 3a et indiquez ce qu'il reste à verser pour atteindre le plafond." },
      { title: 'Rattraper une année manquée', steps: ["Une <b>lacune</b> naît quand vous n'avez pas versé le plafond d'une année, depuis 2025.", "Elle se rattrape pendant 10 ans, une année où vous avez déjà versé le plafond.", "Le rachat d'une année est plafonné à la petite cotisation de l'année du rachat, et une lacune ne se rachète qu'une fois : un rachat partiel perd le reste."] },
      { tips: ["Il faut un revenu soumis à l'AVS l'année de la lacune et celle du rachat.", "Le plafond est par personne : vos deux comptes 3a comptent ensemble."] },
    ], related: ['lpp', 'abroad', 'glossary'] },

  { id: 'abroad', title: 'Comptes à l\'étranger (3916)', sub: 'La liste à déclarer chaque année', screens: ['abroad'], needs: 'openAbroad',
    summary: "Un compte ouvert hors de France se déclare chaque année avec le formulaire <b>3916</b>, même s'il est vide.",
    sections: [
      { steps: ["Réglages › Déclarations › <b>Comptes à l'étranger (3916)</b>.", "L'appli propose les comptes à déclarer (3a, comptes en francs suisses…) et ceux à vérifier (2e pilier, plateformes crypto).", "Corrigez la nature ou le pays si besoin, puis « Copier la liste » pour la déclaration en ligne."] },
      { tips: ["L'oubli coûte 1 500 € par compte.", "Les comptes clos dans l'année et les procurations se déclarent aussi."] },
    ], related: ['lpp', 'pillar3a'] },

  { id: 'proches', title: 'Dossier pour vos proches', sub: 'Tout retrouver en cas de besoin', screens: ['proches'], needs: 'openFamilyFile',
    summary: "Un document à imprimer et ranger avec vos papiers : vos comptes, contrats, biens, crédits et les contacts utiles.",
    sections: [
      { steps: ["Réglages › <b>Dossier pour mes proches</b>.", "Ajoutez les bénéficiaires de vos assurances-vie, les contacts (notaire, banquier…) et un message.", "« Imprimer ou enregistrer en PDF », ou « Copier le texte »."] },
      { tips: ["Rien n'est envoyé : le dossier reste sur ce téléphone.", "Les montants sont facultatifs."] },
    ], related: ['backup'] },

  { id: 'profile', title: 'Profil investisseur', sub: 'Quelle part de risque vous convient', screens: ['profile', 'basics'],
    summary: "Quelques questions sur votre âge, votre horizon et votre réaction aux baisses donnent votre <b>profil</b> et une allocation cible conseillée.",
    sections: [
      { text: "Quatre profils, du plus prudent au plus offensif : ils diffèrent par la part d'<b>actifs risqués</b> (actions, ETF, crypto). Plus vous approchez de la retraite, plus cette part est limitée, même si les baisses ne vous font pas peur." },
      { title: 'Les règles de base', steps: ["Une <b>épargne de précaution</b> d'abord : 3 à 6 mois de dépenses, disponibles tout de suite.", "N'investir en Bourse que l'argent dont vous n'avez pas besoin avant 5 ans.", "<b>Diversifier</b> : aucune ligne au-delà de 10 à 15 % de vos placements.", "Limiter le spéculatif (crypto…) à 5 à 10 % du patrimoine."] },
      { tips: ["L'allocation proposée est une indication générale, pas un conseil personnalisé : vous pouvez toujours la modifier.", "La pyramide du patrimoine se construit du bas (sécurité) vers le haut (spéculation)."] },
    ], related: ['synthesis', 'glossary'] },

  { id: 'orders', title: 'Ordres et alertes', sub: "Être prévenu d'un cours", screens: ['orders'], open: 'orders',
    summary: "Une <b>alerte de prix</b> vous prévient quand un titre passe un seuil ; un <b>ordre</b> garde la trace d'un ordre passé chez votre courtier.",
    sections: [
      { title: 'Créer une alerte', steps: ['Menu ☰ › <b>Ordres</b> › <b>Nouvelle alerte de prix</b>.', "Choisissez le titre (même si vous ne l'avez pas encore), le sens (au-dessus / en dessous) et le prix.", "L'alerte se déclenche quand les cours sont actualisés, appli ouverte."] },
      { title: 'Suivre un ordre', text: "Après avoir passé un ordre limite chez votre courtier, ajoutez-le ici. Quand il est exécuté, « Exécuté ✓ » ajoute le mouvement au compte." },
      { tips: ['La pastille rouge du menu compte les ordres en cours, les alertes déclenchées et les investissements programmés à valider.'] },
    ], related: ['positions', 'dca'] },

  { id: 'stale', title: 'Titres non synchronisés', sub: 'Quand un cours ne se met pas à jour', screens: ['stale'], open: 'stale',
    summary: "Un titre est « non synchro » quand l'appli ne trouve pas son cours : sa valeur n'est alors plus à jour.",
    sections: [
      { steps: ['Menu ☰ › <b>Non synchro</b> : la liste des titres concernés.', "Touchez un titre et choisissez le bon dans la liste proposée : le cours revient tout de suite.", "S'il n'existe nulle part (fonds non coté…), saisissez un prix à la main et mettez-le à jour de temps en temps."] },
    ], related: ['positions'] },

  { id: 'auto', title: 'Comptes automatiques', sub: 'Relier une plateforme ou une adresse', screens: [],
    summary: "Un compte peut se mettre à jour <b>tout seul</b>, en lecture seule, depuis une plateforme (eToro…) ou une adresse crypto publique.",
    sections: [
      { title: 'Relier un compte', steps: ["Pendant la création du compte, touchez le lien discret sous « Créer le compte ».", 'Choisissez la plateforme ou « Adresse publique ».', "Collez la clé de lecture de la plateforme (les étapes pour la trouver sont indiquées) ou votre adresse publique."] },
      { tips: ["Lecture seule : l'appli ne peut ni acheter, ni vendre, ni retirer.", "Ne donnez jamais votre phrase de récupération ni votre clé privée de portefeuille : seulement l'adresse publique.", "Les clés restent sur votre téléphone et ne sont jamais incluses dans les sauvegardes."] },
    ], related: ['accounts', 'backup'] },

  { id: 'import', title: 'Importer et exporter', sub: 'Fichiers CSV de votre banque', screens: [],
    summary: "Un fichier CSV permet d'ajouter d'un coup tous vos mouvements, ou de récupérer vos données dans un tableur.",
    sections: [
      { steps: ['Réglages › <b>Importer CSV</b>.', 'Choisissez le fichier exporté par votre banque ou votre courtier, puis le compte de destination.', "Vérifiez le récapitulatif : les opérations déjà présentes sont repérées et ignorées."] },
      { tips: ["L'import ne bloque jamais : ce qui semble incohérent est signalé « À surveiller », à corriger ensuite.", 'Réglages › <b>Exporter CSV</b> donne tous vos comptes, biens et crédits dans un seul fichier.'] },
    ], related: ['positions', 'backup'] },

  { id: 'backup', title: 'Sauvegarde et confidentialité', sub: 'Ne rien perdre, protéger vos données', screens: ['settings'], open: 'settings',
    summary: "Vos données restent <b>sur ce téléphone</b> : personne d'autre ne les voit, mais une sauvegarde évite de tout perdre.",
    sections: [
      { title: 'Sauvegarder', steps: ['Menu ☰ › <b>Sauvegarder mes données</b>.', "Choisissez où l'enregistrer (fichier, cloud…). L'appli vous rappelle quand la dernière sauvegarde date un peu.", 'Pour revenir en arrière ou changer de téléphone : Réglages › <b>Restaurer une sauvegarde</b>.'] },
      { title: 'Protéger', text: "Réglages › <b>Verrouillage par code</b> (et biométrie si votre téléphone le permet). L'œil du menu cache tous les montants d'un geste." },
    ], related: ['start', 'import'] },

  { id: 'search', title: 'Recherche et titres suivis', sub: "Trouver un titre, suivre un cours", screens: ['recherche'], open: 'recherche',
    summary: "La Recherche trouve un compte, une position ou un mouvement, et permet de <b>suivre un titre</b> sans le posséder.",
    sections: [
      { steps: ['Tapez un nom, un code ou un montant : les comptes, positions et mouvements correspondants s\'affichent.', "« Ajouter un titre suivi » : son cours est actualisé comme les autres, et vous pouvez y poser une alerte."] },
    ], related: ['orders', 'positions'] },
];

// Lexique : mots du patrimoine expliqués simplement (affichés dans l'ordre alphabétique)
const GUIDE_GLOSSARY: readonly [string, string][] = (<[string, string][]>[
  ['2e pilier (LPP)', "La caisse de pension de l'employeur en Suisse : une épargne retraite obligatoire, versée par l'employeur et le salarié."],
  ['Pilier 3a', "Une épargne retraite suisse facultative, déductible des impôts dans la limite d'un plafond annuel."],
  ['Libre passage', "Le compte qui garde l'avoir du 2e pilier entre deux emplois, ou après un départ de Suisse."],
  ['Taux de retrait', "La part du capital retirée chaque année pour vivre. À 4 %, il faut 25 fois ses dépenses annuelles."],
  ['Action', "Une part d'une entreprise. Son prix monte et descend avec la Bourse ; elle peut verser des dividendes."],
  ['Actif risqué', "Un placement dont la valeur peut baisser fortement : actions, ETF, crypto. En échange, il peut rapporter plus sur le long terme."],
  ['Allocation cible', "La répartition que vous visez entre les types de placements (liquidités, fonds euros, ETF…). La Synthèse compare la vôtre à cette cible."],
  ['Apport', "De l'argent que vous versez de votre poche sur un compte. Il ne compte pas comme un gain."],
  ['Assurance-vie', "Une enveloppe d'épargne qui peut contenir un fonds euros (garanti) et des unités de compte (risquées). Fiscalité allégée après 8 ans."],
  ['Capital restant dû', "Ce qu'il vous reste à rembourser sur un crédit, hors intérêts futurs."],
  ['Compte-titres (CTO)', "Un compte pour acheter des actions, ETF, obligations du monde entier, sans plafond ni avantage fiscal."],
  ['Crypto', "Une monnaie numérique (Bitcoin, Ethereum…). Très volatile : à garder pour une petite part du patrimoine."],
  ['Diversification', "Répartir son argent sur beaucoup de placements différents pour qu'une mauvaise nouvelle n'emporte pas tout."],
  ['Dividende', "La part des bénéfices qu'une entreprise reverse à ses actionnaires."],
  ['Épargne de précaution', "L'argent mis de côté pour les imprévus : 3 à 6 mois de dépenses, disponibles tout de suite (livret)."],
  ['ETF', "Un fonds qui suit un indice (par exemple les 1 500 plus grandes entreprises mondiales). Diversifié et peu coûteux d'un seul achat."],
  ['Fonds euros', "Le support garanti de l'assurance-vie : le capital ne baisse pas, le rendement est modeste."],
  ['In fine', "Un crédit dont on ne paie que les intérêts chaque mois ; le capital se rembourse en une fois à la fin."],
  ['Investissement programmé (DCA)', "Investir la même somme à date fixe, quel que soit le cours, pour lisser son prix d'achat."],
  ['Livret réglementé', "Livret A, LDDS, LEP… Taux fixé par l'État, argent disponible à tout moment, sans impôt."],
  ['Obligation', "Un prêt à un État ou une entreprise, qui verse des intérêts. Moins risqué que les actions."],
  ['PEA', "Plan d'épargne en actions : pour des actions européennes, avec un avantage fiscal après 5 ans. Versements plafonnés à 150 000 €."],
  ['Patrimoine net', "Tout ce que vous possédez moins tout ce que vous devez."],
  ['Plus-value', "Le gain sur un placement. Latente : tant que vous ne vendez pas. Réalisée : une fois vendu."],
  ['PRU', "Prix de revient unitaire : le prix moyen auquel vous avez acheté un titre, frais compris."],
  ['SCPI', "Des parts d'immobilier (bureaux, commerces…) gérées par une société, qui versent des loyers."],
  ['Taux d\'endettement', "La part de vos revenus, ou de votre patrimoine, consacrée aux dettes."],
  ['Volatilité', "L'ampleur des hausses et des baisses d'un placement. Plus elle est forte, plus le placement est risqué."],
]).sort((a, b) => a[0].localeCompare(b[0], 'fr'));

// Fonctionnalité présente dans l'appli (fonction globale du même nom)
function _guideHas(fn?: string) { return !fn || typeof (globalThis as unknown as Record<string, unknown>)[fn] === 'function'; }
// Rubriques affichables : celles dont la fonctionnalité existe, avec leurs sections disponibles et leurs liens valides
function guideArticles(): GuideArticle[] {
  const ok = GUIDE_ARTICLES.filter(a => _guideHas(a.needs)), ids = new Set(ok.map(a => a.id));
  return ok.map(a => ({ ...a, sections: a.sections.filter(x => _guideHas(x.needs)), related: a.related.filter(r => r === 'glossary' || ids.has(r)) }));
}
// Rubrique du guide pour un écran (bouton « ? ») ; null → accueil du guide
function guideArticleFor(screen: string) {
  return guideArticles().find(a => a.screens.includes(screen)) || null;
}
// Texte sans balises, en minuscules et sans accents : recherche tolérante (« pru » trouve « PRU », « epargne » trouve « épargne »)
function guideNorm(s: string) {
  return String(s || '').replace(/<[^>]+>/g, ' ').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
// Recherche dans les rubriques (titre, résumé, sections) et le lexique → { articles, terms } ; tous les mots doivent figurer,
// chacun au DÉBUT d'un mot du texte (« pru » trouve « PRU », pas « emprunté » ; « credit » trouve « crédits »)
function guideSearch(q: string) {
  const words = guideNorm(q).split(/[^a-z0-9]+/).filter(Boolean);
  if (!words.length) return { articles: [] as GuideArticle[], terms: [] as (readonly [string, string])[] };
  const res = words.map(w => new RegExp('(^|[^a-z0-9])' + w));
  const hit = (txt: string) => { const t = guideNorm(txt); return res.every(r => r.test(t)); };
  const articleText = (a: GuideArticle) => [a.title, a.sub, a.summary, ...a.sections.flatMap(s => [s.title || '', s.text || '', ...(s.steps || []), ...(s.tips || [])])].join(' ');
  return { articles: guideArticles().filter(a => hit(articleText(a))), terms: GUIDE_GLOSSARY.filter(([t, d]) => hit(t + ' ' + d)) };
}
