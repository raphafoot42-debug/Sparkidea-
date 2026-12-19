"use client";

import { missingRules } from "@/lib/password-policy";

// Petite ligne sous le champ du mot de passe, affichée seulement après un
// essai d'envoi raté : « Il manque : une majuscule, un chiffre. » Elle
// disparaît d'elle-même dès que tout est bon.
export function PasswordRules({ password, show }: { password: string; show: boolean }) {
  const missing = missingRules(password);
  if (!show || missing.length === 0) return null;
  return (
    <div style={{ fontSize: 11.5, color: "var(--danger-text)", marginTop: 6 }}>
      Il manque : {missing.join(", ")}.
    </div>
  );
}
