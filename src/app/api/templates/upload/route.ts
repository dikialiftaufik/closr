import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getCurrentMember } from "@/db/auth";
import { uploadReportTemplate } from "@/db/m5-service";
import { createServerSupabaseClient } from "@/db/supabase-server";
import { MAX_TEMPLATE_FILE_BYTES } from "@/domain/reports";

export async function POST(request: Request) {
  const auth = await getCurrentMember();
  if (!auth) {
    return NextResponse.json(
      { ok: false, error: "Sesi belum aktif. Silakan masuk terlebih dahulu." },
      { status: 401 },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Permintaan unggah tidak valid." },
      { status: 400 },
    );
  }

  const file = formData.get("file");
  const rawName = formData.get("name");

  if (!(file instanceof File)) {
    return NextResponse.json(
      { ok: false, error: "Pilih file template berformat .xlsx terlebih dahulu." },
      { status: 400 },
    );
  }

  const fileName = file.name.toLowerCase();
  if (!fileName.endsWith(".xlsx")) {
    return NextResponse.json(
      {
        ok: false,
        error: "Hanya file Excel (.xlsx) yang didukung untuk template perusahaan.",
      },
      { status: 400 },
    );
  }

  if (file.size > MAX_TEMPLATE_FILE_BYTES) {
    return NextResponse.json(
      {
        ok: false,
        error: "Ukuran file template melebihi batas maksimal 2 MB.",
      },
      { status: 400 },
    );
  }

  const templateName =
    typeof rawName === "string" && rawName.trim().length > 0
      ? rawName.trim()
      : file.name.replace(/\.xlsx$/i, "");

  const buffer = Buffer.from(await file.arrayBuffer());
  const supabase = await createServerSupabaseClient();

  const res = await uploadReportTemplate(supabase, {
    orgId: auth.organization.id,
    actorUserId: auth.userId,
    name: templateName,
    buffer,
  });

  if (!res.ok) {
    return NextResponse.json({ ok: false, error: res.error }, { status: 400 });
  }

  revalidatePath("/templates");
  revalidatePath("/reports");
  revalidatePath("/audit");

  return NextResponse.json({ ok: true, data: res.data }, { status: 201 });
}
