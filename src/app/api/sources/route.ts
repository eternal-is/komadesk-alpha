import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { sources } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getAllSources, testAllSourcesHealth } from "@/lib/sources";
import { sourcePatchSchema } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ping = req.nextUrl.searchParams.get("ping") === "true";
    const rows = ping ? await testAllSourcesHealth() : await getAllSources();
    const order = ["mangahub", "mangageko", "mangakatana"];
    rows.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    return NextResponse.json({ sources: rows });
  } catch (err) {
    console.error("GET /api/sources error:", err);
    return NextResponse.json({ error: "Failed to load sources" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = sourcePatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid source configuration", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { id, enabled, baseUrl, apiUrl, refererUrl, authToken, customCookie } = parsed.data;
    const updateValues: Partial<typeof sources.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (enabled !== undefined) updateValues.enabled = enabled;
    if (baseUrl !== undefined) updateValues.baseUrl = baseUrl.replace(/\/$/, "");
    if (apiUrl !== undefined) updateValues.apiUrl = apiUrl;
    if (refererUrl !== undefined) updateValues.refererUrl = refererUrl;
    if (authToken !== undefined) updateValues.authToken = authToken ? authToken.trim() : null;
    if (customCookie !== undefined)
      updateValues.customCookie = customCookie ? customCookie.trim() : null;

    const [updated] = await db
      .update(sources)
      .set(updateValues)
      .where(eq(sources.id, id))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Source not found" }, { status: 404 });
    }

    return NextResponse.json({ source: updated });
  } catch (err) {
    console.error("PATCH /api/sources error:", err);
    return NextResponse.json({ error: "Failed to update source" }, { status: 500 });
  }
}
