import { headers } from "next/headers";
import { weatherLabel, type Weather } from "./weather-labels";

export type { Weather };

// Météo de l'Accueil (23/12), version de secours : la ville vient des
// en-têtes que Vercel ajoute à chaque visite (position approximative de
// l'adresse IP, « aux alentours »). Si le client accepte la localisation,
// la page la remplace par celle de son appareil (son village, voir
// HomeClient), la météo d'Open-Meteo (gratuit, sans clé). Gardée
// 30 minutes en cache. En cas de souci : rien ne s'affiche.


export async function weatherForVisitor(lang: string): Promise<Weather | null> {
  try {
    const h = headers();
    const lat = Number(h.get("x-vercel-ip-latitude"));
    const lon = Number(h.get("x-vercel-ip-longitude"));
    const rawCity = h.get("x-vercel-ip-city");
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) return null;
    const city = rawCity ? decodeURIComponent(rawCity) : "";
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&current=temperature_2m,weather_code`;
    const res = await fetch(url, { next: { revalidate: 1800 }, signal: AbortSignal.timeout(2500) });
    if (!res.ok) return null;
    const data = (await res.json()) as { current?: { temperature_2m?: number; weather_code?: number } };
    const temp = data.current?.temperature_2m;
    const code = data.current?.weather_code ?? -1;
    if (typeof temp !== "number") return null;
    return { city, temp: Math.round(temp), code, label: weatherLabel(code, lang), approx: true };
  } catch {
    return null;
  }
}
