"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { AnimatedNumber } from "@/components/AnimatedNumber";
import type { SchemaResult } from "@/lib/ai/schema-generator";
import { PricingPlans } from "@/components/PricingPlans";
import { TRIAL_DURATION_DAYS, TRIAL_MESSAGE_LIMIT } from "@/lib/trial";

type QaTurn = { question: string; answer: string };

export default function HomePage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [idea, setIdea] = useState("");
  const [heroImageUrl, setHeroImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Mode "questions" : une fois l'idée soumise, l'IA pose ses questions de
  // clarification une par une avant de générer le schéma final (décidé avec
  // Raphaël — plus de schéma instantané suivi de questions après-coup).
  const [qaHistory, setQaHistory] = useState<QaTurn[]>([]);
  const [currentQuestion, setCurrentQuestion] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [started, setStarted] = useState(false);
  // Compteur social réel (voir /api/stats/count) — affiché seulement s'il
  // est assez parlant, pour ne jamais montrer un "+2" qui ferait vide.
  const [monthlyCount, setMonthlyCount] = useState<number | null>(null);

  useEffect(() => {
    fetch("/api/stats/count")
      .then((r) => r.json())
      .then((data) => {
        if (typeof data.count === "number" && data.count >= 5) setMonthlyCount(data.count);
      })
      .catch(() => {
        // Purement décoratif : un échec ici ne doit jamais gêner la page d'accueil.
      });
  }, []);

  useEffect(() => {
    fetch("/api/hero-image")
      .then((r) => r.json())
      .then((data) => {
        if (typeof data.url === "string") setHeroImageUrl(data.url);
      })
      .catch(() => {
        // Purement décoratif : sans clé Pexels ou en cas d'échec, la page
        // reste identique, juste sans l'image — jamais bloquant.
      });
  }, []);

  // Tracking des clics venant du programme d'affiliation Spark Idea (site
  // séparé, spark-idea-6.vercel.app) : si quelqu'un arrive ici avec
  // ?ref=CODE, on prévient ce site que le lien de cet affilié a été ouvert.
  // Lecture directe de l'URL (pas useSearchParams : ce hook impose un
  // <Suspense> autour de toute la page en App Router, on l'évite ici pour
  // ne pas restructurer tout le composant).
  const [refCode, setRefCode] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setRefCode(params.get("ref"));
  }, []);

  // Avertit avant de fermer/recharger l'onglet en plein milieu des questions
  // (avant que le schéma soit prêt) — ne se déclenche jamais sur une
  // navigation interne (router.push vers /result), seulement sur une vraie
  // fermeture/rechargement de la page.
  useEffect(() => {
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      if (started) {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [started]);
  // Réponse refusée car pas assez claire (voir checkAnswerClarity côté
  // serveur) — affichée sous la question, la même question reste posée.
  const [clarityError, setClarityError] = useState<string | null>(null);
  // Analyse gratuite déjà utilisée sur cet appareil (réponse 429) : on garde
  // le texte tapé et on propose directement de créer un compte.
  const [needsAccount, setNeedsAccount] = useState(false);

  // Temps écoulé pendant une attente : au-delà de quelques secondes, c'est la
  // génération du plan complet (environ une minute). On affiche alors une
  // progression qui explique ce qui se prépare, au lieu d'un écran figé.
  const [waitSeconds, setWaitSeconds] = useState(0);
  useEffect(() => {
    if (!loading) {
      setWaitSeconds(0);
      return;
    }
    const startedAt = Date.now();
    const timer = window.setInterval(() => setWaitSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [loading]);

  async function callGenerate(history: QaTurn[], pendingAnswer?: QaTurn) {
    const res = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idea, name, qaHistory: history, pendingAnswer }),
    });
    const data = await res.json().catch(() => ({ error: "Le serveur ne répond pas correctement, réessaie dans un instant." }));

    if (!res.ok) {
      setError(data.error ?? "Une erreur est survenue.");
      setLoading(false);
      if (res.status === 429) {
        setNeedsAccount(true);
        // On réaffiche le champ avec le texte déjà tapé, rien n'est perdu.
        if (history.length === 0) setStarted(false);
      }
      return;
    }

    if (data.type === "question") {
      if (data.clarityError) {
        // Réponse refusée : on garde la même question affichée, l'utilisateur
        // corrige sa réponse dans le même champ.
        setClarityError(data.clarityError as string);
        setLoading(false);
        return;
      }
      // Réponse acceptée (ou tout premier appel) : on avance à la question suivante.
      if (pendingAnswer) setQaHistory([...history, pendingAnswer]);
      setClarityError(null);
      setCurrentQuestion(data.question as string);
      setAnswer("");
      setLoading(false);
      return;
    }

    // type === "schema" : prêt, on garde le résultat en mémoire de session
    // le temps que l'utilisateur s'inscrive — rien n'est en base avant ça.
    sessionStorage.setItem(
      "spark_pending_schema",
      JSON.stringify({
        schema: data.schema as SchemaResult,
        rawInput: idea,
        name,
        // Pour l'affinage sur la page du plan (/api/refine) : l'idée de départ
        // et les questions déjà posées.
        idea,
        qaHistory: Array.isArray(data.qaHistory) ? data.qaHistory : [],
        verdict: (data.verdict as string) ?? "",
        sealed: (data.sealed as string | null) ?? null,
      })
    );
    router.push("/result");
  }

  async function handleSubmit() {
    if (idea.trim().length < 6) return;
    setStarted(true);
    setLoading(true);
    setError(null);
    try {
      await callGenerate([]);
    } catch {
      setError("Impossible de contacter le serveur. Réessaie.");
      setLoading(false);
    }
  }

  async function handleAnswerSubmit() {
    if (!currentQuestion || answer.trim().length === 0) return;
    setLoading(true);
    setError(null);
    try {
      await callGenerate(qaHistory, { question: currentQuestion, answer: answer.trim() });
    } catch {
      setError("Impossible de contacter le serveur. Réessaie.");
      setLoading(false);
    }
  }

  return (
    <div style={{ position: "relative", minHeight: "100vh" }}>
      {refCode && (
        <img
          src={`https://spark-idea-6.vercel.app/api/track-click?code=${refCode}`}
          width={1}
          height={1}
          style={{ display: "none" }}
          alt=""
        />
      )}
      <AnimatedGrid intensity="intense" />

      {/* Lueur douce derrière le titre — donne de la profondeur et de la
          couleur sans réintroduire d'animation qui capte l'attention en
          continu (retiré plus tôt dans le projet). Statique, discrète. */}
      <div
        aria-hidden
        style={{
          position: "fixed",
          top: "-10%",
          left: "50%",
          transform: "translateX(-50%)",
          width: 900,
          height: 500,
          background: "radial-gradient(closest-side, rgba(var(--line-rgb), 0.16), rgba(var(--line2-rgb), 0.08), transparent)",
          filter: "blur(40px)",
          zIndex: 0,
          pointerEvents: "none",
        }}
      />

      {/* Barre du haut : fond légèrement opaque et flou, pour que le logo et
          « Connexion » ne passent plus par-dessus le texte quand on fait défiler
          (gênant surtout sur téléphone). */}
      <div
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 10,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "12px 20px",
          background: "rgba(var(--panel-rgb), 0.78)",
          backdropFilter: "blur(10px)",
          WebkitBackdropFilter: "blur(10px)",
          borderBottom: "1px solid rgba(var(--tint-rgb), 0.06)",
        }}
      >
        <div style={{ fontSize: 13, fontWeight: 600 }}>◆ Spark Idea</div>
        <a href="/login" className="btn-secondary" style={{ borderRadius: 20 }}>
          Connexion
        </a>
      </div>

      <div
        style={{
          position: "relative",
          zIndex: 2,
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          padding: "10vh 24px 6vh",
        }}
      >
        <div
          style={{
            fontSize: 12,
            letterSpacing: "0.25em",
            textTransform: "uppercase",
            color: "var(--muted)",
            marginBottom: 22,
          }}
        >
          Créer son entreprise en France
        </div>

        <h1
          style={{
            fontSize: "clamp(30px, 5vw, 52px)",
            fontWeight: 600,
            textAlign: "center",
            lineHeight: 1.15,
            maxWidth: 820,
          }}
        >
          Ton idée,{" "}
          <span
            style={{
              background: "linear-gradient(90deg, var(--line), var(--line2))",
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
              color: "transparent",
            }}
          >
            ta destinée.
          </span>
        </h1>

        <p
          style={{
            marginTop: 18,
            fontSize: 15.5,
            color: "var(--muted)",
            textAlign: "center",
            maxWidth: 600,
            lineHeight: 1.6,
          }}
        >
          Décris ton projet, réponds à quelques questions : en quelques minutes, tu reçois un avis honnête, les
          premières étapes de ton plan et ce qu&apos;il faut chiffrer avant de te lancer. Gratuit, sans inscription.
        </p>

        {heroImageUrl && (
          <img
            src={heroImageUrl}
            alt=""
            style={{
              marginTop: 26,
              width: "100%",
              maxWidth: 480,
              maxHeight: 220,
              objectFit: "cover",
              borderRadius: 16,
              border: "1px solid var(--border)",
            }}
          />
        )}

        {monthlyCount !== null && (
          <div style={{ marginTop: 10, fontSize: 12, color: "var(--line)" }}>
            +<AnimatedNumber value={monthlyCount} /> projets déjà analysés ce mois-ci
          </div>
        )}

        <div style={{ display: "flex", gap: 26, marginTop: 34, flexWrap: "wrap", justifyContent: "center" }}>
          {["Décris ton projet", "Réponds à quelques questions", "Reçois ton avis et ton plan"].map((s, i) => (
            <div key={s} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "var(--muted)" }}>
              <span
                style={{
                  width: 19,
                  height: 19,
                  borderRadius: "50%",
                  border: "1px solid rgba(var(--tint-rgb), 0.2)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 10.5,
                  color: "var(--text)",
                }}
              >
                {i + 1}
              </span>
              {s}
            </div>
          ))}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 42, fontSize: 13, color: "var(--muted)" }}>
          C&apos;est comment ton prénom ?
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={16}
            placeholder="Prénom"
            style={{
              background: "transparent",
              border: "none",
              borderBottom: "1px solid rgba(var(--tint-rgb), 0.2)",
              color: "var(--text)",
              fontSize: 13,
              padding: "4px 2px",
              width: 120,
              outline: "none",
              textAlign: "center",
            }}
          />
        </div>

        <div style={{ marginTop: 24, width: "100%", maxWidth: 600 }}>
          {!started && (
            <div
              className="panel"
              style={{ padding: 4, borderRadius: 16, position: "relative" }}
            >
              <textarea
                value={idea}
                onChange={(e) => setIdea(e.target.value)}
                placeholder="Ex : ouvrir un magasin de matériel de plongée à Saint-Étienne, ou donner des cours de maths à mon compte…"
                rows={2}
                style={{
                  width: "100%",
                  background: "transparent",
                  border: "none",
                  outline: "none",
                  resize: "none",
                  color: "var(--text)",
                  fontSize: 14.5,
                  lineHeight: 1.5,
                  padding: "15px 110px 15px 16px",
                }}
              />
              <button
                onClick={handleSubmit}
                disabled={idea.trim().length < 6 || loading}
                className="btn-primary"
                style={{ position: "absolute", right: 8, bottom: 8 }}
              >
                {loading ? "Analyse..." : "Analyser →"}
              </button>
            </div>
          )}

          {started && (
            <div className="panel" style={{ padding: 20, borderRadius: 16 }}>
              {(currentQuestion || loading) && (
                <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 14, letterSpacing: "0.04em" }}>
                  {qaHistory.length === 0 ? "Une question, puis ton plan s'affiche" : "Ton plan arrive"}
                </div>
              )}
              {qaHistory.map((t, i) => (
                <div key={i} style={{ marginBottom: 14, fontSize: 13.5 }}>
                  <div style={{ color: "var(--muted)", marginBottom: 4 }}>{t.question}</div>
                  <div style={{ color: "var(--text)" }}>→ {t.answer}</div>
                </div>
              ))}

              {currentQuestion && !loading && (
                <div>
                  <div style={{ fontSize: 14.5, marginBottom: 6 }}>{currentQuestion}</div>
                  <div style={{ fontSize: 11.5, color: "var(--muted)", marginBottom: 10 }}>
                    Quelques mots suffisent : tu pourras préciser ensuite, directement sur ton plan.
                  </div>
                  {clarityError && (
                    <div
                      style={{
                        fontSize: 12.5,
                        color: "var(--danger)",
                        background: "rgba(var(--danger-rgb), 0.08)",
                        border: "1px solid rgba(var(--danger-rgb), 0.3)",
                        borderRadius: 8,
                        padding: "8px 10px",
                        marginBottom: 10,
                      }}
                    >
                      {clarityError}
                    </div>
                  )}
                  <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
                    <textarea
                      value={answer}
                      onChange={(e) => {
                        setAnswer(e.target.value);
                        if (clarityError) setClarityError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          handleAnswerSubmit();
                        }
                      }}
                      placeholder="Ta réponse... (Maj+Entrée pour aller à la ligne)"
                      rows={3}
                      style={{
                        flex: 1,
                        background: "transparent",
                        border: "1px solid rgba(var(--tint-rgb), 0.2)",
                        borderRadius: 10,
                        color: "var(--text)",
                        fontSize: 14,
                        padding: "10px 12px",
                        outline: "none",
                        resize: "none",
                        fontFamily: "inherit",
                      }}
                    />
                    <button
                      onClick={handleAnswerSubmit}
                      disabled={answer.trim().length === 0}
                      className="btn-primary"
                    >
                      →
                    </button>
                  </div>
                </div>
              )}

              {loading && <GenerationProgress seconds={waitSeconds} firstCall={qaHistory.length === 0 && !currentQuestion} />}
            </div>
          )}

          {/* Aperçu flouté du schéma en construction : crée de l'anticipation
              pendant les questions, sans montrer de fausses infos puisque
              rien n'est encore généré à ce stade. */}
          {started && (
            <div style={{ marginTop: 16, opacity: 0.35, filter: "blur(1.5px)", pointerEvents: "none" }}>
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="panel"
                  style={{
                    padding: "10px 14px",
                    borderRadius: 10,
                    marginBottom: 8,
                    animation: `pulseGhost 1.8s ease-in-out ${n * 0.2}s infinite`,
                  }}
                >
                  <div style={{ height: 8, width: `${40 + n * 15}%`, background: "rgba(var(--tint-rgb), 0.15)", borderRadius: 4 }} />
                </div>
              ))}
              <div style={{ fontSize: 11, color: "var(--muted)", textAlign: "center" }}>
                Ton schéma se construit en tâche de fond...
              </div>
            </div>
          )}
          <style>{`
            @keyframes pulseGhost {
              0%, 100% { opacity: 0.5; }
              50% { opacity: 1; }
            }
          `}</style>

          {error && <div className="error-text" style={{ textAlign: "center" }}>{error}</div>}
          {needsAccount && (
            <div style={{ textAlign: "center", marginTop: 12 }}>
              <Link href="/signup" className="btn-primary" style={{ display: "inline-block" }}>
                Créer mon compte et continuer →
              </Link>
            </div>
          )}
          {!started && (
            <div style={{ textAlign: "center", fontSize: 11.5, color: "var(--muted)", marginTop: 12 }}>
              Aucune carte bancaire nécessaire pour voir ton plan
            </div>
          )}
        </div>
      </div>

      {/* Exemple RÉEL : extrait d'une analyse générée par Spark Idea le
          28/11/2026 lors d'un test du parcours (projet fictif « Thomas »,
          réponses tapées à la main). Les textes sont ceux produits par l'IA,
          sans retouche de fond. Ne jamais remplacer par un exemple inventé. */}
      <section
        style={{
          position: "relative",
          zIndex: 2,
          padding: "8vh 24px 6vh",
          borderTop: "1px solid rgba(var(--tint-rgb), 0.08)",
        }}
      >
        <div style={{ textAlign: "center", fontSize: 12, letterSpacing: "0.15em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 8 }}>
          Exemple d&apos;analyse (projet de démonstration)
        </div>
        <h2 style={{ textAlign: "center", fontSize: "clamp(20px, 3vw, 26px)", fontWeight: 600, marginBottom: 10 }}>
          Voici ce que tu reçois en quelques minutes
        </h2>
        <p style={{ textAlign: "center", fontSize: 13.5, color: "var(--muted)", maxWidth: 620, margin: "0 auto 28px", lineHeight: 1.6 }}>
          Thomas, plongeur depuis 8 ans, veut ouvrir un magasin de matériel de plongée à Saint-Étienne avec 30 000 €
          d&apos;économies. Après quelques questions, Spark Idea lui a répondu ceci.
        </p>

        <div style={{ maxWidth: 940, margin: "0 auto", display: "flex", flexWrap: "wrap", gap: 16, justifyContent: "center" }}>
          <div className="panel" style={{ flex: "1 1 300px", maxWidth: 440, padding: "20px 22px", borderColor: "rgba(var(--warning-rgb), 0.5)" }}>
            <div style={{ fontSize: 10.5, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--warning)", fontWeight: 600, marginBottom: 10 }}>
              Avis Spark Idea · 5,4/10
            </div>
            <p style={{ fontSize: 13.5, lineHeight: 1.65, color: "var(--text-soft)" }}>
              « Ton projet tient sur une logique solide : combiner vente, gonflage, révision de détendeurs et location en
              périphérie de Saint-Étienne, là où les clubs s&apos;entraînent. Mais quelques réalités méritent d&apos;être
              posées clairement. Avec 30 000 euros d&apos;apport, tu devras emprunter une part significative pour couvrir
              le local, le compresseur, le stock initial et le fonds de roulement… »
            </p>
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border)", fontSize: 12.5, color: "var(--line)" }}>
              Forfait conseillé : Pro, pour préparer le dossier à présenter à la banque.
            </div>
          </div>

          <div className="panel" style={{ flex: "1 1 300px", maxWidth: 440, padding: "20px 22px" }}>
            <div style={{ fontSize: 10.5, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 12 }}>
              Son plan d&apos;action
            </div>
            <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
              {[
                "Valider la demande locale avant tout",
                "Chiffrer précisément le budget réel",
                "Obtenir les agréments obligatoires",
                "Les clubs locaux : ton levier principal",
                "Zéro expérience commerce : un angle mort réel",
              ].map((t) => (
                <li key={t} style={{ fontSize: 13.5, color: "var(--text-soft)", paddingLeft: 18, position: "relative" }}>
                  <span style={{ position: "absolute", left: 0, color: "var(--line)" }}>→</span>
                  {t}
                </li>
              ))}
            </ul>
            <div style={{ fontSize: 12.5, color: "var(--text-soft)", lineHeight: 1.6, padding: "10px 12px", borderRadius: 10, background: "rgba(var(--tint-rgb), 0.04)" }}>
              <strong>Étape 1 du budget :</strong> local en périphérie (100-150 m² avec réserve, ventilation pour le
              compresseur) : compte 3 à 6 mois de loyer d&apos;avance + dépôt de garantie, soit 4 000 à 8 000 € rien que
              pour l&apos;entrée dans les lieux.
            </div>
            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 10 }}>
              🔒 + 4 étapes détaillées par fiche avec l&apos;essai gratuit
            </div>
          </div>
        </div>
        <p style={{ textAlign: "center", fontSize: 11.5, color: "var(--muted)", marginTop: 16 }}>
          Extrait d&apos;une analyse réelle générée par Spark Idea pour un projet de test. Les montants sont des
          estimations à vérifier avec des devis et un expert-comptable.
        </p>
      </section>

      {/* Pour qui : la cible prioritaire (créateurs d'une première
          entreprise en France), dite clairement pour que le visiteur se
          reconnaisse tout de suite. */}
      <section
        style={{
          position: "relative",
          zIndex: 2,
          padding: "6vh 24px 6vh",
          borderTop: "1px solid rgba(var(--tint-rgb), 0.08)",
        }}
      >
        <div style={{ textAlign: "center", fontSize: 12, letterSpacing: "0.15em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 8 }}>
          Pour qui
        </div>
        <h2 style={{ textAlign: "center", fontSize: "clamp(20px, 3vw, 26px)", fontWeight: 600, marginBottom: 26 }}>
          Fait pour toi si…
        </h2>
        <div style={{ maxWidth: 940, margin: "0 auto", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
          {[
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
          ].map((item) => (
            <div key={item.title} className="panel" style={{ padding: "18px 20px" }}>
              <div style={{ fontSize: 14.5, fontWeight: 600, marginBottom: 8 }}>{item.title}</div>
              <div style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.6 }}>{item.text}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Séquence "comment ça marche" — montre la transformation du projet
          plutôt que de la décrire en texte seul. Illustrations stylisées
          (pas de vraies captures d'écran : je n'ai jamais vu le produit
          tourner dans un navigateur, donc pas de fausse capture qui
          prétendrait être réelle — à remplacer par de vrais screenshots
          du produit dès que possible). */}
      <div
        style={{
          position: "relative",
          zIndex: 2,
          padding: "10vh 24px 6vh",
          borderTop: "1px solid rgba(var(--tint-rgb), 0.08)",
        }}
      >
        <div style={{ textAlign: "center", fontSize: 12, letterSpacing: "0.15em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 8 }}>
          Comment ça marche
        </div>
        <h2 style={{ textAlign: "center", fontSize: "clamp(20px, 3vw, 26px)", fontWeight: 600, marginBottom: 40 }}>
          Ton idée, transformée étape par étape
        </h2>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: 16,
            maxWidth: 1100,
            margin: "0 auto",
          }}
        >
          {[
            {
              title: "Idée",
              desc: "Tu décris ton projet en une phrase.",
              icon: (
                <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
                  <path d="M13 4a7 7 0 0 0-4 12.7V19a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2.3A7 7 0 0 0 13 4Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
                  <path d="M10.5 23h5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                </svg>
              ),
            },
            {
              title: "Analyse",
              desc: "Spark étudie marché, cible, concurrence, monétisation.",
              icon: (
                <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
                  <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.4" />
                  <path d="M16 16l6 6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                </svg>
              ),
            },
            {
              title: "Schéma",
              desc: "Un plan visuel structuré : forces, risques, opportunités.",
              icon: (
                <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
                  <circle cx="13" cy="6" r="3" stroke="currentColor" strokeWidth="1.4" />
                  <circle cx="6" cy="20" r="3" stroke="currentColor" strokeWidth="1.4" />
                  <circle cx="20" cy="20" r="3" stroke="currentColor" strokeWidth="1.4" />
                  <path d="M11.5 8.5 7.5 17.5M14.5 8.5l4 9" stroke="currentColor" strokeWidth="1.3" />
                </svg>
              ),
            },
            {
              title: "Quêtes",
              desc: "Des actions concrètes chaque jour, techniques et marketing.",
              icon: (
                <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
                  <rect x="4" y="4" width="18" height="18" rx="3" stroke="currentColor" strokeWidth="1.4" />
                  <path d="M8 13l3 3 6-7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ),
            },
            {
              title: "Assistant",
              desc: "Spark, ton assistant, connaît ton projet en permanence et t'aide à chaque étape.",
              icon: (
                <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
                  <path d="M5 6h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H12l-5 4v-4H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
                </svg>
              ),
            },
            {
              title: "Progression",
              desc: "Tu suis tes clients, ton revenu, ton avancée réelle.",
              icon: (
                <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
                  <path d="M3 20h20" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                  <path d="M5 17l5-6 4 4 7-9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ),
            },
          ].map((step, i) => (
            <div key={step.title} style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <div
                className="panel"
                style={{
                  width: 168,
                  padding: "20px 16px",
                  textAlign: "center",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                }}
              >
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: "50%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    marginBottom: 12,
                    color: "var(--line)",
                    background: "rgba(var(--line-rgb), 0.08)",
                  }}
                >
                  {step.icon}
                </div>
                <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>{step.title}</div>
                <div style={{ fontSize: 11.5, color: "var(--muted)", lineHeight: 1.5 }}>{step.desc}</div>
              </div>
              {i < 5 && (
                <span style={{ color: "var(--muted)", fontSize: 18, flexShrink: 0 }} className="landing-arrow">
                  →
                </span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Ce que Spark Idea fait pour toi — remplace l'ancien "exemple de
          résultat" (idée fictive qui ne ressemblait pas vraiment à l'écran
          réel du produit). Chaque carte décrit une fonction qui EXISTE
          vraiment dans l'application : carte mentale, analyse en 10 points,
          quêtes sur 2 pistes, Spark, l'assistant qui garde la mémoire du projet, objectifs
          chiffrés et suivi, PDF et lien de partage. (L'email quotidien n'est volontairement PAS mis en avant tant que l'envoi d'emails n'est pas configuré sur Vercel.) Ne rien
          ajouter ici qui n'existe pas dans le produit. */}
      <div
        style={{
          position: "relative",
          zIndex: 2,
          padding: "8vh 24px 6vh",
          borderTop: "1px solid rgba(var(--tint-rgb), 0.08)",
        }}
      >
        <div style={{ textAlign: "center", fontSize: 12, letterSpacing: "0.15em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 8 }}>
          Ce que tu as à l&apos;intérieur
        </div>
        <h2 style={{ textAlign: "center", fontSize: "clamp(20px, 3vw, 26px)", fontWeight: 600, marginBottom: 10 }}>
          Une simple conversation te répond. Spark Idea te fait avancer.
        </h2>
        <p style={{ textAlign: "center", fontSize: 13, color: "var(--muted)", maxWidth: 560, margin: "0 auto 34px", lineHeight: 1.65 }}>
          Un plan, des actions chaque jour, Spark qui connaît ton projet et un suivi de tes vrais résultats : tout est au même endroit.
        </p>

        <div
          style={{
            maxWidth: 980,
            margin: "0 auto",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
            gap: 14,
          }}
        >
          {[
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
              title: "Des quêtes sur deux pistes : marketing et technique",
              text: "Des actions concrètes à faire aujourd'hui, avec de nouvelles quêtes générées à mesure que tu avances. Plus de « par où je commence ? ».",
            },
            {
              tag: "Spark",
              title: "Spark, l'assistant qui connaît ton projet",
              text: "Ton score, tes critères et tes quêtes en cours sont dans son contexte. Tes conversations sont gardées, tu peux joindre une capture d'écran et lui parler à la voix.",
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
          ].map((f) => (
            <div key={f.title} className="panel" style={{ padding: "22px 22px 24px", borderRadius: 16 }}>
              <div
                style={{
                  display: "inline-block",
                  fontSize: 10.5,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: "var(--line)",
                  border: "1px solid rgba(var(--line-rgb), 0.35)",
                  borderRadius: 20,
                  padding: "2px 9px",
                  marginBottom: 12,
                }}
              >
                {f.tag}
              </div>
              <div style={{ fontSize: 15.5, fontWeight: 600, marginBottom: 8, lineHeight: 1.35 }}>{f.title}</div>
              <div style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.65 }}>{f.text}</div>
            </div>
          ))}
        </div>

        <p style={{ textAlign: "center", fontSize: 12, color: "var(--muted)", marginTop: 22 }}>
          L&apos;export PDF est inclus à partir du forfait Pro.
        </p>
      </div>

      {/* Tarifs — affichage seul, sans bouton (décidé avec Raphaël) : les
          prix et le détail de chaque forfait viennent de lib/plan-limits.ts,
          la même source que la page /pricing. */}
      <div
        style={{
          position: "relative",
          zIndex: 2,
          padding: "8vh 24px 8vh",
          borderTop: "1px solid rgba(var(--tint-rgb), 0.08)",
        }}
      >
        <div style={{ textAlign: "center", fontSize: 12, letterSpacing: "0.15em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 8 }}>
          Tarifs
        </div>
        <h2 style={{ textAlign: "center", fontSize: "clamp(20px, 3vw, 26px)", fontWeight: 600, marginBottom: 28 }}>
          Choisis le forfait qui te correspond
        </h2>
        <div style={{ maxWidth: 1000, margin: "0 auto" }}>
          <PricingPlans mode="display" />
        </div>
      </div>

      {/* Vidéo de démonstration du produit — désactivée pour l'instant
          (commentée), le temps que Raphaël fournisse le fichier réel.
          Dès qu'il le donne : déposer le fichier dans /public sous le nom
          product-demo.mp4, puis décommenter ce bloc. Volontairement
          désactivé plutôt qu'affiché avec un src cassé, qui ferait plus
          mauvaise impression qu'une section absente. */}
      {/*
      <div
        style={{
          position: "relative",
          zIndex: 2,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          padding: "6vh 24px 10vh",
        }}
      >
        <div style={{ textAlign: "center", fontSize: 12, letterSpacing: "0.15em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 10 }}>
          En vidéo
        </div>
        <h2 style={{ textAlign: "center", fontSize: "clamp(20px, 3vw, 26px)", fontWeight: 600, marginBottom: 28, maxWidth: 500 }}>
          Spark Idea en action, en moins de 2 minutes
        </h2>
        <div
          style={{
            width: "100%",
            maxWidth: 720,
            borderRadius: 18,
            overflow: "hidden",
            border: "1px solid var(--border)",
            boxShadow: "0 30px 80px rgba(0,0,0,0.5)",
            background: "var(--panel)",
          }}
        >
          <video
            controls
            preload="metadata"
            poster="/testimonials-dm.jpg"
            style={{ width: "100%", display: "block", aspectRatio: "16 / 9", objectFit: "cover" }}
          >
            <source src="/product-demo.mp4" type="video/mp4" />
          </video>
        </div>
      </div>
      */}

      {/* Section « Ils l'ont testé » retirée le 29/11 : l'image (format typique
          d'une image générée par IA) affirmait « Conversations réelles » sans que
          ce soit vérifiable. À remettre UNIQUEMENT avec de vraies captures, avec
          l'accord écrit des personnes (fichier public/testimonials-dm.jpg). */}

      {/* Questions fréquentes — réponses alignées sur le fonctionnement réel
          (lib/trial.ts et lib/plan-limits.ts), rien de promis en plus. */}
      <div
        style={{
          position: "relative",
          zIndex: 2,
          padding: "8vh 24px 12vh",
          borderTop: "1px solid rgba(var(--tint-rgb), 0.08)",
        }}
      >
        <div style={{ textAlign: "center", fontSize: 12, letterSpacing: "0.15em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 8 }}>
          Questions fréquentes
        </div>
        <h2 style={{ textAlign: "center", fontSize: "clamp(20px, 3vw, 26px)", fontWeight: 600, marginBottom: 28 }}>
          Avant de te lancer
        </h2>
        <div style={{ maxWidth: 720, margin: "0 auto", display: "flex", flexDirection: "column", gap: 10 }}>
          {[
            {
              q: "Est-ce vraiment gratuit pour commencer ?",
              a: `L'analyse de ton idée est gratuite, sans inscription ni carte bancaire. Ensuite, tu as ${TRIAL_DURATION_DAYS} jours d'essai gratuit pour découvrir ton plan complet, tes quêtes, ta concurrence réelle et Spark (1 projet, ${TRIAL_MESSAGE_LIMIT} messages avec Spark). Le PDF pour la banque et le plan approfondi chiffré sont réservés aux abonnés.`,
            },
            {
              q: "Que se passe-t-il à la fin de l'essai ?",
              a: "L'accès au tableau de bord est mis en pause jusqu'à ce que tu choisisses un forfait. Rien n'est facturé automatiquement, puisqu'aucune carte n'est demandée pour l'essai.",
            },
            {
              q: "Puis-je changer ou arrêter mon abonnement ?",
              a: "Oui, tu peux résilier depuis les réglages de ton compte : l'accès s'arrête immédiatement. En mensuel, il n'y a aucun engagement et le mois en cours n'est pas remboursé. En annuel, tu paies une fois pour 12 mois à un tarif plus avantageux ; si tu résilies, on te rembourse ce que tu as payé, moins un mois de forfait (ou moins le temps déjà utilisé, s'il est plus long).",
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
          ].map((item) => (
            <details key={item.q} className="panel" style={{ padding: "14px 18px", borderRadius: 12 }}>
              <summary style={{ cursor: "pointer", fontSize: 14, fontWeight: 500 }}>{item.q}</summary>
              <p style={{ marginTop: 10, fontSize: 13, color: "var(--muted)", lineHeight: 1.65 }}>{item.a}</p>
            </details>
          ))}
        </div>
      </div>


    </div>
  );
}

// Progression affichée pendant une attente. Les premières secondes : simple
// « analyse en cours » (une question arrive en général en moins de 10 s).
// Au-delà, c'est la génération du plan complet (environ une minute) : on
// montre une barre qui avance et ce qui se prépare, pour que le visiteur
// sache que ça travaille et ne ferme pas l'onglet.
const GENERATION_STEPS = [
  "Je relis tes réponses…",
  "J'évalue ton marché et ta cible…",
  "Je repère la concurrence et ce qui peut te démarquer…",
  "Je chiffre les grands postes de ton budget…",
  "Je liste tes premières démarches…",
  "Je construis ton plan d'action…",
  "Je rédige mon avis honnête sur ton projet…",
];

function GenerationProgress({ seconds, firstCall }: { seconds: number; firstCall: boolean }) {
  // Lecture de l'idée (quelques secondes) : on montre tout de suite que l'IA
  // travaille, avec une barre animée — jamais un écran figé.
  if (firstCall && seconds < 8) {
    return (
      <div>
        <div style={{ fontSize: 13.5, color: "var(--text-soft)", marginBottom: 10 }}>Spark lit ton projet et prépare sa question…</div>
        <div style={{ height: 4, borderRadius: 999, background: "rgba(var(--tint-rgb), 0.08)", overflow: "hidden", position: "relative" }}>
          <div style={{ position: "absolute", top: 0, bottom: 0, width: "35%", borderRadius: 999, background: "linear-gradient(90deg, var(--line), var(--line2))", animation: "spark-indeterminate 1.3s ease-in-out infinite" }} />
        </div>
        <style>{`@keyframes spark-indeterminate { 0% { left: -35%; } 100% { left: 100%; } }`}</style>
      </div>
    );
  }
  const stepIndex = Math.min(GENERATION_STEPS.length - 1, Math.floor((seconds - 8) / 9));
  // Avance vite au début puis ralentit, sans jamais atteindre 100 % avant
  // la fin réelle.
  const percent = Math.min(95, Math.round(100 * (1 - Math.exp(-seconds / 45))));
  return (
    <div>
      <div style={{ fontSize: 14, fontWeight: 500, marginBottom: 4 }}>Je prépare ton analyse complète</div>
      <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 12 }}>
        Une à deux minutes. Ne ferme pas cette page.
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        style={{ height: 6, borderRadius: 999, background: "rgba(var(--tint-rgb), 0.08)", overflow: "hidden", marginBottom: 10 }}
      >
        <div
          style={{
            height: "100%",
            width: `${percent}%`,
            borderRadius: 999,
            background: "linear-gradient(90deg, var(--line), var(--line2))",
            transition: "width 0.9s ease",
          }}
        />
      </div>
      <div style={{ fontSize: 13, color: "var(--text-soft)" }}>{GENERATION_STEPS[stepIndex]}</div>
    </div>
  );
}
