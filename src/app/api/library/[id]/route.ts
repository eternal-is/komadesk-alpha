import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { libraryItems } from "@/db/schema";
import { eq } from "drizzle-orm";
import { ensureSeeded } from "@/lib/bootstrap";
import { libraryPatchSchema } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureSeeded();
    const { id: idStr } = await context.params;
    const id = Number.parseInt(idStr, 10);
    if (!Number.isFinite(id)) {
      return NextResponse.json({ error: "Invalid library id" }, { status: 400 });
    }

    const body = await req.json();
    const parsed = libraryPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid update payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(libraryItems)
      .set(parsed.data)
      .where(eq(libraryItems.id, id))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Library item not found" }, { status: 404 });
    }

    return NextResponse.json({ item: updated });
  } catch (err) {
    console.error("PATCH /api/library/[id] error:", err);
    return NextResponse.json({ error: "Failed to update library item" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await ensureSeeded();
    const { id: idStr } = await context.params;
    const id = Number.parseInt(idStr, 10);
    if (!Number.isFinite(id)) {
      return NextResponse.json({ error: "Invalid library id" }, { status: 400 });
    }

    const [deleted] = await db
      .delete(libraryItems)
      .where(eq(libraryItems.id, id))
      .returning();

    if (!deleted) {
      return NextResponse.json({ error: "Library item not found" }, { status: 404 });
    }

    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    console.error("DELETE /api/library/[id] error:", err);
    return NextResponse.json({ error: "Failed to remove item" }, { status: 500 });
  }
}
