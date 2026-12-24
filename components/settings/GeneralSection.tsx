"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { getSettingsDict } from "@/lib/i18n";
import { ABOUT_MAX, FIRST_NAME_MAX, NAME_COLOR_EXTRA, PROFILE_COLORS, WORK_OPTIONS, nameLook } from "@/lib/profile-options";
import {
  SPARK_CHAT_MODES,
  SPARK_DEEP_MIN_TIER,
  SPARK_WEB_MIN_TIER,
  defaultSparkMode,
  sparkModeSearchesWeb,
  type SparkMode,
} from "@/lib/plan-rights";
import { Ring } from "@/components/TokenMeter";
import { Avatar, GroupTitle, NameText, Seg, Toggle, dateText, type SettingsData, type T } from "./shared";

// Paramètres → Général : profil, apparence, langue, Accueil et Spark.
// Le profil est enregistré sur le compte (/api/account/profile) ; les réglages
// de l'Accueil et de Spark sont les mêmes que dans ces pages, gardés sur cet
// appareil (mêmes clés que components/HomeClient.tsx et SparkWorkspace.tsx).

export type Me = { firstName: string | null; avatarColor: string | null; nameColor: string | null; work: string | null; about: string | null };
export type ProfileChanges = Partial<{ firstName: string; avatarColor: string; nameColor: string; work: string; about: string }>;

type Sources = { marche: boolean; bodacc: boolean; actus: boolean; concurrents: boolean };
const SOURCES: { key: keyof Sources; fr: string; en: string; dfr: string; den: string; min: number }[] = [
  { key: "marche", fr: "Chiffres de ton marché", en: "Your market figures", dfr: "INSEE et annuaire des entreprises", den: "INSEE and the business register", min: 0 },
  { key: "bodacc", fr: "Annonces officielles", en: "Official notices", dfr: "BODACC : ventes, difficultés chez tes concurrents", den: "BODACC: sales, difficulties at your competitors", min: 2 },
  { key: "actus", fr: "Règles et aides", en: "Rules and grants", dfr: "service-public.fr", den: "service-public.fr", min: 3 },
  { key: "concurrents", fr: "Concurrents par leur nom", en: "Competitors by name", dfr: "Noms et adresses de ta liste", den: "Names and addresses from your list", min: 3 },
];

function store(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // stockage indisponible (navigation privée) : le réglage vaut pour cette visite
  }
}

