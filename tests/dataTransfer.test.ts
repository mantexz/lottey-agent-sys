import { describe, expect, it } from "vitest";
import { createEmptyAppData, type SellerTransaction, type SupplierTransaction } from "../src/lib/ledger";
import { checkData, exportDataFile, importDataFile } from "../src/lib/dataTransfer";
import { getSalesTrend } from "../src/lib/reports";

function fixture() {
  const data = createEmptyAppData();
  data.sellers.push({ id: "seller", name: "Seller", phone: "", defaultCommissionCents: null, createdAt: "" });
  const batch: SupplierTransaction = {
    id: "batch", kind: "tickets", agentId: "NLB", date: "2026-12-24", ticketPriceCents: 4000,
    quantity: 10, commissionPerTicketCents: 850, grossValueCents: 40000,
    netPayableCents: 31500, amountPaidCents: 0, note: "", createdAt: "",
  };
  const sale: SellerTransaction = {
    id: "sale", kind: "sale", sellerId: "seller", date: "2026-12-25", agentId: null,
    ticketPriceCents: null, quantity: 2, grossValueCents: 8000, netBillCents: 6500,
    sellerCommissionPerTicketCents: 0, commissionEarnedCents: 1700, cashReceivedCents: 0,
    lendingPriceCents: 3250, purchaseCostCents: 6300, sellerDiscountCents: 1500,
    allocations: [{ supplierTransactionId: "batch", quantity: 2 }], note: "", createdAt: "",
  };
  data.supplierTransactions.push(batch);
  data.sellerTransactions.push(sale);
  return data;
}

describe("portable data", () => {
  it("round trips records and rejects inconsistent or unsupported files", () => {
    const data = fixture();
    expect(importDataFile(exportDataFile(data))).toEqual(data);
    expect(checkData(data).issues).toEqual([]);
    expect(() => importDataFile('{"format":"other","version":1}')).toThrow();
    data.sellerTransactions[0].allocations[0].supplierTransactionId = "missing";
    expect(checkData(data).issues.length).toBeGreaterThan(0);
    expect(() => importDataFile(exportDataFile(data))).toThrow();
  });

  it("aggregates seven days of ticket counts and billed sales across month boundaries", () => {
    const days = getSalesTrend(fixture(), "2026-12-26");
    expect(days).toHaveLength(7);
    expect(days[0].date).toBe("2026-12-20");
    expect(days[5]).toEqual({ date: "2026-12-25", tickets: 2, salesCents: 6500 });
    expect(getSalesTrend(fixture(), "2027-01-01")[0].date).toBe("2026-12-26");
  });
});
