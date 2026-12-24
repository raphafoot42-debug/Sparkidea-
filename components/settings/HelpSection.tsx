"use client";

import { useState, type ReactNode } from "react";
import { getSettingsDict } from "@/lib/i18n";
import { GroupTitle, Icon, RowButton, type Lang, type T } from "./shared";

// Paramètres → Aide : comment marche Spark, les raccourcis clavier, pourquoi
// tu peux être tranquille, les questions fréquentes et le contact. Repris des
// forfaits et des pages du site : rien de nouveau n'est promis.

const GUIDE: [string, string, string, string][] = [
  ["Ton projet", "Your project", "Tu décris ton idée. Spark prépare ton plan complet : toutes les étapes, dans le bon ordre, avec les liens officiels, et ta carte du projet interactive.", "You describe your idea. Spark prepares your full plan: every step, in the right order, with official links, and your interactive project map."],
  ["Tes actions", "Your actions", "Chaque jour, des actions concrètes pour avancer, côté marketing et côté technique, dans l'ordre où il faut agir.", "Every day, concrete actions to move forward, on the marketing and technical sides, in the order you need to act."],
  ["Spark, ton assistant", "Spark, your assistant", "Il connaît ton projet et répond à tes questions. Tu choisis son modèle selon la question : Haiku pour aller vite, Sonnet pour avancer, Opus pour les grandes décisions (dès Élite).", "It knows your project and answers your questions. You pick its model for the question: Haiku to go fast, Sonnet to move forward, Opus for big decisions (from Élite)."],
  ["Concurrence, business plan, actus", "Competition, business plan, news", "Les entreprises installées autour de toi, sur une vraie carte. Ton budget de départ et tes charges, poste par poste. Les actus et règles officielles pour ton entreprise.", "The businesses around you, on a real map. Your starting budget and costs, line by line. Official news and rules for your business."],
  ["Tes tokens", "Your tokens", "Chaque réponse de Spark utilise des tokens. Ton forfait en donne chaque mois, et ils reviennent le 1er du mois. S'il t'en faut plus, tu peux en ajouter à ton mois dans Utilisation.", "Every Spark answer uses tokens. Your plan gives you some every month, and they come back on the 1st. If you need more, you can add some to your month in Usage."],
];

const FAQ: [string, string, string, string][] = [
  ["Que se passe-t-il quand je n'ai plus de tokens ?", "What happens when I run out of tokens?", "Spark s'arrête jusqu'au 1er du mois. Ton plan, ta carte et tes actions restent accessibles. Si tu ne veux pas attendre, prends des tokens en plus dans Utilisation.", "Spark pauses until the 1st of the month. Your plan, your map and your actions stay available. If you don't want to wait, get extra tokens in Usage."],
  ["Puis-je prendre des tokens en plus s'il m'en reste ?", "Can I get extra tokens while I still have some?", "Oui, quand tu veux : ils s'ajoutent à ton total du mois. Par exemple, avec Élite (4 900 000 tokens) et le grand pack (700 000), ton mois passe à 5 600 000 tokens.", "Yes, whenever you like: they're added to this month's total. For example, with Élite (4,900,000 tokens) and the large pack (700,000), your month goes up to 5,600,000 tokens."],
  ["Mes tokens passent-ils au mois suivant ?", "Do my tokens roll over?", "Non : ceux de ton forfait repartent le 1er de chaque mois, et les tokens en plus s'arrêtent à la fin du mois où tu les as pris.", "No: your plan's tokens start again on the 1st of every month, and extra tokens end at the end of the month you got them in."],
  ["Puis-je changer de forfait ?", "Can I change plan?", "Oui, quand tu veux, depuis Abonnement. L'ancien abonnement s'arrête tout de suite : tu ne paies jamais deux abonnements en même temps.", "Yes, whenever you like, from Subscription. The old subscription stops right away: you never pay for two subscriptions at once."],
  ["Si je résilie, je perds mon projet ?", "If I cancel, do I lose my project?", "Non. Ton plan reste consultable en lecture seule, et tout reprend si tu reviens.", "No. Your plan stays available read-only, and everything comes back if you return."],
  ["Combien de projets puis-je avoir ?", "How many projects can I have?", "1 avec Starter, 5 avec Pro, 15 avec Élite.", "1 with Starter, 5 with Pro, 15 with Élite."],
];

function Accordion({ items }: { items: { id: string; q: string; a: ReactNode }[] }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return (
    <div className="st-cd">
      {items.map((it) => {
        const on = !!open[it.id];
        return (
          <div className={`st-acc${on ? " open" : ""}`} key={it.id}>
            <button type="button" className="st-acc-h" aria-expanded={on} onClick={() => setOpen((o) => ({ ...o, [it.id]: !o[it.id] }))}>
              <span>{it.q}</span>
              <Icon name="chevR" />
            </button>
            {on && <div className="st-acc-b">{it.a}</div>}
          </div>
        );
      })}
    </div>
  );
}

