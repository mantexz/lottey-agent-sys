import { describe, expect, it } from "vitest";
import {
  allocateTickets,
  allocatePooledTickets,
  calculateDailyTotals,
  calculateTicketBillCents,
  createEmptyAppData,
  createSellerCredit,
  correctUnusedBatchPrice,
  correctBatchPurchasePrices,
  getAvailableTicketCount,
  getPurchasePriceForFace,
  rememberPurchasePrice,
  getPooledAvailableTicketCount,
  getSellerBalanceCents,
  getSellerLedger,
  getSupplierBalanceCents,
  getSupplierAccountSummary,
  getSupplierLedger,
  isValidDateKey,
  normalizeAppData,
  parseLkrToCents,
  type SellerTransaction,
  type SupplierTransaction,
} from "../src/lib/ledger";

const ticketBatch = (
  id: string,
  agentId: "NLB" | "DLB",
  quantity: number,
  commissionPerTicketCents: number,
  date = "2026-12-24",
): SupplierTransaction => ({
  id,
  kind: "tickets",
  agentId,
  date,
  ticketPriceCents: 4000,
  quantity,
  commissionPerTicketCents,
  grossValueCents: quantity * 4000,
  netPayableCents: quantity * (4000 - commissionPerTicketCents),
  amountPaidCents: 0,
  note: "",
  createdAt: `${date}T08:00:00.000Z`,
});

const sellerSale = (overrides: Partial<SellerTransaction> = {}): SellerTransaction => ({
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
  allocations: [{ supplierTransactionId: "batch-1", quantity: 2 }],
  note: "",
  createdAt: "2026-12-24T09:00:00.000Z",
  ...overrides,
});

describe("money and dates", () => {
  it("keeps separate purchase prices for each ticket face value", () => {
    const data = createEmptyAppData();
    expect(getPurchasePriceForFace(data.settings, 4000)).toBe(3150);
    expect(getPurchasePriceForFace(data.settings, 10000)).toBeNull();
    const settings = rememberPurchasePrice(data.settings, 10000, 8200);
    expect(getPurchasePriceForFace(settings, 10000)).toBe(8200);
    expect(getPurchasePriceForFace(settings, 4000)).toBe(3150);
    expect(getPurchasePriceForFace(rememberPurchasePrice(settings, 4000, 3200), 4000)).toBe(3200);
    expect(normalizeAppData({ ...data, settings }).data.settings.purchasePricesByFaceCents).toEqual(settings.purchasePricesByFaceCents);
    expect(() => rememberPurchasePrice(settings, 4000, 5000)).toThrow();
  });

  it("uses integer cents and rejects invalid decimal precision", () => {
    expect(parseLkrToCents("1,250.05")).toBe(125005);
    expect(parseLkrToCents("40")).toBe(4000);
    expect(parseLkrToCents("3.456")).toBeNull();
    expect(parseLkrToCents("-10")).toBeNull();
  });

  it("validates real calendar dates in YYYY-MM-DD format", () => {
    expect(isValidDateKey("2026-02-28")).toBe(true);
    expect(isValidDateKey("2026-02-30")).toBe(false);
    expect(isValidDateKey("24-12-2026")).toBe(false);
  });
});

describe("seller ledger calculations", () => {
  it("adds dated dues to the existing balance and preserves their timestamps", () => {
    const data = createEmptyAppData();
    const first = createSellerCredit("c1", "seller-1", "2026-12-24T10:30:12", 100000, "", "2026-12-24T10:30:12Z");
    const second = createSellerCredit("c2", "seller-1", "2026-12-25T14:15:30", 10000, "", "2026-12-25T14:15:30Z");
    data.sellerTransactions.push(second, first);
    expect(getSellerBalanceCents("seller-1", data.sellerTransactions)).toBe(110000);
    expect(getSellerLedger("seller-1", data.sellerTransactions).map((row) => row.runningBalanceCents)).toEqual([100000, 110000]);
    expect(second.date).toBe("2026-12-25");
    expect(second.occurredAt).toBe(new Date("2026-12-25T14:15:30").toISOString());
    expect(calculateDailyTotals("2026-12-25", data.sellerTransactions).creditGivenCents).toBe(10000);
    expect(normalizeAppData(data).data.sellerTransactions).toEqual(data.sellerTransactions);
    expect(() => createSellerCredit("bad", "seller-1", "2026-02-30T10:00", 100, "", "")).toThrow();
  });

  it("calculates seller ticket bill after commission", () => {
    expect(calculateTicketBillCents(3, 4000, 500)).toBe(10500);
    expect(() => calculateTicketBillCents(0, 4000, 0)).toThrow("Quantity");
    expect(() => calculateTicketBillCents(1, 4000, 4001)).toThrow("invalid");
  });

  it("derives due, advance, and chronological running balance from entries", () => {
    const transactions: SellerTransaction[] = [
      sellerSale(),
      sellerSale({
        id: "payment-1",
        kind: "payment",
        date: "2026-12-25",
        agentId: null,
        ticketPriceCents: null,
        quantity: 0,
        grossValueCents: 0,
        netBillCents: 0,
        sellerCommissionPerTicketCents: 0,
        commissionEarnedCents: 0,
        cashReceivedCents: 8000,
        allocations: [],
        createdAt: "2026-12-25T10:00:00.000Z",
      }),
    ];
    expect(getSellerBalanceCents("seller-1", transactions)).toBe(-3000);
    expect(getSellerLedger("seller-1", transactions).map((row) => row.runningBalanceCents)).toEqual([
      5000,
      -3000,
    ]);
  });

  it("calculates daily sales, cash, credit, and net commission profit", () => {
    const totals = calculateDailyTotals("2026-12-24", [
      sellerSale(),
      sellerSale({
        id: "cash-sale",
        sellerId: null,
        quantity: 1,
        grossValueCents: 4000,
        netBillCents: 4000,
        sellerCommissionPerTicketCents: 0,
        commissionEarnedCents: 600,
        cashReceivedCents: 4000,
        allocations: [],
        createdAt: "2026-12-24T10:00:00.000Z",
      }),
    ]);
    expect(totals).toMatchObject({
      ticketsSoldByAgent: { NLB: 3, DLB: 0 },
      ticketsSold: 3,
      grossSalesCents: 12000,
      cashCollectedCents: 6000,
      creditGivenCents: 5000,
      commissionEarnedCents: 1800,
      sellerCommissionCents: 1000,
      netProfitCents: 800,
    });
  });
});

