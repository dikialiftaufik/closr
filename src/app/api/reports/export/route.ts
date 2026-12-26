import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentMember } from "@/db/auth";
import { exportReportFile } from "@/db/m5-service";
import { createServerSupabaseClient } from "@/db/supabase-server";
import { BUILTIN_REPORT_TYPES } from "@/domain/reports";

const exportQuerySchema = z.object({
  source: z.enum(["builtin", "custom"]).default("builtin"),
  builtinType: z.enum(BUILTIN_REPORT_TYPES).optional(),
  templateId: z.string().uuid().optional(),
  format: z.enum(["xlsx", "csv"]).default("xlsx"),
  period: z.string().optional(),
  costCenterId: z.string().uuid().optional(),
});

export async function GET(request: Request) {
  const auth = await getCurrentMember();
  if (!auth) {
    return NextResponse.json(
      { ok: false, error: "Sesi belum aktif. Silakan masuk terlebih dahulu." },
      { status: 401 },
    );
  }

  const url = new URL(request.url);
  const parsed = exportQuerySchema.safeParse({
    source: url.searchParams.get("source") ?? "builtin",
    builtinType: url.searchParams.get("builtinType") || undefined,
    templateId: url.searchParams.get("templateId") || undefined,
    format: url.searchParams.get("format") ?? "xlsx",
    period: url.searchParams.get("period") || undefined,
    costCenterId: url.searchParams.get("costCenterId") || undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Parameter ekspor laporan tidak valid." },
      { status: 400 },
    );
  }

  const supabase = await createServerSupabaseClient();
  const res = await exportReportFile(supabase, {
    orgId: auth.organization.id,
    companyName: auth.organization.name,
    actorUserId: auth.userId,
    source: parsed.data.source,
    builtinType: parsed.data.builtinType,
    templateId: parsed.data.templateId,
    format: parsed.data.source === "custom" ? "xlsx" : parsed.data.format,
    period: parsed.data.period ?? null,
    costCenterId: parsed.data.costCenterId ?? null,
  });

  if (!res.ok || !res.data) {
    return NextResponse.json(
      { ok: false, error: res.error ?? "Gagal mengekspor laporan." },
      { status: 400 },
    );
  }

  return new NextResponse(new Uint8Array(res.data.buffer), {
    status: 200,
    headers: {
      "Content-Type": res.data.contentType,
      "Content-Disposition": `attachment; filename="${res.data.fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
