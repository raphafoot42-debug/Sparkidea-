// Textes de la page d'accueil (app/page.tsx) en français et en anglais.
// Le français est la langue par défaut : ses textes sont repris tels quels de
// la page d'origine. L'anglais a exactement les mêmes clés (typé avec
// HomeDict) : une clé oubliée fait échouer la compilation.
import type { SiteLang } from "@/lib/site-lang";

type Item = { title: string; text: string };
type Feature = { tag: string; title: string; text: string };
type Step = { title: string; desc: string };
type Faq = { q: string; a: string };

export const HOME_FR = {
  // Barre du haut
  login: "Connexion",

  // Hero
  eyebrow: "Créer son entreprise en France",
  heroTitleA: "Ton idée,",
  heroTitleB: "ta destinée.",
  heroSubtitle:
    "Décris ton projet, réponds à quelques questions : en quelques minutes, tu reçois un avis honnête, les premières étapes de ton plan et ce qu'il faut chiffrer avant de te lancer. Gratuit, sans inscription.",
  monthlyCountSuffix: "projets déjà analysés ce mois-ci",
  heroSteps: ["Décris ton projet", "Réponds à quelques questions", "Reçois ton avis et ton plan"] as string[],
  firstNameQuestion: "C'est comment ton prénom ?",
  firstNamePlaceholder: "Prénom",
  ideaPlaceholder:
    "Ex : ouvrir un magasin de matériel de plongée à Saint-Étienne, ou donner des cours de maths à mon compte…",
  analyzing: "Analyse...",
  analyze: "Analyser →",

  // Questions de clarification
  firstQuestionHint: "Une question, puis ton plan s'affiche",
  planComing: "Ton plan arrive",
  answerHint: "Quelques mots suffisent : tu pourras préciser ensuite, directement sur ton plan.",
  answerPlaceholder: "Ta réponse... (Maj+Entrée pour aller à la ligne)",
  schemaBuilding: "Ton schéma se construit en tâche de fond...",
  createAccount: "Créer mon compte et continuer →",
  noCard: "Aucune carte bancaire nécessaire pour voir ton plan",

  // Erreurs
  errorBadResponse: "Le serveur ne répond pas correctement, réessaie dans un instant.",
  errorGeneric: "Une erreur est survenue.",
  errorNetwork: "Impossible de contacter le serveur. Réessaie.",

  // Progression de la génération
  progressReading: "Spark lit ton projet et prépare sa question…",
  progressTitle: "Je prépare ton analyse complète",
  progressDuration: "Une à deux minutes. Ne ferme pas cette page.",
  generationSteps: [
    "Je relis tes réponses…",
    "J'évalue ton marché et ta cible…",
    "Je repère la concurrence et ce qui peut te démarquer…",
    "Je chiffre les grands postes de ton budget…",
    "Je liste tes premières démarches…",
    "Je construis ton plan d'action…",
    "Je rédige mon avis honnête sur ton projet…",
  ] as string[],

  // Exemple réel d'analyse
  exampleEyebrow: "Exemple d'analyse (projet de démonstration)",
  exampleTitle: "Voici ce que tu reçois en quelques minutes",
  exampleIntro:
    "Thomas, plongeur depuis 8 ans, veut ouvrir un magasin de matériel de plongée à Saint-Étienne avec 30 000 € d'économies. Après quelques questions, Spark Idea lui a répondu ceci.",
  exampleVerdictLabel: "Avis Spark Idea · 5,4/10",
  exampleVerdict:
    "« Ton projet tient sur une logique solide : combiner vente, gonflage, révision de détendeurs et location en périphérie de Saint-Étienne, là où les clubs s'entraînent. Mais quelques réalités méritent d'être posées clairement. Avec 30 000 euros d'apport, tu devras emprunter une part significative pour couvrir le local, le compresseur, le stock initial et le fonds de roulement… »",
  examplePlanAdvice: "Forfait conseillé : Pro, pour préparer le dossier à présenter à la banque.",
  examplePlanLabel: "Son plan d'action",
  examplePlanItems: [
    "Valider la demande locale avant tout",
    "Chiffrer précisément le budget réel",
    "Obtenir les agréments obligatoires",
    "Les clubs locaux : ton levier principal",
    "Zéro expérience commerce : un angle mort réel",
  ] as string[],
  exampleBudgetLabel: "Étape 1 du budget :",
  exampleBudgetText:
    "local en périphérie (100-150 m² avec réserve, ventilation pour le compresseur) : compte 3 à 6 mois de loyer d'avance + dépôt de garantie, soit 4 000 à 8 000 € rien que pour l'entrée dans les lieux.",
  exampleLocked: "+ 4 étapes détaillées par fiche avec l'essai gratuit",
  exampleDisclaimer:
    "Extrait d'une analyse réelle générée par Spark Idea pour un projet de test. Les montants sont des estimations à vérifier avec des devis et un expert-comptable.",

  // Pour qui
  forWhoEyebrow: "Pour qui",
  forWhoTitle: "Fait pour toi si…",
  forWhoItems: [
    {
      title: "Tu veux quitter ton job pour te lancer",
      text: "Rupture conventionnelle, chômage, aides à la création : tu veux savoir si ton projet peut te faire vivre avant de sauter le pas.",
    },
    {
      title: "Tu as un projet près de chez toi",
      text: "Un commerce, un atelier, des cours, un service : tu veux savoir où t'installer, combien prévoir et par où commencer.",
    },
    {
      title: "Tu veux tester une idée avant d'y mettre ton argent",
      text: "Un avis franc sur ce qui tient et ce qui coince, avant de signer un bail ou de demander un prêt.",
    },
  ] as Item[],

  // Comment ça marche (même ordre que les icônes dans app/page.tsx)
  howEyebrow: "Comment ça marche",
  howTitle: "Ton idée, transformée étape par étape",
  howSteps: [
    { title: "Idée", desc: "Tu décris ton projet en une phrase." },
    { title: "Analyse", desc: "Spark étudie marché, cible, concurrence, monétisation." },
    { title: "Schéma", desc: "Un plan visuel structuré : forces, risques, opportunités." },
    { title: "Actions", desc: "Des actions concrètes chaque jour, techniques et marketing." },
    { title: "Assistant", desc: "Spark, ton assistant, connaît ton projet en permanence et t'aide à chaque étape." },
    { title: "Progression", desc: "Tu suis tes clients, ton revenu, ton avancée réelle." },
  ] as Step[],

  // Ce que tu as à l'intérieur
  insideEyebrow: "Ce que tu as à l'intérieur",
  insideTitle: "Une simple conversation te répond. Spark Idea te fait avancer.",
  insideIntro:
    "Un plan, des actions chaque jour, Spark qui connaît ton projet et un suivi de tes vrais résultats : tout est au même endroit.",
  features: [
    {
      tag: "Le plan",
      title: "Une analyse complète, pas un avis en une phrase",
      text: "Un score sur 6 critères, un verdict honnête et une analyse stratégique en 10 points : marché, cible, concurrence, monétisation, acquisition, risques et opportunités.",
    },
    {
      tag: "La carte",
      title: "Ton projet sur une carte mentale interactive",
      text: "Déplace les éléments, zoome, et repère d'un coup d'œil ce qui est à faire, les risques et les points forts. Quand Spark te propose un nouvel élément, c'est toi qui décides de l'ajouter ou non.",
    },
    {
      tag: "Chaque jour",
      title: "Des actions sur deux pistes : marketing et technique",
      text: "Des actions concrètes à faire aujourd'hui, avec de nouvelles actions générées à mesure que tu avances. Plus de « par où je commence ? ».",
    },
    {
      tag: "Spark",
      title: "Spark, l'assistant qui connaît ton projet",
      text: "Ton score, tes critères et tes actions en cours sont dans son contexte. Tes conversations sont gardées, tu peux joindre une capture d'écran et lui parler à la voix.",
    },
    {
      tag: "Les résultats",
      title: "Un objectif chiffré et un vrai suivi",
      text: "Fixe une cible (clients, revenu ou audience), note tes résultats et vois ta progression : l'effort compte pour 40 %, les résultats réels pour 60 %. Objectif atteint ? Spark te propose trois nouveaux paliers.",
    },
    {
      tag: "Pour présenter",
      title: "Un dossier PDF et un lien de partage",
      text: "Exporte ton plan en PDF pour le montrer à un associé, une banque ou un partenaire, ou envoie un lien de partage en lecture seule. Tes conversations et ton historique restent enregistrés.",
    },
  ] as Feature[],
  pdfNote: "L'export PDF est inclus à partir du forfait Pro.",

  // Tarifs
  pricingEyebrow: "Tarifs",
  pricingTitle: "Choisis le forfait qui te correspond",

  // Questions fréquentes
  faqEyebrow: "Questions fréquentes",
  faqTitle: "Avant de te lancer",
  faq: (trialDays: number, trialMessages: number): Faq[] => [
    {
      q: "Est-ce vraiment gratuit pour commencer ?",
      a: `L'analyse de ton idée est gratuite, sans inscription ni carte bancaire. Ensuite, tu as ${trialDays} jours d'essai gratuit pour découvrir ta carte du projet, tes premières actions, un aperçu de ta concurrence réelle et Spark (1 projet, ${trialMessages} messages avec Spark). Le plan complet, le PDF pour la banque et le business plan chiffré sont réservés aux abonnés.`,
    },
    {
      q: "Que se passe-t-il à la fin de l'essai ?",
      a: "L'accès au tableau de bord est mis en pause jusqu'à ce que tu choisisses un forfait. Rien n'est facturé automatiquement, puisqu'aucune carte n'est demandée pour l'essai.",
    },
    {
      q: "Puis-je changer ou arrêter mon abonnement ?",
      a: "Oui, tu peux résilier en 1 clic depuis les réglages de ton compte. En mensuel, il n'y a aucun engagement : tu gardes tout ton forfait jusqu'à la fin du mois déjà payé, puis plus aucun prélèvement (le mois en cours n'est pas remboursé). En annuel, tu paies une fois pour 12 mois à un tarif plus avantageux ; dans les 7 jours suivant la souscription, une résiliation est remboursée (moins un mois de forfait, ou moins le temps déjà utilisé s'il est plus long). Passé ce délai, la résiliation empêche seulement le renouvellement l'année suivante : tu gardes l'accès jusqu'à la fin de l'année déjà payée, sans remboursement.",
    },
    {
      q: "D'où viennent les chiffres de mon plan ?",
      a: "Ce sont des estimations construites à partir de tes réponses et de repères généraux du secteur. Elles te donnent un ordre de grandeur pour préparer ton projet ; avant de t'engager (bail, prêt, achats), vérifie-les avec des devis et un expert-comptable.",
    },
    {
      q: "Est-ce que mes idées restent privées ?",
      a: "Oui. Ton projet n'est visible que par toi, sauf si tu crées toi-même un lien de partage. Il sert uniquement à générer ton analyse et ton plan. Le détail est expliqué dans la page Confidentialité.",
    },
    {
      q: "Spark Idea me garantit-il le succès ?",
      a: "Non, et personne ne peut le faire honnêtement. Spark Idea t'aide à structurer ton idée, à repérer les risques et à avancer chaque jour avec des actions concrètes.",
    },
  ],
};

