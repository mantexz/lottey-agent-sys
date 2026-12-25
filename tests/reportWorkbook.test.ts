import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { createEmptyAppData, type SupplierTransaction } from "../src/lib/ledger";
import { getReportTables } from "../src/lib/reportTables";
import { createReportWorkbook } from "../electron/reportWorkbook";

function fixture() {
  const data = createEmptyAppData();
  data.sellers.push({ id: "seller", name: "Seller", phone: "", defaultCommissionCents: null, createdAt: "" });
  const batch = (id: string, agentId: "NLB" | "DLB", face: number, cost: number): SupplierTransaction => ({
    id, agentId, kind: "tickets", date: "2026-12-24", ticketPriceCents: face, quantity: 1,
    commissionPerTicketCents: face - cost, grossValueCents: face, netPayableCents: cost,
    amountPaidCents: 0, note: "", createdAt: "",
  });
  data.supplierTransactions.push(batch("n", "NLB", 4000, 3150), batch("d", "DLB", 10000, 8000));
  data.sellerTransactions.push({
    id: "sale", kind: "sale", sellerId: "seller", date: "2026-12-25", agentId: null,
    ticketPriceCents: null, quantity: 2, grossValueCents: 14000, netBillCents: 11250,
    sellerCommissionPerTicketCents: 0, commissionEarnedCents: 2850, cashReceivedCents: 5000,
    lendingPriceCents: 5625, purchaseCostCents: 11150, sellerDiscountCents: 2750,
    allocations: [{ supplierTransactionId: "n", quantity: 1 }, { supplierTransactionId: "d", quantity: 1 }], note: "", createdAt: "",
  }, {
    id: "payment", kind: "payment", sellerId: "seller", date: "2026-12-25", agentId: null,
    ticketPriceCents: null, quantity: 0, grossValueCents: 0, netBillCents: 0,
    sellerCommissionPerTicketCents: 0, commissionEarnedCents: 0, cashReceivedCents: 1000,
    allocations: [], note: "", createdAt: "",
  });
  return data;
}

describe("accounting report workbook", () => {
  it("splits mixed supplier sales and retains unassigned payments in combined cash", () => {
    const tables = getReportTables(fixture(), "2026-12-25", "2026-12");
    const row = (label: string) => tables.monthlyRows.find((item) => item.label === label)?.values;
    expect(row("Gross sales")).toEqual([40, 100, 140]);
    expect(row("Cash collected")).toEqual([25, 25, 60]);
    expect(row("Net monthly profit")).toEqual([24.75, -23.75, 1]);
    expect(row("Sellers' total due")).toEqual([null, null, 52.5]);
  });

  it("writes numeric currency cells and Excel SUM formulas in a readable workbook", async () => {
    const workbook = createReportWorkbook(fixture(), "2026-12-25", "2026-12", new Date("2026-12-25T12:00:00Z"));
    const bytes = await workbook.xlsx.writeBuffer();
    const reopened = new ExcelJS.Workbook();
    await reopened.xlsx.load(bytes);
    const sheet = reopened.getWorksheet("Sales and Profit")!;
    expect(sheet.getCell("A1").text).toContain("Lottery Sales & Profit Report");
    let sumFormula = false;
    let currencyNumber = false;
    sheet.eachRow((row) => row.eachCell((cell) => {
      if (cell.type === ExcelJS.ValueType.Formula && String(cell.formula).startsWith("SUM(")) sumFormula = true;
      if (cell.type === ExcelJS.ValueType.Number && cell.numFmt?.includes('"Rs. "')) currencyNumber = true;
    }));
    expect(sumFormula).toBe(true);
    expect(currencyNumber).toBe(true);
    expect(sheet.pageSetup.orientation).toBe("landscape");
  });
});