describe("agent inventory and payable", () => {
  it("deducts supplier payments from payable and shows the running balance", () => {
    const data = createEmptyAppData();
    data.supplierTransactions.push(ticketBatch("batch", "NLB", 1000, 250, "2026-12-24"));
    data.supplierTransactions.push({
      id: "payment", kind: "payment", agentId: "NLB", date: "2026-12-25", ticketPriceCents: null,
      quantity: 0, commissionPerTicketCents: 0, grossValueCents: 0, netPayableCents: 0,
      amountPaidCents: 200000, note: "", createdAt: "2026-12-25T08:00:00.000Z",
    });
    expect(getSupplierAccountSummary("NLB", data.supplierTransactions)).toEqual({
      purchases: 3750000, opening: 0, paid: 200000, balance: 3550000,
    });
    expect(getSupplierLedger("NLB", data.supplierTransactions)[0].balanceCents).toBe(3550000);
    const corrected = correctUnusedBatchPrice(data, "batch", 3150);
    expect(getSupplierBalanceCents("NLB", corrected.supplierTransactions)).toBe(2950000);
    expect(getSupplierBalanceCents("DLB", corrected.supplierTransactions)).toBe(0);
  });

  it("corrects an unused batch cost and preserves already allocated batches", () => {
    const data = createEmptyAppData();
    data.supplierTransactions.push(ticketBatch("batch", "NLB", 1000, 250));
    const corrected = correctUnusedBatchPrice(data, "batch", 3150);
    expect(getSupplierBalanceCents("NLB", corrected.supplierTransactions)).toBe(3150000);
    const allocation = allocatePooledTickets(1, corrected.supplierTransactions, [], "2026-12-24");
    expect(3250 - allocation.purchaseCostCents).toBe(100);
    corrected.sellerTransactions.push(sellerSale({ allocations: allocation.allocations }));
    expect(() => correctUnusedBatchPrice(corrected, "batch", 3100)).toThrow("already has sales");
    expect(data.supplierTransactions[0].commissionPerTicketCents).toBe(250);
  });

  it("updates linked costs and payable when correcting a batch price", () => {
    const data = createEmptyAppData();
    data.supplierTransactions.push(ticketBatch("batch", "NLB", 1000, 250));
    data.sellerTransactions.push(sellerSale({
      quantity: 1, grossValueCents: 4000, netBillCents: 3250,
      commissionEarnedCents: 250, purchaseCostCents: 3750, sellerDiscountCents: 750,
      allocations: [{ supplierTransactionId: "batch", quantity: 1 }],
    }));
    const corrected = correctBatchPurchasePrices(data, { batch: 3150 });
    expect(getSupplierBalanceCents("NLB", corrected.supplierTransactions)).toBe(3150000);
    expect(corrected.sellerTransactions[0].purchaseCostCents).toBe(3150);
    expect(corrected.sellerTransactions[0].commissionEarnedCents).toBe(850);
    expect(calculateDailyTotals("2026-12-24", corrected.sellerTransactions).netProfitCents).toBe(100);
    expect(data.sellerTransactions[0].purchaseCostCents).toBe(3750);
    expect(() => correctBatchPurchasePrices(data, { batch: 4100 })).toThrow();
  });

  it("allocates shared stock across suppliers and calculates the purchase cost", () => {
    const batches = [
      ticketBatch("nlb", "NLB", 2, 750, "2026-12-23"),
      ticketBatch("dlb", "DLB", 3, 700, "2026-12-24"),
    ];
    const allocation = allocatePooledTickets(3, batches, [], "2026-12-24");
    expect(allocation).toEqual({
      allocations: [
        { supplierTransactionId: "nlb", quantity: 2 },
        { supplierTransactionId: "dlb", quantity: 1 },
      ],
      faceValueCents: 12000,
      purchaseCostCents: 9800,
      commissionEarnedCents: 2200,
    });
    const sale = sellerSale({ agentId: null, quantity: 3, allocations: allocation.allocations });
    expect(getPooledAvailableTicketCount(batches, [sale], "2026-12-24")).toBe(2);
    expect(getPooledAvailableTicketCount(batches, [sale], "2026-12-23")).toBe(2);
    expect(() => allocatePooledTickets(3, batches, [], "2026-12-23")).toThrow("Not enough tickets");
  });

  it("keeps explicit lending prices and discounts when loading saved data", () => {
    const data = createEmptyAppData();
    data.sellerTransactions.push(sellerSale({
      agentId: null, lendingPriceCents: 3350, purchaseCostCents: 6500,
      sellerDiscountCents: 1300, netBillCents: 6700,
    }));
    expect(normalizeAppData(data)).toEqual({ data, migrated: false });
  });

  it("allocates FIFO batches and blocks overselling", () => {
    const batches = [
      ticketBatch("batch-1", "NLB", 2, 600, "2026-12-23"),
      ticketBatch("batch-2", "NLB", 4, 700, "2026-12-24"),
    ];
    const existing = [sellerSale({ allocations: [{ supplierTransactionId: "batch-1", quantity: 1 }] })];
    expect(getAvailableTicketCount("NLB", batches, existing)).toBe(5);
    expect(allocateTickets("NLB", 3, batches, existing)).toEqual({
      allocations: [
        { supplierTransactionId: "batch-1", quantity: 1 },
        { supplierTransactionId: "batch-2", quantity: 2 },
      ],
      commissionEarnedCents: 2000,
    });
    expect(() => allocateTickets("NLB", 7, batches, existing)).toThrow("Not enough tickets");
  });

  it("calculates payable from deliveries, opening balances, and payments", () => {
    const entries: SupplierTransaction[] = [
      { ...ticketBatch("b1", "DLB", 10, 500), kind: "tickets" },
      {
        id: "opening",
        kind: "opening",
        agentId: "DLB",
        date: "2026-12-23",
        ticketPriceCents: null,
        quantity: 0,
        commissionPerTicketCents: 0,
        grossValueCents: 0,
        netPayableCents: 5000,
        amountPaidCents: 0,
        note: "",
        createdAt: "2026-12-23T08:00:00.000Z",
      },
      {
        id: "paid",
        kind: "payment",
        agentId: "DLB",
        date: "2026-12-25",
        ticketPriceCents: null,
        quantity: 0,
        commissionPerTicketCents: 0,
        grossValueCents: 0,
        netPayableCents: 0,
        amountPaidCents: 12000,
        note: "",
        createdAt: "2026-12-25T08:00:00.000Z",
      },
    ];
    expect(getSupplierBalanceCents("DLB", entries)).toBe(28000);
  });
});

