import { describe, expect, it } from "vitest";
import { buildReportSummary, reportCsv, reportDateRange } from "../src/lib/reports";
import type {
  CustomerAccount,
  CustomerPayment,
  Purchase,
  Sale,
  TicketReturn,
} from "../src/lib/ledger";

describe("report date ranges", () => {
  it("builds inclusive daily, seven-day weekly, and month-to-date ranges", () => {
    expect(reportDateRange("daily", "2026-12-24")).toEqual({
      from: "2026-12-24",
      to: "2026-12-24",
    });
    expect(reportDateRange("weekly", "2026-12-24")).toEqual({
      from: "2026-12-18",
      to: "2026-12-24",
    });
    expect(reportDateRange("monthly", "2026-12-24")).toEqual({
      from: "2026-12-01",
      to: "2026-12-24",
    });
  });
});

describe("business report totals", () => {
  it("reports inventory, collections, commission, estimated profit, and balances", () => {
    const customers: CustomerAccount[] = [
      {
        id: "c1",
        name: "Customer One",
        phone: "",
        creditLimitCents: null,
        commissionPerTicketCents: 500,
      },
    ];
    const purchases: Purchase[] = [
      {
        id: "p1",
        supplier: "Supplier A",
        lottery: "NLB",
        drawDate: "2026-12-24",
        quantity: 10,
        unitCostCents: 2500,
        serialStart: "001",
        serialEnd: "010",
        createdAt: "2026-12-24T12:00:00.000Z",
      },
    ];
    const sales: Sale[] = [
      {
        id: "s1",
        customerId: "c1",
        lottery: "NLB",
        drawDate: "2026-12-24",
        quantity: 2,
        totalCents: 8000,
        paidCents: 4000,
        commissionCents: 1000,
        createdAt: "2026-12-24T12:00:00.000Z",
        allocations: [{ purchaseId: "p1", quantity: 2 }],
      },
    ];
    const returns: TicketReturn[] = [
      {
        id: "r1",
        purchaseId: "p1",
        quantity: 1,
        serials: "010",
        receivedBy: "Supplier A",
        createdAt: "2026-12-24T12:00:00.000Z",
      },
    ];
    const payments: CustomerPayment[] = [
      {
        id: "cp1",
        customerId: "c1",
        amountCents: 1000,
        allocations: [{ saleId: "s1", amountCents: 1000 }],
        creditCents: 0,
        createdAt: "2026-12-24T12:00:00.000Z",
      },
    ];
    const summary = buildReportSummary(
      "2026-12-24",
      "2026-12-24",
      customers,
      purchases,
      sales,
      returns,
      payments,
      [],
      [],
      [],
      [],
      [],
      [{ id: "e1", amountCents: 1000, category: "Transport", createdAt: "2026-12-24T12:00:00.000Z" }],
    );

    expect(summary).toMatchObject({
      ticketsOpening: 0,
      ticketsBought: 10,
      ticketsSold: 2,
      ticketsReturned: 1,
      ticketsClosing: 7,
      salesCents: 8000,
      creditGivenCents: 4000,
      moneyCollectedCents: 5000,
      ticketCostCents: 5000,
      commissionCents: 1000,
      expensesCents: 1000,
      estimatedProfitCents: 2000,
      customerDebtCents: 3000,
      supplierDebtCents: 22500,
    });
    expect(reportCsv(summary)).toContain('"Estimated profit (sales - sold ticket cost - expenses, LKR)","20"');
  });
});
