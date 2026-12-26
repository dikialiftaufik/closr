import { describe, expect, it } from "vitest";
import {
  buildClosingChecklist,
  canTransitionInvoiceStatus,
  findReconciliationSuggestions,
  parseBankCsvRows,
  type ClosingReceiptInput,
  type ClosingBankTxnInput,
  type ClosingInvoiceInput,
  type ReconciliationBankTxn,
  type ReconciliationInvoice,
  type ReconciliationReceipt,
} from "@/domain/reconciliation";

describe("parseBankCsvRows", () => {
  it("memetakan baris CSV mutasi dengan format nominal Indonesia dan tanggal ISO/DD-MM-YYYY", () => {
    const rawRows = [
      {
        Tanggal: "23/12/2026",
        Keterangan: "TRF WARUNG BU SARI",
        Debit: "185.000",
        Kredit: "0",
        Saldo: "12.500.000",
      },
      {
        Tanggal: "2026-12-24",
        Keterangan: "DP TRIP BALI-012",
        Debit: "",
        Kredit: "5.000.000",
        Saldo: "17.500.000",
      },
    ];

    const result = parseBankCsvRows(rawRows, {
      dateColumn: "Tanggal",
      descriptionColumn: "Keterangan",
      debitColumn: "Debit",
      creditColumn: "Kredit",
      balanceColumn: "Saldo",
    });

    expect(result.errors).toHaveLength(0);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toEqual({
      rowNumber: 2,
      txnDate: "2026-12-23",
      description: "TRF WARUNG BU SARI",
      debit: 185000,
      credit: 0,
      balance: 12500000,
    });
    expect(result.rows[1]).toEqual({
      rowNumber: 3,
      txnDate: "2026-12-24",
      description: "DP TRIP BALI-012",
      debit: 0,
      credit: 5000000,
      balance: 17500000,
    });
  });

  it("melaporkan baris dan kolom yang bermasalah saat tanggal atau nominal tidak valid", () => {
    const rawRows = [
      {
        Tanggal: "bukan-tanggal",
        Keterangan: "TRF TEST",
        Debit: "100.000",
        Kredit: "0",
      },
      {
        Tanggal: "2026-12-24",
        Keterangan: "NOMINAL KOSONG",
        Debit: "0",
        Kredit: "0",
      },
    ];

    const result = parseBankCsvRows(rawRows, {
      dateColumn: "Tanggal",
      descriptionColumn: "Keterangan",
      debitColumn: "Debit",
      creditColumn: "Kredit",
    });

    expect(result.rows).toHaveLength(0);
    expect(result.errors).toHaveLength(2);
    expect(result.errors[0]?.rowNumber).toBe(2);
    expect(result.errors[0]?.column).toBe("Tanggal");
    expect(result.errors[1]?.rowNumber).toBe(3);
    expect(result.errors[1]?.column).toBe("Debit / Kredit");
  });
});

