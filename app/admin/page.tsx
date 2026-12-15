import { redirect } from "next/navigation";
import { verifyAdminSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { AdminTable } from "./AdminTable";
import { AdminLogoutButton } from "./AdminLogoutButton";
import { TestAccountPanel } from "./TestAccountPanel";
import { FeedbackList, type AdminFeedback } from "./FeedbackList";
import { PLAN_PRICES, toPlanKey } from "@/lib/plan-limits";
import { CUSTOM_ANNUAL_PAID_MONTHS } from "@/lib/custom-plan";
import { TEST_ACCOUNT_EMAIL, TEST_TIERS, testTierOf } from "@/lib/test-account";
import { TEST_MODE_UNTIL, isTestMode } from "@/lib/test-mode";

const PLAN_NAME: Record<string, string> = { STARTER: "Starter", PRO: "Pro", STUDIO: "Élite" };
const STATUS_NAME: Record<string, string> = { ACTIVE: "Abonné", TRIAL: "Essai", CANCELED: "Résilié", NONE: "Sans forfait" };

type AdminUser = {
  plan: string | null;
  subscriptionStatus: string;
  customMonthlyAmount: number | null;
  billingInterval: string | null;
};

// Revenu mensuel d'un abonné actif, en euros : sur mesure (montant choisi ;
// en annuel, 9 mois payés pour 12) ou forfait fixe (en annuel, prix annuel / 12).
function monthlyRevenue(u: AdminUser): number {
  if (u.subscriptionStatus !== "ACTIVE") return 0;
  const yearly = u.billingInterval === "yearly";
  if (u.customMonthlyAmount && u.customMonthlyAmount > 0) {
    const euros = u.customMonthlyAmount / 100;
    return yearly ? (euros * CUSTOM_ANNUAL_PAID_MONTHS) / 12 : euros;
  }
  const prices = PLAN_PRICES[toPlanKey(u.plan)];
  return yearly ? prices.yearly / 12 : prices.monthly;
}

function planLabel(u: AdminUser): string {
  if (u.customMonthlyAmount && u.customMonthlyAmount > 0) return `Sur mesure ${Math.round(u.customMonthlyAmount / 100)} €`;
  if (u.plan) return PLAN_NAME[u.plan] ?? u.plan;
  return "—";
}

export default async function AdminPage() {
  if (!verifyAdminSession()) redirect("/admin/login");

  const all = await db.user.findMany({
    orderBy: { createdAt: "desc" },
    include: { ideas: { select: { id: true } } },
  });
  // Le compte de test de l'admin n'est jamais compté dans les chiffres.
  const testAccount = all.find((u) => u.email === TEST_ACCOUNT_EMAIL) ?? null;
  const users = all.filter((u) => u.email !== TEST_ACCOUNT_EMAIL);

  const active = users.filter((u) => u.subscriptionStatus === "ACTIVE");
  const trials = users.filter((u) => u.subscriptionStatus === "TRIAL");
  const mrr = Math.round(active.reduce((sum, u) => sum + monthlyRevenue(u), 0));

  // Avis des clients : si la table n'existe pas encore en base, la page admin
  // continue de s'afficher, avec un message à la place de la liste.
  let feedbacks: AdminFeedback[] = [];
  let feedbackUnavailable = false;
  try {
    const rows = await db.feedback.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
    feedbacks = rows.map((f) => ({
      id: f.id,
      email: f.email,
      rating: f.rating,
      message: f.message,
      page: f.page,
      plan: f.plan,
      createdAt: f.createdAt.toISOString(),
      isTestAccount: f.email === TEST_ACCOUNT_EMAIL,
    }));
  } catch (err) {
    console.error("[admin] Avis indisponibles (table Feedback absente ?) :", err);
    feedbackUnavailable = true;
  }

  return (
    <div style={{ position: "relative", minHeight: "100vh" }}>
      <AnimatedGrid intensity="discrete" />
      <div style={{ position: "relative", zIndex: 2, padding: "40px 32px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, marginBottom: 22 }}>
          <div>
            <h1 style={{ fontSize: 20, fontWeight: 700 }}>Administration</h1>
            <p style={{ fontSize: 12, color: "var(--muted)", marginTop: 5 }}>
              Les mots de passe ne sont jamais stockés en clair, ni visibles ici.
            </p>
          </div>
          <AdminLogoutButton />
        </div>

        {isTestMode() && (
          <div className="panel" style={{ padding: "12px 16px", marginBottom: 20, borderColor: "rgba(var(--warning-rgb), 0.5)", background: "rgba(var(--warning-rgb), 0.07)", fontSize: 13, lineHeight: 1.55 }}>
            <strong>Mode test actif</strong> jusqu&apos;au{" "}
            {new Date(TEST_MODE_UNTIL).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })} : les limites
            d&apos;essais gratuits (par appareil et par connexion) sont coupées. Elles se remettent en place toutes seules à
            cette date (fichier lib/test-mode.ts).
          </div>
        )}

        <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "flex-start" }}>
          {/* Gauche : les clients */}
          <div style={{ flex: "2 1 560px", minWidth: 0 }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBottom: 18 }}>
              <Stat value={users.length} label="Comptes" />
              <Stat value={trials.length} label="En essai gratuit" />
              <Stat value={active.length} label="Abonnés actifs" />
              <Stat value={`${mrr} €`} label="Revenu mensuel (MRR)" />
            </div>
            <AdminTable
              users={users.map((u) => ({
                id: u.id,
                email: u.email,
                plan: planLabel(u),
                subscriptionStatus: STATUS_NAME[u.subscriptionStatus] ?? u.subscriptionStatus,
                createdAt: u.createdAt.toISOString(),
                lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
                ideasCount: u.ideas.length,
              }))}
            />
          </div>

          {/* Droite : le compte de test de l'admin */}
          <div style={{ flex: "1 1 320px", maxWidth: 420 }}>
            <TestAccountPanel
              tiers={Object.entries(TEST_TIERS).map(([key, t]) => ({ key, label: t.label }))}
              current={testAccount ? testTierOf(testAccount) : null}
              ideasCount={testAccount?.ideas.length ?? 0}
            />
          </div>
        </div>

        <FeedbackList feedbacks={feedbacks} unavailable={feedbackUnavailable} />
      </div>
    </div>
  );
}

function Stat({ value, label }: { value: string | number; label: string }) {
  return (
    <div className="panel" style={{ padding: "14px 18px", minWidth: 140 }}>
      <div style={{ fontSize: 22, fontWeight: 700 }}>{value}</div>
      <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>{label}</div>
    </div>
  );
}