export type HomeDict = typeof HOME_FR;

export const HOME_EN: HomeDict = {
  // Top bar
  login: "Log in",

  // Hero
  eyebrow: "Start your business in France",
  heroTitleA: "Your idea,",
  heroTitleB: "your future.",
  heroSubtitle:
    "Describe your project and answer a few questions. Within minutes, you get an honest assessment, the first steps of your plan and the costs to work out before you launch. Free, no sign-up needed.",
  monthlyCountSuffix: "projects analyzed this month",
  heroSteps: ["Describe your project", "Answer a few questions", "Get your assessment and plan"],
  firstNameQuestion: "What's your first name?",
  firstNamePlaceholder: "First name",
  ideaPlaceholder:
    "E.g. open a diving equipment shop in Saint-Étienne, or teach math lessons as a freelancer…",
  analyzing: "Analyzing...",
  analyze: "Analyze →",

  // Clarifying questions
  firstQuestionHint: "One question, then your plan appears",
  planComing: "Your plan is on its way",
  answerHint: "A few words are enough: you can add detail later, directly on your plan.",
  answerPlaceholder: "Your answer... (Shift+Enter for a new line)",
  schemaBuilding: "Your plan is being built in the background...",
  createAccount: "Create my account and continue →",
  noCard: "No credit card needed to see your plan",

  // Errors
  errorBadResponse: "The server isn't responding properly. Please try again in a moment.",
  errorGeneric: "Something went wrong.",
  errorNetwork: "Can't reach the server. Please try again.",

  // Generation progress
  progressReading: "Spark is reading your project and preparing its question…",
  progressTitle: "Preparing your full analysis",
  progressDuration: "One to two minutes. Please keep this page open.",
  generationSteps: [
    "Reviewing your answers…",
    "Assessing your market and target customers…",
    "Mapping the competition and what can set you apart…",
    "Estimating the main items in your budget…",
    "Listing your first steps…",
    "Building your action plan…",
    "Writing my honest take on your project…",
  ],

  // Real analysis example
  exampleEyebrow: "Sample analysis (demo project)",
  exampleTitle: "Here's what you get in a few minutes",
  exampleIntro:
    "Thomas, a diver for 8 years, wants to open a diving equipment shop in Saint-Étienne with 30 000 € in savings. After a few questions, here is what Spark Idea told him.",
  exampleVerdictLabel: "Spark Idea assessment · 5.4/10",
  exampleVerdict:
    "“Your project rests on solid logic: combining sales, tank filling, regulator servicing and rentals on the outskirts of Saint-Étienne, where the clubs train. But a few realities need to be stated clearly. With 30 000 euros of your own money, you will have to borrow a significant share to cover the premises, the compressor, the initial stock and working capital…”",
  examplePlanAdvice: "Recommended plan: Pro, to prepare the application file for the bank.",
  examplePlanLabel: "His action plan",
  examplePlanItems: [
    "Validate local demand first",
    "Work out the real budget precisely",
    "Get the mandatory approvals",
    "Local clubs: your main lever",
    "No retail experience: a real blind spot",
  ],
  exampleBudgetLabel: "Budget step 1:",
  exampleBudgetText:
    "premises on the outskirts (100-150 m² with storage, ventilation for the compressor): allow 3 to 6 months of rent in advance + security deposit, i.e. 4 000 to 8 000 € just to move in.",
  exampleLocked: "+ 4 detailed steps per card with the free trial",
  exampleDisclaimer:
    "Excerpt (translated from French) from a real analysis generated by Spark Idea for a test project. Amounts are estimates to be checked against quotes and with a chartered accountant.",

  // Who it's for
  forWhoEyebrow: "Who it's for",
  forWhoTitle: "Made for you if…",
  forWhoItems: [
    {
      title: "You want to quit your job to start out on your own",
      text: "Mutual termination (rupture conventionnelle), unemployment benefits, business creation grants: you want to know whether your project can support you before you take the leap.",
    },
    {
      title: "You have a project close to home",
      text: "A shop, a workshop, lessons, a service: you want to know where to set up, how much to budget and where to start.",
    },
    {
      title: "You want to test an idea before putting your money in",
      text: "A frank assessment of what works and what doesn't, before you sign a lease or apply for a loan.",
    },
  ],

  // How it works (same order as the icons in app/page.tsx)
  howEyebrow: "How it works",
  howTitle: "Your idea, transformed step by step",
  howSteps: [
    { title: "Idea", desc: "You describe your project in one sentence." },
    { title: "Analysis", desc: "Spark studies the market, target customers, competition and monetization." },
    { title: "Map", desc: "A structured visual plan: strengths, risks, opportunities." },
    { title: "Quests", desc: "Concrete actions every day, technical and marketing." },
    { title: "Assistant", desc: "Spark, your assistant, always knows your project and helps you at every step." },
    { title: "Progress", desc: "Track your customers, your revenue and your real progress." },
  ],

  // What's inside
  insideEyebrow: "What's inside",
  insideTitle: "A chat gives you answers. Spark Idea moves you forward.",
  insideIntro:
    "A plan, daily actions, Spark who knows your project, and tracking of your real results: all in one place.",
  features: [
    {
      tag: "The plan",
      title: "A full analysis, not a one-line opinion",
      text: "A score across 6 criteria, an honest verdict and a 10-point strategic analysis: market, target customers, competition, monetization, acquisition, risks and opportunities.",
    },
    {
      tag: "The map",
      title: "Your project on an interactive mind map",
      text: "Move items around, zoom in, and see at a glance what needs doing, the risks and the strengths. When Spark suggests a new item, you decide whether to add it.",
    },
    {
      tag: "Every day",
      title: "Quests on two tracks: marketing and technical",
      text: "Concrete actions to take today, with new quests generated as you progress. No more “where do I start?”.",
    },
    {
      tag: "Spark",
      title: "Spark, the assistant that knows your project",
      text: "Your score, your criteria and your current quests are part of its context. Your conversations are saved, and you can attach a screenshot or talk to it by voice.",
    },
    {
      tag: "Results",
      title: "A measurable goal and real tracking",
      text: "Set a target (customers, revenue or audience), log your results and see your progress: effort counts for 40%, real results for 60%. Goal reached? Spark suggests three new milestones.",
    },
    {
      tag: "To present",
      title: "A PDF file and a share link",
      text: "Export your plan as a PDF to show a partner, a bank or an associate, or send a read-only share link. Your conversations and history stay saved.",
    },
  ],
  pdfNote: "PDF export is included from the Pro plan upwards.",

  // Pricing
  pricingEyebrow: "Pricing",
  pricingTitle: "Choose the plan that fits you",

  // FAQ
  faqEyebrow: "FAQ",
  faqTitle: "Before you get started",
  faq: (trialDays: number, trialMessages: number) => [
    {
      q: "Is it really free to get started?",
      a: `The analysis of your idea is free, with no sign-up and no credit card. After that, you get a ${trialDays}-day free trial to explore your project map, your first actions, a preview of your real competitors and Spark (1 project, ${trialMessages} messages with Spark). The full plan, the PDF for the bank and the detailed, costed plan are reserved for subscribers.`,
    },
    {
      q: "What happens when the trial ends?",
      a: "Access to the dashboard is paused until you choose a plan. Nothing is charged automatically, since no card is required for the trial.",
    },
    {
      q: "Can I change or cancel my subscription?",
      a: "Yes, you can cancel in 1 click from your account settings. On the monthly plan, there is no commitment: you keep your full plan until the end of the month you've already paid for, then you're never charged again (the current month is not refunded). On the annual plan, you pay once for 12 months at a better rate; within 7 days of subscribing, cancelling is refunded (minus one month of your plan, or minus the time already used, if that is longer). After that window, cancelling only stops next year's renewal: you keep access until the end of the year you've already paid for, with no refund.",
    },
    {
      q: "Where do the figures in my plan come from?",
      a: "They are estimates built from your answers and general industry benchmarks. They give you an order of magnitude to prepare your project; before committing (lease, loan, purchases), check them against quotes and with a chartered accountant.",
    },
    {
      q: "Do my ideas stay private?",
      a: "Yes. Your project is visible only to you, unless you create a share link yourself. It is used only to generate your analysis and your plan. Details are in the Privacy page.",
    },
    {
      q: "Does Spark Idea guarantee success?",
      a: "No, and nobody can honestly promise that. Spark Idea helps you structure your idea, spot the risks and move forward every day with concrete actions.",
    },
  ],
};

export function homeDict(lang: SiteLang): HomeDict {
  return lang === "en" ? HOME_EN : HOME_FR;
}
