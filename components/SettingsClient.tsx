"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AccountFooter } from "@/components/AccountMenu";
import { DevicesSettings } from "@/components/DevicesSettings";
import { getSettingsDict } from "@/lib/i18n";
import { PROFILE_CSS } from "@/lib/profile-options";
import { Avatar, Icon, NameText, ST_CSS, closeTopmost, errorOf, makeT, num, pct, postJson, type Lang, type SectionId, type SettingsData } from "./settings/shared";
import { GeneralSection, type Me, type ProfileChanges } from "./settings/GeneralSection";
import { AccountSection } from "./settings/AccountSection";
import { PlanSection } from "./settings/PlanSection";
import { UsageSection } from "./settings/UsageSection";
import { ProjectsSection } from "./settings/ProjectsSection";
import { HelpSection } from "./settings/HelpSection";

// ---------------------------------------------------------------------------
// PARAMÈTRES (26/12, d'après la démo validée par Raphaël, « comme Claude et
// Apple ») : 7 rubriques. Sur ordinateur, le menu à gauche (avec la flèche
// pour quitter les Paramètres et ton compte en bas) ; sur téléphone, la liste
// des rubriques puis la rubrique choisie. Échap ferme ce qui est ouvert, puis
// quitte les Paramètres ; ↑ et ↓ passent d'une rubrique à l'autre.
// ---------------------------------------------------------------------------

const isPhone = () => typeof window !== "undefined" && window.matchMedia("(max-width: 760px)").matches;

// La page d'avant est-elle une page du tableau de bord ouverte sans
// recharger ? Sinon (arrivée directe, retour de Stripe, après la connexion),
// « Retour » mène à une page sûre : le projet d'où l'on vient ou l'Accueil.
function cameFromInsideApp(): boolean {
  try {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (!nav) return false;
    const path = new URL(nav.name).pathname;
    return path.startsWith("/dashboard") && path !== "/dashboard/settings";
  } catch {
    return false;
  }
}

