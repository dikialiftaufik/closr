import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentMember } from "@/db/auth";
import { generateApprovedInvoicePdf } from "@/db/m6-service";
import { createServerSupabaseClient } from "@/db/supabase-server";

const invoiceIdSchema = z.string().uuid();

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await getCurrentMember();
  if (!auth) {
    return NextResponse.json(
      { ok: false, error: "Sesi belum aktif. Silakan masuk terlebih dahulu." },
      { status: 401 },
    );
  }

  const { id } = await context.params;
  const parsedId = invoiceIdSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json(
      { ok: false, error: "ID invoice tidak valid." },
      { status: 400 },
    );
  }

  const supabase = await createServerSupabaseClient();
  const res = await generateApprovedInvoicePdf(supabase, {
    orgId: auth.organization.id,
    companyName: auth.organization.name,
    actorUserId: auth.userId,
    invoiceId: parsedId.data,
  });

  if (!res.ok || !res.data) {
    return NextResponse.json(
      { ok: false, error: res.error ?? "Gagal membuat PDF invoice." },
      { status: res.httpStatus ?? 400 },
    );
  }

  return new NextResponse(new Uint8Array(res.data.buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${res.data.fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
