import {
  calculateDailyTotals,
  countSoldBySupplier,
  getSellerDiscountCents,
  getSaleProfitCents,
  getSellerBalanceCents,
  getSupplierBalanceCents,
  isValidDateKey,
  type AppData,
  type DailyTotals,
  type SupplierId,
} from "./ledger";

export interface DailyReport extends DailyTotals {
  date: string;
  ticketsPurchasedByAgent: Record<SupplierId, number>;
  paidToAgentsByAgentCents: Record<SupplierId, number>;
}

export interface MonthlyReport {
  year: number;
  month: number;
  from: string;
  to: string;
  ticketsPurchasedByAgent: Record<SupplierId, number>;
  ticketsSoldByAgent: Record<SupplierId, number>;
  ticketsPurchased: number;
  ticketsSold: number;
  grossSalesCents: number;
  cashCollectedCents: number;
  creditGivenCents: number;
  commissionEarnedCents: number;
  sellerCommissionCents: number;
  netProfitCents: number;
  paidToAgentsByAgentCents: Record<SupplierId, number>;
  paidToAgentsCents: number;
  outstandingReceivablesCents: number;
  outstandingPayablesByAgentCents: Record<SupplierId, number>;
  outstandingPayablesCents: number;
}

export interface SalesTrendDay {
  date: string;
  tickets: number;
  salesCents: number;
}

export function getSalesTrend(data: AppData, endingDate: string): SalesTrendDay[] {
  if (!isValidDateKey(endingDate)) throw new Error("Report date is invalid.");
  const end = new Date(`${endingDate}T00:00:00.000Z`);
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(end);
    day.setUTCDate(day.getUTCDate() - (6 - index));
    const date = day.toISOString().slice(0, 10);
    const sales = data.sellerTransactions.filter((item) => item.kind === "sale" && item.date === date);
    return {
      date,
      tickets: sales.reduce((sum, item) => sum + item.quantity, 0),
      salesCents: sales.reduce((sum, item) => sum + item.netBillCents, 0),
    };
  });
}

export function getDailyReport(data: AppData, date: string): DailyReport {
  if (!isValidDateKey(date)) throw new Error("Report date is invalid.");
  const totals = calculateDailyTotals(date, data.sellerTransactions, data.supplierTransactions);
  const ticketsPurchasedByAgent: Record<SupplierId, number> = { NLB: 0, DLB: 0 };
  const paidToAgentsByAgentCents: Record<SupplierId, number> = { NLB: 0, DLB: 0 };

  for (const transaction of data.supplierTransactions) {
    if (transaction.date !== date) continue;
    if (transaction.kind === "tickets") {
      ticketsPurchasedByAgent[transaction.agentId] += transaction.quantity;
    }
    if (transaction.kind === "payment") {
      paidToAgentsByAgentCents[transaction.agentId] += transaction.amountPaidCents;
    }
  }

  return {
    ...totals,
    date,
    ticketsPurchasedByAgent,
    paidToAgentsByAgentCents,
  };
}

