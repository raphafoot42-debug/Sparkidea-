// Avis des clients dans /admin (14/12) : note moyenne, répartition des
// étoiles, puis chaque avis, du plus récent au plus ancien. Les avis
// viennent du bouton « Donner mon avis » du tableau de bord
// (components/FeedbackWidget.tsx, app/api/feedback/route.ts).

export type AdminFeedback = {
  id: string;
  email: string | null;
  rating: number;
  message: string;
  page: string | null;
  plan: string | null;
  createdAt: string;
  isTestAccount: boolean;
};

function Stars({ rating, size = 15 }: { rating: number; size?: number }) {
  return (
    <span aria-label={`${rating} sur 5`} style={{ fontSize: size, letterSpacing: 1 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} style={{ color: n <= rating ? "var(--warning)" : "var(--border)" }}>
          ★
        </span>
      ))}
    </span>
  );
}

export function FeedbackList({ feedbacks, unavailable }: { feedbacks: AdminFeedback[]; unavailable: boolean }) {
  const real = feedbacks.filter((f) => !f.isTestAccount);
  const average = real.length ? real.reduce((sum, f) => sum + f.rating, 0) / real.length : 0;
  const counts = [5, 4, 3, 2, 1].map((n) => ({ n, count: real.filter((f) => f.rating === n).length }));

  return (
    <div style={{ marginTop: 32 }}>
      <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>Avis des clients</h2>
      <p style={{ fontSize: 12, color: "var(--muted)", marginBottom: 14 }}>
        Envoyés depuis le bouton « Donner mon avis » du tableau de bord. Les avis de ton compte de test ne comptent pas dans la moyenne.
      </p>

      {unavailable ? (
        <div className="panel" style={{ padding: "14px 16px", fontSize: 13, lineHeight: 1.55, borderColor: "rgba(var(--warning-rgb), 0.5)" }}>
          La table des avis n&apos;existe pas encore dans la base : lance une fois la requête SQL de création dans Supabase (SQL Editor).
        </div>
      ) : feedbacks.length === 0 ? (
        <div className="panel" style={{ padding: "14px 16px", fontSize: 13, color: "var(--muted)" }}>
          Aucun avis pour l&apos;instant.
        </div>
      ) : (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
            <div className="panel" style={{ padding: "14px 18px", minWidth: 170 }}>
              <div style={{ fontSize: 22, fontWeight: 700 }}>
                {real.length ? average.toFixed(1).replace(".", ",") : "—"} <span style={{ fontSize: 13, color: "var(--muted)" }}>/ 5</span>
              </div>
              <Stars rating={Math.round(average)} />
              <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>
                {real.length} avis client{real.length > 1 ? "s" : ""}
              </div>
            </div>
            <div className="panel" style={{ padding: "12px 18px", minWidth: 220, fontSize: 12.5 }}>
              {counts.map(({ n, count }) => (
                <div key={n} style={{ display: "flex", alignItems: "center", gap: 8, lineHeight: 1.7 }}>
                  <span style={{ width: 28 }}>{n} ★</span>
                  <div style={{ flex: 1, height: 6, borderRadius: 3, background: "var(--surface-subtle)", minWidth: 100 }}>
                    <div
                      style={{
                        width: real.length ? `${(count / real.length) * 100}%` : 0,
                        height: "100%",
                        borderRadius: 3,
                        background: "var(--warning)",
                      }}
                    />
                  </div>
                  <span style={{ width: 22, textAlign: "right", color: "var(--muted)" }}>{count}</span>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {feedbacks.map((f) => (
              <div key={f.id} className="panel" style={{ padding: "13px 16px" }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 12px", fontSize: 12, color: "var(--muted)" }}>
                  <Stars rating={f.rating} />
                  <span style={{ color: "var(--text)" }}>{f.email ?? "Compte supprimé"}</span>
                  {f.isTestAccount && <span style={{ color: "var(--warning)" }}>compte de test</span>}
                  {f.plan && <span>{f.plan}</span>}
                  <span>
                    {new Date(f.createdAt).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" })}
                  </span>
                  {f.page && <span>depuis {f.page}</span>}
                </div>
                <p style={{ fontSize: 13.5, lineHeight: 1.55, marginTop: 8, whiteSpace: "pre-wrap", color: f.message ? "var(--text)" : "var(--muted)" }}>
                  {f.message || "(note sans commentaire)"}
                </p>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
