export type SupplierId = "NLB" | "DLB";
export type LotteryCode = SupplierId;

export interface Seller {
  id: string;
  name: string;
  phone: string;
  defaultCommissionCents: number | null;
  createdAt: string;
}
export interface TicketAllocation {
  supplierTransactionId: string;
  quantity: number;
}

export interface SellerTransaction {
  id: string;
  kind: "sale" | "payment" | "opening" | "credit";
  sellerId: string | null;
  date: string;
  agentId: SupplierId | null;
  ticketPriceCents: number | null;
  quantity: number;
  grossValueCents: number;
  netBillCents: number;
  sellerCommissionPerTicketCents: number;
  commissionEarnedCents: number;
  /** Present on pooled sales recorded using an explicit lending price. */
  lendingPriceCents?: number;
  purchaseCostCents?: number;
  sellerDiscountCents?: number;
  cashReceivedCents: number;
  allocations: TicketAllocation[];
  note: string;
  createdAt: string;
  /** Actual time of a manually recorded due, stored as an ISO timestamp. */
  occurredAt?: string;
}

export interface SupplierTransaction {
  id: string;
  kind: "tickets" | "payment" | "opening";
  agentId: SupplierId;
  date: string;
  ticketPriceCents: number | null;
  quantity: number;
  commissionPerTicketCents: number;
  grossValueCents: number;
  netPayableCents: number;
  amountPaidCents: number;
  note: string;
  createdAt: string;
}

export interface AppSettings {
  defaultTicketPriceCents: number;
  defaultSupplierCommissionCents: Record<SupplierId, number | null>;
  defaultSellerCommissionCents: number | null;
  defaultLendingPriceCents?: number;
  defaultPurchasePriceCents?: number;
  purchasePricesByFaceCents?: Record<string, number>;
  pricingDefaultsVersion?: 2;
}

export interface AppData {
  schemaVersion: 2;
  sellers: Seller[];
  sellerTransactions: SellerTransaction[];
  supplierTransactions: SupplierTransaction[];
  settings: AppSettings;
  legacyArchive: unknown | null;
}

export interface SellerLedgerRow {
  transaction: SellerTransaction;
  runningBalanceCents: number;
}

export interface TicketAllocationResult {
  allocations: TicketAllocation[];
  commissionEarnedCents: number;
}

export interface DailyTotals {
  ticketsSoldByAgent: Record<SupplierId, number>;
  ticketsSold: number;
  grossSalesCents: number;
  netBillsCents: number;
  cashCollectedCents: number;
  creditGivenCents: number;
  dueAddedCents: number;
  dueReducedCents: number;
  commissionEarnedCents: number;
  sellerCommissionCents: number;
  netProfitCents: number;
}

export const DEFAULT_TICKET_PRICE_CENTS = 4_000;
export const DEFAULT_PURCHASE_PRICE_CENTS = 3_150;
export const DEFAULT_LENDING_PRICE_CENTS = 3_250;

export function createEmptyAppData(): AppData {
  return {
    schemaVersion: 2,
    sellers: [],
    sellerTransactions: [],
    supplierTransactions: [],
    settings: {
      defaultTicketPriceCents: DEFAULT_TICKET_PRICE_CENTS,
      defaultSupplierCommissionCents: { NLB: null, DLB: null },
      defaultSellerCommissionCents: null,
      defaultLendingPriceCents: DEFAULT_LENDING_PRICE_CENTS,
      defaultPurchasePriceCents: DEFAULT_PURCHASE_PRICE_CENTS,
      purchasePricesByFaceCents: { [DEFAULT_TICKET_PRICE_CENTS]: DEFAULT_PURCHASE_PRICE_CENTS },
      pricingDefaultsVersion: 2,
    },
    legacyArchive: null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSafeNonNegativeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && typeof value === "number" && value >= 0;
}

function isNonNegativeIntegerOrNull(value: unknown): value is number | null {
  return value === null || isSafeNonNegativeInteger(value);
}

function isSeller(value: unknown): value is Seller {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.phone === "string" &&
    isNonNegativeIntegerOrNull(value.defaultCommissionCents) &&
    typeof value.createdAt === "string"
  );
}

