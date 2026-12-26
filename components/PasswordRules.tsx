"use client";

import { missingRules } from "@/lib/password-policy";

// Petite ligne sous le champ du mot de passe, affichée seulement après un
// essai d'envoi raté : « Il manque : une majuscule, un chiffre. » Elle
// disparaît d'elle-même dès que tout est bon.
export function PasswordRules({ password, show, en }: { password: string; show: boolean; en?: boolean }) {
  const missing = missingRules(password, en);
  if (!show || missing.length === 0) return null;
  return (
    <div style={{ fontSize: 11.5, color: "var(--danger-text)", marginTop: 6 }}>
      {en ? `Missing: ${missing.join(", ")}.` : `Il manque : ${missing.join(", ")}.`}
    </div>
  );
}
