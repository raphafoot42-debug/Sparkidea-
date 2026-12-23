/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  // En-têtes de sécurité envoyés avec chaque page.
  // - X-Frame-Options : empêche d'afficher le site dans une page piégée (clickjacking).
  // - X-Content-Type-Options : empêche le navigateur de « deviner » le type d'un fichier.
  // - Referrer-Policy : n'envoie que le nom du site aux autres sites, jamais l'adresse complète.
  // - Permissions-Policy : coupe la caméra (inutile) ; garde le micro pour
  //   la dictée vocale du chat IA, et la localisation pour la météo de
  //   l'Accueil (23/12), uniquement sur ce site.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), geolocation=(self), microphone=(self)" },
        ],
      },
      {
        // Liens de partage : contiennent des idées privées, jamais indexés.
        source: "/share/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
};

module.exports = nextConfig;