function isSellerTransaction(value: unknown): value is SellerTransaction {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    (value.kind === "sale" || value.kind === "payment" || value.kind === "opening" || value.kind === "credit") &&
    (typeof value.sellerId === "string" || value.sellerId === null) &&
    typeof value.date === "string" &&
    isValidDateKey(value.date) &&
    (value.agentId === "NLB" || value.agentId === "DLB" || value.agentId === null) &&
    (isNonNegativeIntegerOrNull(value.ticketPriceCents)) &&
    isSafeNonNegativeInteger(value.quantity) &&
    isSafeNonNegativeInteger(value.grossValueCents) &&
    isSafeNonNegativeInteger(value.netBillCents) &&
    isSafeNonNegativeInteger(value.sellerCommissionPerTicketCents) &&
    isSafeNonNegativeInteger(value.commissionEarnedCents) &&
    (value.lendingPriceCents === undefined || isSafeNonNegativeInteger(value.lendingPriceCents)) &&
    (value.purchaseCostCents === undefined || isSafeNonNegativeInteger(value.purchaseCostCents)) &&
    (value.sellerDiscountCents === undefined || Number.isSafeInteger(value.sellerDiscountCents)) &&
    (value.occurredAt === undefined || (typeof value.occurredAt === "string" && !Number.isNaN(Date.parse(value.occurredAt)))) &&
    isSafeNonNegativeInteger(value.cashReceivedCents) &&
    Array.isArray(value.allocations) &&
    value.allocations.every(
      (allocation) =>
        isRecord(allocation) &&
        typeof allocation.supplierTransactionId === "string" &&
        Number.isSafeInteger(allocation.quantity) &&
        typeof allocation.quantity === "number" &&
        allocation.quantity > 0,
    ) &&
    typeof value.note === "string" &&
    typeof value.createdAt === "string"
  );
}

function isSupplierTransaction(value: unknown): value is SupplierTransaction {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    (value.kind === "tickets" || value.kind === "payment" || value.kind === "opening") &&
    (value.agentId === "NLB" || value.agentId === "DLB") &&
    typeof value.date === "string" &&
    isValidDateKey(value.date) &&
    isNonNegativeIntegerOrNull(value.ticketPriceCents) &&
    isSafeNonNegativeInteger(value.quantity) &&
    isSafeNonNegativeInteger(value.commissionPerTicketCents) &&
    isSafeNonNegativeInteger(value.grossValueCents) &&
    isSafeNonNegativeInteger(value.netPayableCents) &&
    isSafeNonNegativeInteger(value.amountPaidCents) &&
    typeof value.note === "string" &&
    typeof value.createdAt === "string"
  );
}

