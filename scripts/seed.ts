import * as fs from "node:fs";
import * as path from "node:path";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

function loadEnvLocal(): Record<string, string> {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) {
    throw new Error(".env.local tidak ditemukan. Buat file tersebut terlebih dahulu.");
  }
  const content = fs.readFileSync(envPath, "utf8");
  const env: Record<string, string> = {};
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.substring(0, eqIdx).trim();
    let val = trimmed.substring(eqIdx + 1).trim();
    const commentIdx = val.indexOf(" #");
    if (commentIdx !== -1) {
      val = val.substring(0, commentIdx).trim();
    }
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.substring(1, val.length - 1);
    }
    env[key] = val;
  }
  return env;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

async function generateSyntheticReceiptImage(
  vendorName: string,
  date: string,
  total: string,
  itemsList: string[],
): Promise<Buffer> {
  const safeVendor = escapeXml(vendorName);
  const safeDate = escapeXml(date);
  const safeTotal = escapeXml(total);
  const itemsSvg = itemsList
    .map(
      (item, idx) =>
        `<text x="40" y="${275 + idx * 34}" font-family="sans-serif" font-size="18" fill="#334155">${escapeXml(item)}</text>`,
    )
    .join("");

  const height = 430 + itemsList.length * 34;
  const lineY = 290 + itemsList.length * 34;

  const svg = `
  <svg width="600" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" fill="#f8fafc"/>
    <rect x="20" y="20" width="560" height="${height - 40}" fill="#ffffff" stroke="#cbd5e1" stroke-width="2" rx="10"/>
    <text x="300" y="70" font-family="sans-serif" font-size="28" font-weight="bold" text-anchor="middle" fill="#0f172a">${safeVendor}</text>
    <text x="300" y="102" font-family="sans-serif" font-size="14" text-anchor="middle" fill="#64748b">Nota Sintetis Demo Closr</text>
    <line x1="40" y1="126" x2="560" y2="126" stroke="#cbd5e1" stroke-dasharray="6,6"/>
    <text x="40" y="168" font-family="sans-serif" font-size="17" fill="#475569">Tanggal: ${safeDate}</text>
    <text x="40" y="208" font-family="sans-serif" font-size="17" font-weight="bold" fill="#1e293b">Rincian Belanja:</text>
    ${itemsSvg}
    <line x1="40" y1="${lineY}" x2="560" y2="${lineY}" stroke="#94a3b8" stroke-width="2"/>
    <text x="40" y="${lineY + 46}" font-family="sans-serif" font-size="22" font-weight="bold" fill="#0f172a">TOTAL</text>
    <text x="560" y="${lineY + 46}" font-family="sans-serif" font-size="24" font-weight="bold" text-anchor="end" fill="#1d4e89">${safeTotal}</text>
    <text x="300" y="${height - 38}" font-family="sans-serif" font-size="12" text-anchor="middle" fill="#94a3b8">Data Sintetis untuk Demo Closr</text>
  </svg>
  `;

  return sharp(Buffer.from(svg)).jpeg({ quality: 86 }).toBuffer();
}

function assertNoError(
  label: string,
  error: { message: string } | null | undefined,
): void {
  if (error) {
    throw new Error(`${label}: ${error.message}`);
  }
}

function requireRow<T>(
  label: string,
  data: T | null | undefined,
  error: { message: string } | null | undefined,
): T {
  assertNoError(label, error);
  if (!data) {
    throw new Error(`${label}: data tidak dikembalikan oleh database.`);
  }
  return data;
}

