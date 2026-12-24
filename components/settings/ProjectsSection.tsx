"use client";

import { ProjectSettings } from "@/components/ProjectSettings";
import { GroupTitle, Icon, RowButton, dateText, type SettingsData, type T } from "./shared";
import { tokensShort } from "./UsageSection";

// Paramètres → Projets. Un projet par personne : le propriétaire et le code
// PIN se règlent seulement pour le projet d'où l'on vient (?idea=). Les autres
// projets du compte sont en lecture seule (et leurs tokens dès Pro). Un projet
// protégé par un code PIN pas encore tapé sur cet appareil ne montre ni son
// nom ni son propriétaire.

export function ProjectsSection({ data, t, email }: { data: SettingsData; t: T; email: string }) {
  const lang = data.lang;
  const cur = data.currentProject;
  const list = data.projects;
  const max = data.maxProjects;
  const withTokens = data.level >= 1 && !data.trial;
  const others = list.filter((p) => p.id !== cur?.id);

  return (
    <>
      <GroupTitle>{t("Ce projet", "This project")}</GroupTitle>
      {cur ? (
        <ProjectSettings
          key={cur.id}
          ideaId={cur.id}
          title={cur.title}
          owner={cur.owner}
          locked={cur.locked}
          opened={cur.opened}
          recoveryEmail={cur.recoveryEmail}
          accountEmail={email}
          startSetup={cur.startSetup}
          lang={lang}
          extraRows={
            <>
              {withTokens && (
                <div className="st-li">
                  <div className="st-lb">
                    {t("Tokens ce mois-ci", "Tokens this month")}
                    <small>
                      {t("Depuis le début", "Since the start")} : {tokensShort(cur.total, lang)}
                    </small>
                  </div>
                  <div className="st-vl">{tokensShort(cur.month, lang)}</div>
                </div>
              )}
              <div className="st-li">
                <div className="st-lb">{t("Créé le", "Created on")}</div>
                <div className="st-vl">{dateText(cur.createdAt, lang, { year: true })}</div>
              </div>
            </>
          }
        />
      ) : (
        <div className="st-cd st-pad">
          <p className="st-note">
            {t(
              "Pour régler le propriétaire ou le code PIN d'un projet, ouvre les Paramètres depuis ce projet.",
              "To set a project's owner or PIN code, open Settings from that project."
            )}
          </p>
        </div>
      )}

      <GroupTitle>{t("Tous les projets du compte", "All projects on the account")}</GroupTitle>
      <p className="st-note" style={{ margin: "0 4px 10px" }}>
        {t(`${list.length} ${list.length > 1 ? "projets" : "projet"} sur ${max} avec ton forfait.`, `${list.length} of ${max} ${max > 1 ? "projects" : "project"} with your plan.`)}
        {withTokens && list.length > 0 ? t(" Les tokens utilisés par chacun, ce mois-ci.", " The tokens each one used this month.") : ""}
      </p>
      {list.length > 0 && (
        <div className="st-cd">
          {list.map((p) => (
            <div className="st-li st-ro" key={p.id}>
              <span className="st-pic">
                <Icon name={p.hidden ? "lock" : "folder"} />
              </span>
              <div className="st-lb">
                {p.hidden ? t("Projet protégé", "Protected project") : p.title}
                {cur && p.id === cur.id && <span className="st-badge">{t("ce projet", "this project")}</span>}
                <small>
                  {p.hidden
                    ? t("Protégé par son code PIN", "Protected by its PIN code")
                    : p.owner
                      ? `${t("Propriétaire", "Owner")} : ${p.owner}`
                      : t(`Créé le ${dateText(p.createdAt, lang, { year: true })}`, `Created on ${dateText(p.createdAt, lang, { year: true })}`)}
                </small>
              </div>
              {withTokens && <div className="st-vl">{tokensShort(p.month, lang)}</div>}
            </div>
          ))}
        </div>
      )}
      {others.length > 0 && (
        <p className="st-note st-after">
          {t(
            "Chaque projet a son propriétaire et son code PIN : ils se règlent depuis le projet lui-même, par la personne qui l'utilise.",
            "Each project has its own owner and PIN code: they're set from the project itself, by the person who uses it."
          )}
        </p>
      )}
      {list.length < max && (
        <div className="st-cd" style={{ marginTop: 14 }}>
          <RowButton href="/dashboard/new" icon="plus" label={t("Nouveau projet", "New project")} />
        </div>
      )}
    </>
  );
}
