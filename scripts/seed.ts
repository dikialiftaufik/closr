import * as fs from 'fs';
import * as path from 'path';
import { createClient } from '@supabase/supabase-js';

// Helper to parse .env.local safely (stripping trailing comments # ...)
function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) {
    throw new Error('.env.local not found. Please create it first.');
  }
  const content = fs.readFileSync(envPath, 'utf8');
  const env: Record<string, string> = {};
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.substring(0, eqIdx).trim();
    let val = trimmed.substring(eqIdx + 1).trim();
    // Strip trailing comment e.g. value # comment
    const commentIdx = val.indexOf(' #');
    if (commentIdx !== -1) {
      val = val.substring(0, commentIdx).trim();
    }
    // Remove surrounding quotes if any
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.substring(1, val.length - 1);
    }
    env[key] = val;
  }
  return env;
}

async function main() {
  console.log('Starting idempotent seeding for Closr M1...');
  const env = loadEnvLocal();
  const supabaseUrl = env['NEXT_PUBLIC_SUPABASE_URL'];
  const supabaseSecretKey = env['SUPABASE_SECRET_KEY'];

  if (!supabaseUrl || !supabaseSecretKey) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local');
  }

  const supabase = createClient(supabaseUrl, supabaseSecretKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  // 1. Organizations
  const orgAId = '11111111-1111-4111-8111-111111111111';
  const orgBId = '22222222-2222-4222-8222-222222222222';

  console.log('Upserting organizations...');
  const { error: orgError } = await supabase.from('organizations').upsert([
    { id: orgAId, name: 'PT Nusantara Jelajah Wisata' },
    { id: orgBId, name: 'CV Vila Teduh Bali' }
  ], { onConflict: 'id' });

  if (orgError) throw new Error(`Failed to upsert organizations: ${orgError.message}`);

  // 2. Auth Users & Members
  const usersConfig = [
    { email: 'owner.a@closr.test', password: 'ClosrDemo#2026', orgId: orgAId, role: 'owner', fullName: 'Raka Pratama' },
    { email: 'finance.a@closr.test', password: 'ClosrDemo#2026', orgId: orgAId, role: 'finance', fullName: 'Sinta Dewi' },
    { email: 'owner.b@closr.test', password: 'ClosrDemo#2026', orgId: orgBId, role: 'owner', fullName: 'Bima Mahendra' },
    { email: 'finance.b@closr.test', password: 'ClosrDemo#2026', orgId: orgBId, role: 'finance', fullName: 'Nadia Putri' }
  ];

  console.log('Ensuring auth users and members...');
  for (const u of usersConfig) {
    let userId: string | undefined;

    // Check existing auth users via admin API
    const { data: listData, error: listError } = await supabase.auth.admin.listUsers();
    if (listError) throw new Error(`Failed to list users: ${listError.message}`);

    const existingUser = listData.users.find((user) => user.email === u.email);
    if (existingUser) {
      userId = existingUser.id;
    } else {
      const { data: createData, error: createError } = await supabase.auth.admin.createUser({
        email: u.email,
        password: u.password,
        email_confirm: true
      });
      if (createError) throw new Error(`Failed to create user ${u.email}: ${createError.message}`);
      userId = createData.user.id;
    }

    // Upsert member
    const { error: memberError } = await supabase.from('members').upsert({
      org_id: u.orgId,
      user_id: userId,
      role: u.role,
      full_name: u.fullName
    }, { onConflict: 'org_id,user_id' });

    if (memberError) throw new Error(`Failed to upsert member ${u.email}: ${memberError.message}`);
  }

  // 3. Org A Data
  console.log('Seeding Org A data...');
  const { data: ccA1, error: ccA1Err } = await supabase.from('cost_centers').upsert({
    org_id: orgAId,
    type: 'trip',
    code: 'BALI-012',
    name: 'Trip Bali Keluarga 4H3M',
    start_date: '2026-12-20',
    end_date: '2026-12-24',
    is_active: true
  }, { onConflict: 'org_id,code' }).select('id').single();
  if (ccA1Err) throw new Error(`ccA1Err: ${ccA1Err.message}`);

  const { data: ccA2, error: ccA2Err } = await supabase.from('cost_centers').upsert({
    org_id: orgAId,
    type: 'villa',
    code: 'VILA-UBUD-01',
    name: 'Vila Ubud Padi',
    is_active: true
  }, { onConflict: 'org_id,code' }).select('id').single();
  if (ccA2Err) throw new Error(`ccA2Err: ${ccA2Err.message}`);

  const { data: staffA, error: staffAErr } = await supabase.from('staff').upsert({
    org_id: orgAId,
    name: 'Dedi Santoso',
    phone: '6281200000101',
    active_cost_center_id: ccA1.id,
    is_active: true
  }, { onConflict: 'phone' }).select('id').single();
  if (staffAErr) throw new Error(`staffAErr: ${staffAErr.message}`);

  // Budgets Org A
  await supabase.from('budgets').upsert({
    org_id: orgAId,
    cost_center_id: ccA1.id,
    category: 'Konsumsi',
    amount: 2000000
  }, { onConflict: 'org_id,cost_center_id,category,month' });

  await supabase.from('budgets').upsert({
    org_id: orgAId,
    cost_center_id: ccA2.id,
    category: 'Operasional',
    month: '2026-12',
    amount: 5000000
  }, { onConflict: 'org_id,cost_center_id,category,month' });

  // Reference prices Org A
  await supabase.from('reference_prices').upsert({
    org_id: orgAId,
    normalized_name: 'air galon',
    unit: 'galon',
    price: 20000,
    valid_from: '2026-12-01'
  }, { onConflict: 'org_id,normalized_name,unit,valid_from' });

  // COA Org A
  const coaListA = [
    { code: '5101', name: 'Konsumsi', category: 'Biaya Operasional' },
    { code: '5102', name: 'Transportasi', category: 'Biaya Operasional' },
    { code: '5103', name: 'Akomodasi', category: 'Biaya Operasional' },
    { code: '5104', name: 'Operasional', category: 'Biaya Operasional' }
  ];
  for (const c of coaListA) {
    await supabase.from('coa').upsert({
      org_id: orgAId,
      code: c.code,
      name: c.name,
      category: c.category
    }, { onConflict: 'org_id,code' });
  }

  // Vendors Org A
  const { data: vendorA, error: vendorAErr } = await supabase.from('vendors').upsert({
    org_id: orgAId,
    name: 'Toko Sari Rasa',
    normalized_name: 'toko sari rasa'
  }, { onConflict: 'org_id,normalized_name' }).select('id').single();
  if (vendorAErr) throw new Error(`vendorAErr: ${vendorAErr.message}`);

  // Receipts Org A (Deterministic UUIDs)
  const receiptA1Id = 'aaaa1111-1111-4111-8111-111111111111';
  const receiptA2Id = 'aaaa2222-2222-4222-8222-222222222222';
  const receiptAPath = `${orgAId}/2026-12/${receiptA1Id}.jpg`;

  await supabase.from('receipts').upsert({
    id: receiptA1Id,
    org_id: orgAId,
    staff_id: staffA.id,
    cost_center_id: ccA1.id,
    vendor_id: vendorA.id,
    source: 'whatsapp_image',
    doc_date: '2026-12-23',
    total_amount: 185000,
    category: 'Konsumsi',
    coa_code: '5101',
    file_path: receiptAPath,
    status: 'auto_recorded',
    flag: 'green'
  }, { onConflict: 'id' });

  await supabase.from('receipts').upsert({
    id: receiptA2Id,
    org_id: orgAId,
    staff_id: staffA.id,
    cost_center_id: ccA1.id,
    vendor_id: vendorA.id,
    source: 'whatsapp_image',
    doc_date: '2026-12-23',
    total_amount: 1450000,
    category: 'Konsumsi',
    coa_code: '5101',
    status: 'needs_review',
    flag: 'yellow'
  }, { onConflict: 'id' });

  // Upload 1x1 valid JPG buffer to storage bucket 'receipts'
  const tinyJpegBuffer = Buffer.from(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
    'base64'
  );
  const { error: storageAErr } = await supabase.storage
    .from('receipts')
    .upload(receiptAPath, tinyJpegBuffer, { upsert: true, contentType: 'image/jpeg' });
  if (storageAErr) {
    console.warn(`Warning uploading storage file for Org A: ${storageAErr.message}`);
  }

  // Audit log Org A (check if exists or insert)
  const { count: auditCountA } = await supabase
    .from('audit_logs')
    .select('*', { count: 'exact', head: true })
    .eq('org_id', orgAId);

  if (auditCountA === 0) {
    await supabase.from('audit_logs').insert({
      org_id: orgAId,
      actor_type: 'system',
      action: 'seed_init',
      entity_type: 'organization',
      entity_id: orgAId,
      reason: 'Initial seed for Milestone 1'
    });
  }

  // 4. Org B Data
  console.log('Seeding Org B data...');
  const { data: ccB1, error: ccB1Err } = await supabase.from('cost_centers').upsert({
    org_id: orgBId,
    type: 'villa',
    code: 'VILA-CANGGU-02',
    name: 'Vila Canggu Ombak',
    is_active: true
  }, { onConflict: 'org_id,code' }).select('id').single();
  if (ccB1Err) throw new Error(`ccB1Err: ${ccB1Err.message}`);

  const { data: staffB, error: staffBErr } = await supabase.from('staff').upsert({
    org_id: orgBId,
    name: 'Putu Wijaya',
    phone: '6281200000201',
    is_active: true
  }, { onConflict: 'phone' }).select('id').single();
  if (staffBErr) throw new Error(`staffBErr: ${staffBErr.message}`);

  await supabase.from('budgets').upsert({
    org_id: orgBId,
    cost_center_id: ccB1.id,
    category: 'Operasional',
    month: '2026-12',
    amount: 3500000
  }, { onConflict: 'org_id,cost_center_id,category,month' });

  const { data: vendorB, error: vendorBErr } = await supabase.from('vendors').upsert({
    org_id: orgBId,
    name: 'Depot Sumber Jaya',
    normalized_name: 'depot sumber jaya'
  }, { onConflict: 'org_id,normalized_name' }).select('id').single();
  if (vendorBErr) throw new Error(`vendorBErr: ${vendorBErr.message}`);

  const receiptB1Id = 'bbbb2222-2222-4222-8222-222222222222';
  const receiptBPath = `${orgBId}/2026-12/${receiptB1Id}.jpg`;

  await supabase.from('receipts').upsert({
    id: receiptB1Id,
    org_id: orgBId,
    staff_id: staffB.id,
    cost_center_id: ccB1.id,
    vendor_id: vendorB.id,
    source: 'whatsapp_image',
    doc_date: '2026-12-23',
    total_amount: 420000,
    category: 'Operasional',
    file_path: receiptBPath,
    status: 'auto_recorded',
    flag: 'green'
  }, { onConflict: 'id' });

  const { error: storageBErr } = await supabase.storage
    .from('receipts')
    .upload(receiptBPath, tinyJpegBuffer, { upsert: true, contentType: 'image/jpeg' });
  if (storageBErr) {
    console.warn(`Warning uploading storage file for Org B: ${storageBErr.message}`);
  }

  const { count: auditCountB } = await supabase
    .from('audit_logs')
    .select('*', { count: 'exact', head: true })
    .eq('org_id', orgBId);

  if (auditCountB === 0) {
    await supabase.from('audit_logs').insert({
      org_id: orgBId,
      actor_type: 'system',
      action: 'seed_init',
      entity_type: 'organization',
      entity_id: orgBId,
      reason: 'Initial seed for Milestone 1'
    });
  }

  console.log('Seeding completed successfully with exit code 0.');
}

main().catch((err) => {
  console.error('Seeding failed:', err.message);
  process.exit(1);
});