export function normalizeAppData(value: unknown): { data: AppData; migrated: boolean } {
  const defaults = createEmptyAppData();
  if (
    !isRecord(value) ||
    value.schemaVersion !== 2 ||
    !Array.isArray(value.sellers) ||
    !Array.isArray(value.sellerTransactions) ||
    !Array.isArray(value.supplierTransactions) ||
    !isRecord(value.settings)
  ) {
    return {
      data: { ...defaults, legacyArchive: value ?? null },
      migrated: value !== null && value !== undefined,
    };
  }

  const settings = value.settings;
  // Update the previous built-in price pair while retaining other saved defaults.
  const previousDefaultPrices = settings.pricingDefaultsVersion !== 2 && settings.defaultPurchasePriceCents === 3250 &&
    settings.defaultLendingPriceCents === 3350;
  const defaultPurchasePrice = !previousDefaultPrices && isSafeNonNegativeInteger(settings.defaultPurchasePriceCents)
    ? settings.defaultPurchasePriceCents : DEFAULT_PURCHASE_PRICE_CENTS;
  const purchasePrices: Record<string, number> = {};
  if (isRecord(settings.purchasePricesByFaceCents)) {
    for (const [face, price] of Object.entries(settings.purchasePricesByFaceCents)) {
      const faceCents = Number(face);
      if (Number.isSafeInteger(faceCents) && faceCents > 0 && isSafeNonNegativeInteger(price) && price > 0 && price <= faceCents) {
        purchasePrices[String(faceCents)] = price;
      }
    }
  }
  if (defaultPurchasePrice > 0 && defaultPurchasePrice <= Number(settings.defaultTicketPriceCents) &&
    purchasePrices[String(settings.defaultTicketPriceCents)] === undefined) {
    purchasePrices[String(settings.defaultTicketPriceCents)] = defaultPurchasePrice;
  }
  const supplierCommission = isRecord(settings.defaultSupplierCommissionCents)
    ? settings.defaultSupplierCommissionCents
    : {};
  if (
    !value.sellers.every(isSeller) ||
    !value.sellerTransactions.every(isSellerTransaction) ||
    !value.supplierTransactions.every(isSupplierTransaction) ||
    !isSafeNonNegativeInteger(settings.defaultTicketPriceCents) ||
    settings.defaultTicketPriceCents <= 0 ||
    !isNonNegativeIntegerOrNull(settings.defaultSellerCommissionCents) ||
    !isNonNegativeIntegerOrNull(supplierCommission.NLB) ||
    !isNonNegativeIntegerOrNull(supplierCommission.DLB)
  ) {
    return {
      data: { ...defaults, legacyArchive: value },
      migrated: true,
    };
  }

  return {
    data: {
      schemaVersion: 2,
      sellers: value.sellers,
      sellerTransactions: value.sellerTransactions,
      supplierTransactions: value.supplierTransactions,
      settings: {
        defaultTicketPriceCents: settings.defaultTicketPriceCents,
        defaultSupplierCommissionCents: {
          NLB: supplierCommission.NLB,
          DLB: supplierCommission.DLB,
        },
        defaultSellerCommissionCents: settings.defaultSellerCommissionCents,
        defaultLendingPriceCents: !previousDefaultPrices && isSafeNonNegativeInteger(settings.defaultLendingPriceCents)
          ? settings.defaultLendingPriceCents : DEFAULT_LENDING_PRICE_CENTS,
        defaultPurchasePriceCents: defaultPurchasePrice,
        purchasePricesByFaceCents: purchasePrices,
        pricingDefaultsVersion: 2,
      },
      legacyArchive: value.legacyArchive ?? null,
    },
    migrated: false,
  };
}

export function getPurchasePriceForFace(settings: AppSettings, faceCents: number | null): number | null {
  if (faceCents === null || !Number.isSafeInteger(faceCents) || faceCents <= 0) return null;
  const price = settings.purchasePricesByFaceCents?.[String(faceCents)] ??
    (faceCents === settings.defaultTicketPriceCents ? settings.defaultPurchasePriceCents : undefined);
  return price !== undefined && Number.isSafeInteger(price) && price > 0 && price <= faceCents ? price : null;
}

export function rememberPurchasePrice(settings: AppSettings, faceCents: number, priceCents: number): AppSettings {
  if (!Number.isSafeInteger(faceCents) || !Number.isSafeInteger(priceCents) || priceCents <= 0 || priceCents > faceCents) {
    throw new Error("Invalid ticket purchase price.");
  }
  return {
    ...settings,
    ...(faceCents === settings.defaultTicketPriceCents ? { defaultPurchasePriceCents: priceCents } : {}),
    purchasePricesByFaceCents: { ...settings.purchasePricesByFaceCents, [faceCents]: priceCents },
  };
}

