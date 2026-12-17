import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { fetchPlacePhoto, PHOTO_NAME } from "@/lib/places";
import { rateLimit } from "@/lib/rate-limit";
import { hasDashboardAccess } from "@/lib/trial";

// Photo d'un concurrent, servie par le site (la clé Google ne part jamais
// au navigateur). Réservée aux clients connectés.
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser();
    if (!hasDashboardAccess(user)) return new NextResponse(null, { status: 403 });
    const name = req.nextUrl.searchParams.get("n") ?? "";
    if (!PHOTO_NAME.test(name)) return new NextResponse(null, { status: 400 });
    const limited = await rateLimit(`market-photo:${user.id}`, 300, 24 * 3600);
    if (!limited.ok) return new NextResponse(null, { status: 429 });
    const res = await fetchPlacePhoto(name);
    if (!res || !res.body) return new NextResponse(null, { status: 404 });
    return new NextResponse(res.body, {
      headers: {
        "Content-Type": res.headers.get("content-type") ?? "image/jpeg",
        "Cache-Control": "private, max-age=604800",
      },
    });
  } catch {
    return new NextResponse(null, { status: 401 });
  }
}