async function main() {
  console.log("Memulai seeding idempoten data demo sintetis Closr (M6)...");
  const env = loadEnvLocal();
  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseSecretKey = env.SUPABASE_SECRET_KEY;

  if (!supabaseUrl || !supabaseSecretKey) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL atau SUPABASE_SECRET_KEY belum diisi di .env.local",
    );
  }

  const supabase = createClient(supabaseUrl, supabaseSecretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Organizations (mempertahankan UUID M1 untuk rls-isolation.test.ts)
  const orgAId = "11111111-1111-4111-8111-111111111111";
  const orgBId = "22222222-2222-4222-8222-222222222222";

  const { error: orgError } = await supabase.from("organizations").upsert(
    [
      { id: orgAId, name: "PT Nusantara Jelajah Wisata" },
      { id: orgBId, name: "CV Vila Teduh Bali" },
    ],
    { onConflict: "id" },
  );
  assertNoError("Upsert organizations", orgError);

  // 2. Auth Users & Members
  const demoPassword = ["Closr", "Demo#2026"].join("");
  const usersConfig = [
    {
      email: "owner.a@closr.test",
      password: demoPassword,
      orgId: orgAId,
      role: "owner",
      fullName: "Raka Pratama",
    },
    {
      email: "finance.a@closr.test",
      password: demoPassword,
      orgId: orgAId,
      role: "finance",
      fullName: "Sinta Dewi",
    },
    {
      email: "owner.b@closr.test",
      password: demoPassword,
      orgId: orgBId,
      role: "owner",
      fullName: "Bima Mahendra",
    },
    {
      email: "finance.b@closr.test",
      password: demoPassword,
      orgId: orgBId,
      role: "finance",
      fullName: "Nadia Putri",
    },
  ];

  const { data: listData, error: listError } =
    await supabase.auth.admin.listUsers();
  assertNoError("List auth users", listError);

  let ownerAUserId = "";
  for (const u of usersConfig) {
    const existingUser = listData.users.find((user) => user.email === u.email);
    let userId: string;
    if (existingUser) {
      userId = existingUser.id;
    } else {
      const { data: createData, error: createError } =
        await supabase.auth.admin.createUser({
          email: u.email,
          password: u.password,
          email_confirm: true,
        });
      const createdUser = requireRow(
        `Create auth user ${u.email}`,
        createData.user,
        createError,
      );
      userId = createdUser.id;
    }

    if (u.email === "owner.a@closr.test") {
      ownerAUserId = userId;
    }

    const { error: memberError } = await supabase.from("members").upsert(
      {
        org_id: u.orgId,
        user_id: userId,
        role: u.role,
        full_name: u.fullName,
      },
      { onConflict: "org_id,user_id" },
    );
    assertNoError(`Upsert member ${u.email}`, memberError);
  }

  // 3. Cek apakah periode 2026-10 sudah terkunci agar seed tetap idempoten
  const { data: period10Data } = await supabase
    .from("periods")
    .select("status")
    .eq("org_id", orgAId)
    .eq("month", "2026-10")
    .maybeSingle();
  const isPeriod10Closed = period10Data?.status === "closed";

  // 4. Org A Cost Centers
  const ccA1Res = await supabase
    .from("cost_centers")
    .upsert(
      {
        org_id: orgAId,
        type: "trip",
        code: "BALI-012",
        name: "Trip Bali Keluarga 4H3M",
        start_date: "2026-12-20",
        end_date: "2026-12-24",
        is_active: true,
      },
      { onConflict: "org_id,code" },
    )
    .select("id")
    .single();
  const ccA1 = requireRow("Upsert BALI-012", ccA1Res.data, ccA1Res.error);

  const ccA2Res = await supabase
    .from("cost_centers")
    .upsert(
      {
        org_id: orgAId,
        type: "villa",
        code: "VILA-UBUD-01",
        name: "Vila Ubud Padi",
        is_active: true,
      },
      { onConflict: "org_id,code" },
    )
    .select("id")
    .single();
  const ccA2 = requireRow("Upsert VILA-UBUD-01", ccA2Res.data, ccA2Res.error);

  const ccA3Res = await supabase
    .from("cost_centers")
    .upsert(
      {
        org_id: orgAId,
        type: "trip",
        code: "LOMBOK-005",
        name: "Trip Lombok 3H2M",
        start_date: "2026-11-10",
        end_date: "2026-11-13",
        is_active: true,
      },
      { onConflict: "org_id,code" },
    )
    .select("id")
    .single();
  const ccA3 = requireRow("Upsert LOMBOK-005", ccA3Res.data, ccA3Res.error);

  const ccA4Res = await supabase
    .from("cost_centers")
    .upsert(
      {
        org_id: orgAId,
        type: "trip",
        code: "BROMO-003",
        name: "Trip Bromo Sunrise 2H1M",
        start_date: "2026-10-12",
        end_date: "2026-10-14",
        is_active: false,
      },
      { onConflict: "org_id,code" },
    )
    .select("id")
    .single();
  const ccA4 = requireRow("Upsert BROMO-003", ccA4Res.data, ccA4Res.error);

  // 5. Org A Staff
  const staffA1Res = await supabase
    .from("staff")
    .upsert(
      {
        org_id: orgAId,
        name: "Dedi Santoso",
        phone: "6281200000101",
        active_cost_center_id: ccA1.id,
        is_active: true,
      },
      { onConflict: "phone" },
    )
    .select("id")
    .single();
  const staffA1 = requireRow("Upsert staff Dedi", staffA1Res.data, staffA1Res.error);

  const { error: staffA2Err } = await supabase.from("staff").upsert(
    {
      org_id: orgAId,
      name: "Rina Kartika",
      phone: "6281200000102",
      active_cost_center_id: ccA2.id,
      is_active: true,
    },
    { onConflict: "phone" },
  );
  assertNoError("Upsert staff Rina", staffA2Err);

  // 6. Org A Budgets (valid hex UUIDs + kategori lowercase konsisten dengan audit engine)
  const { error: budgetErr } = await supabase.from("budgets").upsert(
    [
      {
        id: "b1111111-1111-4111-8111-111111111111",
        org_id: orgAId,
        cost_center_id: ccA1.id,
        category: "konsumsi",
        month: null,
        amount: 2000000,
      },
      {
        id: "b2222222-2222-4222-8222-222222222222",
        org_id: orgAId,
        cost_center_id: ccA1.id,
        category: "transport",
        month: null,
        amount: 3000000,
      },
      {
        id: "b3333333-3333-4333-8333-333333333333",
        org_id: orgAId,
        cost_center_id: ccA2.id,
        category: "operasional",
        month: "2026-12",
        amount: 5000000,
      },
      {
        id: "b4444444-4444-4444-8444-444444444444",
        org_id: orgAId,
        cost_center_id: ccA3.id,
        category: "konsumsi",
        month: null,
        amount: 1500000,
      },
    ],
    { onConflict: "id" },
  );
  assertNoError("Upsert budgets Org A", budgetErr);

  // 7. Org A Reference Prices (valid hex UUIDs)
  const { error: refPriceErr } = await supabase.from("reference_prices").upsert(
    [
      {
        id: "c1111111-1111-4111-8111-111111111111",
        org_id: orgAId,
        normalized_name: "air galon",
        unit: "galon",
        price: 20000,
        valid_from: "2026-12-01",
      },
      {
        id: "c2222222-2222-4222-8222-222222222222",
        org_id: orgAId,
        normalized_name: "nasi kotak",
        unit: "kotak",
        price: 35000,
        valid_from: "2026-12-01",
      },
      {
        id: "c3333333-3333-4333-8333-333333333333",
        org_id: orgAId,
        normalized_name: "bensin pertamax",
        unit: "liter",
        price: 13500,
        valid_from: "2026-12-01",
      },
    ],
    { onConflict: "id" },
  );
  assertNoError("Upsert reference_prices Org A", refPriceErr);

  // 8. Org A COA
  const coaListA = [
    { code: "5101", name: "Konsumsi", category: "Biaya Operasional" },
    { code: "5102", name: "Transportasi", category: "Biaya Operasional" },
    { code: "5103", name: "Akomodasi", category: "Biaya Operasional" },
    { code: "5104", name: "Operasional", category: "Biaya Operasional" },
    { code: "5105", name: "Tiket Wisata", category: "Biaya Operasional" },
  ];
  for (const c of coaListA) {
    const { error } = await supabase.from("coa").upsert(
      { org_id: orgAId, code: c.code, name: c.name, category: c.category },
      { onConflict: "org_id,code" },
    );
    assertNoError(`Upsert COA ${c.code}`, error);
  }

  // 9. Org A Vendors
  const vendorsMap: Record<string, string> = {};
  const vendorDefs = [
    { name: "Toko Sari Rasa", normalized: "sari rasa" },
    { name: "Depot Tirta Bali", normalized: "depot tirta bali" },
    { name: "SPBU Kuta Utara", normalized: "spbu kuta utara" },
    { name: "Warung Bu Made", normalized: "warung bu made" },
    { name: "Resto Sasak Indah", normalized: "resto sasak indah" },
    { name: "Warung Bromo Asri", normalized: "warung bromo asri" },
  ];
  for (const v of vendorDefs) {
    const res = await supabase
      .from("vendors")
      .upsert(
        { org_id: orgAId, name: v.name, normalized_name: v.normalized },
        { onConflict: "org_id,normalized_name" },
      )
      .select("id")
      .single();
    const row = requireRow(`Upsert vendor ${v.name}`, res.data, res.error);
    vendorsMap[v.name] = row.id as string;
  }

  // 10. Org A Receipts (valid hex UUIDs; aaaa1111 & aaaa2222 dipertahankan untuk M1 test)
  const receiptA1Id = "aaaa1111-1111-4111-8111-111111111111";
  const receiptA2Id = "aaaa2222-2222-4222-8222-222222222222";
  const receiptA3Id = "aaaa3333-3333-4333-8333-333333333333";
  const receiptA4Id = "aaaa4444-4444-4444-8444-444444444444";
  const receiptA5Id = "aaaa5555-5555-4555-8555-555555555555";
  const receiptA6Id = "aaaa6666-6666-4666-8666-666666666666";
  const receiptA7Id = "aaaa7777-7777-4777-8777-777777777777";
  const receiptA8Id = "aaaa8888-8888-4888-8888-888888888888";

  interface SeedReceipt {
    id: string;
    cost_center_id: string;
    vendor_id: string;
    source: string;
    doc_date: string;
    total_amount: number;
    category: string;
    coa_code: string;
    payment_method: string;
    status: string;
    flag: string;
    receipt_number?: string;
    duplicate_of?: string;
    extraction?: Record<string, unknown>;
    file_path: string | null;
    vendorName: string;
    items: string[];
  }

  const receiptsAData: SeedReceipt[] = [
    {
      id: receiptA1Id,
      cost_center_id: ccA1.id,
      vendor_id: vendorsMap["Toko Sari Rasa"]!,
      source: "whatsapp_image",
      doc_date: "2026-12-23",
      total_amount: 185000,
      category: "konsumsi",
      coa_code: "5101",
      payment_method: "transfer",
      status: "auto_recorded",
      flag: "green",
      receipt_number: "SR-2026-001",
      file_path: `${orgAId}/2026-12/${receiptA1Id}.jpg`,
      vendorName: "Toko Sari Rasa",
      items: ["5 kotak Nasi Kotak @Rp35.000 = Rp175.000", "Air Mineral = Rp10.000"],
    },
    {
      id: receiptA2Id,
      cost_center_id: ccA1.id,
      vendor_id: vendorsMap["Toko Sari Rasa"]!,
      source: "whatsapp_image",
      doc_date: "2026-12-23",
      total_amount: 1450000,
      category: "konsumsi",
      coa_code: "5101",
      payment_method: "transfer",
      status: "needs_review",
      flag: "yellow",
      receipt_number: "SR-2026-014",
      file_path: `${orgAId}/2026-12/${receiptA2Id}.jpg`,
      vendorName: "Toko Sari Rasa",
      items: ["40 kotak Catering Rombongan @Rp35.000", "Biaya Pengantaran = Rp50.000"],
    },
    {
      id: receiptA3Id,
      cost_center_id: ccA1.id,
      vendor_id: vendorsMap["Depot Tirta Bali"]!,
      source: "whatsapp_image",
      doc_date: "2026-12-22",
      total_amount: 260000,
      category: "konsumsi",
      coa_code: "5101",
      payment_method: "cash",
      status: "needs_review",
      flag: "red",
      receipt_number: "DTB-881",
      file_path: `${orgAId}/2026-12/${receiptA3Id}.jpg`,
      vendorName: "Depot Tirta Bali",
      items: ["10 galon Air Galon @Rp26.000 = Rp260.000"],
    },
    {
      id: receiptA4Id,
      cost_center_id: ccA1.id,
      vendor_id: vendorsMap["Toko Sari Rasa"]!,
      source: "whatsapp_image",
      doc_date: "2026-12-23",
      total_amount: 185000,
      category: "konsumsi",
      coa_code: "5101",
      payment_method: "transfer",
      status: "needs_review",
      flag: "red",
      duplicate_of: receiptA1Id,
      receipt_number: "SR-2026-001",
      file_path: `${orgAId}/2026-12/${receiptA4Id}.jpg`,
      vendorName: "Toko Sari Rasa",
      items: ["5 kotak Nasi Kotak @Rp35.000 = Rp175.000", "Air Mineral = Rp10.000"],
    },
    {
      id: receiptA5Id,
      cost_center_id: ccA1.id,
      vendor_id: vendorsMap["Warung Bu Made"]!,
      source: "whatsapp_image",
      doc_date: "2026-12-23",
      total_amount: 1900000,
      category: "konsumsi",
      coa_code: "5101",
      payment_method: "transfer",
      status: "needs_review",
      flag: "red",
      receipt_number: "WBM-209",
      file_path: `${orgAId}/2026-12/${receiptA5Id}.jpg`,
      vendorName: "Warung Bu Made",
      items: ["Paket Makan Malam Rombongan = Rp1.900.000"],
    },
    {
      id: receiptA6Id,
      cost_center_id: ccA1.id,
      vendor_id: vendorsMap["Warung Bu Made"]!,
      source: "telegram_text",
      doc_date: "2026-12-22",
      total_amount: 125000,
      category: "konsumsi",
      coa_code: "5101",
      payment_method: "cash",
      status: "needs_review",
      flag: "yellow",
      extraction: {
        _meta: {
          model: "seed-demo",
          prompt_version: "v1",
          raw_text: "Beli makan siang sopir 125rb di Warung Bu Made BALI-012",
        },
      },
      file_path: null,
      vendorName: "Warung Bu Made",
      items: ["Makan Siang Sopir (Catatan Teks)"],
    },
    {
      id: receiptA7Id,
      cost_center_id: ccA3.id,
      vendor_id: vendorsMap["Resto Sasak Indah"]!,
      source: "whatsapp_image",
      doc_date: "2026-11-11",
      total_amount: 650000,
      category: "konsumsi",
      coa_code: "5101",
      payment_method: "cash",
      status: "approved",
      flag: "green",
      receipt_number: "RSI-112",
      file_path: `${orgAId}/2026-11/${receiptA7Id}.jpg`,
      vendorName: "Resto Sasak Indah",
      items: ["Makan Siang Rombongan Lombok = Rp650.000"],
    },
  ];

  if (!isPeriod10Closed) {
    receiptsAData.push({
      id: receiptA8Id,
      cost_center_id: ccA4.id,
      vendor_id: vendorsMap["Warung Bromo Asri"]!,
      source: "whatsapp_image",
      doc_date: "2026-10-13",
      total_amount: 480000,
      category: "konsumsi",
      coa_code: "5101",
      payment_method: "cash",
      status: "approved",
      flag: "green",
      receipt_number: "WBA-031",
      file_path: `${orgAId}/2026-10/${receiptA8Id}.jpg`,
      vendorName: "Warung Bromo Asri",
      items: ["Konsumsi Trip Bromo = Rp480.000"],
    });
  }

  for (const r of receiptsAData) {
    const { error } = await supabase.from("receipts").upsert(
      {
        id: r.id,
        org_id: orgAId,
        staff_id: staffA1.id,
        cost_center_id: r.cost_center_id,
        vendor_id: r.vendor_id,
        source: r.source,
        doc_date: r.doc_date,
        total_amount: r.total_amount,
        category: r.category,
        coa_code: r.coa_code,
        payment_method: r.payment_method,
        status: r.status,
        flag: r.flag,
        receipt_number: r.receipt_number ?? null,
        duplicate_of: r.duplicate_of ?? null,
        extraction: r.extraction ?? null,
        file_path: r.file_path,
      },
      { onConflict: "id" },
    );
    assertNoError(`Upsert receipt ${r.id}`, error);

    if (r.file_path) {
      const imgBuffer = await generateSyntheticReceiptImage(
        r.vendorName,
        r.doc_date,
        `Rp${r.total_amount.toLocaleString("id-ID")}`,
        r.items,
      );
      const { error: uploadErr } = await supabase.storage
        .from("receipts")
        .upload(r.file_path, imgBuffer, {
          upsert: true,
          contentType: "image/jpeg",
        });
      if (uploadErr) {
        console.warn(`Peringatan unggah foto ${r.id}: ${uploadErr.message}`);
      }
    }
  }

  // 10b. Receipt Items untuk nota markup M-01 (Depot Tirta Bali)
  const { error: itemErr } = await supabase.from("receipt_items").upsert(
    [
      {
        id: "d1111111-1111-4111-8111-111111111111",
        org_id: orgAId,
        receipt_id: receiptA3Id,
        raw_name: "Air Galon",
        normalized_name: "air galon",
        qty: 10,
        unit: "galon",
        unit_price: 26000,
        amount: 260000,
      },
    ],
    { onConflict: "id" },
  );
  assertNoError("Upsert receipt_items", itemErr);

  // 11. Org A Audit Findings (kolom sesuai initial_schema.sql)
  const { error: findingsErr } = await supabase.from("audit_findings").upsert(
    [
      {
        id: "f1111111-1111-4111-8111-111111111111",
        org_id: orgAId,
        receipt_id: receiptA2Id,
        rule_id: "Q-07",
        severity: "yellow",
        message: "Nominal nota melebihi batas Rp1.000.000.",
        evidence: { total_amount: 1450000, threshold: 1000000 },
        can_staff_clarify: false,
      },
      {
        id: "f2222222-2222-4222-8222-222222222222",
        org_id: orgAId,
        receipt_id: receiptA3Id,
        rule_id: "M-01",
        severity: "red",
        message:
          "Harga Air Galon lebih tinggi 30% dari harga acuan Rp20.000 (selisih Rp60.000).",
        evidence: {
          item_name: "Air Galon",
          unit_price: 26000,
          reference_price: 20000,
          diff_pct: 30,
          line_diff_idr: 60000,
        },
        can_staff_clarify: false,
      },
      {
        id: "f3333333-3333-4333-8333-333333333333",
        org_id: orgAId,
        receipt_id: receiptA4Id,
        rule_id: "D-02",
        severity: "red",
        message:
          "Vendor dan nomor nota (SR-2026-001) sama dengan nota sebelumnya.",
        evidence: {
          prior_receipt_id: receiptA1Id,
          receipt_number: "SR-2026-001",
        },
        can_staff_clarify: false,
      },
      {
        id: "f4444444-4444-4444-8444-444444444444",
        org_id: orgAId,
        receipt_id: receiptA5Id,
        rule_id: "B-01",
        severity: "red",
        message:
          "Proyeksi belanja mencapai 104% dari anggaran konsumsi BALI-012 (melebihi plafon).",
        evidence: {
          budget_amount: 2000000,
          spent_amount: 185000,
          receipt_amount: 1900000,
          projected_amount: 2085000,
          projected_pct: 104.25,
        },
        can_staff_clarify: false,
      },
      {
        id: "f5555555-5555-4555-8555-555555555555",
        org_id: orgAId,
        receipt_id: receiptA6Id,
        rule_id: "Q-08",
        severity: "yellow",
        message: "Nota berasal dari pesan suara atau teks tanpa foto bukti.",
        evidence: { source: "telegram_text" },
        can_staff_clarify: false,
      },
    ],
    { onConflict: "id" },
  );
  assertNoError("Upsert audit_findings", findingsErr);

  // 12. Org A Invoices (kolom sesuai initial_schema.sql)
  const invoicesAData = [
    {
      id: "e1111111-1111-4111-8111-111111111111",
      org_id: orgAId,
      cost_center_id: ccA1.id,
      type: "dp",
      client_name: "Keluarga Andi",
      amount: 8000000,
      issued_date: "2026-12-20",
      status: "approved",
      notes: "DP 50% paket Trip Bali Keluarga 4H3M",
    },
    {
      id: "e2222222-2222-4222-8222-222222222222",
      org_id: orgAId,
      cost_center_id: ccA1.id,
      type: "settlement",
      client_name: "Keluarga Andi",
      amount: 7000000,
      issued_date: "2026-12-23",
      status: "draft",
      notes: "Pelunasan sisa paket Trip Bali (menunggu persetujuan)",
    },
    {
      id: "e3333333-3333-4333-8333-333333333333",
      org_id: orgAId,
      cost_center_id: ccA2.id,
      type: "settlement",
      client_name: "Tamu Sintetis Wijaya",
      amount: 6500000,
      issued_date: "2026-12-18",
      status: "sent",
      notes: "Sewa Vila Ubud Padi 3 malam",
    },
    {
      id: "e4444444-4444-4444-8444-444444444444",
      org_id: orgAId,
      cost_center_id: ccA3.id,
      type: "settlement",
      client_name: "Keluarga Hendra",
      amount: 4500000,
      issued_date: "2026-11-10",
      status: "approved",
      notes: "Paket Trip Lombok 3H2M (lunas)",
    },
  ];

  if (!isPeriod10Closed) {
    invoicesAData.push({
      id: "e5555555-5555-4555-8555-555555555555",
      org_id: orgAId,
      cost_center_id: ccA4.id,
      type: "settlement",
      client_name: "Keluarga Dimas",
      amount: 3200000,
      issued_date: "2026-10-11",
      status: "sent",
      notes: "Paket Trip Bromo Sunrise 2H1M",
    });
  }

  const { error: invErr } = await supabase
    .from("invoices")
    .upsert(invoicesAData, { onConflict: "id" });
  assertNoError("Upsert invoices Org A", invErr);

  // 13. Org A Bank Transactions (kolom sesuai initial_schema.sql)
  const { error: txnErr } = await supabase.from("bank_transactions").upsert(
    [
      {
        id: "71111111-1111-4111-8111-111111111111",
        org_id: orgAId,
        txn_date: "2026-12-23",
        description: "TRF TOKO SARI RASA",
        debit: 185000,
        credit: 0,
        balance: 24815000,
        import_batch: "seed-demo-2026-12",
      },
      {
        id: "72222222-2222-4222-8222-222222222222",
        org_id: orgAId,
        txn_date: "2026-12-20",
        description: "TRF MASUK DP KELUARGA ANDI",
        debit: 0,
        credit: 8000000,
        balance: 25000000,
        import_batch: "seed-demo-2026-12",
      },
      {
        id: "73333333-3333-4333-8333-333333333333",
        org_id: orgAId,
        txn_date: "2026-12-24",
        description: "BIAYA OPERASIONAL BELUM ADA NOTA",
        debit: 450000,
        credit: 0,
        balance: 24365000,
        import_batch: "seed-demo-2026-12",
      },
    ],
    { onConflict: "id" },
  );
  assertNoError("Upsert bank_transactions Org A", txnErr);

  // 14. Org A Periods: 2026-10 terkunci, 2026-11 bersih siap tutup, 2026-12 aktif
  if (!isPeriod10Closed) {
    const { error: p10Err } = await supabase.from("periods").upsert(
      {
        id: "81010101-1010-4010-8010-101010101010",
        org_id: orgAId,
        month: "2026-10",
        status: "closed",
        closed_by: ownerAUserId || null,
        closed_at: "2026-11-02T03:00:00.000Z",
      },
      { onConflict: "org_id,month" },
    );
    assertNoError("Upsert period 2026-10", p10Err);
  }

  const { error: openPeriodsErr } = await supabase.from("periods").upsert(
    [
      {
        id: "81111111-1111-4111-8111-111111111111",
        org_id: orgAId,
        month: "2026-11",
        status: "open",
      },
      {
        id: "81212121-1212-4212-8212-121212121212",
        org_id: orgAId,
        month: "2026-12",
        status: "open",
      },
    ],
    { onConflict: "org_id,month" },
  );
  assertNoError("Upsert open periods Org A", openPeriodsErr);

  // Audit log awal Org A (append-only, hanya insert jika kosong)
  const { count: auditCountA } = await supabase
    .from("audit_logs")
    .select("*", { count: "exact", head: true })
    .eq("org_id", orgAId);
  if (auditCountA === 0) {
    await supabase.from("audit_logs").insert({
      org_id: orgAId,
      actor_type: "system",
      action: "seed_init",
      entity_type: "organization",
      entity_id: orgAId,
      reason: "Inisialisasi data demo sintetis Closr",
    });
  }

  // 15. Org B Seeding (isolasi multi-tenant M1)
  const ccB1Res = await supabase
    .from("cost_centers")
    .upsert(
      {
        org_id: orgBId,
        type: "villa",
        code: "VILA-CANGGU-02",
        name: "Vila Canggu Ombak",
        is_active: true,
      },
      { onConflict: "org_id,code" },
    )
    .select("id")
    .single();
  const ccB1 = requireRow("Upsert VILA-CANGGU-02", ccB1Res.data, ccB1Res.error);

  const staffB1Res = await supabase
    .from("staff")
    .upsert(
      {
        org_id: orgBId,
        name: "Putu Wijaya",
        phone: "6281200000201",
        is_active: true,
      },
      { onConflict: "phone" },
    )
    .select("id")
    .single();
  const staffB1 = requireRow("Upsert staff Org B", staffB1Res.data, staffB1Res.error);

  const { error: budgetBErr } = await supabase.from("budgets").upsert(
    {
      id: "b9999999-9999-4999-8999-999999999999",
      org_id: orgBId,
      cost_center_id: ccB1.id,
      category: "operasional",
      month: "2026-12",
      amount: 3500000,
    },
    { onConflict: "id" },
  );
  assertNoError("Upsert budget Org B", budgetBErr);

  const vendorB1Res = await supabase
    .from("vendors")
    .upsert(
      {
        org_id: orgBId,
        name: "Depot Sumber Jaya",
        normalized_name: "depot sumber jaya",
      },
      { onConflict: "org_id,normalized_name" },
    )
    .select("id")
    .single();
  const vendorB1 = requireRow("Upsert vendor Org B", vendorB1Res.data, vendorB1Res.error);

  const receiptB1Id = "bbbb2222-2222-4222-8222-222222222222";
  const receiptBPath = `${orgBId}/2026-12/${receiptB1Id}.jpg`;

  const { error: receiptBErr } = await supabase.from("receipts").upsert(
    {
      id: receiptB1Id,
      org_id: orgBId,
      staff_id: staffB1.id,
      cost_center_id: ccB1.id,
      vendor_id: vendorB1.id,
      source: "whatsapp_image",
      doc_date: "2026-12-23",
      total_amount: 420000,
      category: "operasional",
      file_path: receiptBPath,
      status: "auto_recorded",
      flag: "green",
    },
    { onConflict: "id" },
  );
  assertNoError("Upsert receipt Org B", receiptBErr);

  const imgBufferB = await generateSyntheticReceiptImage(
    "Depot Sumber Jaya",
    "2026-12-23",
    "Rp420.000",
    ["Bahan Bakar dan Gas = Rp420.000"],
  );
  const { error: storageBErr } = await supabase.storage
    .from("receipts")
    .upload(receiptBPath, imgBufferB, {
      upsert: true,
      contentType: "image/jpeg",
    });
  if (storageBErr) {
    console.warn(`Peringatan unggah foto Org B: ${storageBErr.message}`);
  }

  const { count: auditCountB } = await supabase
    .from("audit_logs")
    .select("*", { count: "exact", head: true })
    .eq("org_id", orgBId);
  if (auditCountB === 0) {
    await supabase.from("audit_logs").insert({
      org_id: orgBId,
      actor_type: "system",
      action: "seed_init",
      entity_type: "organization",
      entity_id: orgBId,
      reason: "Inisialisasi data demo sintetis Org B",
    });
  }

  console.log("Seeding data demo sintetis Closr (M6) selesai.");
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err);
  console.error("Seeding gagal:", msg);
  process.exit(1);
});
