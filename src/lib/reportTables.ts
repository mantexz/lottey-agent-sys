import { getSellerDiscountCents, type AppData, type SellerTransaction } from "./ledger";
import { getDailyReport, getMonthlyReport, getSalesTrend } from "./reports";

export type ReportUnit = "count" | "money";
export interface ReportRow {
  label: string;
  unit: ReportUnit;
  values: Array<number | null>;
  highlight?: boolean;
}

// Split integer cents without losing a cent when a sale spans both suppliers.
function split(total: number, nlbWeight: number, dlbWeight: number): [number, number] {
  const weight = nlbWeight + dlbWeight;
  if (!weight) return [0, 0];
  const nlb = Math.round(total * (nlbWeight / weight));
  return [nlb, total - nlb];
}

function saleWeights(sale: SellerTransaction, data: AppData) {
  const quantities: [number, number] = [0, 0];
  const faces: [number, number] = [0, 0];
  const commissions: [number, number] = [0, 0];
  if (sale.agentId) {
    const index = sale.agentId === "NLB" ? 0 : 1;
    quantities[index] = sale.quantity;
    faces[index] = sale.grossValueCents;
    commissions[index] = sale.commissionEarnedCents;
  } else {
    for (const allocation of sale.allocations) {
      const batch = data.supplierTransactions.find((item) => item.id === allocation.supplierTransactionId);
      if (!batch) continue;
      const index = batch.agentId === "NLB" ? 0 : 1;
      quantities[index] += allocation.quantity;
      faces[index] += allocation.quantity * (batch.ticketPriceCents ?? 0);
      commissions[index] += allocation.quantity * batch.commissionPerTicketCents;
    }
  }
  return { quantities, faces, commissions };
}

export function getReportTables(data: AppData, date: string, month: string) {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error("Invalid report month.");
  const [year, monthNumber] = month.split("-").map(Number);
  const daily = getDailyReport(data, date);
  const monthly = getMonthlyReport(data, year, monthNumber);
  const trend = getSalesTrend(data, date);
  const dailyRows: ReportRow[] = [
    { label: "NLB tickets sold", unit: "count", values: [daily.ticketsSoldByAgent.NLB] },
    { label: "DLB tickets sold", unit: "count", values: [daily.ticketsSoldByAgent.DLB] },
    { label: "Gross sales", unit: "money", values: [daily.grossSalesCents / 100] },
    { label: "Cash collected today", unit: "money", values: [daily.cashCollectedCents / 100] },
    { label: "Credit given today", unit: "money", values: [daily.creditGivenCents / 100] },
    { label: "Commission earned", unit: "money", values: [daily.commissionEarnedCents / 100] },
    { label: "Distributor discount", unit: "money", values: [daily.sellerCommissionCents / 100] },
    { label: "Today's estimated profit", unit: "money", values: [daily.netProfitCents / 100], highlight: true },
    { label: "Paid to NLB", unit: "money", values: [daily.paidToAgentsByAgentCents.NLB / 100] },
    { label: "Paid to DLB", unit: "money", values: [daily.paidToAgentsByAgentCents.DLB / 100] },
  ];
  const gross = [0, 0];
  const commission = [0, 0];
  const discount = [0, 0];
  const cash = [0, 0];
  for (const sale of data.sellerTransactions) {
    if (sale.kind !== "sale" || sale.date < monthly.from || sale.date > monthly.to) continue;
    const { quantities, faces, commissions } = saleWeights(sale, data);
    const grossParts = split(sale.grossValueCents, ...faces);
    const commissionParts = commissions[0] + commissions[1] === sale.commissionEarnedCents
      ? commissions : split(sale.commissionEarnedCents, ...quantities);
    const billedParts = split(sale.netBillCents, ...quantities);
    const discountParts: [number, number] = sale.sellerDiscountCents !== undefined
      ? [grossParts[0] - billedParts[0], grossParts[1] - billedParts[1]]
      : split(getSellerDiscountCents(sale), ...quantities);
    const cashParts = split(sale.cashReceivedCents, ...quantities);
    for (let i = 0; i < 2; i++) {
      gross[i] += grossParts[i];
      commission[i] += commissionParts[i];
      discount[i] += discountParts[i];
      cash[i] += cashParts[i];
    }
  }
  const money = (parts: number[], total: number): Array<number | null> => [parts[0] / 100, parts[1] / 100, total / 100];
  const monthlyRows: ReportRow[] = [
    { label: "Tickets purchased", unit: "count", values: [monthly.ticketsPurchasedByAgent.NLB, monthly.ticketsPurchasedByAgent.DLB, monthly.ticketsPurchased] },
    { label: "Tickets sold", unit: "count", values: [monthly.ticketsSoldByAgent.NLB, monthly.ticketsSoldByAgent.DLB, monthly.ticketsSold] },
    { label: "Gross sales", unit: "money", values: money(gross, monthly.grossSalesCents) },
    { label: "Cash collected", unit: "money", values: money(cash, monthly.cashCollectedCents) },
    { label: "Commission earned", unit: "money", values: money(commission, monthly.commissionEarnedCents) },
    { label: "Distributor discount", unit: "money", values: money(discount, monthly.sellerCommissionCents) },
    { label: "Paid to board", unit: "money", values: [monthly.paidToAgentsByAgentCents.NLB / 100, monthly.paidToAgentsByAgentCents.DLB / 100, monthly.paidToAgentsCents / 100] },
    { label: "Payable balance at month end", unit: "money", values: [monthly.outstandingPayablesByAgentCents.NLB / 100, monthly.outstandingPayablesByAgentCents.DLB / 100, monthly.outstandingPayablesCents / 100] },
    { label: "Sellers' total due", unit: "money", values: [null, null, monthly.outstandingReceivablesCents / 100] },
    { label: "Net monthly profit", unit: "money", values: [(commission[0] - discount[0]) / 100, (commission[1] - discount[1]) / 100, monthly.netProfitCents / 100], highlight: true },
  ];
  return {
    date, month,
    monthLabel: new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" })
      .format(new Date(`${month}-01T00:00:00Z`)),
    dailyRows, monthlyRows, trend,
    notes: "Supplier splits follow ticket allocations. Seller payments without a supplier are included in total cash only. Balances are as of month end.",
  };
}