describe("local data migration", () => {
  it("updates previous built-in prices while preserving custom prices and transactions", () => {
    const data = createEmptyAppData();
    const old = { ...data, settings: { ...data.settings, pricingDefaultsVersion: undefined,
      defaultPurchasePriceCents: 3250, defaultLendingPriceCents: 3350 } };
    expect(normalizeAppData(old).data.settings).toMatchObject({
      defaultPurchasePriceCents: 3150, defaultLendingPriceCents: 3250, pricingDefaultsVersion: 2,
    });
    const custom = { ...old, settings: { ...old.settings, defaultPurchasePriceCents: 3000 } };
    expect(normalizeAppData(custom).data.settings.defaultPurchasePriceCents).toBe(3000);
    const explicitlySaved = { ...data, settings: { ...data.settings,
      defaultPurchasePriceCents: 3250, defaultLendingPriceCents: 3350 } };
    expect(normalizeAppData(explicitlySaved).data.settings).toEqual(explicitlySaved.settings);
  });

  it("preserves a previous schema snapshot as an archive instead of remapping it", () => {
    const oldSnapshot = { customers: [{ name: "Old record" }], sales: [] };
    const result = normalizeAppData(oldSnapshot);
    expect(result.migrated).toBe(true);
    expect(result.data.legacyArchive).toEqual(oldSnapshot);
    expect(result.data.sellers).toEqual([]);
    expect(normalizeAppData(createEmptyAppData()).migrated).toBe(false);
  });

  it("archives malformed schema-v2 records rather than trusting their shape", () => {
    const invalidSnapshot = {
      ...createEmptyAppData(),
      sellerTransactions: [{ id: "broken", date: "not-a-date" }],
    };
    const result = normalizeAppData(invalidSnapshot);
    expect(result.migrated).toBe(true);
    expect(result.data.sellerTransactions).toEqual([]);
    expect(result.data.legacyArchive).toEqual(invalidSnapshot);
  });
});
