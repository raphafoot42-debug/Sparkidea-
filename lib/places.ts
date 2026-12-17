import type { MarketBusiness, PlaceInfo } from "./market-types";
import { distanceKm } from "./market-threat";

// ---------------------------------------------------------------------------
// Photos, note et horaires d'un concurrent, lus chez Google (Places API).
// OPTIONNEL : rien ne se passe tant que GOOGLE_PLACES_API_KEY n'est pas
// rempli dans Vercel (le client voit alors les boutons Google Maps et Site,
// qui ouvrent les photos et les avis chez Google). Aucune donnée n'est
// inventée : si Google ne trouve pas l'établissement à la bonne adresse, on
// n'affiche rien.
// Coût : un appel par concurrent ouvert, gardé 30 jours (règle de Google).
// ---------------------------------------------------------------------------

export const PLACES_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export function placesEnabled(): boolean {
  return !!process.env.GOOGLE_PLACES_API_KEY;
}

type PlacesResponse = {
  places?: {
    rating?: number;
    userRatingCount?: number;
    currentOpeningHours?: { openNow?: boolean };
    regularOpeningHours?: { weekdayDescriptions?: string[] };
    photos?: { name?: string }[];
    websiteUri?: string;
    googleMapsUri?: string;
    location?: { latitude?: number; longitude?: number };
  }[];
};

export async function fetchPlace(b: MarketBusiness): Promise<PlaceInfo | null> {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const body: Record<string, unknown> = {
      textQuery: `${b.name}, ${b.address}`,
      languageCode: "fr",
      regionCode: "FR",
      maxResultCount: 1,
    };
    if (typeof b.lat === "number" && typeof b.lng === "number") {
      body.locationBias = { circle: { center: { latitude: b.lat, longitude: b.lng }, radius: 300 } };
    }
    const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask":
          "places.rating,places.userRatingCount,places.currentOpeningHours.openNow,places.regularOpeningHours.weekdayDescriptions,places.photos.name,places.websiteUri,places.googleMapsUri,places.location",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      console.error("[places] Réponse Google", res.status);
      return null;
    }
    const data = (await res.json()) as PlacesResponse;
    const p = data.places?.[0];
    const at = new Date().toISOString();
    const empty: PlaceInfo = { rating: null, count: null, openNow: null, hours: [], photos: [], website: null, mapsUrl: null, at, found: false };
    if (!p) return empty;
    // Garde-fou : Google doit avoir trouvé l'établissement à moins de 400 m
    // de l'adresse officielle, sinon ce n'est probablement pas le bon.
    const pl = p.location;
    if (
      typeof b.lat === "number" &&
      typeof b.lng === "number" &&
      typeof pl?.latitude === "number" &&
      typeof pl?.longitude === "number" &&
      distanceKm({ lat: b.lat, lng: b.lng }, { lat: pl.latitude, lng: pl.longitude }) > 0.4
    ) {
      return empty;
    }
    return {
      rating: typeof p.rating === "number" ? p.rating : null,
      count: typeof p.userRatingCount === "number" ? p.userRatingCount : null,
      openNow: typeof p.currentOpeningHours?.openNow === "boolean" ? p.currentOpeningHours.openNow : null,
      hours: (p.regularOpeningHours?.weekdayDescriptions ?? []).filter((x): x is string => typeof x === "string").slice(0, 7),
      photos: (p.photos ?? [])
        .map((x) => x.name)
        .filter((x): x is string => typeof x === "string" && PHOTO_NAME.test(x))
        .slice(0, 3),
      website: typeof p.websiteUri === "string" && /^https?:\/\//.test(p.websiteUri) ? p.websiteUri : null,
      mapsUrl: typeof p.googleMapsUri === "string" && /^https:\/\//.test(p.googleMapsUri) ? p.googleMapsUri : null,
      at,
      found: true,
    };
  } catch (err) {
    console.error("[places] Lecture impossible :", err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const PHOTO_NAME = /^places\/[A-Za-z0-9_-]{10,300}\/photos\/[A-Za-z0-9_-]{10,600}$/;

export async function fetchPlacePhoto(name: string): Promise<Response | null> {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key || !PHOTO_NAME.test(name)) return null;
  try {
    const res = await fetch(
      `https://places.googleapis.com/v1/${name}/media?maxWidthPx=640&key=${encodeURIComponent(key)}`,
      { redirect: "follow", cache: "no-store" }
    );
    if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("image/")) return null;
    return res;
  } catch {
    return null;
  }
}
