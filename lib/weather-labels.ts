// Libellés météo (codes WMO d'Open-Meteo). Fichier pur : serveur et navigateur.

export type Weather = { city: string; temp: number; label: string; code: number; approx?: boolean };

const LABELS: [number[], string, string][] = [
  [[0], "ensoleillé", "sunny"],
  [[1, 2], "éclaircies", "partly cloudy"],
  [[3], "nuageux", "cloudy"],
  [[45, 48], "brouillard", "fog"],
  [[51, 53, 55, 56, 57], "bruine", "drizzle"],
  [[61, 63, 65, 66, 67, 80, 81, 82], "pluie", "rain"],
  [[71, 73, 75, 77, 85, 86], "neige", "snow"],
  [[95, 96, 99], "orage", "storm"],
];

export function weatherLabel(code: number, lang: string): string {
  const row = LABELS.find(([codes]) => codes.includes(code));
  return row ? (lang === "en" ? row[2] : row[1]) : "";
}