describe("findReconciliationSuggestions (T-18 & T-19)", () => {
  const baseTxn: ReconciliationBankTxn = {
    id: "txn-1",
    txnDate: "2026-12-23",
    description: "TRF TOKO SARI RASA",
    debit: 185000,
    credit: 0,
  };

  it("T-18: menghasilkan tepat satu saran pasangan untuk satu debit bernilai sama dalam ±3 hari", () => {
    const receipts: ReconciliationReceipt[] = [
      {
        id: "rcp-1",
        docDate: "2026-12-26", // tepat +3 hari
        totalAmount: 185000,
        vendorName: "Toko Sari Rasa",
        receiptNumber: "NS-001",
        costCenterCode: "BALI-012",
        status: "auto_recorded",
        paymentMethod: "transfer",
      },
    ];

    const result = findReconciliationSuggestions({
      bankTransactions: [baseTxn],
      receipts,
      invoices: [],
      existingMatches: [],
    });

    expect(result.singleSuggestions).toHaveLength(1);
    expect(result.ambiguousGroups).toHaveLength(0);
    expect(result.singleSuggestions[0]).toMatchObject({
      bankTransactionId: "txn-1",
      targetType: "receipt",
      targetId: "rcp-1",
      amount: 185000,
      dayDiff: 3,
    });
  });

  it("tidak menyarankan pasangan jika selisih hari lebih dari 3 hari (±4 hari)", () => {
    const receipts: ReconciliationReceipt[] = [
      {
        id: "rcp-far",
        docDate: "2026-12-27", // +4 hari
        totalAmount: 185000,
        vendorName: "Toko Sari Rasa",
        receiptNumber: "NS-002",
        costCenterCode: "BALI-012",
        status: "approved",
        paymentMethod: "transfer",
      },
    ];

    const result = findReconciliationSuggestions({
      bankTransactions: [baseTxn],
      receipts,
      invoices: [],
      existingMatches: [],
    });

    expect(result.singleSuggestions).toHaveLength(0);
    expect(result.ambiguousGroups).toHaveLength(0);
    expect(result.unmatchedBankTxnIds).toEqual(["txn-1"]);
  });

  it("T-19: jika terdapat dua kandidat pasangan, sistem tidak memilih sendiri", () => {
    const receipts: ReconciliationReceipt[] = [
      {
        id: "rcp-a",
        docDate: "2026-12-22",
        totalAmount: 185000,
        vendorName: "Warung A",
        receiptNumber: "A-1",
        costCenterCode: "BALI-012",
        status: "auto_recorded",
        paymentMethod: "transfer",
      },
      {
        id: "rcp-b",
        docDate: "2026-12-23",
        totalAmount: 185000,
        vendorName: "Warung B",
        receiptNumber: "B-1",
        costCenterCode: "BALI-012",
        status: "approved",
        paymentMethod: null,
      },
    ];

    const result = findReconciliationSuggestions({
      bankTransactions: [baseTxn],
      receipts,
      invoices: [],
      existingMatches: [],
    });

    expect(result.singleSuggestions).toHaveLength(0);
    expect(result.ambiguousGroups).toHaveLength(1);
    expect(result.ambiguousGroups[0]?.bankTransactionId).toBe("txn-1");
    expect(result.ambiguousGroups[0]?.candidates.map((c) => c.targetId)).toEqual([
      "rcp-a",
      "rcp-b",
    ]);
  });

  it("T-19: jika dua mutasi bank cocok ke satu nota yang sama, keduanya masuk kelompok ambigu", () => {
    const txns: ReconciliationBankTxn[] = [
      {
        id: "txn-1",
        txnDate: "2026-12-23",
        description: "TRF 1",
        debit: 185000,
        credit: 0,
      },
      {
        id: "txn-2",
        txnDate: "2026-12-24",
        description: "TRF 2",
        debit: 185000,
        credit: 0,
      },
    ];
    const receipts: ReconciliationReceipt[] = [
      {
        id: "rcp-1",
        docDate: "2026-12-23",
        totalAmount: 185000,
        vendorName: "Toko Sari Rasa",
        receiptNumber: "NS-001",
        costCenterCode: "BALI-012",
        status: "auto_recorded",
        paymentMethod: "transfer",
      },
    ];

    const result = findReconciliationSuggestions({
      bankTransactions: txns,
      receipts,
      invoices: [],
      existingMatches: [],
    });

    expect(result.singleSuggestions).toHaveLength(0);
    expect(result.ambiguousGroups).toHaveLength(2);
  });

  it("mencocokkan mutasi kredit dengan invoice berstatus approved atau sent dalam ±3 hari", () => {
    const creditTxn: ReconciliationBankTxn = {
      id: "txn-cr-1",
      txnDate: "2026-12-24",
      description: "DP TAMU BALI-012",
      debit: 0,
      credit: 5000000,
    };
    const invoices: ReconciliationInvoice[] = [
      {
        id: "inv-draft",
        issuedDate: "2026-12-24",
        amount: 5000000,
        clientName: "Keluarga Budi (Draft)",
        costCenterCode: "BALI-012",
        type: "dp",
        status: "draft",
      },
      {
        id: "inv-approved",
        issuedDate: "2026-12-22",
        amount: 5000000,
        clientName: "Keluarga Andi",
        costCenterCode: "BALI-012",
        type: "dp",
        status: "approved",
      },
    ];

    const result = findReconciliationSuggestions({
      bankTransactions: [creditTxn],
      receipts: [],
      invoices,
      existingMatches: [],
    });

    expect(result.singleSuggestions).toHaveLength(1);
    expect(result.singleSuggestions[0]).toMatchObject({
      bankTransactionId: "txn-cr-1",
      targetType: "invoice",
      targetId: "inv-approved",
      amount: 5000000,
      dayDiff: 2,
    });
  });

  it("mengecualikan nota tunai (cash) dan item yang sudah dipasangkan", () => {
    const receipts: ReconciliationReceipt[] = [
      {
        id: "rcp-cash",
        docDate: "2026-12-23",
        totalAmount: 185000,
        vendorName: "Parkir Tunai",
        receiptNumber: null,
        costCenterCode: "BALI-012",
        status: "auto_recorded",
        paymentMethod: "cash",
      },
      {
        id: "rcp-matched",
        docDate: "2026-12-23",
        totalAmount: 185000,
        vendorName: "Sudah Cocok",
        receiptNumber: "OK-1",
        costCenterCode: "BALI-012",
        status: "approved",
        paymentMethod: "transfer",
      },
    ];

    const result = findReconciliationSuggestions({
      bankTransactions: [baseTxn],
      receipts,
      invoices: [],
      existingMatches: [
        { bankTransactionId: "txn-other", receiptId: "rcp-matched", invoiceId: null },
      ],
    });

    expect(result.singleSuggestions).toHaveLength(0);
    expect(result.unmatchedBankTxnIds).toEqual(["txn-1"]);
  });
});

