import { describe, expect, it } from "vitest";
import {
  allocatePaymentOldestFirst,
  allocateStockOldestFirst,
  customerBalanceCents,
  dailyCashExpectedCents,
  duplicateWinningTicket,
  inventorySummary,
  lastDayStatus,
  parseLkrToCents,
  saleOutstandingCents,
  supplierBalanceCents,
  type BankDeposit,
  type CashExpense,
  type CustomerPayment,
  type DayStatusEvent,
  type Purchase,
  type Sale,
  type SupplierOpeningBalance,
  type SupplierPayment,
  type TicketReturn,
  type WinningTicket,
} from "../src/lib/ledger";

const purchases: Purchase[] = [
  {
    id: "p1",
    supplier: "Supplier A",
    lottery: "NLB",
    drawDate: "2026-12-24",
    quantity: 10,
    unitCostCents: null,
    serialStart: "001",
    serialEnd: "010",
    createdAt: "2026-12-23T08:00:00.000Z",
  },
  {
    id: "p2",
    supplier: "Supplier B",
    lottery: "NLB",
    drawDate: "2026-12-24",
    quantity: 5,
    unitCostCents: null,
    serialStart: "011",
    serialEnd: "015",
    createdAt: "2026-12-23T09:00:00.000Z",
  },
];

describe("inventory calculations", () => {
  it("tracks received, sold, returned, and closing stock for a draw", () => {
    const sales: Sale[] = [
      {
        id: "s1",
        customerId: "c1",
        lottery: "NLB",
        drawDate: "2026-12-24",
        quantity: 4,
        totalCents: 16000,
        paidCents: 16000,
        createdAt: "2026-12-23T10:00:00.000Z",
        allocations: [{ purchaseId: "p1", quantity: 4 }],
      },
    ];
    const returns: TicketReturn[] = [
      {
        id: "r1",
        purchaseId: "p1",
        quantity: 2,
        serials: "009-010",
        receivedBy: "Owner",
        createdAt: "2026-12-23T11:00:00.000Z",
      },
    ];

    expect(inventorySummary(purchases, sales, returns, "NLB", "2026-12-24")).toEqual({
      opening: 0,
      received: 15,
      sold: 4,
      returned: 2,
      closing: 9,
    });
  });

  it("allocates sales from the oldest lot and blocks stock overselling", () => {
    const allocations = allocateStockOldestFirst(
      purchases,
      [],
      [],
      "NLB",
      "2026-12-24",
      12,
    );
    expect(allocations).toEqual([
      { purchaseId: "p1", quantity: 10 },
      { purchaseId: "p2", quantity: 2 },
    ]);
    expect(() =>
      allocateStockOldestFirst(purchases, [], [], "NLB", "2026-12-24", 16),
    ).toThrow("Not enough tickets");
  });
});

describe("customer ledger calculations", () => {
  const sales: Sale[] = [
    {
      id: "s1",
      customerId: "c1",
      lottery: "NLB",
      drawDate: "2026-12-24",
      quantity: 2,
      totalCents: 8000,
      paidCents: 2000,
      createdAt: "2026-12-20T10:00:00.000Z",
      allocations: [],
    },
    {
      id: "s2",
      customerId: "c1",
      lottery: "DLB",
      drawDate: "2026-12-24",
      quantity: 1,
      totalCents: 4000,
      paidCents: 0,
      createdAt: "2026-12-21T10:00:00.000Z",
      allocations: [],
    },
  ];

  it("derives balances from sales, payments, and an opening balance", () => {
    const payments: CustomerPayment[] = [
      {
        id: "pay1",
        customerId: "c1",
        amountCents: 3000,
        allocations: [{ saleId: "s1", amountCents: 3000 }],
        creditCents: 0,
        createdAt: "2026-12-22T10:00:00.000Z",
      },
    ];
    expect(
      customerBalanceCents(
        "c1",
        sales,
        payments,
        [{ id: "opening", customerId: "c1", amountCents: 5000, createdAt: "" }],
      ),
    ).toBe(12000);
  });

  it("applies payment to oldest debt first and keeps overpayment as credit", () => {
    const result = allocatePaymentOldestFirst("c1", 10000, sales, []);
    expect(result).toEqual({
      allocations: [
        { saleId: "s1", amountCents: 6000 },
        { saleId: "s2", amountCents: 4000 },
      ],
      creditCents: 0,
    });
    expect(allocatePaymentOldestFirst("c1", 14000, sales, []).creditCents).toBe(4000);
  });

  it("shows a sale as paid when a later payment is allocated to it", () => {
    const payment: CustomerPayment = {
      id: "pay2",
      customerId: "c1",
      amountCents: 6000,
      allocations: [{ saleId: "s1", amountCents: 6000 }],
      creditCents: 0,
      createdAt: "2026-12-22T11:00:00.000Z",
    };
    expect(saleOutstandingCents(sales[0], [payment])).toBe(0);
    expect(saleOutstandingCents(sales[1], [payment])).toBe(4000);
  });
});

describe("LKR input", () => {
  it("converts decimal rupees to integer cents without rounding", () => {
    expect(parseLkrToCents("40")).toBe(4000);
    expect(parseLkrToCents("1,250.05")).toBe(125005);
    expect(parseLkrToCents("3.456")).toBeNull();
  });
});

