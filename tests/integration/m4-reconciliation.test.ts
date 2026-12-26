import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import {
  confirmReconciliationMatch,
  createInvoice,
  importBankTransactionsFromCsv,
  markReceiptAsCash,
  transitionInvoiceStatus,
} from "@/db/m4-service";
import {
  buildClosingChecklist,
  findReconciliationSuggestions,
  type InvoiceStatus,
  type InvoiceType,
} from "@/domain/reconciliation";

type Row = Record<string, unknown>;
type TableName =
  | "cost_centers"
  | "invoices"
  | "bank_transactions"
  | "matches"
  | "receipts"
  | "audit_logs"
  | "periods";

class InMemoryM4Db {
  private seq = 1;
  readonly tables: Record<TableName, Row[]> = {
    cost_centers: [],
    invoices: [],
    bank_transactions: [],
    matches: [],
    receipts: [],
    audit_logs: [],
    periods: [],
  };

  nextUuid(): string {
    const n = String(this.seq++).padStart(12, "0");
    return `00000000-0000-4000-8000-${n}`;
  }

  asSupabase(): SupabaseClient {
    const { tables } = this;
    const nextUuid = () => this.nextUuid();
    return {
      from(table: TableName) {
        const filters: Array<(r: Row) => boolean> = [];
        let pendingInsert: Row[] | null = null;
        let pendingUpdate: Row | null = null;
        let isDelete = false;

        const applyFilters = (rows: Row[]) =>
          rows.filter((r) => filters.every((fn) => fn(r)));

        const query = {
          select() {
            if (pendingInsert) {
              return {
                single: async () => ({ data: pendingInsert![0] ?? null, error: null }),
                then(resolveFn: (v: { data: Row[]; error: null }) => void) {
                  resolveFn({ data: pendingInsert!, error: null });
                },
              };
            }
            return query;
          },
          eq(col: string, val: unknown) {
            filters.push((r) => r[col] === val);
            return query;
          },
          insert(payload: Row | Row[]) {
            const list = Array.isArray(payload) ? payload : [payload];
            const inserted = list.map((item) => ({
              id: nextUuid(),
              created_at: new Date().toISOString(),
              ...item,
            }));
            tables[table].push(...inserted);
            pendingInsert = inserted;
            return query;
          },
          update(patch: Row) {
            pendingUpdate = patch;
            return query;
          },
          delete() {
            isDelete = true;
            return query;
          },
          async maybeSingle() {
            const matched = applyFilters(tables[table]);
            return { data: matched[0] ?? null, error: null };
          },
          async single() {
            const matched = applyFilters(tables[table]);
            return { data: matched[0] ?? null, error: null };
          },
          then(
            resolveFn: (v: { data: Row[] | null; error: null }) => void,
          ) {
            if (pendingInsert) {
              resolveFn({ data: pendingInsert, error: null });
              return;
            }
            if (pendingUpdate) {
              const matched = applyFilters(tables[table]);
              for (const row of matched) {
                Object.assign(row, pendingUpdate);
              }
              resolveFn({ data: matched, error: null });
              return;
            }
            if (isDelete) {
              const remaining = tables[table].filter(
                (r) => !filters.every((fn) => fn(r)),
              );
              tables[table] = remaining;
              resolveFn({ data: null, error: null });
              return;
            }
            resolveFn({ data: applyFilters(tables[table]), error: null });
          },
        };

        return query;
      },
    } as unknown as SupabaseClient;
  }
}