export function SettingsClient({ data }: { data: SettingsData }) {
  const router = useRouter();
  const [prefLang, setPrefLang] = useState(data.prefLang);
  const lang: Lang = prefLang === "fr" ? "fr" : prefLang === "en" ? "en" : data.lang;
  const t = useMemo(() => makeT(lang), [lang]);
  const dict = getSettingsDict(lang);
  const [theme, setTheme] = useState(data.theme);
  const [email, setEmail] = useState(data.email);
  const [me, setMe] = useState<Me>({ firstName: data.firstName, ...data.profile });
  const [bought, setBought] = useState(data.bought);
  const d: SettingsData = useMemo(() => ({ ...data, lang, email, bought }), [data, lang, email, bought]);

  const displayName = me.firstName?.trim() || email.split("@")[0] || t("Mon compte", "My account");

  // --- Chiffres du menu -------------------------------------------------------
  const lim = data.usage.base + data.usage.extra;
  const left = Math.max(0, lim - data.usage.used);
  const ratio = data.blocked || lim <= 0 ? 0 : left / lim;
  const planShort = data.trial
    ? data.blocked
      ? t("Essai terminé", "Trial ended")
      : t("Essai", "Trial")
    : data.status === "CANCELED"
      ? t("Résilié", "Canceled")
      : data.planName ?? "—";
  const usageWord = data.trial
    ? `${num(left, lang)} ${t("tokens restants", "tokens left")}`
    : left === 0
      ? t("Plus de tokens", "No tokens left")
      : `${pct(Math.round(ratio * 100), lang)} ${t("restants", "left")}`;

  const sections = useMemo(() => {
    const list: { id: SectionId; label: string; icon: string; value?: string }[] = [
      { id: "general", label: t("Général", "General"), icon: "sliders" },
      { id: "account", label: t("Compte", "Account"), icon: "user" },
      { id: "plan", label: t("Abonnement", "Subscription"), icon: "card", value: planShort },
      { id: "usage", label: t("Utilisation", "Usage"), icon: "gauge", value: data.blocked ? undefined : usageWord },
    ];
    if (!data.blocked) {
      const n = data.projects.length;
      list.push({ id: "projects", label: t("Projets", "Projects"), icon: "folder", value: `${n} ${n > 1 ? t("projets", "projects") : t("projet", "project")}` });
    }
    if (data.devices) list.push({ id: "devices", label: t("Appareils", "Devices"), icon: "devices" });
    list.push({ id: "help", label: t("Aide", "Help"), icon: "help" });
    return list;
  }, [t, planShort, usageWord, data.blocked, data.projects.length, data.devices]);

  const startSection = data.initialSection && sections.some((s) => s.id === data.initialSection) ? data.initialSection : "general";
  const [sec, setSec] = useState<SectionId>(startSection);
  const [phoneOpen, setPhoneOpen] = useState(!!data.initialSection);
  const mainRef = useRef<HTMLElement>(null);
  // ↑ et ↓ : changent de rubrique depuis le menu (comme sur Mac) ; après un
  // clic dans le contenu, ils le font défiler, comme d'habitude.
  const zone = useRef<"nav" | "main">("nav");
  const current = sections.find((s) => s.id === sec) ?? sections[0];

  const open = useCallback((id: SectionId) => {
    setSec(id);
    setPhoneOpen(true);
    mainRef.current?.scrollTo(0, 0);
  }, []);

  const quit = useCallback(() => {
    // Accès bloqué : la page d'avant renverrait ici, on va droit au but.
    if (!data.blocked && cameFromInsideApp()) router.back();
    else router.push(data.backHref);
  }, [router, data.backHref, data.blocked]);

  // L'adresse suit la rubrique (sans recharger) : un rechargement rouvre la
  // même rubrique, et les retours de Stripe ne se rejouent pas.
  useEffect(() => {
    const url = new URL(window.location.href);
    const keep = new URLSearchParams();
    const idea = url.searchParams.get("idea");
    if (idea) keep.set("idea", idea);
    if (url.searchParams.get("blocked") === "1") keep.set("blocked", "1");
    if (isPhone() ? phoneOpen : sec !== "general") keep.set("section", sec);
    const qs = keep.toString();
    const next = `${url.pathname}${qs ? `?${qs}` : ""}`;
    if (next !== `${url.pathname}${url.search}`) window.history.replaceState(window.history.state, "", next);
  }, [sec, phoneOpen]);

  // --- Clavier ------------------------------------------------------------------
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented) return;
      if (e.key === "Escape") {
        // Le menu du compte et sa fiche se ferment d'eux-mêmes.
        if (document.querySelector(".af-pop, .us-sheet")) return;
        if (closeTopmost()) return;
        const el = document.activeElement as HTMLElement | null;
        if (el && el.matches("input, textarea, select")) {
          el.blur();
          return;
        }
        if (isPhone() && phoneOpen) {
          setPhoneOpen(false);
          return;
        }
        quit();
        return;
      }
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        if (isPhone() || zone.current === "main") return;
        const target = e.target as HTMLElement | null;
        if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
        if (document.querySelector(".st-ov, .af-pop, .us-sheet")) return;
        const i = sections.findIndex((s) => s.id === sec);
        const j = Math.min(sections.length - 1, Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)));
        if (j !== i) {
          e.preventDefault();
          open(sections[j].id);
          document.querySelector<HTMLElement>(`.st-pi[data-sec="${sections[j].id}"]`)?.focus({ preventScroll: true });
        }
      }
    }
    const onPointer = (e: PointerEvent) => {
      const el = e.target as HTMLElement | null;
      zone.current = el?.closest?.(".st-main") ? "main" : "nav";
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer, true);
    };
  }, [sections, sec, phoneOpen, open, quit]);

  // --- Enregistrements ----------------------------------------------------------
  const saveProfile = useCallback(
    async (changes: ProfileChanges): Promise<string | null> => {
      const { status, data: res } = await postJson("/api/account/profile", changes);
      if (status !== 200) return errorOf(res, getSettingsDict(lang).genericError);
      setMe((m) => ({ ...m, ...changes }));
      // Le menu du compte (en bas à gauche) relit le prénom et les couleurs.
      window.dispatchEvent(new Event("spark:account"));
      return null;
    },
    [lang]
  );

  async function savePrefs(next: { theme?: "dark" | "light"; language?: "fr" | "en" }) {
    if (next.theme) {
      setTheme(next.theme);
      document.documentElement.setAttribute("data-theme", next.theme);
      // Mémorisé sur cet appareil pendant 1 an, comme avant.
      document.cookie = `spark_theme=${next.theme}; path=/; max-age=31536000; samesite=lax`;
    }
    if (next.language) setPrefLang(next.language);
    try {
      await fetch("/api/account/preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
    } catch {
      // Hors ligne : le réglage reste appliqué sur cet appareil.
    }
  }

  // --- Bandeau quand l'accès est bloqué ------------------------------------------
  const banner = !data.blocked ? null : data.trial ? (
    <div className="st-ban brand">
      <h3>{dict.trialOverTitle}</h3>
      <p>{dict.trialOverText}</p>
      <button type="button" className="btn-primary" onClick={() => router.push("/pricing")}>
        {dict.trialOverCta}
      </button>
    </div>
  ) : (
    <div className="st-ban warn">
      <h3>{dict.blockedTitle}</h3>
      <p>{data.status === "CANCELED" ? dict.blockedCanceled : dict.blockedNoPlan}</p>
      <button type="button" className="btn-primary" onClick={() => router.push("/pricing")}>
        {dict.viewPlans}
      </button>
    </div>
  );

  let body = null;
  if (current.id === "general")
    body = (
      <GeneralSection
        data={d}
        t={t}
        me={me}
        displayName={displayName}
        theme={theme}
        prefLang={prefLang}
        onTheme={(v) => void savePrefs({ theme: v })}
        onLanguage={(v) => void savePrefs({ language: v })}
        saveProfile={saveProfile}
        usageRatio={ratio}
      />
    );
  else if (current.id === "account")
    body = <AccountSection t={t} lang={lang} email={email} onEmailChanged={setEmail} upgrade={data.upgrade} hasDevices={!!data.devices} />;
  else if (current.id === "plan") body = <PlanSection data={d} t={t} />;
  else if (current.id === "usage") body = <UsageSection data={d} t={t} onBoughtSeen={() => setBought(null)} />;
  else if (current.id === "projects") body = <ProjectsSection data={d} t={t} email={email} />;
  else if (current.id === "devices" && data.devices) body = <DevicesSettings devices={data.devices} lang={lang} />;
  else if (current.id === "help") body = <HelpSection t={t} lang={lang} blocked={data.blocked} />;

  const settingsHref = `/dashboard/settings${data.ideaId ? `?idea=${encodeURIComponent(data.ideaId)}` : ""}`;

  return (
    <div className={`st${phoneOpen ? " open" : ""}`}>
      <style>{ST_CSS + PROFILE_CSS}</style>
      <nav className="st-nav" aria-label={t("Paramètres", "Settings")}>
        <div className="st-nav-h st-pc-only">
          <button type="button" className="st-bk" aria-label={t("Quitter les Paramètres", "Leave Settings")} title={t("Quitter les Paramètres (Échap)", "Leave Settings (Esc)")} onClick={quit}>
            <Icon name="back" size={18} />
          </button>
          <h1>{t("Paramètres", "Settings")}</h1>
        </div>
        <div className="st-ph-only">
          <button type="button" className="st-ph-back" onClick={quit}>
            <Icon name="back" size={18} />
            {t("Retour", "Back")}
          </button>
          <div className="st-ph-title">{t("Paramètres", "Settings")}</div>
          {banner}
          <button type="button" className="st-cd st-acct" onClick={() => open("general")}>
            <Avatar name={displayName} color={me.avatarColor} size={44} />
            <span className="st-ac-b">
              <span className="st-ac-n" style={{ display: "block" }}>
                <NameText name={displayName} nameColor={me.nameColor} avatarColor={me.avatarColor} />
              </span>
              <span className="st-ac-e" style={{ display: "block" }}>
                {email}
              </span>
            </span>
            <span className="st-pill">{planShort}</span>
          </button>
        </div>
        <div className="st-nav-list">
          {sections.map((s) => (
            <button
              key={s.id}
              type="button"
              data-sec={s.id}
              className={`st-pi${s.id === current.id ? " on" : ""}`}
              aria-current={s.id === current.id ? "page" : undefined}
              onClick={() => open(s.id)}
            >
              <span className="st-pi-ic">
                <Icon name={s.icon} size={17} />
              </span>
              <span className="st-pi-l">{s.label}</span>
              {s.value && <span className="st-pi-v">{s.value}</span>}
              <span className="st-pi-chev">
                <Icon name="chevR" />
              </span>
            </button>
          ))}
        </div>
        <div className="st-grow st-pc-only" />
        <div className="st-pc-only">
          <AccountFooter settingsHref={settingsHref} onRingClick={data.blocked ? undefined : () => open("usage")} />
        </div>
      </nav>
      <main className="st-main" ref={mainRef}>
        <div className="st-in">
          <div className="st-ph-only">
            <button type="button" className="st-ph-back" onClick={() => setPhoneOpen(false)}>
              <Icon name="back" size={18} />
              {t("Paramètres", "Settings")}
            </button>
          </div>
          <h2>{current.label}</h2>
          {banner}
          {body}
        </div>
      </main>
    </div>
  );
}
