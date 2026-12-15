import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { DrawerNav } from "@/components/DrawerNav";
import { SettingsClient } from "@/components/SettingsClient";
import { hasDashboardAccess } from "@/lib/trial";
import { stripe } from "@/lib/stripe";

export default async function SettingsPage({
  searchParams, 
}: {
  searchParams: { blocked?: string };
}) {
  // Vérification serveur réelle — avant, cette page était un composant
  // client sans aucun contrôle d'accès : n'importe qui pouvait la charger
  // et voir les mêmes options qu'un client payant, connecté ou pas.
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const blocked = searchParams.blocked === "1" || !hasDashboardAccess(user);

  // Abonnement payant : mensuel ou annuel, et résiliation déjà programmée ?
  // (mensuel : l'accès reste jusqu'à la fin du mois payé). Si Stripe ne
  // répond pas, la page s'affiche quand même, sans ces précisions.
  let billing: { yearly: boolean; periodEndMs: number; cancelScheduled: boolean } | null = null;
  if (user.subscriptionStatus === "ACTIVE" && user.stripeSubscriptionId) {
    try {
      const sub = await stripe.subscriptions.retrieve(user.stripeSubscriptionId);
      billing = {
        yearly: sub.items.data[0]?.price?.recurring?.interval === "year",
        periodEndMs: sub.current_period_end * 1000,
        cancelScheduled: sub.cancel_at_period_end,
      };
    } catch (err) {
      console.error("[settings] Lecture de l'abonnement impossible :", err);
    }
  }

  return (
    <div style={{ position: "relative", minHeight: "100vh" }}>
      <AnimatedGrid intensity="discrete" />
      <DrawerNav />

      <div style={{ position: "relative", zIndex: 2, display: "flex", flexDirection: "column", alignItems: "center", padding: "80px 20px 40px" }}>
        <SettingsClient
          blocked={blocked}
          subscriptionStatus={user.subscriptionStatus}
          email={user.email}
          theme={(() => {
            // Le thème affiché comme choisi = celui de cet appareil s'il existe.
            const device = cookies().get("spark_theme")?.value;
            return device === "light" || device === "dark" ? device : (user.theme as "dark" | "light");
          })()}
          language={user.language as "fr" | "en" | "ja" | "ru"}
          billing={billing}
        />
      </div>
    </div>
  );
}
