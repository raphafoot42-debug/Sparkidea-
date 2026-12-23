import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { currentSessionId, getCurrentUser } from "@/lib/auth";
import { AnimatedGrid } from "@/components/AnimatedGrid";
import { DrawerNav } from "@/components/DrawerNav";
import { SettingsClient } from "@/components/SettingsClient";
import { hasDashboardAccess } from "@/lib/trial";
import { stripe } from "@/lib/stripe";
import { db } from "@/lib/db";
import { getLock, isProjectOpen, locksReady } from "@/lib/project-lock";
import { maskEmail } from "@/lib/security-codes";
import { getOwnerNames } from "@/lib/project-owner";
import { listDevices } from "@/lib/devices";
import { ProjectSettings } from "@/components/ProjectSettings";
import { DevicesSettings } from "@/components/DevicesSettings";
import type { SchemaResult } from "@/lib/ai/schema-generator";

export default async function SettingsPage({
  searchParams, 
}: {
  searchParams: { blocked?: string; idea?: string; pin?: string; upgrade?: string };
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

  // Carte du projet en cours (?idea=) : propriétaire et code PIN. Depuis
  // l'Accueil (sans ?idea, 23/12), seulement le compte : pas de projet.
  let project: { id: string; title: string } | null = null;
  if (!blocked && searchParams.idea && (await locksReady())) {
    const ideas = await db.idea.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      select: { id: true, schemaData: true },
    });
    const idea = ideas.find((i) => i.id === searchParams.idea);
    if (idea) {
      let title = "Mon projet";
      try {
        title = (JSON.parse(idea.schemaData) as SchemaResult).projectTitle || title;
      } catch {
        // schéma illisible : titre par défaut
      }
      project = { id: idea.id, title };
    }
  }
  const pinLock = project ? await getLock(project.id) : null;
  const pinOpened = project && pinLock ? await isProjectOpen(project.id) : true;
  const owner = project ? ((await getOwnerNames([project.id])).get(project.id) ?? null) : null;
  const devices = await listDevices(user.id, currentSessionId());

  return (
    <div style={{ position: "relative", minHeight: "100vh" }}>
      <AnimatedGrid intensity="discrete" />
      <DrawerNav home={!project} />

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
          upgrade={searchParams.upgrade === "1"}
        />
        {project && (
          <ProjectSettings
            key={project.id}
            ideaId={project.id}
            title={project.title}
            owner={owner}
            locked={!!pinLock}
            opened={pinOpened}
            recoveryEmail={pinLock && pinOpened ? maskEmail(pinLock.recoveryEmail) : null}
            accountEmail={user.email}
            startSetup={searchParams.pin === "setup"}
          />
        )}
        {devices && devices.length > 0 && <DevicesSettings devices={devices} />}
      </div>
    </div>
  );
}