describe("canTransitionInvoiceStatus & buildClosingChecklist", () => {
  it("memvalidasi perpindahan status invoice draft -> approved -> sent", () => {
    expect(canTransitionInvoiceStatus("draft", "approved")).toBe(true);
    expect(canTransitionInvoiceStatus("approved", "sent")).toBe(true);
    expect(canTransitionInvoiceStatus("draft", "sent")).toBe(false);
    expect(canTransitionInvoiceStatus("sent", "draft")).toBe(false);
  });

  it("menyusun daftar periksa tutup buku dari nota menggantung, mutasi tanpa pasangan, dan invoice draft", () => {
    const receipts: ClosingReceiptInput[] = [
      {
        id: "r-1",
        status: "needs_review",
        totalAmount: 500000,
        vendorName: "Warung X",
        paymentMethod: "transfer",
      },
      {
        id: "r-2",
        status: "auto_recorded",
        totalAmount: 185000,
        vendorName: "Toko Y",
        paymentMethod: "transfer",
      },
      {
        id: "r-3",
        status: "auto_recorded",
        totalAmount: 25000,
        vendorName: "Parkir",
        paymentMethod: "cash",
      },
    ];
    const bankTransactions: ClosingBankTxnInput[] = [
      {
        id: "b-1",
        txnDate: "2026-12-23",
        description: "TRF UNKNOWN",
        debit: 300000,
        credit: 0,
      },
    ];
    const invoices: ClosingInvoiceInput[] = [
      {
        id: "i-1",
        clientName: "Tamu A",
        amount: 2000000,
        status: "draft",
      },
    ];

    const checklist = buildClosingChecklist({
      receipts,
      bankTransactions,
      invoices,
      matches: [],
    });

    expect(checklist.isReadyToClose).toBe(false);
    expect(checklist.hangingReceipts).toHaveLength(1);
    expect(checklist.unmatchedBankTransactions).toHaveLength(1);
    expect(checklist.unreconciledNonCashReceipts).toHaveLength(1);
    expect(checklist.draftInvoices).toHaveLength(1);
  });
});
