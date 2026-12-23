export type LotteryCode = "NLB" | "DLB";

export interface Purchase {
  id: string;
  supplier: string;
  lottery: LotteryCode;
  drawDate: string;
  quantity: number;
  unitCostCents: number | null;
  serialStart: string;
  serialEnd: string;
  createdAt: string;
}

export interface Sale {
  id: string;
  customerId: string;
  lottery: LotteryCode;
  drawDate: string;
  quantity: number;
  totalCents: number;
  paidCents: number;
  commissionCents?: number;
  createdAt: string;
  allocations: Array<{ purchaseId: string; quantity: number }>;
}

export interface TicketReturn {
  id: string;
  purchaseId: string;
  quantity: number;
  serials: string;
  receivedBy: string;
  createdAt: string;
}

export interface CustomerPayment {
  id: string;
  customerId: string;
  amountCents: number;
  allocations: Array<{ saleId: string; amountCents: number }>;
  creditCents: number;
  createdAt: string;
}

export type WinningTicketStatus =
  | "received"
  | "handed_to_supplier"
  | "handed_to_board"
  | "credited"
  | "reimbursed"
  | "rejected"
  | "referred_to_board";

export interface WinningTicket {
  id: string;
  lottery: LotteryCode;
  drawNumber: string;
  serial: string;
  prizeCents: number;
  customerId: string;
  status: WinningTicketStatus;
  supplierId: string | null;
  createdAt: string;
  handedOverAt: string | null;
  receivedBy: string | null;
  receiptReference: string | null;
}

export interface SupplierOpeningBalance {
  id: string;
  supplierId: string;
  amountCents: number;
  createdAt: string;
}

export interface SupplierPayment {
  id: string;
  supplierId: string;
  amountCents: number;
  method: "cash";
  createdAt: string;
  note: string;
}

export interface BankDeposit {
  id: string;
  bankAccount: string;
  amountCents: number;
  supplierId: string | null;
  createdAt: string;
  slipReference: string;
}

export interface CashExpense {
  id: string;
  amountCents: number;
  category: string;
  createdAt: string;
}

export interface DayClose {
  id: string;
  date: string;
  openingCashCents: number;
  expectedCashCents: number;
  countedCashCents: number;
  varianceNote: string;
  createdAt: string;
}

export interface DayStatusEvent {
  id: string;
  date: string;
  status: "closed" | "reopened";
  reason: string;
  createdAt: string;
}