export function isValidDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function localDateKey(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function parseLkrToCents(value: string): number | null {
  const normalized = value.trim().replace(/,/g, "");
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [rupees, fraction = ""] = normalized.split(".");
  const cents = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : null;
}

export function formatLkr(cents: number): string {
  return `Rs. ${(cents / 100).toLocaleString("en-LK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function calculateTicketBillCents(
  quantity: number,
  ticketPriceCents: number,
  commissionPerTicketCents: number,
): number {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new Error("Quantity must be a positive whole number.");
  }
  if (
    !isSafeNonNegativeInteger(ticketPriceCents) ||
    !isSafeNonNegativeInteger(commissionPerTicketCents) ||
    commissionPerTicketCents > ticketPriceCents
  ) {
    throw new Error("Ticket price and commission are invalid.");
  }
  const total = quantity * (ticketPriceCents - commissionPerTicketCents);
  if (!Number.isSafeInteger(total)) throw new Error("Ticket total is too large.");
  return total;
}

export function getSellerBalanceCents(
  sellerId: string,
  transactions: SellerTransaction[],
  throughDate?: string,
): number {
  return transactions
    .filter(
      (transaction) =>
        transaction.sellerId === sellerId &&
        (!throughDate || transaction.date <= throughDate),
    )
    .reduce(
      (balance, transaction) =>
        balance + transaction.netBillCents - transaction.cashReceivedCents,
      0,
    );
}

export function getSellerLedger(
  sellerId: string,
  transactions: SellerTransaction[],
): SellerLedgerRow[] {
  const ordered = transactions
    .filter((transaction) => transaction.sellerId === sellerId)
    .sort(
      (left, right) =>
        left.date.localeCompare(right.date) ||
        (left.occurredAt ?? left.createdAt).localeCompare(right.occurredAt ?? right.createdAt) ||
        left.id.localeCompare(right.id),
    );
  let runningBalanceCents = 0;
  return ordered.map((transaction) => {
    runningBalanceCents += transaction.netBillCents - transaction.cashReceivedCents;
    return { transaction, runningBalanceCents };
  });
}

export function createSellerCredit(
  id: string, sellerId: string, localDateTime: string, amountCents: number, note: string, createdAt: string,
): SellerTransaction {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(localDateTime);
  const time = new Date(localDateTime);
  if (!sellerId || !match || !isValidDateKey(match[1]) || Number(match[2]) > 23 || Number(match[3]) > 59 ||
    Number(match[4] ?? 0) > 59 || Number.isNaN(time.getTime()) || !isSafeNonNegativeInteger(amountCents) || amountCents <= 0) {
    throw new Error("Invalid due amount or date and time.");
  }
  return {
    id, kind: "credit", sellerId, date: match[1], occurredAt: time.toISOString(), createdAt,
    agentId: null, ticketPriceCents: null, quantity: 0, grossValueCents: 0,
    netBillCents: amountCents, sellerCommissionPerTicketCents: 0, commissionEarnedCents: 0,
    cashReceivedCents: 0, allocations: [], note,
  };
}

export function getSupplierBalanceCents(
  agentId: SupplierId,
  transactions: SupplierTransaction[],
  throughDate?: string,
): number {
  return transactions
    .filter(
      (transaction) =>
        transaction.agentId === agentId &&
        (!throughDate || transaction.date <= throughDate),
    )
    .reduce(
      (balance, transaction) =>
        balance +
        (transaction.kind === "payment"
          ? -transaction.amountPaidCents
          : transaction.netPayableCents),
      0,
    );
}

export function getSupplierAccountSummary(agentId: SupplierId, transactions: SupplierTransaction[]) {
  const summary = { purchases: 0, opening: 0, paid: 0, balance: 0 };
  for (const entry of transactions) {
    if (entry.agentId !== agentId) continue;
    if (entry.kind === "tickets") summary.purchases += entry.netPayableCents;
    else if (entry.kind === "opening") summary.opening += entry.netPayableCents;
    else if (entry.kind === "payment") summary.paid += entry.amountPaidCents;
  }
  summary.balance = summary.purchases + summary.opening - summary.paid;
  return summary;
}

export function getSupplierLedger(agentId: SupplierId, transactions: SupplierTransaction[]) {
  let balanceCents = 0;
  return transactions.filter((entry) => entry.agentId === agentId)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
    .map((entry) => {
      balanceCents += entry.kind === "payment" ? -entry.amountPaidCents : entry.netPayableCents;
      return { entry, balanceCents };
    }).reverse();
}

function usedTicketAllocations(
  transactions: SellerTransaction[],
  excludedTransactionId?: string,
): Map<string, number> {
  const used = new Map<string, number>();
  for (const transaction of transactions) {
    if (
      transaction.kind !== "sale" ||
      transaction.id === excludedTransactionId
    ) {
      continue;
    }
    for (const allocation of transaction.allocations) {
      used.set(
        allocation.supplierTransactionId,
        (used.get(allocation.supplierTransactionId) ?? 0) + allocation.quantity,
      );
    }
  }
  return used;
}

export function getAvailableTicketCount(
  agentId: SupplierId,
  supplierTransactions: SupplierTransaction[],
  sellerTransactions: SellerTransaction[],
  excludedTransactionId?: string,
): number {
  const used = usedTicketAllocations(sellerTransactions, excludedTransactionId);
  return supplierTransactions
    .filter((transaction) => transaction.kind === "tickets" && transaction.agentId === agentId)
    .reduce(
      (total, transaction) =>
        total + Math.max(0, transaction.quantity - (used.get(transaction.id) ?? 0)),
      0,
    );
}

/** Count remaining tickets across all suppliers after customer distributions. */
export function getPooledAvailableTicketCount(
  supplierTransactions: SupplierTransaction[],
  sellerTransactions: SellerTransaction[],
  throughDate?: string,
): number {
  const batches = throughDate ? supplierTransactions.filter((entry) => entry.date <= throughDate) : supplierTransactions;
  const sales = throughDate ? sellerTransactions.filter((entry) => entry.date <= throughDate) : sellerTransactions;
  return getAvailableTicketCount("NLB", batches, sales) + getAvailableTicketCount("DLB", batches, sales);
}

/** Allocate from the shared stock in receipt order, retaining the cost of each batch. */
export function allocatePooledTickets(
  quantity: number,
  supplierTransactions: SupplierTransaction[],
  sellerTransactions: SellerTransaction[],
  saleDate: string,
  excludedTransactionId?: string,
): TicketAllocationResult & { purchaseCostCents: number; faceValueCents: number } {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new Error("Quantity must be a positive whole number.");
  }
  const used = usedTicketAllocations(sellerTransactions, excludedTransactionId);
  const batches = supplierTransactions
    .filter((batch) => batch.kind === "tickets" && batch.date <= saleDate)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const allocations: TicketAllocation[] = [];
  let remaining = quantity;
  let commissionEarnedCents = 0;
  let purchaseCostCents = 0;
  let faceValueCents = 0;
  for (const batch of batches) {
    const allocated = Math.min(remaining, Math.max(0, batch.quantity - (used.get(batch.id) ?? 0)));
    if (!allocated) continue;
    const facePrice = batch.ticketPriceCents ?? 0;
    allocations.push({ supplierTransactionId: batch.id, quantity: allocated });
    faceValueCents += allocated * facePrice;
    purchaseCostCents += allocated * (facePrice - batch.commissionPerTicketCents);
    commissionEarnedCents += allocated * batch.commissionPerTicketCents;
    remaining -= allocated;
    if (!remaining) break;
  }
  if (remaining) throw new Error("Not enough tickets in stock for this date.");
  if (![faceValueCents, purchaseCostCents, commissionEarnedCents].every(Number.isSafeInteger)) {
    throw new Error("Ticket total is too large.");
  }
  return { allocations, commissionEarnedCents, purchaseCostCents, faceValueCents };
}

export function getSellerDiscountCents(sale: SellerTransaction): number {
  return sale.sellerDiscountCents ?? sale.quantity * sale.sellerCommissionPerTicketCents;
}

export function getSaleProfitCents(sale: SellerTransaction): number {
  return sale.purchaseCostCents !== undefined
    ? sale.netBillCents - sale.purchaseCostCents
    : sale.commissionEarnedCents - getSellerDiscountCents(sale);
}

export function correctUnusedBatchPrice(data: AppData, batchId: string, purchasePrice: number): AppData {
  const batch = data.supplierTransactions.find((entry) => entry.id === batchId && entry.kind === "tickets");
  if (!batch || batch.ticketPriceCents === null || !Number.isSafeInteger(purchasePrice) ||
    purchasePrice <= 0 || purchasePrice > batch.ticketPriceCents) {
    throw new Error("Invalid purchase price.");
  }
  if (data.sellerTransactions.some((sale) => sale.allocations.some((item) => item.supplierTransactionId === batchId))) {
    throw new Error("This batch already has sales.");
  }
  const commission = batch.ticketPriceCents - purchasePrice;
  const netPayable = purchasePrice * batch.quantity;
  if (!Number.isSafeInteger(netPayable)) throw new Error("Ticket total is too large.");
  return {
    ...data,
    supplierTransactions: data.supplierTransactions.map((entry) => entry.id === batchId
      ? { ...entry, commissionPerTicketCents: commission, netPayableCents: netPayable }
      : entry),
  };
}

/** Correct actual batch costs and keep all linked sale cost/profit snapshots consistent. */
export function correctBatchPurchasePrices(data: AppData, prices: Record<string, number>): AppData {
  const changes = new Map<string, { oldPrice: number; newPrice: number; face: number }>();
  for (const [id, price] of Object.entries(prices)) {
    const batch = data.supplierTransactions.find((item) => item.id === id && item.kind === "tickets");
    if (!batch || batch.ticketPriceCents === null || !Number.isSafeInteger(price) || price <= 0 || price > batch.ticketPriceCents) {
      throw new Error("Invalid purchase price.");
    }
    const oldPrice = batch.ticketPriceCents - batch.commissionPerTicketCents;
    if (price !== oldPrice) changes.set(id, { oldPrice, newPrice: price, face: batch.ticketPriceCents });
  }
  const supplierTransactions = data.supplierTransactions.map((batch) => {
    const change = changes.get(batch.id);
    if (!change) return batch;
    const netPayableCents = change.newPrice * batch.quantity;
    if (!Number.isSafeInteger(netPayableCents)) throw new Error("Ticket total is too large.");
    return { ...batch, commissionPerTicketCents: change.face - change.newPrice, netPayableCents };
  });
  const sellerTransactions = data.sellerTransactions.map((sale) => {
    if (sale.kind !== "sale") return sale;
    const costChange = sale.allocations.reduce((total, allocation) => {
      const change = changes.get(allocation.supplierTransactionId);
      return total + (change ? (change.newPrice - change.oldPrice) * allocation.quantity : 0);
    }, 0);
    if (!costChange) return sale;
    const commissionEarnedCents = sale.commissionEarnedCents - costChange;
    const purchaseCostCents = sale.purchaseCostCents === undefined ? undefined : sale.purchaseCostCents + costChange;
    if (!Number.isSafeInteger(commissionEarnedCents) || commissionEarnedCents < 0 ||
      (purchaseCostCents !== undefined && (!Number.isSafeInteger(purchaseCostCents) || purchaseCostCents < 0))) {
      throw new Error("Linked sale costs could not be updated.");
    }
    return { ...sale, commissionEarnedCents, ...(purchaseCostCents === undefined ? {} : { purchaseCostCents }) };
  });
  return { ...data, supplierTransactions, sellerTransactions };
}

export function countSoldBySupplier(
  sale: SellerTransaction,
  supplierTransactions: SupplierTransaction[],
): Record<SupplierId, number> {
  const counts = { NLB: 0, DLB: 0 };
  if (sale.agentId) {
    counts[sale.agentId] = sale.quantity;
  } else {
    for (const allocation of sale.allocations) {
      const batch = supplierTransactions.find((item) => item.id === allocation.supplierTransactionId);
      if (batch) counts[batch.agentId] += allocation.quantity;
    }
  }
  return counts;
}

export function allocateTickets(
  agentId: SupplierId,
  quantity: number,
  supplierTransactions: SupplierTransaction[],
  sellerTransactions: SellerTransaction[],
  excludedTransactionId?: string,
): TicketAllocationResult {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new Error("Quantity must be a positive whole number.");
  }
  const used = usedTicketAllocations(sellerTransactions, excludedTransactionId);
  const batches = supplierTransactions
    .filter((transaction) => transaction.kind === "tickets" && transaction.agentId === agentId)
    .sort(
      (left, right) =>
        left.date.localeCompare(right.date) ||
        left.createdAt.localeCompare(right.createdAt) ||
        left.id.localeCompare(right.id),
    );
  let remaining = quantity;
  let commissionEarnedCents = 0;
  const allocations: TicketAllocation[] = [];

  for (const batch of batches) {
    const available = Math.max(0, batch.quantity - (used.get(batch.id) ?? 0));
    const allocated = Math.min(available, remaining);
    if (allocated > 0) {
      allocations.push({ supplierTransactionId: batch.id, quantity: allocated });
      commissionEarnedCents += allocated * batch.commissionPerTicketCents;
      remaining -= allocated;
    }
    if (remaining === 0) break;
  }

  if (remaining > 0) throw new Error("Not enough tickets in stock for this agent.");
  return { allocations, commissionEarnedCents };
}

export function calculateDailyTotals(
  date: string,
  transactions: SellerTransaction[],
  supplierTransactions: SupplierTransaction[] = [],
): DailyTotals {
  const dayTransactions = transactions.filter(
    (transaction) => transaction.date === date && transaction.kind !== "opening",
  );
  const ticketSales = dayTransactions.filter(
    (transaction) => transaction.kind === "sale" && transaction.quantity > 0,
  );
  const ticketsSoldByAgent: Record<SupplierId, number> = { NLB: 0, DLB: 0 };
  for (const sale of ticketSales) {
    const counts = countSoldBySupplier(sale, supplierTransactions);
    ticketsSoldByAgent.NLB += counts.NLB;
    ticketsSoldByAgent.DLB += counts.DLB;
  }

  const grossSalesCents = ticketSales.reduce(
    (total, transaction) => total + transaction.grossValueCents,
    0,
  );
  const netBillsCents = ticketSales
    .filter((transaction) => transaction.sellerId !== null)
    .reduce((total, transaction) => total + transaction.netBillCents, 0);
  const cashCollectedCents = dayTransactions.reduce(
    (total, transaction) => total + transaction.cashReceivedCents,
    0,
  );
  const creditGivenCents = ticketSales
    .filter((transaction) => transaction.sellerId !== null)
    .reduce(
      (total, transaction) =>
        total + Math.max(0, transaction.netBillCents - transaction.cashReceivedCents),
      0,
    ) + dayTransactions.filter((entry) => entry.kind === "credit")
      .reduce((total, entry) => total + entry.netBillCents, 0);
  const receivableChangeCents = dayTransactions
    .filter((transaction) => transaction.sellerId !== null)
    .reduce(
      (total, transaction) =>
        total + transaction.netBillCents - transaction.cashReceivedCents,
      0,
    );
  const commissionEarnedCents = ticketSales.reduce(
    (total, transaction) => total + transaction.commissionEarnedCents,
    0,
  );
  const sellerCommissionCents = ticketSales.reduce(
    (total, transaction) => total + getSellerDiscountCents(transaction),
    0,
  );

  return {
    ticketsSoldByAgent,
    ticketsSold: ticketSales.reduce((total, sale) => total + sale.quantity, 0),
    grossSalesCents,
    netBillsCents,
    cashCollectedCents,
    creditGivenCents,
    dueAddedCents: Math.max(0, receivableChangeCents),
    dueReducedCents: Math.max(0, -receivableChangeCents),
    commissionEarnedCents,
    sellerCommissionCents,
    netProfitCents: ticketSales.reduce((total, sale) => total + getSaleProfitCents(sale), 0),
  };
}
