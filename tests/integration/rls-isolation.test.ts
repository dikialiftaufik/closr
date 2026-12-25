import fs from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";

const ORG_A_ID = "11111111-1111-4111-8111-111111111111";
const ORG_B_ID = "22222222-2222-4222-8222-222222222222";
const RECEIPT_A1_ID = "aaaa1111-1111-4111-8111-111111111111";
const RECEIPT_A2_ID = "aaaa2222-2222-4222-8222-222222222222";
const RECEIPT_A_PATH = `${ORG_A_ID}/2026-12/${RECEIPT_A1_ID}.jpg`;

const DEMO_PASSWORD = ["Closr", "Demo#2026"].join("");

function loadEnvSafely(): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === "string" && value.length > 0) {
      merged[key] = value;
    }
  }

  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) {
    return merged;
  }

  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;

    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();

    // Strip trailing inline comments (e.g. value # comment)
    const commentIdx = val.indexOf(" #");
    if (commentIdx !== -1) {
      val = val.slice(0, commentIdx).trim();
    }

    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }

    if (key && val && !merged[key]) {
      merged[key] = val;
    }
  }

  return merged;
}

const env = loadEnvSafely();
const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabasePublishableKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
const supabaseSecretKey = env.SUPABASE_SECRET_KEY ?? "";

const hasSupabaseEnv = Boolean(
  supabaseUrl && supabasePublishableKey && supabaseSecretKey,
);