export function GeneralSection({
  data,
  t,
  me,
  displayName,
  theme,
  prefLang,
  onTheme,
  onLanguage,
  saveProfile,
  usageRatio,
}: {
  data: SettingsData;
  t: T;
  me: Me;
  displayName: string;
  theme: "dark" | "light";
  prefLang: string;
  onTheme: (v: "dark" | "light") => void;
  onLanguage: (v: "fr" | "en") => void;
  saveProfile: (changes: ProfileChanges) => Promise<string | null>;
  usageRatio: number;
}) {
  const lang = data.lang;
  const level = data.level;

  // --- Profil -----------------------------------------------------------------
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [aboutDraft, setAboutDraft] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ k: string; ok: boolean; m: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const shownName = (nameDraft ?? me.firstName ?? "").trim() || displayName;
  const nameChanged = nameDraft !== null && nameDraft !== (me.firstName ?? "");
  const about = aboutDraft ?? me.about ?? "";
  const aboutChanged = aboutDraft !== null && aboutDraft !== (me.about ?? "");

  async function save(k: string, changes: ProfileChanges, okText: string | null, after?: () => void) {
    if (busy) return;
    setBusy(k);
    setMsg(null);
    const err = await saveProfile(changes);
    setBusy(null);
    if (err) return setMsg({ k, ok: false, m: err });
    after?.();
    if (okText) setMsg({ k, ok: true, m: okText });
  }

  function saveName() {
    const v = (nameDraft ?? me.firstName ?? "").trim();
    if (!v) return setMsg({ k: "name", ok: false, m: t("Écris ton prénom.", "Enter your first name.") });
    void save("name", { firstName: v }, t("Enregistré. Spark t'appelle comme ça dès maintenant.", "Saved. Spark calls you this from now on."), () =>
      setNameDraft(null)
    );
  }

  function saveAbout() {
    const v = (aboutDraft ?? me.about ?? "").trim();
    void save("about", { about: v }, t("Enregistré. Spark en tient compte dès ton prochain message.", "Saved. Spark takes it into account from your next message."), () =>
      setAboutDraft(null)
    );
  }

  const swatch = (dark: string | null, light: string | null) => {
    const h = theme === "dark" ? dark : light;
    return h ? { background: h } : { background: "linear-gradient(135deg,var(--line),var(--line2))" };
  };
  const msgLine = (k: string) =>
    msg && msg.k === k ? (
      <div className={`st-msg ${msg.ok ? "ok" : "err"}`} style={{ marginTop: 8 }} role={msg.ok ? undefined : "alert"}>
        {msg.m}
      </div>
    ) : null;

  // --- Réglages de l'Accueil et de Spark (cet appareil) ------------------------
  const models = SPARK_CHAT_MODES.filter((m) => level >= m.minTier);
  const [mode, setMode] = useState<SparkMode>(defaultSparkMode(level));
  const [style, setStyle] = useState<"concis" | "detaille">("detaille");
  const [voice, setVoice] = useState(false);
  const [deep, setDeep] = useState(false);
  const [web, setWeb] = useState(false);
  const [sources, setSources] = useState<Sources>({ marche: true, bodacc: true, actus: true, concurrents: true });
  const [bigText, setBigText] = useState(false);
  const [home, setHome] = useState({ weather: true, widgets: true });

  useEffect(() => {
    try {
      const m = localStorage.getItem("spark_mode") as SparkMode | null;
      if (m && models.some((x) => x.id === m)) setMode(m);
      const s = localStorage.getItem("spark_style");
      if (s === "concis" || s === "detaille") setStyle(s);
      setVoice(localStorage.getItem("spark_read_aloud") === "1");
      setDeep(localStorage.getItem("spark_deep") === "1");
      setWeb(localStorage.getItem("spark_web") === "1");
      const src = localStorage.getItem("spark_sources");
      if (src) setSources((cur) => ({ ...cur, ...(JSON.parse(src) as Partial<Sources>) }));
      setBigText(localStorage.getItem("spark_text_size") === "large");
      const h = localStorage.getItem("spark_home_prefs");
      if (h) {
        const p = JSON.parse(h) as { weather?: boolean; widgets?: boolean };
        setHome({ weather: p.weather !== false, widgets: p.widgets !== false });
      }
    } catch {
      // réglages illisibles : on garde ceux par défaut
    }
    // Lecture unique à l'ouverture, comme dans Spark.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function pickMode(v: SparkMode) {
    setMode(v);
    store("spark_mode", v);
    // Comme dans Spark : la recherche sur le web se fait avec Opus 5.5 ou Fable 5.2.
    if (web && !sparkModeSearchesWeb(v)) {
      setWeb(false);
      store("spark_web", "0");
    }
  }
  function toggleWeb(v: boolean) {
    setWeb(v);
    store("spark_web", v ? "1" : "0");
    if (v && !sparkModeSearchesWeb(mode)) {
      setMode("puissant");
      store("spark_mode", "puissant");
    }
  }
  function setHomePref(k: "weather" | "widgets", v: boolean) {
    const next = { ...home, [k]: v };
    setHome(next);
    store("spark_home_prefs", JSON.stringify(next));
  }
  function setSource(k: keyof Sources, v: boolean) {
    const next = { ...sources, [k]: v };
    setSources(next);
    store("spark_sources", JSON.stringify(next));
  }

  const planLine = data.trial
    ? t("Essai gratuit", "Free trial")
    : data.planName
      ? t(`Forfait ${data.planName}`, `${data.planName} plan`)
      : "";
  const greet = nameLook(me.nameColor, me.avatarColor);
  const dict = getSettingsDict(lang);
  const nameForHelp = (nameDraft ?? me.firstName ?? "").trim() || t("Prénom", "First name");

  return (
    <>
      <GroupTitle>{t("Profil", "Profile")}</GroupTitle>
      <div className="st-cd st-pad">
        <div className="st-pf">
          <div>
            <Avatar name={shownName} color={me.avatarColor} size={58} />
          </div>
          <div className="st-pf-b">
            <label className="st-lbl2" htmlFor="st-fname">
              {t("Prénom", "First name")}
            </label>
            <input
              id="st-fname"
              className="field-input"
              maxLength={FIRST_NAME_MAX}
              autoComplete="given-name"
              placeholder={t("Ton prénom", "Your first name")}
              value={nameDraft ?? me.firstName ?? ""}
              onChange={(e) => {
                setNameDraft(e.target.value);
                if (msg?.k === "name") setMsg(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && nameChanged) saveName();
              }}
            />
            <p className="st-help">
              {t(
                `Spark t'appelle par ce prénom quand tu ouvres Spark : « Bonjour ${nameForHelp}, on avance ? ». Il s'affiche aussi en bas à gauche, dans le menu du compte, à côté de ton forfait. Tu peux le changer quand tu veux : le changement se voit tout de suite, sur tous tes appareils.`,
                `Spark uses this name when you open Spark: “Hi ${nameForHelp}, shall we get going?”. It also shows at the bottom left, in the account menu, next to your plan. Change it whenever you like: it updates right away, on all your devices.`
              )}
            </p>
            {nameChanged && (
              <div className="st-r2" style={{ marginTop: 10 }}>
                <button type="button" className="btn-secondary" onClick={() => setNameDraft(null)}>
                  {t("Annuler", "Cancel")}
                </button>
                <button type="button" className="btn-primary" onClick={saveName} disabled={busy === "name"}>
                  {busy === "name" ? "…" : t("Enregistrer", "Save")}
                </button>
              </div>
            )}
            {msgLine("name")}
          </div>
        </div>

        <div className="st-sub">
          <span className="st-lbl2">{t("Couleur du rond", "Circle colour")}</span>
          <div className="st-sws">
            {PROFILE_COLORS.map((c) => {
              const on = (me.avatarColor || "spark") === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`st-swc${on ? " on" : ""}`}
                  title={lang === "en" ? c.en : c.fr}
                  aria-label={lang === "en" ? c.en : c.fr}
                  aria-pressed={on}
                  style={swatch(c.dark, c.light)}
                  onClick={() => !on && void save("color", { avatarColor: c.id }, null)}
                />
              );
            })}
          </div>
          <p className="st-help">{t("Le rond avec ton initiale, dans le menu du compte et dans Spark.", "The circle with your initial, in the account menu and in Spark.")}</p>
        </div>

        <div className="st-sub">
          <span className="st-lbl2">{t("Couleur du prénom", "Name colour")}</span>
          <div className="st-sws">
            {[...NAME_COLOR_EXTRA.map((c) => ({ ...c, dark: null as string | null, light: null as string | null })), ...PROFILE_COLORS].map((c) => {
              const on = (me.nameColor || "default") === c.id;
              const look = nameLook(c.id, me.avatarColor);
              const word = c.id === "default" || c.id === "avatar";
              const label = lang === "en" ? c.en : c.fr;
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`st-swn${on ? " on" : ""}`}
                  title={label}
                  aria-label={label}
                  aria-pressed={on}
                  onClick={() => !on && void save("color", { nameColor: c.id }, null)}
                >
                  <span className={look.className || undefined} style={look.vars as CSSProperties}>
                    Aa
                  </span>
                  {word && <span style={{ fontWeight: 500, fontSize: 12, marginLeft: 6, color: "var(--muted)" }}>{label}</span>}
                </button>
              );
            })}
          </div>
          <p className="st-help">{t("Ton prénom dans le menu du compte, et dans le « Bonjour » de Spark.", "Your name in the account menu, and in Spark's greeting.")}</p>
          {msgLine("color")}
        </div>

        <div className="st-sub" style={{ paddingBottom: 0 }}>
          <span className="st-lbl2">{t("Aperçu", "Preview")}</span>
          <div className="st-prev">
            <div className="st-prev-foot">
              <Avatar name={shownName} color={me.avatarColor} size={34} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <b>
                  <NameText name={shownName} nameColor={me.nameColor} avatarColor={me.avatarColor} />
                </b>
                {planLine && <small>{planLine}</small>}
              </span>
              <Ring ratio={usageRatio} size={26} stroke={3.5} />
            </div>
            <div className={`st-greet${bigText ? " big" : ""}`}>
              {t("Bonjour", "Hi")}{" "}
              <span className={greet.className || undefined} style={greet.vars as CSSProperties}>
                {shownName}
              </span>
              {t(", on avance ?", ", shall we get going?")}
            </div>
          </div>
        </div>
      </div>

      <div className="st-cd st-pad">
        <label className="st-lbl2" htmlFor="st-work">
          {t("Ce qui te décrit le mieux", "What describes you best")}
        </label>
        <select
          id="st-work"
          className="st-sel st-w"
          value={me.work ?? ""}
          onChange={(e) => e.target.value && void save("work", { work: e.target.value }, null)}
        >
          {!me.work && <option value="">{t("Choisis", "Choose")}</option>}
          {WORK_OPTIONS.map((w) => (
            <option key={w.id} value={w.id}>
              {lang === "en" ? w.en : w.fr}
            </option>
          ))}
        </select>
        <p className="st-help">
          {t(
            "Spark adapte ses conseils à ta situation : il n'explique pas les mêmes choses à quelqu'un qui démarre et à quelqu'un qui a déjà une entreprise.",
            "Spark adapts its advice to your situation: it doesn't explain the same things to someone starting out and to someone who already runs a business."
          )}
        </p>
        {msgLine("work")}
      </div>

      <div className="st-cd st-pad">
        <label className="st-lbl2" htmlFor="st-about">
          {t("Ce que Spark doit savoir sur toi", "What Spark should know about you")}
        </label>
        <textarea
          id="st-about"
          className="field-input"
          maxLength={ABOUT_MAX}
          placeholder={t(
            "Ex. : je travaille le soir, mon budget de départ est de 5 000 €, je préfère des réponses courtes avec des chiffres.",
            "E.g. I work in the evenings, my starting budget is €5,000, I prefer short answers with figures."
          )}
          value={about}
          onChange={(e) => {
            setAboutDraft(e.target.value);
            if (msg?.k === "about") setMsg(null);
          }}
        />
        <div className="st-cnt">
          {about.length} / {ABOUT_MAX}
        </div>
        <p className="st-help">
          {t(
            "Spark en tient compte dans toutes ses réponses, pour tous tes projets. Ce texte est relu à chaque message : il compte un peu dans tes tokens (500 caractères ≈ 150 tokens par message).",
            "Spark takes it into account in every answer, for all your projects. This text is read with every message, so it uses a few tokens (500 characters ≈ 150 tokens per message)."
          )}
        </p>
        {aboutChanged && (
          <div className="st-r2" style={{ marginTop: 10 }}>
            <button type="button" className="btn-secondary" onClick={() => setAboutDraft(null)}>
              {t("Annuler", "Cancel")}
            </button>
            <button type="button" className="btn-primary" onClick={saveAbout} disabled={busy === "about"}>
              {busy === "about" ? "…" : t("Enregistrer", "Save")}
            </button>
          </div>
        )}
        {msgLine("about")}
      </div>
      <p className="st-note st-after">
        {t(`Membre depuis le ${dateText(data.memberSince, lang, { year: true })}.`, `Member since ${dateText(data.memberSince, lang, { year: true })}.`)}
      </p>

      <GroupTitle>{t("Apparence", "Appearance")}</GroupTitle>
      <div className="st-cd">
        <div className="st-li">
          <div className="st-lb">{t("Thème", "Theme")}</div>
          <Seg
            label={t("Thème", "Theme")}
            value={theme}
            options={[
              ["dark", t("Sombre", "Dark")],
              ["light", t("Clair", "Light")],
            ]}
            onChange={onTheme}
          />
        </div>
        <div className="st-li st-st">
          <div className="st-lb">
            {t("Taille du texte dans Spark", "Text size in Spark")}
            <small>{t("Pour lire les réponses plus confortablement.", "To read answers more comfortably.")}</small>
          </div>
          <Seg
            label={t("Taille du texte dans Spark", "Text size in Spark")}
            value={bigText ? "large" : "normal"}
            options={[
              ["normal", t("Normale", "Normal")],
              ["large", t("Grande", "Large")],
            ]}
            onChange={(v) => {
              setBigText(v === "large");
              store("spark_text_size", v === "large" ? "large" : null);
            }}
          />
        </div>
      </div>

      <GroupTitle>{t("Langue", "Language")}</GroupTitle>
      <div className="st-cd">
        <div className="st-li st-st">
          <div className="st-lb">
            {t("Langue", "Language")}
            <small>{dict.langNote}</small>
          </div>
          <Seg
            label={t("Langue", "Language")}
            value={prefLang}
            options={[
              ["fr", "Français"],
              ["en", "English"],
            ]}
            onChange={(v) => onLanguage(v === "en" ? "en" : "fr")}
          />
        </div>
      </div>

      <GroupTitle>{t("Accueil", "Home")}</GroupTitle>
      <div className="st-cd">
        <div className="st-li">
          <div className="st-lb">{t("Afficher la météo", "Show weather")}</div>
          <Toggle on={home.weather} onChange={(v) => setHomePref("weather", v)} label={t("Afficher la météo", "Show weather")} />
        </div>
        <div className="st-li">
          <div className="st-lb">{t("Afficher les widgets", "Show widgets")}</div>
          <Toggle on={home.widgets} onChange={(v) => setHomePref("widgets", v)} label={t("Afficher les widgets", "Show widgets")} />
        </div>
      </div>

      <GroupTitle>Spark</GroupTitle>
      <div className="st-cd">
        <div className="st-li">
          <div className="st-lb">
            {t("Modèle par défaut", "Default model")}
            <small>{t("Le modèle choisi quand tu ouvres Spark. Tu peux en changer à tout moment dans Spark.", "The model picked when you open Spark. You can switch at any time in Spark.")}</small>
            <select className="st-sel st-w" style={{ marginTop: 10 }} value={mode} onChange={(e) => pickMode(e.target.value as SparkMode)} aria-label={t("Modèle par défaut", "Default model")}>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} · {lang === "en" ? m.tagEn : m.tag}
                  {m.id === "avance" ? t(" · compte double", " · counts double") : ""}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="st-li st-st">
          <div className="st-lb">
            {t("Style de réponse", "Answer style")}
            <small>
              {style === "concis"
                ? t("L'essentiel en quelques lignes. Idéal pour une question rapide.", "The essentials in a few lines. Ideal for a quick question.")
                : t("Explications complètes, calculs étape par étape, prochaines actions.", "Full explanations, step-by-step calculations, next actions.")}
            </small>
          </div>
          <Seg
            label={t("Style de réponse", "Answer style")}
            value={style}
            options={[
              ["concis", t("Concis", "Concise")],
              ["detaille", t("Détaillé", "Detailed")],
            ]}
            onChange={(v) => {
              setStyle(v);
              store("spark_style", v);
            }}
          />
        </div>
        <div className="st-li top">
          <div className="st-lb">
            {t("Lire les réponses automatiquement", "Read answers aloud automatically")}
            <small>
              {t(
                "Quand c'est activé, Spark lit chacune de ses réponses à voix haute dès qu'elle arrive. Pratique quand tu as les mains prises. La voix est celle de ton appareil. Gratuit : rien ne compte dans tes tokens.",
                "When this is on, Spark reads each answer aloud as soon as it arrives. Handy when your hands are busy. The voice is your device's. Free: nothing counts against your tokens."
              )}
            </small>
          </div>
          <Toggle
            on={voice}
            onChange={(v) => {
              setVoice(v);
              store("spark_read_aloud", v ? "1" : "0");
            }}
            label={t("Lire les réponses automatiquement", "Read answers aloud automatically")}
          />
        </div>
        {level >= SPARK_DEEP_MIN_TIER && (
          <div className="st-li top">
            <div className="st-lb">
              {t("Réflexion approfondie", "Extended thinking")}
              <small>{t("Spark prend le temps de réfléchir avant de répondre. Utilise plus de tokens.", "Spark takes time to think before answering. Uses more tokens.")}</small>
            </div>
            <Toggle
              on={deep}
              onChange={(v) => {
                setDeep(v);
                store("spark_deep", v ? "1" : "0");
              }}
              label={t("Réflexion approfondie", "Extended thinking")}
            />
          </div>
        )}
        {level >= SPARK_WEB_MIN_TIER && (
          <div className="st-li top">
            <div className="st-lb">
              {t("Recherche sur le web avec Claude Opus 5.5", "Web search with Claude Opus 5.5")}
              <small>{t("Chaque recherche compte 1 000 tokens, plus les pages lues.", "Each search counts 1,000 tokens, plus the pages read.")}</small>
            </div>
            <Toggle on={web} onChange={toggleWeb} label={t("Recherche sur le web", "Web search")} />
          </div>
        )}
      </div>

      <GroupTitle>{t("Sources de Spark", "Spark's sources")}</GroupTitle>
      <div className="st-cd">
        {SOURCES.filter((s) => level >= s.min).map((s) => (
          <div className="st-li" key={s.key}>
            <div className="st-lb">
              {lang === "en" ? s.en : s.fr}
              <small>{lang === "en" ? s.den : s.dfr}</small>
            </div>
            <Toggle on={sources[s.key]} onChange={(v) => setSource(s.key, v)} label={lang === "en" ? s.en : s.fr} />
          </div>
        ))}
      </div>
      <p className="st-note st-after">
        {t("Couper une source donne une réponse plus courte et plus rapide.", "Turning a source off gives a shorter, faster answer.")}{" "}
        {t(
          "Ces réglages sont les mêmes que dans Spark et sur l'Accueil : ils sont gardés sur cet appareil.",
          "These are the same settings as in Spark and on Home: they are kept on this device."
        )}
      </p>
    </>
  );
}
