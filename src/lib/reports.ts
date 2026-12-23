import {
  customerBalanceCents,
  localDateKey,
  supplierBalanceCents,
  type BankDeposit,
  type CashExpense,
  type CustomerAccount,
  type CustomerPayment,
  type OpeningBalance,
  type Purchase,
  type Sale,
  type SupplierOpeningBalance,
  type SupplierPayment,
  type TicketReturn,
  type WinningTicket,
} from "./ledger";

export type ReportPeriod = "daily" | "weekly" | "monthly";

export interface ReportSummary {
  from: string;
  to: string;
  ticketsOpening: number;
  ticketsBought: number;
  ticketsSold: number;
  ticketsReturned: number;
  ticketsClosing: number;
  salesCents: number;
  creditGivenCents: number;
  moneyCollectedCents: number;
  ticketCostCents: number;
  commissionCents: number;
  expensesCents: number;
  estimatedProfitCents: number;
  customerDebtCents: number;
  supplierDebtCents: number;
}

export function reportDateRange(period: ReportPeriod, endDate: string): { from: string; to: string } {
  const end = new Date(`${endDate}T12:00:00`);
  if (Number.isNaN(end.getTime())) throw new Error("Report date is invalid.");

  if (period === "daily") return { from: endDate, to: endDate };
  if (period === "weekly") {
    const start = new Date(end);
    start.setDate(start.getDate() - 6);
    return { from: localDateKey(start), to: endDate };
  }
  const start = new Date(end.getFullYear(), end.getMonth(), 1, 12);
  return { from: localDateKey(start), to: endDate };
}

function inRange(createdAt: string, from: string, to: string) {
  const date = localDateKey(createdAt);
  return date >= from && date <= to;
}