export function HelpSection({ t, lang, blocked }: { t: T; lang: Lang; blocked: boolean }) {
  const dict = getSettingsDict(lang);
  const en = lang === "en";
  const mod = "⌘ / Ctrl";
  const enter = t("Entrée", "Enter");
  const shift = t("Maj", "Shift");
  const esc = t("Échap", "Esc");
  const keys: [string[], string][] = [
    [[mod, "K"], t("Chercher dans tes conversations (Spark)", "Search your conversations (Spark)")],
    [[mod, "B"], t("Afficher ou masquer la liste des conversations (Spark)", "Show or hide the conversation list (Spark)")],
    [[mod, shift, "O"], t("Nouvelle conversation (Spark)", "New conversation (Spark)")],
    [[enter], t("Envoyer ton message", "Send your message")],
    [[shift, enter], t("Aller à la ligne", "New line")],
    [[esc], t("Fermer un menu ou une fenêtre", "Close a menu or a window")],
    [["Ctrl", t("molette", "wheel")], t("Zoomer sur la carte du projet", "Zoom the project map")],
    [[esc], t("Quitter les Paramètres, quand rien n'est ouvert", "Leave Settings, when nothing is open")],
    [["↑", "↓"], t("Passer d'une rubrique à l'autre (Paramètres)", "Move between sections (Settings)")],
  ];
  const trust = (icon: string, title: string, text: string) => (
    <div className="st-trust">
      <span className="st-pic">
        <Icon name={icon} />
      </span>
      <div>
        <b>{title}</b>
        <p>{text}</p>
      </div>
    </div>
  );

  return (
    <>
      <GroupTitle>{t("Comment marche Spark", "How Spark works")}</GroupTitle>
      <Accordion items={GUIDE.map((g, i) => ({ id: `g${i}`, q: en ? g[1] : g[0], a: en ? g[3] : g[2] }))} />

      <GroupTitle>{t("Raccourcis clavier", "Keyboard shortcuts")}</GroupTitle>
      <div className="st-cd">
        {keys.map(([ks, label], i) => (
          <div className="st-kr" key={i}>
            <span>{label}</span>
            <span className="st-ks">
              {ks.map((k, j) => (
                <span className="st-kb" key={j}>
                  {k}
                </span>
              ))}
            </span>
          </div>
        ))}
      </div>
      <p className="st-note st-after">{t("Sur ordinateur. ⌘ sur Mac, Ctrl sur Windows.", "On a computer. ⌘ on Mac, Ctrl on Windows.")}</p>

      <GroupTitle>{t("Pourquoi tu peux être tranquille", "Why you can relax")}</GroupTitle>
      <div className="st-cd">
        {trust("card", t("Paiement par Stripe", "Payment by Stripe"), t("Tu paies sur la page sécurisée de Stripe : Spark ne voit jamais ton numéro de carte.", "You pay on Stripe's secure page: Spark never sees your card number."))}
        {trust(
          "lock",
          t("Tes projets protégés", "Your projects protected"),
          t("Chaque projet peut avoir son code PIN, et les changements importants demandent un code par e-mail.", "Each project can have its own PIN code, and important changes ask for a code by email.")
        )}
        {trust(
          "pause",
          t("Tu résilies quand tu veux", "Cancel whenever you like"),
          t("En quelques clics, dans Abonnement. Ton plan reste lisible, et tout reprend si tu reviens.", "In a few clicks, in Subscription. Your plan stays readable, and everything comes back if you return.")
        )}
        <div className="st-links">
          {(
            [
              ["/confidentialite", "Confidentialité", "Privacy"],
              ["/cgv", "CGV", "Terms of sale"],
              ["/mentions-legales", "Mentions légales", "Legal notice"],
              ["/cookies", "Cookies", "Cookies"],
            ] as const
          ).map(([href, fr, enText]) => (
            <a key={href} className="st-sm" href={href} target="_blank" rel="noopener noreferrer">
              {en ? enText : fr}
            </a>
          ))}
        </div>
      </div>

      <GroupTitle>{t("Questions fréquentes", "FAQ")}</GroupTitle>
      <Accordion items={FAQ.map((f, i) => ({ id: `f${i}`, q: en ? f[1] : f[0], a: en ? f[3] : f[2] }))} />

      <GroupTitle>{t("Nous contacter", "Contact us")}</GroupTitle>
      <div className="st-cd">
        <RowButton href="/contact" label={t("Aide et contact", "Help and contact")} />
        {!blocked && <RowButton href="https://t.me/Raphael42r" external label={dict.telegramLink} sub={dict.telegramTeaser} />}
      </div>
    </>
  );
}