export function localDateKey(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export interface OpeningBalance {
  id: string;
  customerId: string;
  amountCents: number;
  createdAt: string;
}

export interface CustomerAccount {
  id: string;
  name: string;
  phone: string;
  creditLimitCents: number | null;
  commissionPerTicketCents: number | null;
}

export interface InventorySummary {
  opening: number;
  received: number;
  sold: number;
  returned: number;
  closing: number;
}

export function inventorySummary(
  purchases: Purchase[],
  sales: Sale[],
  returns: TicketReturn[],
  lottery: LotteryCode,
  drawDate: string,
): InventorySummary {
  const received = purchases
    .filter((purchase) => purchase.lottery === lottery && purchase.drawDate === drawDate)
    .reduce((total, purchase) => total + purchase.quantity, 0);
  const sold = sales
    .filter((sale) => sale.lottery === lottery && sale.drawDate === drawDate)
    .reduce((total, sale) => total + sale.quantity, 0);
  const returned = returns
    .filter((ticketReturn) => {
      const purchase = purchases.find((item) => item.id === ticketReturn.purchaseId);
      return purchase?.lottery === lottery && purchase.drawDate === drawDate;
    })
    .reduce((total, ticketReturn) => total + ticketReturn.quantity, 0);

  return {
    opening: 0,
    received,
    sold,
    returned,
    closing: received - sold - returned,
  };
}

export function customerBalanceCents(
  customerId: string,
  sales: Sale[],
  payments: CustomerPayment[],
  openingBalances: OpeningBalance[],
  winningTickets: WinningTicket[] = [],
): number {
  const saleBalance = sales
    .filter((sale) => sale.customerId === customerId)
    .reduce((total, sale) => total + sale.totalCents - sale.paidCents, 0);
  const paymentBalance = payments
    .filter((payment) => payment.customerId === customerId)
    .reduce((total, payment) => total + payment.amountCents, 0);
  const openingBalance = openingBalances
    .filter((entry) => entry.customerId === customerId)
    .reduce((total, entry) => total + entry.amountCents, 0);
  const creditedPrizes = winningTickets
    .filter(
      (ticket) =>
        ticket.customerId === customerId &&
        (ticket.status === "credited" || ticket.status === "reimbursed"),
    )
    .reduce((total, ticket) => total + ticket.prizeCents, 0);

  return openingBalance + saleBalance - paymentBalance - creditedPrizes;
}

export function supplierBalanceCents(
  supplierId: string,
  purchases: Purchase[],
  returns: TicketReturn[],
  payments: SupplierPayment[],
  deposits: BankDeposit[],
  openingBalances: SupplierOpeningBalance[],
  winningTickets: WinningTicket[],
): number {
  const purchasedCents = purchases
    .filter((purchase) => purchase.supplier === supplierId)
    .reduce((total, purchase) => total + purchase.quantity * (purchase.unitCostCents ?? 0), 0);
  const returnedCents = returns.reduce((total, ticketReturn) => {
    const purchase = purchases.find(
      (item) => item.id === ticketReturn.purchaseId && item.supplier === supplierId,
    );
    return total + (purchase ? ticketReturn.quantity * (purchase.unitCostCents ?? 0) : 0);
  }, 0);
  const cashPaidCents = payments
    .filter((payment) => payment.supplierId === supplierId)
    .reduce((total, payment) => total + payment.amountCents, 0);
  const bankPaidCents = deposits
    .filter((deposit) => deposit.supplierId === supplierId)
    .reduce((total, deposit) => total + deposit.amountCents, 0);
  const prizeCreditCents = winningTickets
    .filter(
      (ticket) =>
        ticket.supplierId === supplierId &&
        (ticket.status === "credited" || ticket.status === "reimbursed"),
    )
    .reduce((total, ticket) => total + ticket.prizeCents, 0);
  const openingCents = openingBalances
    .filter((entry) => entry.supplierId === supplierId)
    .reduce((total, entry) => total + entry.amountCents, 0);

  return openingCents + purchasedCents - returnedCents - cashPaidCents - bankPaidCents - prizeCreditCents;
}

export function dailyCashExpectedCents(
  date: string,
  openingCashCents: number,
  sales: Sale[],
  customerPayments: CustomerPayment[],
  supplierPayments: SupplierPayment[],
  deposits: BankDeposit[],
  expenses: CashExpense[],
): number {
  const cashSalesCents = sales
    .filter((sale) => localDateKey(sale.createdAt) === date)
    .reduce((total, sale) => total + sale.paidCents, 0);
  const receivedCents = customerPayments
    .filter((payment) => localDateKey(payment.createdAt) === date)
    .reduce((total, payment) => total + payment.amountCents, 0);
  const supplierCashCents = supplierPayments
    .filter((payment) => localDateKey(payment.createdAt) === date && payment.method === "cash")
    .reduce((total, payment) => total + payment.amountCents, 0);
  const depositedCents = deposits
    .filter((deposit) => localDateKey(deposit.createdAt) === date)
    .reduce((total, deposit) => total + deposit.amountCents, 0);
  const expenseCents = expenses
    .filter((expense) => localDateKey(expense.createdAt) === date)
    .reduce((total, expense) => total + expense.amountCents, 0);

  return openingCashCents + cashSalesCents + receivedCents - supplierCashCents - depositedCents - expenseCents;
}

export function lastDayStatus(events: DayStatusEvent[], date: string): "closed" | "reopened" | null {
  return events
    .filter((event) => event.date === date)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
    .at(-1)?.status ?? null;
}

export function duplicateWinningTicket(
  tickets: WinningTicket[],
  lottery: LotteryCode,
  drawNumber: string,
  serial: string,
): boolean {
  return tickets.some(
    (ticket) =>
      ticket.lottery === lottery &&
      ticket.drawNumber.trim().toLowerCase() === drawNumber.trim().toLowerCase() &&
      ticket.serial.trim().toLowerCase() === serial.trim().toLowerCase(),
  );
}

export function saleOutstandingCents(sale: Sale, payments: CustomerPayment[]): number {
  const laterPayments = payments
    .filter((payment) => payment.customerId === sale.customerId)
    .reduce(
      (total, payment) =>
        total +
        payment.allocations
          .filter((allocation) => allocation.saleId === sale.id)
          .reduce((sum, allocation) => sum + allocation.amountCents, 0),
      0,
    );
  return Math.max(0, sale.totalCents - sale.paidCents - laterPayments);
}

export function allocatePaymentOldestFirst(
  customerId: string,
  amountCents: number,
  sales: Sale[],
  payments: CustomerPayment[],
): { allocations: Array<{ saleId: string; amountCents: number }>; creditCents: number } {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw new Error("Payment must be a positive amount in cents.");
  }

  const alreadyPaid = new Map<string, number>();
  for (const payment of payments) {
    if (payment.customerId !== customerId) continue;
    for (const allocation of payment.allocations) {
      alreadyPaid.set(
        allocation.saleId,
        (alreadyPaid.get(allocation.saleId) ?? 0) + allocation.amountCents,
      );
    }
  }

  const oldestFirst = sales
    .filter((sale) => sale.customerId === customerId)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  let remaining = amountCents;
  const allocations: Array<{ saleId: string; amountCents: number }> = [];

  for (const sale of oldestFirst) {
    const outstanding = Math.max(
      0,
      sale.totalCents - sale.paidCents - (alreadyPaid.get(sale.id) ?? 0),
    );
    const allocated = Math.min(outstanding, remaining);
    if (allocated > 0) {
      allocations.push({ saleId: sale.id, amountCents: allocated });
      remaining -= allocated;
    }
    if (remaining === 0) break;
  }

  return { allocations, creditCents: remaining };
}