function createStatelessClient(key: string): SupabaseClient {
  return createClient(supabaseUrl, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

async function signInDemoUser(email: string): Promise<SupabaseClient> {
  const client = createStatelessClient(supabasePublishableKey);
  const { error } = await client.auth.signInWithPassword({
    email,
    password: DEMO_PASSWORD,
  });
  if (error) {
    throw new Error(`Gagal login ${email}: ${error.message}`);
  }
  return client;
}

describe.skipIf(!hasSupabaseEnv)(
  "M1 RLS Isolation, Role Enforcement & Immutability (T-16, T-17)",
  () => {
    let anonClient: SupabaseClient;
    let adminClient: SupabaseClient;
    let ownerAClient: SupabaseClient;
    let financeAClient: SupabaseClient;
    let ownerBClient: SupabaseClient;

    beforeAll(async () => {
      anonClient = createStatelessClient(supabasePublishableKey);
      adminClient = createStatelessClient(supabaseSecretKey);

      [ownerAClient, financeAClient, ownerBClient] = await Promise.all([
        signInDemoUser("owner.a@closr.test"),
        signInDemoUser("finance.a@closr.test"),
        signInDemoUser("owner.b@closr.test"),
      ]);
    });

    describe("T-17: Isolasi tabel antarperusahaan", () => {
      it("owner.b tidak dapat membaca data Perusahaan A di organizations, receipts, cost_centers, budgets, staff, maupun audit_logs", async () => {
        const [orgs, receipts, costCenters, budgets, staff, auditLogs] =
          await Promise.all([
            ownerBClient.from("organizations").select("id").eq("id", ORG_A_ID),
            ownerBClient.from("receipts").select("id").eq("org_id", ORG_A_ID),
            ownerBClient
              .from("cost_centers")
              .select("id")
              .eq("org_id", ORG_A_ID),
            ownerBClient.from("budgets").select("id").eq("org_id", ORG_A_ID),
            ownerBClient.from("staff").select("id").eq("org_id", ORG_A_ID),
            ownerBClient.from("audit_logs").select("id").eq("org_id", ORG_A_ID),
          ]);

        for (const res of [
          orgs,
          receipts,
          costCenters,
          budgets,
          staff,
          auditLogs,
        ]) {
          expect(res.error).toBeNull();
          expect(res.data).toHaveLength(0);
        }
      });

      it("owner.a tidak dapat membaca receipts & cost_centers Perusahaan B, namun dapat membaca data Perusahaan A", async () => {
        const [
          orgBReceipts,
          orgBCostCenters,
          orgAReceipts,
          orgACostCenters,
        ] = await Promise.all([
          ownerAClient.from("receipts").select("id").eq("org_id", ORG_B_ID),
          ownerAClient
            .from("cost_centers")
            .select("id")
            .eq("org_id", ORG_B_ID),
          ownerAClient.from("receipts").select("id").eq("org_id", ORG_A_ID),
          ownerAClient
            .from("cost_centers")
            .select("id, code")
            .eq("org_id", ORG_A_ID),
        ]);

        expect(orgBReceipts.error).toBeNull();
        expect(orgBReceipts.data).toHaveLength(0);

        expect(orgBCostCenters.error).toBeNull();
        expect(orgBCostCenters.data).toHaveLength(0);

        expect(orgAReceipts.error).toBeNull();
        expect(orgAReceipts.data?.map((r) => r.id)).toEqual(
          expect.arrayContaining([RECEIPT_A1_ID, RECEIPT_A2_ID]),
        );

        expect(orgACostCenters.error).toBeNull();
        expect(orgACostCenters.data?.map((c) => c.code)).toEqual(
          expect.arrayContaining(["BALI-012", "VILA-UBUD-01"]),
        );
      });

      it("klien anon tanpa login tidak dapat membaca baris apa pun dari organizations, receipts, atau audit_logs", async () => {
        const [orgs, receipts, auditLogs] = await Promise.all([
          anonClient.from("organizations").select("id"),
          anonClient.from("receipts").select("id"),
          anonClient.from("audit_logs").select("id"),
        ]);

        expect(orgs.data ?? []).toHaveLength(0);
        expect(receipts.data ?? []).toHaveLength(0);
        expect(auditLogs.data ?? []).toHaveLength(0);
      });
    });

    describe("T-17: Isolasi Storage bucket receipts", () => {
      it("owner.a dapat membuat signed URL dan mengunduh file nota Perusahaan A", async () => {
        const { data: signedData, error: signedError } =
          await ownerAClient.storage
            .from("receipts")
            .createSignedUrl(RECEIPT_A_PATH, 60);

        expect(signedError).toBeNull();
        expect(signedData?.signedUrl).toBeTruthy();

        const { data: downloadData, error: downloadError } =
          await ownerAClient.storage.from("receipts").download(RECEIPT_A_PATH);

        expect(downloadError).toBeNull();
        expect(downloadData).not.toBeNull();
        expect(downloadData?.size).toBeGreaterThan(0);
      });

      it("owner.b ditolak saat membuat signed URL atau mengunduh file nota Perusahaan A", async () => {
        const { data: signedData, error: signedError } =
          await ownerBClient.storage
            .from("receipts")
            .createSignedUrl(RECEIPT_A_PATH, 60);

        expect(signedError).not.toBeNull();
        expect(signedData).toBeNull();

        const { data: downloadData, error: downloadError } =
          await ownerBClient.storage.from("receipts").download(RECEIPT_A_PATH);

        expect(downloadError).not.toBeNull();
        expect(downloadData).toBeNull();
      });
    });

    describe("Penegakan peran di database (RLS role check)", () => {
      it("finance.a ditolak saat mencoba INSERT ke tabel budgets milik Perusahaan A", async () => {
        const { data: cc, error: ccError } = await financeAClient
          .from("cost_centers")
          .select("id")
          .eq("org_id", ORG_A_ID)
          .eq("code", "BALI-012")
          .single();

        expect(ccError).toBeNull();
        expect(cc?.id).toBeTruthy();

        const { error: insertError } = await financeAClient
          .from("budgets")
          .insert({
            org_id: ORG_A_ID,
            cost_center_id: cc!.id,
            category: "Transportasi",
            month: "2026-12",
            amount: 500000,
          });

        expect(insertError).not.toBeNull();
      });
    });

    describe("T-16: Immutability audit_logs & larangan hapus receipts", () => {
      it("UPDATE pada audit_logs ditolak untuk owner.a dan klien admin", async () => {
        const { data: targetLog, error: selectErr } = await adminClient
          .from("audit_logs")
          .select("id")
          .eq("org_id", ORG_A_ID)
          .limit(1)
          .single();

        expect(selectErr).toBeNull();
        expect(targetLog?.id).toBeTruthy();

        const { error: ownerUpdateErr } = await ownerAClient
          .from("audit_logs")
          .update({ reason: "tampered-by-owner" })
          .eq("id", targetLog!.id);

        expect(ownerUpdateErr).not.toBeNull();

        const { error: adminUpdateErr } = await adminClient
          .from("audit_logs")
          .update({ reason: "tampered-by-admin" })
          .eq("id", targetLog!.id);

        expect(adminUpdateErr).not.toBeNull();
      });

      it("DELETE pada audit_logs ditolak untuk owner.a dan klien admin", async () => {
        const { data: targetLog, error: selectErr } = await adminClient
          .from("audit_logs")
          .select("id")
          .eq("org_id", ORG_A_ID)
          .limit(1)
          .single();

        expect(selectErr).toBeNull();
        expect(targetLog?.id).toBeTruthy();

        const { error: ownerDeleteErr } = await ownerAClient
          .from("audit_logs")
          .delete()
          .eq("id", targetLog!.id);

        expect(ownerDeleteErr).not.toBeNull();

        const { error: adminDeleteErr } = await adminClient
          .from("audit_logs")
          .delete()
          .eq("id", targetLog!.id);

        expect(adminDeleteErr).not.toBeNull();
      });

      it("DELETE pada receipts ditolak untuk owner.a dan klien admin", async () => {
        const { error: ownerDeleteErr } = await ownerAClient
          .from("receipts")
          .delete()
          .eq("id", RECEIPT_A1_ID);

        expect(ownerDeleteErr).not.toBeNull();

        const { error: adminDeleteErr } = await adminClient
          .from("receipts")
          .delete()
          .eq("id", RECEIPT_A1_ID);

        expect(adminDeleteErr).not.toBeNull();
      });
    });
  },
);
