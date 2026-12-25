import { describe, expect, it } from "vitest";
import { formatDateId, formatDateTimeId, formatRupiah, maskPhone } from "@/lib/format";

describe("format utilities", () => {
  it("formats rupiah integer without space after Rp", () => {
    expect(formatRupiah(0)).toBe("Rp0");
    expect(formatRupiah(185000)).toBe("Rp185.000");
    expect(formatRupiah(1250000)).toBe("Rp1.250.000");
    expect(formatRupiah(-50000)).toBe("-Rp50.000");
  });

  it("formats date in Asia/Jakarta locale", () => {
    expect(formatDateId("2026-12-23T00:00:00Z")).toBe("23 Des 2026");
  });

  it("formats datetime with WIB suffix in Asia/Jakarta", () => {
    const formatted = formatDateTimeId("2026-12-23T07:30:00Z");
    expect(formatted).toContain("23 Des 2026");
    expect(formatted).toContain("14");
    expect(formatted).toContain("30");
    expect(formatted).toContain("WIB");
  });

  it("masks phone numbers for logs", () => {
    expect(maskPhone("6281200000101")).toBe("6281****0101");
    expect(maskPhone("12345")).toBe("****");
  });
});