export function getMonthlyReport(data: AppData, year: number, month: number): MonthlyReport {
  if (!Number.isInteger(year) || year < 2000 || year > 9999) {
    throw new Error("Report year is invalid.");
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error("Report month is invalid.");
  }

  const monthText = String(month).padStart(2, "0");
  const from = `${year}-${monthText}-01`;
  const to = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  const ticketsPurchasedByAgent: Record<SupplierId, number> = { NLB: 0, DLB: 0 };
  const ticketsSoldByAgent: Record<SupplierId, number> = { NLB: 0, DLB: 0 };
  const paidToAgentsByAgentCents: Record<SupplierId, number> = { NLB: 0, DLB: 0 };
  let grossSalesCents = 0;
  let cashCollectedCents = 0;
  let creditGivenCents = 0;
  let commissionEarnedCents = 0;
  let sellerCommissionCents = 0;
  let netProfitCents = 0;

  for (const transaction of data.supplierTransactions) {
    if (transaction.date < from || transaction.date > to) continue;
    if (transaction.kind === "tickets") {
      ticketsPurchasedByAgent[transaction.agentId] += transaction.quantity;
    } else if (transaction.kind === "payment") {
      paidToAgentsByAgentCents[transaction.agentId] += transaction.amountPaidCents;
    }
  }

  for (const transaction of data.sellerTransactions) {
    if (transaction.date < from || transaction.date > to || transaction.kind === "opening") {
      continue;
    }
    cashCollectedCents += transaction.cashReceivedCents;
    if (transaction.kind === "credit") creditGivenCents += transaction.netBillCents;
    if (transaction.kind !== "sale") continue;
    const counts = countSoldBySupplier(transaction, data.supplierTransactions);
    ticketsSoldByAgent.NLB += counts.NLB;
    ticketsSoldByAgent.DLB += counts.DLB;
    grossSalesCents += transaction.grossValueCents;
    if (transaction.sellerId !== null) {
      creditGivenCents += Math.max(
        0,
        transaction.netBillCents - transaction.cashReceivedCents,
      );
    }
    commissionEarnedCents += transaction.commissionEarnedCents;
    sellerCommissionCents += getSellerDiscountCents(transaction);
    netProfitCents += getSaleProfitCents(transaction);
  }

  const outstandingReceivablesCents = data.sellers.reduce(
    (total, seller) =>
      total + Math.max(0, getSellerBalanceCents(seller.id, data.sellerTransactions, to)),
    0,
  );
  const outstandingPayablesByAgentCents: Record<SupplierId, number> = {
    NLB: Math.max(0, getSupplierBalanceCents("NLB", data.supplierTransactions, to)),
    DLB: Math.max(0, getSupplierBalanceCents("DLB", data.supplierTransactions, to)),
  };
  const paidToAgentsCents =
    paidToAgentsByAgentCents.NLB + paidToAgentsByAgentCents.DLB;
  const outstandingPayablesCents =
    outstandingPayablesByAgentCents.NLB + outstandingPayablesByAgentCents.DLB;

  return {
    year,
    month,
    from,
    to,
    ticketsPurchasedByAgent,
    ticketsSoldByAgent,
    ticketsPurchased:
      ticketsPurchasedByAgent.NLB + ticketsPurchasedByAgent.DLB,
    ticketsSold: ticketsSoldByAgent.NLB + ticketsSoldByAgent.DLB,
    grossSalesCents,
    cashCollectedCents,
    creditGivenCents,
    commissionEarnedCents,
    sellerCommissionCents,
    netProfitCents,
    paidToAgentsByAgentCents,
    paidToAgentsCents,
    outstandingReceivablesCents,
    outstandingPayablesByAgentCents,
    outstandingPayablesCents,
  };
}

export function reportCsv(report: DailyReport | MonthlyReport): string {
  const rows: Array<[string, string | number]> =
    "date" in report
      ? [
          ["Date", report.date],
          ["NLB tickets purchased", report.ticketsPurchasedByAgent.NLB],
          ["DLB tickets purchased", report.ticketsPurchasedByAgent.DLB],
          ["NLB tickets sold", report.ticketsSoldByAgent.NLB],
          ["DLB tickets sold", report.ticketsSoldByAgent.DLB],
          ["Gross sales (Rs.)", report.grossSalesCents / 100],
          ["Cash collected (Rs.)", report.cashCollectedCents / 100],
          ["Credit given (Rs.)", report.creditGivenCents / 100],
          ["Commission earned (Rs.)", report.commissionEarnedCents / 100],
          ["Seller commission (Rs.)", report.sellerCommissionCents / 100],
          ["Net profit (Rs.)", report.netProfitCents / 100],
          ["Paid to NLB (Rs.)", report.paidToAgentsByAgentCents.NLB / 100],
          ["Paid to DLB (Rs.)", report.paidToAgentsByAgentCents.DLB / 100],
        ]
      : [
          ["Month", `${report.year}-${String(report.month).padStart(2, "0")}`],
          ["NLB tickets purchased", report.ticketsPurchasedByAgent.NLB],
          ["DLB tickets purchased", report.ticketsPurchasedByAgent.DLB],
          ["NLB tickets sold", report.ticketsSoldByAgent.NLB],
          ["DLB tickets sold", report.ticketsSoldByAgent.DLB],
          ["Gross sales (Rs.)", report.grossSalesCents / 100],
          ["Cash collected (Rs.)", report.cashCollectedCents / 100],
          ["Credit given (Rs.)", report.creditGivenCents / 100],
          ["Commission earned (Rs.)", report.commissionEarnedCents / 100],
          ["Seller commission (Rs.)", report.sellerCommissionCents / 100],
          ["Net monthly profit (Rs.)", report.netProfitCents / 100],
          ["Paid to NLB (Rs.)", report.paidToAgentsByAgentCents.NLB / 100],
          ["Paid to DLB (Rs.)", report.paidToAgentsByAgentCents.DLB / 100],
          ["Outstanding receivables (Rs.)", report.outstandingReceivablesCents / 100],
          ["Outstanding NLB payable (Rs.)", report.outstandingPayablesByAgentCents.NLB / 100],
          ["Outstanding DLB payable (Rs.)", report.outstandingPayablesByAgentCents.DLB / 100],
        ];

  return rows.map(([label, value]) => `${csvCell(label)},${csvCell(value)}`).join("\r\n");
}

function csvCell(value: string | number): string {
  return `"${String(value).replace(/"/g, '""')}"`;
}

