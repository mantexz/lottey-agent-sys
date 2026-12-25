import { describe, expect, it } from "vitest";
import { createEmptyAppData, type SellerTransaction, type SupplierTransaction } from "../src/lib/ledger";
import { getDailyReport, getMonthlyReport, reportCsv } from "../src/lib/reports";

const seller: SellerTransaction = {
  id: "sale-1",
  kind: "sale",
  sellerId: "seller-1",
  date: "2026-12-24",
  agentId: "NLB",
  ticketPriceCents: 4000,
  quantity: 2,
  grossValueCents: 8000,
  netBillCents: 7000,
  sellerCommissionPerTicketCents: 500,
  commissionEarnedCents: 1200,
  cashReceivedCents: 2000,
  allocations: [{ supplierTransactionId: "purchase-1", quantity: 2 }],
  note: "",
  createdAt: "2026-12-24T10:00:00.000Z",
};

const supplier: SupplierTransaction = {
  id: "purchase-1",
  kind: "tickets",
  agentId: "NLB",
  date: "2026-12-24",
  ticketPriceCents: 4000,
  quantity: 10,
  commissionPerTicketCents: 600,
  grossValueCents: 40000,
  netPayableCents: 34000,
  amountPaidCents: 0,
  note: "",
  createdAt: "2026-12-24T08:00:00.000Z",
};

describe("daily reports", () => {
  it("reports lending margin for a shared-stock sale", () => {
    const data = createEmptyAppData();
    data.supplierTransactions.push({ ...supplier, commissionPerTicketCents: 850, netPayableCents: 31500 });
    data.sellerTransactions.push({
      ...seller, agentId: null, quantity: 2, grossValueCents: 8000,
      netBillCents: 6500, lendingPriceCents: 3250, purchaseCostCents: 6300,
      commissionEarnedCents: 1700, sellerDiscountCents: 1500,
      sellerCommissionPerTicketCents: 0,
    });
    expect(getDailyReport(data, "2026-12-24")).toMatchObject({
      ticketsSold: 2, ticketsSoldByAgent: { NLB: 2, DLB: 0 },
      netProfitCents: 200, sellerCommissionCents: 1500,
    });
    expect(getMonthlyReport(data, 2026, 12)).toMatchObject({ ticketsSold: 2, netProfitCents: 200 });
  });

  it("reports ticket counts, sales, cash, credit, and profit", () => {
    const data = createEmptyAppData();
    data.sellers.push({ id: "seller-1", name: "One", phone: "", defaultCommissionCents: 500, createdAt: "" });
    data.sellerTransactions.push(seller);
    data.supplierTransactions.push(supplier);
    const report = getDailyReport(data, "2026-12-24");
    expect(report).toMatchObject({
      ticketsSold: 2,
      ticketsSoldByAgent: { NLB: 2, DLB: 0 },
      ticketsPurchasedByAgent: { NLB: 10, DLB: 0 },
      grossSalesCents: 8000,
      cashCollectedCents: 2000,
      creditGivenCents: 5000,
      netProfitCents: 200,
    });
    expect(reportCsv(report)).toContain('"Net profit (Rs.)","2"');
  });

  it("rejects malformed report dates", () => {
    expect(() => getDailyReport(createEmptyAppData(), "2026-02-30")).toThrow("invalid");
  });
});

describe("monthly reports", () => {
  it("reports monthly purchase/sales, profit, cash flow, and outstanding balances", () => {
    const data = createEmptyAppData();
    data.sellers.push({ id: "seller-1", name: "One", phone: "", defaultCommissionCents: 500, createdAt: "" });
    data.sellerTransactions.push(
      seller,
      {
        id: "opening-seller",
        kind: "opening",
        sellerId: "seller-1",
        date: "2026-12-01",
        agentId: null,
        ticketPriceCents: null,
        quantity: 0,
        grossValueCents: 0,
        netBillCents: 1000,
        sellerCommissionPerTicketCents: 0,
        commissionEarnedCents: 0,
        cashReceivedCents: 0,
        allocations: [],
        note: "",
        createdAt: "2026-12-01T08:00:00.000Z",
      },
    );
    data.supplierTransactions.push(
      supplier,
      {
        id: "payment-1",
        kind: "payment",
        agentId: "NLB",
        date: "2026-12-28",
        ticketPriceCents: null,
        quantity: 0,
        commissionPerTicketCents: 0,
        grossValueCents: 0,
        netPayableCents: 0,
        amountPaidCents: 10000,
        note: "",
        createdAt: "2026-12-28T08:00:00.000Z",
      },
    );

    const report = getMonthlyReport(data, 2026, 12);
    expect(report).toMatchObject({
      ticketsPurchased: 10,
      ticketsSold: 2,
      grossSalesCents: 8000,
      cashCollectedCents: 2000,
      creditGivenCents: 5000,
      netProfitCents: 200,
      paidToAgentsCents: 10000,
      outstandingReceivablesCents: 6000,
      outstandingPayablesCents: 24000,
    });
    expect(reportCsv(report)).toContain('"Net monthly profit (Rs.)","2"');
  });

  it("rejects invalid month or year values", () => {
    expect(() => getMonthlyReport(createEmptyAppData(), 2026, 13)).toThrow("month");
    expect(() => getMonthlyReport(createEmptyAppData(), 1999, 1)).toThrow("year");
  });
});