export function allocateStockOldestFirst(
  purchases: Purchase[],
  sales: Sale[],
  returns: TicketReturn[],
  lottery: LotteryCode,
  drawDate: string,
  quantity: number,
): Array<{ purchaseId: string; quantity: number }> {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new Error("Quantity must be a positive whole number.");
  }

  const used = new Map<string, number>();
  for (const sale of sales) {
    for (const allocation of sale.allocations) {
      used.set(
        allocation.purchaseId,
        (used.get(allocation.purchaseId) ?? 0) + allocation.quantity,
      );
    }
  }
  for (const ticketReturn of returns) {
    used.set(
      ticketReturn.purchaseId,
      (used.get(ticketReturn.purchaseId) ?? 0) + ticketReturn.quantity,
    );
  }

  const availableLots = purchases
    .filter((purchase) => purchase.lottery === lottery && purchase.drawDate === drawDate)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  let remaining = quantity;
  const allocations: Array<{ purchaseId: string; quantity: number }> = [];

  for (const purchase of availableLots) {
    const available = Math.max(0, purchase.quantity - (used.get(purchase.id) ?? 0));
    const allocated = Math.min(available, remaining);
    if (allocated > 0) {
      allocations.push({ purchaseId: purchase.id, quantity: allocated });
      remaining -= allocated;
    }
    if (remaining === 0) break;
  }

  if (remaining > 0) throw new Error("Not enough tickets in stock for this draw.");
  return allocations;
}

export function parseLkrToCents(value: string): number | null {
  const normalized = value.trim().replace(/,/g, "");
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [rupees, fraction = ""] = normalized.split(".");
  const cents = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : null;
}

export function formatLkr(cents: number): string {
  return `LKR ${(cents / 100).toLocaleString("en-LK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
