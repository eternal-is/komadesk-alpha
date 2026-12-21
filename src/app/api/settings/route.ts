import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { readerSettings } from "@/db/schema";
import { eq } from "drizzle-orm";
import { ensureSeeded } from "@/lib/bootstrap";
import { DEFAULT_READER_SETTINGS, settingsPatchSchema } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureSeeded();
    const rows = await db
      .select()
      .from(readerSettings)
      .where(eq(readerSettings.id, 1))
      .limit(1);

    return NextResponse.json({ settings: rows[0] ?? DEFAULT_READER_SETTINGS });
  } catch (err) {
    console.error("GET /api/settings error:", err);
    return NextResponse.json({ error: "Failed to load settings" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    await ensureSeeded();
    const body = await req.json();
    const parsed = settingsPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid reader settings", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const [updated] = await db
      .insert(readerSettings)
      .values({
        id: 1,
        ...parsed.data,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: readerSettings.id,
        set: {
          ...parsed.data,
          updatedAt: new Date(),
        },
      })
      .returning();

    return NextResponse.json({ settings: updated });
  } catch (err) {
    console.error("PATCH /api/settings error:", err);
    return NextResponse.json({ error: "Failed to save settings" }, { status: 500 });
  }
}