describe("supplier ledger and bank deposits", () => {
  it("calculates supplier debt from deliveries, returns, payments, deposits, and credited prizes", () => {
    const ticket: WinningTicket = {
      id: "w1",
      lottery: "NLB",
      drawNumber: "123",
      serial: "005",
      prizeCents: 10000,
      customerId: "c1",
      status: "credited",
      supplierId: "Supplier A",
      createdAt: "2026-12-24T12:00:00.000Z",
      handedOverAt: "2026-12-24T12:00:00.000Z",
      receivedBy: "Supplier",
      receiptReference: "H-1",
    };
    const cashPayment: SupplierPayment = {
      id: "sp1",
      supplierId: "Supplier A",
      amountCents: 30000,
      method: "cash",
      createdAt: "2026-12-24T12:00:00.000Z",
      note: "",
    };
    const deposit: BankDeposit = {
      id: "d1",
      bankAccount: "Bank A",
      amountCents: 40000,
      supplierId: "Supplier A",
      createdAt: "2026-12-24T12:00:00.000Z",
      slipReference: "S-1",
    };
    const opening: SupplierOpeningBalance = {
      id: "o1",
      supplierId: "Supplier A",
      amountCents: 50000,
      createdAt: "2026-12-24T12:00:00.000Z",
    };
    const pricedPurchases = [{ ...purchases[0], unitCostCents: 25000 }];

    expect(supplierBalanceCents("Supplier A", pricedPurchases, [
      { id: "r1", purchaseId: "p1", quantity: 2, serials: "", receivedBy: "Supplier", createdAt: "2026-12-24T12:00:00.000Z" },
    ], [cashPayment], [deposit], [opening], [ticket])).toBe(170000);
    expect(supplierBalanceCents("Supplier A", pricedPurchases, [], [], [], [], [{ ...ticket, status: "handed_to_supplier" }])).toBe(250000);
  });

  it("counts a linked supplier deposit once in expected cash", () => {
    const deposit: BankDeposit = {
      id: "d1",
      bankAccount: "Bank A",
      amountCents: 300000,
      supplierId: "Supplier A",
      createdAt: "2026-12-24T12:00:00.000Z",
      slipReference: "S-1",
    };
    const supplierPayment: SupplierPayment = {
      id: "sp1",
      supplierId: "Supplier A",
      amountCents: 100000,
      method: "cash",
      createdAt: "2026-12-24T12:00:00.000Z",
      note: "",
    };
    const expense: CashExpense = {
      id: "e1",
      amountCents: 50000,
      category: "Transport",
      createdAt: "2026-12-24T12:00:00.000Z",
    };
    const customerPayment: CustomerPayment = {
      id: "cp1",
      customerId: "c1",
      amountCents: 5000,
      allocations: [],
      creditCents: 0,
      createdAt: "2026-12-24T12:00:00.000Z",
    };
    const cashSale: Sale = {
      id: "s-cash",
      customerId: "c1",
      lottery: "NLB",
      drawDate: "2026-12-24",
      quantity: 1,
      totalCents: 4000,
      paidCents: 2000,
      createdAt: "2026-12-24T12:00:00.000Z",
      allocations: [],
    };
    expect(dailyCashExpectedCents(
      "2026-12-24",
      1000000,
      [cashSale],
      [customerPayment],
      [supplierPayment],
      [deposit],
      [expense],
    )).toBe(557000);
  });
});

describe("winning ticket controls", () => {
  const ticket: WinningTicket = {
    id: "w1",
    lottery: "DLB",
    drawNumber: "777",
    serial: "S-10",
    prizeCents: 250000,
    customerId: "c1",
    status: "received",
    supplierId: null,
    createdAt: "2026-12-24T12:00:00.000Z",
    handedOverAt: null,
    receivedBy: null,
    receiptReference: null,
  };

  it("rejects duplicate lottery, draw, and serial combinations", () => {
    expect(duplicateWinningTicket([ticket], "DLB", "777", "S-10")).toBe(true);
    expect(duplicateWinningTicket([ticket], "NLB", "777", "S-10")).toBe(false);
    expect(duplicateWinningTicket([ticket], "DLB", "778", "S-10")).toBe(false);
  });

  it("applies prize credit to the customer only after confirmation", () => {
    expect(customerBalanceCents("c1", [], [], [], [ticket])).toBe(0);
    expect(customerBalanceCents("c1", [], [], [], [{ ...ticket, status: "credited" }])).toBe(-250000);
    expect(customerBalanceCents("c1", [], [], [], [{ ...ticket, status: "reimbursed" }])).toBe(-250000);
  });

  it("uses the most recent owner day-status event", () => {
    const events: DayStatusEvent[] = [
      { id: "c1", date: "2026-12-24", status: "closed", reason: "closed", createdAt: "2026-12-24T12:00:00.000Z" },
      { id: "r1", date: "2026-12-24", status: "reopened", reason: "correction", createdAt: "2026-12-24T12:10:00.000Z" },
    ];
    expect(lastDayStatus(events, "2026-12-24")).toBe("reopened");
    expect(lastDayStatus(events, "2026-12-25")).toBeNull();
  });
});