describe("M4 Integration: CSV Reconciliation (T-18, T-19), Invoices (F12), Closing (F9)", () => {
  const orgId = "00000000-0000-4000-8000-000000000101";
  const userId = "00000000-0000-4000-8000-000000000202";
  const ccId = "00000000-0000-4000-8000-000000000303";

  it("T-18 & T-19: CSV contoh menghasilkan saran pasangan 1-ke-1, menolak memilih otomatis saat ada 2 kandidat, dan memperbarui daftar tutup buku", async () => {
    const db = new InMemoryM4Db();
    db.tables.cost_centers.push({
      id: ccId,
      org_id: orgId,
      code: "BALI-012",
      name: "Trip Bali Desember",
      type: "trip",
    });

    const rcpSingleId = "00000000-0000-4000-8000-000000000401";
    const rcpDupAId = "00000000-0000-4000-8000-000000000402";
    const rcpDupBId = "00000000-0000-4000-8000-000000000403";

    db.tables.receipts.push(
      {
        id: rcpSingleId,
        org_id: orgId,
        doc_date: "2026-12-23",
        total_amount: 185000,
        receipt_number: "NS-001",
        status: "auto_recorded",
        payment_method: "transfer",
      },
      {
        id: rcpDupAId,
        org_id: orgId,
        doc_date: "2026-12-24",
        total_amount: 450000,
        receipt_number: "RN-A",
        status: "approved",
        payment_method: "transfer",
      },
      {
        id: rcpDupBId,
        org_id: orgId,
        doc_date: "2026-12-25",
        total_amount: 450000,
        receipt_number: "RN-B",
        status: "approved",
        payment_method: null,
      },
    );

    const supabase = db.asSupabase();

    // 1. F12: Catat & setujui invoice DP Rp5.000.000
    const invCreate = await createInvoice(supabase, {
      orgId,
      actorUserId: userId,
      input: {
        costCenterId: ccId,
        type: "dp",
        clientName: "Keluarga Andi",
        amount: 5000000,
        issuedDate: "2026-12-24",
        notes: "DP 50%",
      },
    });
    expect(invCreate.ok).toBe(true);
    const invoiceId = invCreate.data!.id;

    const invApprove = await transitionInvoiceStatus(supabase, {
      orgId,
      actorUserId: userId,
      invoiceId,
      nextStatus: "approved",
    });
    expect(invApprove.ok).toBe(true);

    // 2. F8: Baca & impor CSV contoh dengan Papa Parse
    const csvText = readFileSync(
      resolve(process.cwd(), "tests/fixtures/mutasi-bank-contoh.csv"),
      "utf8",
    );
    const parsed = Papa.parse<Record<string, string | undefined>>(csvText, {
      header: true,
      skipEmptyLines: true,
    });

    const importRes = await importBankTransactionsFromCsv(supabase, {
      orgId,
      actorUserId: userId,
      rawRows: parsed.data,
      mapping: {
        dateColumn: "Tanggal",
        descriptionColumn: "Keterangan",
        debitColumn: "Debit",
        creditColumn: "Kredit",
        balanceColumn: "Saldo",
      },
      batchName: "mutasi-bank-contoh.csv",
    });
    expect(importRes.ok).toBe(true);
    expect(importRes.data?.importedCount).toBe(3);

    // 3. Jalankan pencocokan
    const suggestions = findReconciliationSuggestions({
      bankTransactions: db.tables.bank_transactions.map((b) => ({
        id: b.id as string,
        txnDate: b.txn_date as string,
        description: b.description as string,
        debit: Number(b.debit),
        credit: Number(b.credit),
      })),
      receipts: db.tables.receipts.map((r) => ({
        id: r.id as string,
        docDate: r.doc_date as string,
        totalAmount: Number(r.total_amount),
        vendorName: "Vendor Contoh",
        receiptNumber: r.receipt_number as string,
        costCenterCode: "BALI-012",
        status: r.status as string,
        paymentMethod: (r.payment_method as string | null) ?? null,
      })),
      invoices: db.tables.invoices.map((i) => ({
        id: i.id as string,
        issuedDate: i.issued_date as string,
        amount: Number(i.amount),
        clientName: i.client_name as string,
        costCenterCode: "BALI-012",
        type: i.type as InvoiceType,
        status: i.status as InvoiceStatus,
      })),
      existingMatches: [],
    });

    // T-18: 1 saran untuk debit Rp185.000 + 1 saran untuk kredit Rp5.000.000
    expect(suggestions.singleSuggestions).toHaveLength(2);
    const debitSuggestion = suggestions.singleSuggestions.find(
      (s) => s.targetType === "receipt",
    );
    expect(debitSuggestion?.targetId).toBe(rcpSingleId);

    const creditSuggestion = suggestions.singleSuggestions.find(
      (s) => s.targetType === "invoice",
    );
    expect(creditSuggestion?.targetId).toBe(invoiceId);

    // T-19: Debit Rp450.000 punya 2 kandidat nota -> ambigu (sistem tidak memilih sendiri)
    expect(suggestions.ambiguousGroups).toHaveLength(1);
    expect(suggestions.ambiguousGroups[0]?.candidates).toHaveLength(2);

    // 4. Konfirmasi pasangan T-18 oleh manusia
    const confirmDebit = await confirmReconciliationMatch(supabase, {
      orgId,
      actorUserId: userId,
      bankTransactionId: debitSuggestion!.bankTransactionId,
      receiptId: rcpSingleId,
      invoiceId: null,
    });
    expect(confirmDebit.ok).toBe(true);

    // Tandai satu nota sebagai tunai untuk F9
    const cashRes = await markReceiptAsCash(supabase, {
      orgId,
      actorUserId: userId,
      receiptId: rcpDupBId,
    });
    expect(cashRes.ok).toBe(true);

    // 5. F9: Daftar periksa tutup buku mencerminkan sisa mutasi & nota yang belum cocok
    const checklist = buildClosingChecklist({
      receipts: db.tables.receipts.map((r) => ({
        id: r.id as string,
        status: r.status as string,
        totalAmount: Number(r.total_amount),
        vendorName: "Vendor Contoh",
        paymentMethod: (r.payment_method as string | null) ?? null,
      })),
      bankTransactions: db.tables.bank_transactions.map((b) => ({
        id: b.id as string,
        txnDate: b.txn_date as string,
        description: b.description as string,
        debit: Number(b.debit),
        credit: Number(b.credit),
      })),
      invoices: db.tables.invoices.map((i) => ({
        id: i.id as string,
        clientName: i.client_name as string,
        amount: Number(i.amount),
        status: i.status as InvoiceStatus,
      })),
      matches: db.tables.matches.map((m) => ({
        bankTransactionId: m.bank_transaction_id as string,
        receiptId: (m.receipt_id as string | null) ?? null,
        invoiceId: (m.invoice_id as string | null) ?? null,
      })),
    });

    expect(checklist.isReadyToClose).toBe(false);
    expect(checklist.draftInvoices).toHaveLength(0);
    expect(checklist.unmatchedBankTransactions).toHaveLength(2);
    expect(checklist.unreconciledNonCashReceipts).toHaveLength(1);
    expect(db.tables.audit_logs.length).toBeGreaterThanOrEqual(5);
  });
});