export function buildReportSummary(
  from: string,
  to: string,
  customers: CustomerAccount[],
  purchases: Purchase[],
  sales: Sale[],
  returns: TicketReturn[],
  payments: CustomerPayment[],
  openingBalances: OpeningBalance[],
  winningTickets: WinningTicket[],
  supplierPayments: SupplierPayment[],
  deposits: BankDeposit[],
  supplierOpeningBalances: SupplierOpeningBalance[],
  expenses: CashExpense[],
): ReportSummary {
  const periodPurchases = purchases.filter((purchase) => inRange(purchase.createdAt, from, to));
  const periodSales = sales.filter((sale) => inRange(sale.createdAt, from, to));
  const periodReturns = returns.filter((ticketReturn) => inRange(ticketReturn.createdAt, from, to));
  const periodPayments = payments.filter((payment) => inRange(payment.createdAt, from, to));
  const periodExpenses = expenses.filter((expense) => inRange(expense.createdAt, from, to));
  const ticketsBought = periodPurchases.reduce((total, purchase) => total + purchase.quantity, 0);
  const ticketsSold = periodSales.reduce((total, sale) => total + sale.quantity, 0);
  const ticketsReturned = periodReturns.reduce((total, ticketReturn) => total + ticketReturn.quantity, 0);
  const receivedThroughEnd = purchases
    .filter((purchase) => localDateKey(purchase.createdAt) <= to)
    .reduce((total, purchase) => total + purchase.quantity, 0);
  const soldThroughEnd = sales
    .filter((sale) => localDateKey(sale.createdAt) <= to)
    .reduce((total, sale) => total + sale.quantity, 0);
  const returnedThroughEnd = returns
    .filter((ticketReturn) => localDateKey(ticketReturn.createdAt) <= to)
    .reduce((total, ticketReturn) => total + ticketReturn.quantity, 0);
  const receivedBeforePeriod = purchases
    .filter((purchase) => localDateKey(purchase.createdAt) < from)
    .reduce((total, purchase) => total + purchase.quantity, 0);
  const soldBeforePeriod = sales
    .filter((sale) => localDateKey(sale.createdAt) < from)
    .reduce((total, sale) => total + sale.quantity, 0);
  const returnedBeforePeriod = returns
    .filter((ticketReturn) => localDateKey(ticketReturn.createdAt) < from)
    .reduce((total, ticketReturn) => total + ticketReturn.quantity, 0);
  const salesCents = periodSales.reduce((total, sale) => total + sale.totalCents, 0);
  const ticketCostCents = periodSales.reduce(
    (total, sale) =>
      total +
      sale.allocations.reduce((saleCost, allocation) => {
        const purchase = purchases.find((item) => item.id === allocation.purchaseId);
        return saleCost + allocation.quantity * (purchase?.unitCostCents ?? 0);
      }, 0),
    0,
  );
  const commissionCents = periodSales.reduce((total, sale) => {
    const customer = customers.find((item) => item.id === sale.customerId);
    return total + (sale.commissionCents ?? (customer?.commissionPerTicketCents ?? 0) * sale.quantity);
  }, 0);
  const expensesCents = periodExpenses.reduce((total, expense) => total + expense.amountCents, 0);
  const supplierIds = new Set([
    ...purchases.map((purchase) => purchase.supplier),
    ...supplierOpeningBalances.map((entry) => entry.supplierId),
    ...supplierPayments.map((payment) => payment.supplierId),
    ...deposits.flatMap((deposit) => deposit.supplierId ? [deposit.supplierId] : []),
    ...winningTickets.flatMap((ticket) => ticket.supplierId ? [ticket.supplierId] : []),
  ]);
  const supplierDebtCents = [...supplierIds]
    .reduce(
      (total, supplierId) =>
        total +
        Math.max(
          0,
          supplierBalanceCents(
            supplierId,
            purchases,
            returns,
            supplierPayments,
            deposits,
            supplierOpeningBalances,
            winningTickets,
          ),
        ),
      0,
    );
  const customerDebtCents = customers.reduce(
    (total, customer) =>
      total +
      Math.max(
        0,
        customerBalanceCents(customer.id, sales, payments, openingBalances, winningTickets),
      ),
    0,
  );

  return {
    from,
    to,
    ticketsOpening: Math.max(0, receivedBeforePeriod - soldBeforePeriod - returnedBeforePeriod),
    ticketsBought,
    ticketsSold,
    ticketsReturned,
    ticketsClosing: Math.max(0, receivedThroughEnd - soldThroughEnd - returnedThroughEnd),
    salesCents,
    creditGivenCents: periodSales.reduce(
      (total, sale) => total + Math.max(0, sale.totalCents - sale.paidCents),
      0,
    ),
    moneyCollectedCents:
      periodSales.reduce((total, sale) => total + sale.paidCents, 0) +
      periodPayments.reduce((total, payment) => total + payment.amountCents, 0),
    ticketCostCents,
    commissionCents,
    expensesCents,
    estimatedProfitCents: salesCents - ticketCostCents - expensesCents,
    customerDebtCents,
    supplierDebtCents,
  };
}

export function reportCsv(summary: ReportSummary): string {
  const rows: Array<[string, string | number]> = [
    ["Report start", summary.from],
    ["Report end", summary.to],
    ["Opening tickets", summary.ticketsOpening],
    ["Tickets bought", summary.ticketsBought],
    ["Tickets sold", summary.ticketsSold],
    ["Tickets returned", summary.ticketsReturned],
    ["Tickets remaining at period end", summary.ticketsClosing],
    ["Sales (LKR)", summary.salesCents / 100],
    ["Credit given (LKR)", summary.creditGivenCents / 100],
    ["Money collected (LKR)", summary.moneyCollectedCents / 100],
    ["Sold ticket cost (LKR)", summary.ticketCostCents / 100],
    ["Recorded commission (LKR)", summary.commissionCents / 100],
    ["Expenses (LKR)", summary.expensesCents / 100],
    ["Estimated profit (sales - sold ticket cost - expenses, LKR)", summary.estimatedProfitCents / 100],
    ["Customers currently owe (LKR)", summary.customerDebtCents / 100],
    ["We currently owe suppliers (LKR)", summary.supplierDebtCents / 100],
  ];
  return rows
    .map(([label, value]) => `${csvCell(label)},${csvCell(value)}`)
    .join("\r\n");
}

function csvCell(value: string | number) {
  const text = String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

