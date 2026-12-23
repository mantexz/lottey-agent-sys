"use client";

import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  BookOpen,
  ChevronDown,
  CircleHelp,
  Clock3,
  CreditCard,
  Landmark,
  Languages,
  LayoutDashboard,
  Menu,
  Plus,
  Search,
  Settings2,
  ShoppingBag,
  Ticket,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  allocatePaymentOldestFirst,
  allocateStockOldestFirst,
  customerBalanceCents,
  dailyCashExpectedCents,
  duplicateWinningTicket,
  formatLkr,
  inventorySummary,
  lastDayStatus,
  localDateKey,
  parseLkrToCents,
  saleOutstandingCents,
  supplierBalanceCents,
  type BankDeposit,
  type CashExpense,
  type CustomerAccount,
  type CustomerPayment,
  type DayClose,
  type DayStatusEvent,
  type OpeningBalance,
  type Purchase,
  type Sale,
  type SupplierOpeningBalance,
  type SupplierPayment,
  type TicketReturn,
  type LotteryCode,
  type WinningTicket,
} from "@/lib/ledger";

type Language = "en" | "si" | "both";
type View = "today" | "sales" | "customers" | "purchases" | "winning" | "suppliers" | "cash" | "settings";
type Modal = "sale" | "purchase" | "return" | "payment" | "customer" | "winning" | "handover" | "supplierOpening" | "supplierPayment" | "deposit" | "expense" | null;

interface Settings {
  prices: Record<LotteryCode, number>;
  suppliers: string[];
  bankAccounts: string[];
  maxPrizeCents: number | null;
  terms: Record<string, { costCents: number | null; cutoff: string; commissionCents: number | null }>;
}

interface AppData {
  customers: CustomerAccount[];
  purchases: Purchase[];
  sales: Sale[];
  returns: TicketReturn[];
  payments: CustomerPayment[];
  openingBalances: OpeningBalance[];
  winningTickets: WinningTicket[];
  supplierOpeningBalances: SupplierOpeningBalance[];
  supplierPayments: SupplierPayment[];
  bankDeposits: BankDeposit[];
  expenses: CashExpense[];
  dayCloses: DayClose[];
  dayStatusEvents: DayStatusEvent[];
  settings: Settings;
}

const LANGUAGE_KEY = "lottery-agent-language-v1";
const LOTTERIES: LotteryCode[] = ["NLB", "DLB"];
const EXPENSE_CATEGORIES = ["General expense", "Prize change paid", "Transport", "Other"];
const EMPTY_DATA: AppData = {
  customers: [],
  purchases: [],
  sales: [],
  returns: [],
  payments: [],
  openingBalances: [],
  winningTickets: [],
  supplierOpeningBalances: [],
  supplierPayments: [],
  bankDeposits: [],
  expenses: [],
  dayCloses: [],
  dayStatusEvents: [],
  settings: {
    prices: { NLB: 4000, DLB: 4000 },
    suppliers: [],
    bankAccounts: [],
    maxPrizeCents: null,
    terms: {},
  },
};

const copy = {
  today: ["Today", "අද"],
  sales: ["Sales", "විකුණුම්"],
  customers: ["Customers", "ගනුදෙනුකරුවන්"],
  purchases: ["Purchases", "මිලදී ගැනීම්"],
  settings: ["Settings", "සැකසුම්"],
  newSale: ["New sale", "නව අලෙවිය"],
  addPurchase: ["Add purchase", "මිලදී ගැනීමක් එක් කරන්න"],
  receivePayment: ["Receive payment", "ගෙවීමක් ලබාගන්න"],
  onHand: ["Tickets on hand", "අතේ ඇති ටිකට්පත්"],
  customerDebt: ["Customers owe", "ගනුදෙනුකරුවන්ගෙන් ලැබිය යුතු"],
  salesToday: ["Sales today", "අද විකුණුම්"],
  cashIn: ["Cash collected", "ලැබුණු මුදල්"],
} as const;

function label(key: keyof typeof copy, language: Language) {
  const [english, sinhala] = copy[key];
  return language === "si" ? sinhala : language === "both" ? `${english} · ${sinhala}` : english;
}

function todayString() {
  return localDateKey(new Date());
}

function newId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function balanceFor(data: AppData, customerId: string) {
  return customerBalanceCents(
    customerId,
    data.sales,
    data.payments,
    data.openingBalances,
    data.winningTickets,
  );
}

function supplierBalanceFor(data: AppData, supplierId: string) {
  return supplierBalanceCents(
    supplierId,
    data.purchases,
    data.returns,
    data.supplierPayments,
    data.bankDeposits,
    data.supplierOpeningBalances,
    data.winningTickets,
  );
}

function openingCashFor(data: AppData, date: string) {
  const previousClose = [...data.dayCloses]
    .filter((close) => close.date < date && lastDayStatus(data.dayStatusEvents, close.date) === "closed")
    .sort(
      (left, right) =>
        right.date.localeCompare(left.date) || right.createdAt.localeCompare(left.createdAt),
    )[0];
  return previousClose?.countedCashCents ?? null;
}

interface SupplierLedgerRow {
  id: string;
  date: string;
  description: string;
  changeCents: number;
}

function supplierLedgerRows(data: AppData, supplierId: string): SupplierLedgerRow[] {
  const rows: SupplierLedgerRow[] = [
    ...data.supplierOpeningBalances
      .filter((entry) => entry.supplierId === supplierId)
      .map((entry) => ({
        id: entry.id,
        date: entry.createdAt,
        description: "Opening balance",
        changeCents: entry.amountCents,
      })),
    ...data.purchases
      .filter((purchase) => purchase.supplier === supplierId)
      .map((purchase) => ({
        id: purchase.id,
        date: purchase.createdAt,
        description: `${purchase.lottery} delivery · ${purchase.quantity} tickets`,
        changeCents: purchase.quantity * (purchase.unitCostCents ?? 0),
      })),
    ...data.returns.flatMap((ticketReturn) => {
      const purchase = data.purchases.find(
        (item) => item.id === ticketReturn.purchaseId && item.supplier === supplierId,
      );
      return purchase
        ? [{
            id: ticketReturn.id,
            date: ticketReturn.createdAt,
            description: `${purchase.lottery} return · ${ticketReturn.quantity} tickets`,
            changeCents: -ticketReturn.quantity * (purchase.unitCostCents ?? 0),
          }]
        : [];
    }),
    ...data.supplierPayments
      .filter((payment) => payment.supplierId === supplierId)
      .map((payment) => ({
        id: payment.id,
        date: payment.createdAt,
        description: payment.note || "Cash paid",
        changeCents: -payment.amountCents,
      })),
    ...data.bankDeposits
      .filter((deposit) => deposit.supplierId === supplierId)
      .map((deposit) => ({
        id: deposit.id,
        date: deposit.createdAt,
        description: `Bank deposit · ${deposit.bankAccount}`,
        changeCents: -deposit.amountCents,
      })),
    ...data.winningTickets
      .filter((ticket) => ticket.supplierId === supplierId && (ticket.status === "credited" || ticket.status === "reimbursed"))
      .map((ticket) => ({
        id: ticket.id,
        date: ticket.handedOverAt ?? ticket.createdAt,
        description: `Credited prize ticket · ${ticket.receiptReference ?? ticket.serial}`,
        changeCents: -ticket.prizeCents,
      })),
  ];
  return rows.sort((left, right) => left.date.localeCompare(right.date));
}

function winningStatusLabel(status: WinningTicket["status"]) {
  return {
    received: "Received · pending",
    handed_to_supplier: "With supplier · pending credit",
    handed_to_board: "With board · pending credit",
    credited: "Credited",
    reimbursed: "Reimbursed",
    rejected: "Rejected",
    referred_to_board: "Refer to board",
  }[status];
}

function availableForPurchase(data: AppData, purchase: Purchase) {
  const sold = data.sales.reduce(
    (total, sale) =>
      total +
      sale.allocations
        .filter((allocation) => allocation.purchaseId === purchase.id)
        .reduce((sum, allocation) => sum + allocation.quantity, 0),
    0,
  );
  const returned = data.returns
    .filter((ticketReturn) => ticketReturn.purchaseId === purchase.id)
    .reduce((total, ticketReturn) => total + ticketReturn.quantity, 0);
  return purchase.quantity - sold - returned;
}

function buttonClass(kind: "primary" | "secondary" | "quiet" = "secondary") {
  if (kind === "primary") return "button button-primary";
  if (kind === "quiet") return "button button-quiet";
  return "button button-secondary";
}

function moneyInput(formData: FormData, key: string) {
  return parseLkrToCents(String(formData.get(key) ?? ""));
}

export default function Home() {
  const [data, setData] = useState<AppData>(EMPTY_DATA);
  const [language, setLanguage] = useState<Language>("en");
  const [view, setView] = useState<View>("today");
  const [modal, setModal] = useState<Modal>(null);
  const [selectedCustomer, setSelectedCustomer] = useState("");
  const [selectedSupplier, setSelectedSupplier] = useState("");
  const [selectedTicketId, setSelectedTicketId] = useState("");
  const [search, setSearch] = useState("");
  const [cashOpeningInput, setCashOpeningInput] = useState("");
  const [notice, setNotice] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const skipFirstPersist = useRef(true);

  useEffect(() => {
    let active = true;
    try {
      const savedLanguage = localStorage.getItem(LANGUAGE_KEY) as Language | null;
      if (savedLanguage === "en" || savedLanguage === "si" || savedLanguage === "both") {
        setLanguage(savedLanguage);
      }
    } catch {
      setNotice("Language preference could not be read.");
    }
    window.lotteryDesk.loadState()
      .then((saved) => {
        if (!active || !saved) return;
        const restored = JSON.parse(saved) as Partial<AppData>;
        setData({
          ...EMPTY_DATA,
          ...restored,
          customers: restored.customers ?? [],
          purchases: restored.purchases ?? [],
          sales: restored.sales ?? [],
          returns: restored.returns ?? [],
          payments: restored.payments ?? [],
          openingBalances: restored.openingBalances ?? [],
          winningTickets: restored.winningTickets ?? [],
          supplierOpeningBalances: restored.supplierOpeningBalances ?? [],
          supplierPayments: restored.supplierPayments ?? [],
          bankDeposits: restored.bankDeposits ?? [],
          expenses: restored.expenses ?? [],
          dayCloses: restored.dayCloses ?? [],
          dayStatusEvents: restored.dayStatusEvents ?? [],
          settings: {
            ...EMPTY_DATA.settings,
            ...restored.settings,
            prices: { ...EMPTY_DATA.settings.prices, ...restored.settings?.prices },
            suppliers: restored.settings?.suppliers ?? [],
            bankAccounts: restored.settings?.bankAccounts ?? [],
            terms: { ...EMPTY_DATA.settings.terms, ...restored.settings?.terms },
          },
        });
      })
      .catch((error: unknown) => {
        console.error("Could not load the local database.", error);
        if (active) setNotice("The local database could not be opened. Please restart the application.");
      })
      .finally(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    if (skipFirstPersist.current) {
      skipFirstPersist.current = false;
      return;
    }
    window.lotteryDesk.saveState(JSON.stringify(data)).catch((error: unknown) => {
      console.error("Could not save to the local database.", error);
      setNotice("The change could not be saved to the database.");
    });
  }, [data, hydrated]);

  useEffect(() => {
    if (hydrated) localStorage.setItem(LANGUAGE_KEY, language);
  }, [language, hydrated]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const activeDrawStock = useMemo(
    () =>
      LOTTERIES.reduce(
        (total, lottery) =>
          total +
          data.purchases
            .filter((purchase) => purchase.lottery === lottery)
            .map((purchase) => purchase.drawDate)
            .filter((drawDate, index, dates) => dates.indexOf(drawDate) === index)
            .filter((drawDate) => drawDate >= todayString())
            .reduce(
              (sum, drawDate) =>
                sum +
                inventorySummary(data.purchases, data.sales, data.returns, lottery, drawDate)
                  .closing,
              0,
            ),
        0,
      ),
    [data],
  );

  const totalCustomerDebt = data.customers.reduce(
    (total, customer) => total + Math.max(0, balanceFor(data, customer.id)),
    0,
  );
  const todaySales = data.sales
    .filter((sale) => localDateKey(sale.createdAt) === todayString())
    .reduce((total, sale) => total + sale.totalCents, 0);
  const todayCash =
    data.sales
      .filter((sale) => localDateKey(sale.createdAt) === todayString())
      .reduce((total, sale) => total + sale.paidCents, 0) +
    data.payments
      .filter((payment) => localDateKey(payment.createdAt) === todayString())
      .reduce((total, payment) => total + payment.amountCents, 0);

  const filteredCustomers = data.customers.filter((customer) =>
    `${customer.name} ${customer.phone}`.toLowerCase().includes(search.toLowerCase()),
  );

  function navigate(nextView: View) {
    setView(nextView);
    setMobileMenuOpen(false);
  }

  function closeModal() {
    setModal(null);
    setSelectedCustomer("");
    setSelectedTicketId("");
  }

  function rejectIfDayClosed(date = todayString()) {
    if (lastDayStatus(data.dayStatusEvents, date) !== "closed") return false;
    setNotice(`The business day ${date} is closed. Reopen it with an owner reason before recording more entries.`);
    return true;
  }

  function saveSale(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rejectIfDayClosed()) return;
    const form = new FormData(event.currentTarget);
    const customerName = String(form.get("customerName") ?? "").trim();
    const phone = String(form.get("phone") ?? "").trim();
    const lottery = String(form.get("lottery")) as LotteryCode;
    const drawDate = String(form.get("drawDate") ?? "");
    const quantity = Number(form.get("quantity"));
    const paymentMode = String(form.get("paymentMode"));
    const partialPaid = moneyInput(form, "paidNow");

    if (
      !customerName ||
      !LOTTERIES.includes(lottery) ||
      !drawDate ||
      !Number.isSafeInteger(quantity) ||
      quantity < 1
    ) {
      setNotice("Enter a customer, draw date, and a whole-ticket quantity.");
      return;
    }
    if (paymentMode === "partial" && (partialPaid === null || partialPaid < 0)) {
      setNotice("Enter a valid partial payment in LKR.");
      return;
    }

    const unitPrice = data.settings.prices[lottery];
    const totalCents = unitPrice * quantity;
    const paidCents =
      paymentMode === "paid" ? totalCents : paymentMode === "partial" ? partialPaid ?? 0 : 0;
    if (paidCents > totalCents) {
      setNotice("Payment cannot be greater than the sale total. Record extra as a customer payment.");
      return;
    }

    const stock = inventorySummary(data.purchases, data.sales, data.returns, lottery, drawDate)
      .closing;
    if (quantity > stock) {
      setNotice(`Only ${stock} ${lottery} tickets are available for that draw.`);
      return;
    }

    const existing = phone
      ? data.customers.find((customer) => customer.phone === phone)
      : data.customers.find(
          (customer) => customer.name.trim().toLowerCase() === customerName.toLowerCase(),
        );
    const customerId = existing?.id ?? newId();
    const allocations = allocateStockOldestFirst(
      data.purchases,
      data.sales,
      data.returns,
      lottery,
      drawDate,
      quantity,
    );
    const sale: Sale = {
      id: newId(),
      customerId,
      lottery,
      drawDate,
      quantity,
      totalCents,
      paidCents,
      createdAt: new Date().toISOString(),
      allocations,
    };
    const nextCustomers = existing
      ? data.customers
      : [
          ...data.customers,
          {
            id: customerId,
            name: customerName,
            phone,
            creditLimitCents: null,
            commissionPerTicketCents: null,
          },
        ];
    const nextData = { ...data, customers: nextCustomers, sales: [...data.sales, sale] };
    const balanceAfter = balanceFor(nextData, customerId);
    const customer = nextCustomers.find((item) => item.id === customerId);
    if (
      customer?.creditLimitCents !== null &&
      customer?.creditLimitCents !== undefined &&
      balanceAfter > customer.creditLimitCents
    ) {
      setNotice(`This sale would exceed ${customer.name}'s credit limit.`);
      return;
    }

    setData(nextData);
    setNotice(`Sale saved: ${quantity} ${lottery} ticket${quantity === 1 ? "" : "s"} · ${formatLkr(totalCents)}.`);
    closeModal();
  }

  function savePurchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rejectIfDayClosed()) return;
    const form = new FormData(event.currentTarget);
    const supplier = String(form.get("supplier") ?? "").trim();
    const lottery = String(form.get("lottery")) as LotteryCode;
    const drawDate = String(form.get("drawDate") ?? "");
    const quantity = Number(form.get("quantity"));
    const unitCostCents = moneyInput(form, "unitCost");
    const serialStart = String(form.get("serialStart") ?? "").trim();
    const serialEnd = String(form.get("serialEnd") ?? "").trim();
    if (
      !supplier ||
      !LOTTERIES.includes(lottery) ||
      !drawDate ||
      !Number.isSafeInteger(quantity) ||
      quantity < 1
    ) {
      setNotice("Enter the supplier, lottery, draw date, and ticket quantity.");
      return;
    }
    if (unitCostCents === null) {
      setNotice("Enter the actual unit cost from the supplier; no cost is assumed.");
      return;
    }
    if (serialStart && serialEnd && quantity === 1 && serialStart !== serialEnd) {
      setNotice("For a single ticket, the start and end serials must match.");
      return;
    }

    const purchase: Purchase = {
      id: newId(),
      supplier,
      lottery,
      drawDate,
      quantity,
      unitCostCents,
      serialStart,
      serialEnd,
      createdAt: new Date().toISOString(),
    };
    setData({
      ...data,
      purchases: [...data.purchases, purchase],
      settings: {
        ...data.settings,
        suppliers: data.settings.suppliers.includes(supplier)
          ? data.settings.suppliers
          : [...data.settings.suppliers, supplier],
      },
    });
    setNotice(`Purchase recorded: ${quantity} ${lottery} tickets received.`);
    closeModal();
  }

  function saveReturn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rejectIfDayClosed()) return;
    const form = new FormData(event.currentTarget);
    const purchaseId = String(form.get("purchaseId") ?? "");
    const quantity = Number(form.get("quantity"));
    const serials = String(form.get("serials") ?? "").trim();
    const receivedBy = String(form.get("receivedBy") ?? "").trim();
    const purchase = data.purchases.find((item) => item.id === purchaseId);
    if (!purchase || !Number.isSafeInteger(quantity) || quantity < 1 || !receivedBy) {
      setNotice("Choose a purchase, return a whole-ticket quantity, and record who received it.");
      return;
    }
    if (quantity > availableForPurchase(data, purchase)) {
      setNotice(`Only ${availableForPurchase(data, purchase)} tickets from this delivery remain unaccounted for.`);
      return;
    }

    const cutoff = data.settings.terms[`${purchase.supplier}::${purchase.lottery}`]?.cutoff;
    if (cutoff && new Date().toTimeString().slice(0, 5) > cutoff) {
      setNotice(`The configured return cutoff (${cutoff}) has passed. Confirm with the supplier before recording.`);
      return;
    }
    if (
      !cutoff &&
      !window.confirm(
        "No return cutoff is set for this supplier. Confirm they will accept the return before continuing.",
      )
    ) {
      return;
    }
    const ticketReturn: TicketReturn = {
      id: newId(),
      purchaseId,
      quantity,
      serials,
      receivedBy,
      createdAt: new Date().toISOString(),
    };
    setData({ ...data, returns: [...data.returns, ticketReturn] });
    setNotice(`Return recorded: ${quantity} tickets from ${purchase.supplier}.`);
    closeModal();
  }

  function savePayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rejectIfDayClosed()) return;
    const form = new FormData(event.currentTarget);
    const customerId = String(form.get("customerId") ?? "");
    const amountCents = moneyInput(form, "amount");
    if (
      !data.customers.some((customer) => customer.id === customerId) ||
      amountCents === null ||
      amountCents <= 0
    ) {
      setNotice("Choose a customer and enter a payment greater than LKR 0.");
      return;
    }
    const allocation = allocatePaymentOldestFirst(customerId, amountCents, data.sales, data.payments);
    const payment: CustomerPayment = {
      id: newId(),
      customerId,
      amountCents,
      allocations: allocation.allocations,
      creditCents: allocation.creditCents,
      createdAt: new Date().toISOString(),
    };
    setData({ ...data, payments: [...data.payments, payment] });
    setNotice(
      allocation.creditCents > 0
        ? `Payment recorded. ${formatLkr(allocation.creditCents)} is held as customer credit.`
        : "Payment recorded and applied to the oldest debt first.",
    );
    closeModal();
  }

  function saveCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const phone = String(form.get("phone") ?? "").trim();
    const commissionRaw = String(form.get("commission") ?? "").trim();
    const limitRaw = String(form.get("creditLimit") ?? "").trim();
    const openingRaw = String(form.get("openingBalance") ?? "").trim();
    const direction = String(form.get("openingDirection"));
    const creditLimitCents = limitRaw ? parseLkrToCents(limitRaw) : null;
    const commissionPerTicketCents = commissionRaw ? parseLkrToCents(commissionRaw) : null;
    const openingAmount = openingRaw ? parseLkrToCents(openingRaw) : 0;
    if (
      !name ||
      (limitRaw && creditLimitCents === null) ||
      (openingRaw && openingAmount === null) ||
      (commissionRaw && commissionPerTicketCents === null)
    ) {
      setNotice("Enter a customer name and valid LKR amounts.");
      return;
    }
    const customer: CustomerAccount = {
      id: newId(),
      name,
      phone,
      creditLimitCents,
      commissionPerTicketCents,
    };
    const openingBalance: OpeningBalance | null =
      openingAmount && openingAmount > 0
        ? {
            id: newId(),
            customerId: customer.id,
            amountCents: direction === "credit" ? -openingAmount : openingAmount,
            createdAt: new Date().toISOString(),
          }
        : null;
    setData({
      ...data,
      customers: [...data.customers, customer],
      openingBalances: openingBalance
        ? [...data.openingBalances, openingBalance]
        : data.openingBalances,
    });
    setNotice(`Customer added: ${name}.`);
    closeModal();
  }

  function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const nextPrices = { ...data.settings.prices };
    for (const lottery of LOTTERIES) {
      const price = moneyInput(form, `price-${lottery}`);
      if (price === null || price <= 0) {
        setNotice(`Enter a valid selling price for ${lottery}.`);
        return;
      }
      nextPrices[lottery] = price;
    }
    const supplierDraft = String(form.get("newSupplier") ?? "").trim();
    const bankAccountDraft = String(form.get("newBankAccount") ?? "").trim();
    const maxPrizeRaw = String(form.get("maxPrize") ?? "").trim();
    const maxPrizeCents = maxPrizeRaw ? parseLkrToCents(maxPrizeRaw) : null;
    const supplier = String(form.get("termSupplier") ?? "");
    const termLottery = String(form.get("termLottery")) as LotteryCode;
    const termCostRaw = String(form.get("termCost") ?? "").trim();
    const commissionRaw = String(form.get("termCommission") ?? "").trim();
    const unitCost = termCostRaw ? moneyInput(form, "termCost") : null;
    const commission = commissionRaw ? moneyInput(form, "termCommission") : null;
    const cutoff = String(form.get("termCutoff") ?? "");
    if ((termCostRaw && unitCost === null) || (commissionRaw && commission === null)) {
      setNotice("Supplier cost and commission must be valid LKR amounts.");
      return;
    }
    if (maxPrizeRaw && (maxPrizeCents === null || maxPrizeCents <= 0)) {
      setNotice("Enter a valid maximum accepted prize, or leave it blank until confirmed.");
      return;
    }
    const suppliers =
      supplierDraft && !data.settings.suppliers.includes(supplierDraft)
        ? [...data.settings.suppliers, supplierDraft]
        : data.settings.suppliers;
    const bankAccounts =
      bankAccountDraft && !data.settings.bankAccounts.includes(bankAccountDraft)
        ? [...data.settings.bankAccounts, bankAccountDraft]
        : data.settings.bankAccounts;
    const terms = { ...data.settings.terms };
    if (supplier && LOTTERIES.includes(termLottery)) {
      const key = `${supplier}::${termLottery}`;
      const currentTerms = terms[key];
      terms[key] = {
        costCents: unitCost ?? currentTerms?.costCents ?? null,
        cutoff: cutoff || currentTerms?.cutoff || "",
        commissionCents: commission ?? currentTerms?.commissionCents ?? null,
      };
    }
    setData({
      ...data,
      settings: {
        ...data.settings,
        prices: nextPrices,
        suppliers,
        bankAccounts,
        maxPrizeCents,
        terms,
      },
    });
    setNotice("Settings saved on this device.");
  }

  async function backupDatabase() {
    try {
      const backupPath = await window.lotteryDesk.createBackup();
      if (backupPath) setNotice(`Backup saved: ${backupPath}`);
    } catch (error) {
      console.error("Could not create a local database backup.", error);
      setNotice("Backup could not be created. Please try again.");
    }
  }

  function saveWinningTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rejectIfDayClosed()) return;
    if (data.settings.maxPrizeCents === null) {
      setNotice("Set the maximum prize you accept in Settings before recording a winning ticket.");
      return;
    }
    const form = new FormData(event.currentTarget);
    const lottery = String(form.get("lottery")) as LotteryCode;
    const drawNumber = String(form.get("drawNumber") ?? "").trim();
    const serial = String(form.get("serial") ?? "").trim();
    const customerId = String(form.get("customerId") ?? "");
    const prizeCents = moneyInput(form, "prize");
    if (
      !LOTTERIES.includes(lottery) ||
      !drawNumber ||
      !serial ||
      !data.customers.some((customer) => customer.id === customerId) ||
      prizeCents === null ||
      prizeCents <= 0
    ) {
      setNotice("Enter the lottery, draw number, serial, customer, and a valid prize amount.");
      return;
    }
    if (duplicateWinningTicket(data.winningTickets, lottery, drawNumber, serial)) {
      setNotice("That lottery, draw number, and serial are already recorded.");
      return;
    }
    const referred = prizeCents > data.settings.maxPrizeCents;
    const ticket: WinningTicket = {
      id: newId(),
      lottery,
      drawNumber,
      serial,
      customerId,
      prizeCents,
      status: referred ? "referred_to_board" : "received",
      supplierId: null,
      createdAt: new Date().toISOString(),
      handedOverAt: null,
      receivedBy: null,
      receiptReference: null,
    };
    setData({ ...data, winningTickets: [...data.winningTickets, ticket] });
    setNotice(
      referred
        ? `Prize exceeds your limit. Ticket recorded for board referral; it was not treated as money.`
        : "Winning ticket recorded. Customer credit waits until the ticket is confirmed as credited.",
    );
    closeModal();
  }

  function saveHandover(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rejectIfDayClosed()) return;
    const form = new FormData(event.currentTarget);
    const ticketId = String(form.get("ticketId") ?? "");
    const supplierId = String(form.get("supplierId") ?? "");
    const receivedBy = String(form.get("receivedBy") ?? "").trim();
    const receiptReference = String(form.get("receiptReference") ?? "").trim();
    const ticket = data.winningTickets.find((item) => item.id === ticketId);
    if (
      !ticket ||
      !data.settings.suppliers.includes(supplierId) ||
      !receivedBy ||
      ticket.status !== "received"
    ) {
      setNotice("Choose an eligible ticket, supplier, and the supplier representative who received it.");
      return;
    }
    const receipt = receiptReference || `H-${localDateKey(new Date())}-${ticket.serial}`;
    setData({
      ...data,
      winningTickets: data.winningTickets.map((item) =>
        item.id === ticket.id
          ? {
              ...item,
              status: "handed_to_supplier",
              supplierId,
              handedOverAt: new Date().toISOString(),
              receivedBy,
              receiptReference: receipt,
            }
          : item,
      ),
    });
    setNotice(`Handover recorded. Receipt ${receipt}; supplier credit is still pending.`);
    closeModal();
  }

  function markTicketHandedToBoard(ticketId: string) {
    if (rejectIfDayClosed()) return;
    setData({
      ...data,
      winningTickets: data.winningTickets.map((ticket) =>
        ticket.id === ticketId && ticket.status === "referred_to_board"
          ? { ...ticket, status: "handed_to_board", handedOverAt: new Date().toISOString() }
          : ticket,
      ),
    });
    setNotice("Board handover recorded. Wait for confirmation before applying the prize.");
  }

  function settleWinningTicket(ticketId: string, status: "credited" | "reimbursed") {
    if (rejectIfDayClosed()) return;
    const ticket = data.winningTickets.find((item) => item.id === ticketId);
    if (!ticket || !["handed_to_supplier", "handed_to_board"].includes(ticket.status)) {
      setNotice("Only a ticket already handed to a supplier or the board can be marked credited.");
      return;
    }
    setData({
      ...data,
      winningTickets: data.winningTickets.map((item) =>
        item.id === ticketId ? { ...item, status } : item,
      ),
    });
    setNotice(
      `${formatLkr(ticket.prizeCents)} ${status} for ${data.customers.find((customer) => customer.id === ticket.customerId)?.name ?? "the customer"}; supplier balance updates only if it was handed to a supplier.`,
    );
  }

  function saveSupplierOpening(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const supplierId = String(form.get("supplierId") ?? "");
    const amountCents = moneyInput(form, "amount");
    const direction = String(form.get("direction"));
    if (!data.settings.suppliers.includes(supplierId) || amountCents === null || amountCents < 0) {
      setNotice("Choose a supplier and enter a valid opening balance.");
      return;
    }
    const entry: SupplierOpeningBalance = {
      id: newId(),
      supplierId,
      amountCents: direction === "they_owe" ? -amountCents : amountCents,
      createdAt: new Date().toISOString(),
    };
    setData({ ...data, supplierOpeningBalances: [...data.supplierOpeningBalances, entry] });
    setNotice(`Opening balance recorded for ${supplierId}.`);
    closeModal();
  }

  function saveSupplierPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rejectIfDayClosed()) return;
    const form = new FormData(event.currentTarget);
    const supplierId = String(form.get("supplierId") ?? "");
    const amountCents = moneyInput(form, "amount");
    const note = String(form.get("note") ?? "").trim();
    if (!data.settings.suppliers.includes(supplierId) || amountCents === null || amountCents <= 0) {
      setNotice("Choose a supplier and enter a cash payment greater than LKR 0.");
      return;
    }
    const payment: SupplierPayment = {
      id: newId(),
      supplierId,
      amountCents,
      method: "cash",
      note,
      createdAt: new Date().toISOString(),
    };
    setData({ ...data, supplierPayments: [...data.supplierPayments, payment] });
    setNotice(`Cash payment of ${formatLkr(amountCents)} recorded for ${supplierId}.`);
    closeModal();
  }

  function saveDeposit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rejectIfDayClosed()) return;
    const form = new FormData(event.currentTarget);
    const bankAccount = String(form.get("bankAccount") ?? "");
    const supplierValue = String(form.get("supplierId") ?? "");
    const amountCents = moneyInput(form, "amount");
    const slipReference = String(form.get("slipReference") ?? "").trim();
    if (
      !data.settings.bankAccounts.includes(bankAccount) ||
      amountCents === null ||
      amountCents <= 0 ||
      (supplierValue && !data.settings.suppliers.includes(supplierValue))
    ) {
      setNotice("Choose a configured bank account and enter a deposit amount greater than LKR 0.");
      return;
    }
    const deposit: BankDeposit = {
      id: newId(),
      bankAccount,
      amountCents,
      supplierId: supplierValue || null,
      slipReference,
      createdAt: new Date().toISOString(),
    };
    setData({ ...data, bankDeposits: [...data.bankDeposits, deposit] });
    setNotice(
      supplierValue
        ? `Deposit recorded once as cash out and as a ${supplierValue} supplier payment.`
        : "Bank deposit recorded once as cash out.",
    );
    closeModal();
  }

  function saveExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (rejectIfDayClosed()) return;
    const form = new FormData(event.currentTarget);
    const amountCents = moneyInput(form, "amount");
    const category = String(form.get("category") ?? "");
    if (amountCents === null || amountCents <= 0 || !EXPENSE_CATEGORIES.includes(category)) {
      setNotice("Choose an expense category and enter an amount greater than LKR 0.");
      return;
    }
    const expense: CashExpense = {
      id: newId(),
      amountCents,
      category,
      createdAt: new Date().toISOString(),
    };
    setData({ ...data, expenses: [...data.expenses, expense] });
    setNotice(`Cash expense recorded: ${formatLkr(amountCents)}.`);
    closeModal();
  }

  function closeBusinessDay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const date = todayString();
    if (rejectIfDayClosed(date)) return;
    const form = new FormData(event.currentTarget);
    const openingCashCents = moneyInput(form, "openingCash");
    const countedCashCents = moneyInput(form, "countedCash");
    const varianceNote = String(form.get("varianceNote") ?? "").trim();
    if (openingCashCents === null || countedCashCents === null || openingCashCents < 0 || countedCashCents < 0) {
      setNotice("Enter a valid opening cash amount and physical cash count.");
      return;
    }
    const expectedCashCents = dailyCashExpectedCents(
      date,
      openingCashCents,
      data.sales,
      data.payments,
      data.supplierPayments,
      data.bankDeposits,
      data.expenses,
    );
    if (expectedCashCents !== countedCashCents && !varianceNote) {
      setNotice("Add a note explaining the cash shortage or excess before closing.");
      return;
    }
    const now = new Date().toISOString();
    const close: DayClose = {
      id: newId(),
      date,
      openingCashCents,
      expectedCashCents,
      countedCashCents,
      varianceNote,
      createdAt: now,
    };
    const statusEvent: DayStatusEvent = {
      id: newId(),
      date,
      status: "closed",
      reason: varianceNote || "Day closed by owner.",
      createdAt: now,
    };
    setData({
      ...data,
      dayCloses: [...data.dayCloses, close],
      dayStatusEvents: [...data.dayStatusEvents, statusEvent],
    });
    setNotice(
      expectedCashCents === countedCashCents
        ? `Day closed. Cash matches at ${formatLkr(countedCashCents)}.`
        : `Day closed with a ${formatLkr(countedCashCents - expectedCashCents)} variance.`,
    );
  }

  function reopenBusinessDay() {
    const date = todayString();
    if (lastDayStatus(data.dayStatusEvents, date) !== "closed") return;
    const reason = window.prompt("Why is this closed day being reopened? This will be recorded.");
    if (!reason?.trim()) {
      setNotice("A reason is required to reopen the day.");
      return;
    }
    const event: DayStatusEvent = {
      id: newId(),
      date,
      status: "reopened",
      reason: `Owner reopened: ${reason.trim()}`,
      createdAt: new Date().toISOString(),
    };
    setData({ ...data, dayStatusEvents: [...data.dayStatusEvents, event] });
    setNotice("Day reopened. The owner action and reason were recorded.");
  }

  const pageTitle = {
    today: label("today", language),
    sales: label("sales", language),
    customers: label("customers", language),
    purchases: label("purchases", language),
    winning: "Winning tickets",
    suppliers: "Supplier accounts",
    cash: "Bank & day close",
    settings: label("settings", language),
  }[view];

  const navItems: Array<{ id: View; title: string; icon: typeof LayoutDashboard }> = [
    { id: "today", title: label("today", language), icon: LayoutDashboard },
    { id: "sales", title: label("sales", language), icon: Ticket },
    { id: "customers", title: label("customers", language), icon: Users },
    { id: "purchases", title: label("purchases", language), icon: ShoppingBag },
    { id: "winning", title: "Winning tickets", icon: Ticket },
    { id: "suppliers", title: "Suppliers", icon: Landmark },
    { id: "cash", title: "Bank & cash", icon: Wallet },
    { id: "settings", title: label("settings", language), icon: Settings2 },
  ];

  const modalTitle = {
    sale: label("newSale", language),
    purchase: label("addPurchase", language),
    return: "Record a return",
    payment: label("receivePayment", language),
    customer: "Add customer",
    winning: "Record a winning ticket",
    handover: "Record supplier handover",
    supplierOpening: "Set supplier opening balance",
    supplierPayment: "Record cash payment",
    deposit: "Record bank deposit",
    expense: "Record cash expense",
  };

  return (
    <main className="app-shell">
      <aside className={`sidebar ${mobileMenuOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><Ticket size={21} strokeWidth={2.4} /></div>
          <div><strong>TicketLedger</strong><span>Lottery agent desk</span></div>
          <button className="mobile-close icon-button" onClick={() => setMobileMenuOpen(false)} aria-label="Close menu"><X size={19} /></button>
        </div>
        <div className="agency-picker">
          <div className="agency-avatar">A</div>
          <div><strong>Lottery business</strong><span>Saved on this computer</span></div>
          <ChevronDown size={15} />
        </div>
        <div className="nav-label">WORKSPACE</div>
        <nav className="main-nav" aria-label="Main navigation">
          {navItems.map(({ id, title, icon: Icon }) => (
            <button key={id} onClick={() => navigate(id)} className={`nav-item ${view === id ? "nav-active" : ""}`}>
              <Icon size={18} strokeWidth={1.8} /><span>{title}</span>
              {id === "customers" && totalCustomerDebt > 0 && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card">
            <div className="help-icon"><CircleHelp size={17} /></div>
            <strong>Getting started</strong>
            <span>Add your suppliers and first ticket delivery to begin.</span>
            <button onClick={() => navigate("settings")}>Set up workspace <ArrowUpRight size={14} /></button>
          </div>
          <div className="profile-row">
            <div className="profile-avatar">O</div>
            <div className="profile-copy"><strong>Desktop app</strong><span>Local computer</span></div>
            <ChevronDown size={15} />
          </div>
        </div>
      </aside>
      {mobileMenuOpen && <button className="sidebar-backdrop" onClick={() => setMobileMenuOpen(false)} aria-label="Close navigation" />}

      <section className="main-area">
        <header className="topbar">
          <button className="mobile-menu icon-button" onClick={() => setMobileMenuOpen(true)} aria-label="Open menu"><Menu size={21} /></button>
          <div className="breadcrumb"><span>Workspace</span><span className="crumb-slash">/</span><strong>{pageTitle}</strong></div>
          <div className="topbar-actions">
            <div className="language-control">
              <Languages size={16} />
              <select aria-label="Screen language" value={language} onChange={(event) => setLanguage(event.target.value as Language)}>
                <option value="en">English</option>
                <option value="si">සිංහල</option>
                <option value="both">English + Sinhala</option>
              </select>
            </div>
            <span className="preview-pill"><span /> Offline desktop app</span>
          </div>
        </header>

        <div className="page-content">
          {view === "today" && (
            <>
              <div className="welcome-row">
                <div>
                  <div className="eyebrow"><span className="eyebrow-line" /> {new Date().toLocaleDateString("en-LK", { weekday: "long", day: "numeric", month: "long" })}</div>
                  <h1>Good day<span className="heading-period">.</span></h1>
                  <p className="page-subtitle">A clear picture of your ticket business, all in one place.</p>
                </div>
                <div className="primary-actions">
                  <button className={buttonClass("secondary")} onClick={() => setModal("purchase")}><Plus size={17} /> {label("addPurchase", language)}</button>
                  <button className={buttonClass("primary")} onClick={() => setModal("sale")}><Plus size={18} /> {label("newSale", language)}</button>
                </div>
              </div>

              <div className="metric-grid">
                <MetricCard title={label("salesToday", language)} value={formatLkr(todaySales)} caption={`${data.sales.filter((sale) => localDateKey(sale.createdAt) === todayString()).length} sales recorded`} icon={ArrowUpRight} color="violet" />
                <MetricCard title={label("customerDebt", language)} value={formatLkr(totalCustomerDebt)} caption={`${data.customers.filter((customer) => balanceFor(data, customer.id) > 0).length} customers with a balance`} icon={Users} color="amber" />
                <MetricCard title={label("onHand", language)} value={String(activeDrawStock)} caption="Across recorded NLB and DLB draws" icon={Ticket} color="green" />
                <MetricCard title={label("cashIn", language)} value={formatLkr(todayCash)} caption="Sales paid + customer payments" icon={Banknote} color="blue" />
              </div>

              <div className="content-grid">
                <section className="panel sales-panel">
                  <div className="panel-heading">
                    <div><h2>Recent sales</h2><p>Your latest ticket activity</p></div>
                    <button className="text-link" onClick={() => navigate("sales")}>View all <ArrowUpRight size={14} /></button>
                  </div>
                  {data.sales.length === 0 ? (
                    <EmptyState icon={Ticket} title="No sales recorded yet" detail="Once you receive tickets, your sales will appear here." action="Record your first sale" onAction={() => setModal("sale")} />
                  ) : (
                    <SalesTable data={data} sales={[...data.sales].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5)} />
                  )}
                </section>
                <section className="panel glance-panel">
                  <div className="panel-heading"><div><h2>At a glance</h2><p>Balances that need your attention</p></div><BookOpen size={19} className="muted-icon" /></div>
                  {data.customers.filter((customer) => balanceFor(data, customer.id) > 0).length === 0 ? (
                    <div className="glance-empty"><div className="check-circle">✓</div><strong>All clear for now</strong><span>Customer balances will show here when credit is recorded.</span></div>
                  ) : data.customers.filter((customer) => balanceFor(data, customer.id) > 0).slice(0, 4).map((customer) => (
                    <button className="debt-row" key={customer.id} onClick={() => { setSelectedCustomer(customer.id); navigate("customers"); }}>
                      <div className="customer-avatar">{customer.name.slice(0, 1).toUpperCase()}</div>
                      <div className="debt-name"><strong>{customer.name}</strong><span>{customer.phone || "No phone added"}</span></div>
                      <strong className="debt-amount">{formatLkr(balanceFor(data, customer.id))}</strong>
                    </button>
                  ))}
                  <button className="glance-footer" onClick={() => navigate("customers")}>Open customer accounts <ArrowUpRight size={14} /></button>
                </section>
              </div>

              <div className="bottom-grid">
                <section className="panel quick-panel">
                  <div className="panel-heading"><div><h2>Quick actions</h2><p>Common tasks, one tap away</p></div></div>
                  <div className="quick-actions">
                    <QuickAction icon={Ticket} title={label("newSale", language)} subtitle="Record tickets sold" onClick={() => setModal("sale")} />
                    <QuickAction icon={ArrowDownLeft} title={label("receivePayment", language)} subtitle="Update a customer balance" onClick={() => setModal("payment")} />
                    <QuickAction icon={ShoppingBag} title={label("addPurchase", language)} subtitle="Log a supplier delivery" onClick={() => setModal("purchase")} />
                  </div>
                </section>
                <section className="tip-card">
                  <div className="tip-orb"><Clock3 size={20} /></div>
                  <div><span className="tip-label">A SMALL TIP</span><h3>Keep every delivery traceable.</h3><p>Record the supplier, draw date and serial range when tickets arrive. It makes stock checks much easier.</p></div>
                </section>
              </div>
            </>
          )}

          {view === "sales" && (
            <PageSection
              eyebrow="DAILY RECORD"
              title="Sales"
              subtitle="Every ticket sold, with its payment status."
              action={<button className={buttonClass("primary")} onClick={() => setModal("sale")}><Plus size={17} /> {label("newSale", language)}</button>}
            >
              <section className="panel table-panel">
                {data.sales.length ? <SalesTable data={data} sales={[...data.sales].sort((a, b) => b.createdAt.localeCompare(a.createdAt))} /> : <EmptyState icon={Ticket} title="No sales yet" detail="Record a sale after adding tickets to stock." action="Record a sale" onAction={() => setModal("sale")} />}
              </section>
            </PageSection>
          )}

          {view === "customers" && (
            <PageSection
              eyebrow="PEOPLE & CREDIT"
              title="Customers"
              subtitle="See who owes what, record payments, and keep statements together."
              action={<button className={buttonClass("primary")} onClick={() => setModal("customer")}><Plus size={17} /> Add customer</button>}
            >
              <div className="customer-toolbar">
                <div className="search-box"><Search size={17} /><input aria-label="Search customers" placeholder="Search name or phone" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
                <div className="balance-total"><span>Total outstanding</span><strong>{formatLkr(totalCustomerDebt)}</strong></div>
              </div>
              {filteredCustomers.length === 0 ? (
                <section className="panel"><EmptyState icon={Users} title={search ? "No matching customers" : "No customers added"} detail={search ? "Try another name or phone number." : "Customers added during sales will also appear here."} action="Add a customer" onAction={() => setModal("customer")} /></section>
              ) : (
                <section className="panel customer-list">
                  <div className="list-header"><span>CUSTOMER</span><span>PHONE</span><span>OPEN BALANCE</span><span>ACTIONS</span></div>
                  {filteredCustomers.map((customer) => {
                    const balance = balanceFor(data, customer.id);
                    const lastSale = [...data.sales].reverse().find((sale) => sale.customerId === customer.id);
                    return (
                      <div className="customer-list-row" key={customer.id}>
                        <div className="customer-cell"><div className="customer-avatar">{customer.name.slice(0, 1).toUpperCase()}</div><div><strong>{customer.name}</strong><span>{lastSale ? `Last sale ${new Date(lastSale.createdAt).toLocaleDateString("en-LK")}` : "Opening balance"}</span></div></div>
                        <span className="phone-cell">{customer.phone || "—"}</span>
                        <strong className={balance > 0 ? "debt-amount" : balance < 0 ? "credit-amount" : "neutral-amount"}>{balance < 0 ? `Credit ${formatLkr(Math.abs(balance))}` : formatLkr(balance)}</strong>
                        <div className="row-actions">
                          <button className="small-action" onClick={() => { setSelectedCustomer(customer.id); setModal("payment"); }}>Payment</button>
                          <button className="small-action" onClick={() => { setSelectedCustomer(customer.id); setModal("sale"); }}>New sale</button>
                        </div>
                      </div>
                    );
                  })}
                </section>
              )}
              <div className="ledger-note"><BookOpen size={17} /><span>Balances are calculated from sales, opening balances, and payments. They are not overwritten when a payment is recorded.</span></div>
            </PageSection>
          )}

          {view === "purchases" && (
            <PageSection
              eyebrow="TICKET STOCK"
              title="Purchases & returns"
              subtitle="Log deliveries from each supplier and record tickets returned."
              action={<div className="inline-actions"><button className={buttonClass("secondary")} onClick={() => setModal("return")}><ArrowUpRight size={16} /> Record return</button><button className={buttonClass("primary")} onClick={() => setModal("purchase")}><Plus size={17} /> {label("addPurchase", language)}</button></div>}
            >
              {data.purchases.length === 0 ? (
                <section className="panel"><EmptyState icon={ShoppingBag} title="No deliveries recorded" detail="Enter the actual supplier cost and serial range from the delivery. Values are not pre-filled." action="Add first delivery" onAction={() => setModal("purchase")} /></section>
              ) : (
                <>
                  <div className="metric-grid purchase-metrics">
                    {LOTTERIES.map((lottery) => {
                      const drawDates = data.purchases.filter((purchase) => purchase.lottery === lottery).map((purchase) => purchase.drawDate).filter((date, index, all) => all.indexOf(date) === index);
                      const stock = drawDates.reduce((sum, date) => sum + inventorySummary(data.purchases, data.sales, data.returns, lottery, date).closing, 0);
                      return <MetricCard key={lottery} title={`${lottery} tickets on hand`} value={String(stock)} caption={`${drawDates.length} draw${drawDates.length === 1 ? "" : "s"} recorded`} icon={Ticket} color={lottery === "NLB" ? "violet" : "green"} />;
                    })}
                  </div>
                  <section className="panel table-panel"><PurchasesTable data={data} /></section>
                </>
              )}
            </PageSection>
          )}

          {view === "winning" && (
            <PageSection
              eyebrow="PRIZE CONTROL"
              title="Winning tickets"
              subtitle="Track each serial from receipt to confirmed credit. Unconfirmed tickets never reduce customer debt."
              action={<button className={buttonClass("primary")} onClick={() => setModal("winning")}><Plus size={17} /> Record ticket</button>}
            >
              {data.settings.maxPrizeCents === null && (
                <div className="ledger-note warning-hint"><CircleHelp size={17} /><span>Set the maximum prize you accept in Settings before recording a winning ticket. No claim limit is assumed.</span><button className="text-link" onClick={() => navigate("settings")}>Open settings</button></div>
              )}
              {data.winningTickets.length === 0 ? (
                <section className="panel"><EmptyState icon={Ticket} title="No winning tickets recorded" detail="Record the draw, ticket serial, customer, and confirmed prize amount." action="Record a ticket" onAction={() => setModal("winning")} /></section>
              ) : (
                <section className="panel table-panel">
                  <div className="table-scroll"><table className="data-table"><thead><tr><th>Ticket / customer</th><th>Draw</th><th>Prize</th><th>Status</th><th>Supplier receipt</th><th>Next action</th></tr></thead><tbody>
                    {[...data.winningTickets].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((ticket) => {
                      const customer = data.customers.find((item) => item.id === ticket.customerId);
                      return <tr key={ticket.id}>
                        <td><strong>{ticket.lottery} · {ticket.serial}</strong><small>{customer?.name ?? "Customer"} · {new Date(ticket.createdAt).toLocaleDateString("en-LK")}</small></td>
                        <td>{ticket.drawNumber}</td>
                        <td>{formatLkr(ticket.prizeCents)}</td>
                        <td><span className={`status-pill ${ticket.status === "credited" ? "status-paid" : "status-credit"}`}>{winningStatusLabel(ticket.status)}</span></td>
                        <td>{ticket.receiptReference ?? "—"}{ticket.receivedBy && <small>Received by {ticket.receivedBy}</small>}</td>
                        <td><div className="row-actions">
                          {ticket.status === "received" && <button className="small-action" onClick={() => { setSelectedTicketId(ticket.id); setModal("handover"); }}>Hand to supplier</button>}
                          {ticket.status === "referred_to_board" && <button className="small-action" onClick={() => markTicketHandedToBoard(ticket.id)}>Record board handover</button>}
                          {(ticket.status === "handed_to_supplier" || ticket.status === "handed_to_board") && <>
                            <button className="small-action" onClick={() => settleWinningTicket(ticket.id, "credited")}>Mark credited</button>
                            <button className="small-action" onClick={() => settleWinningTicket(ticket.id, "reimbursed")}>Mark reimbursed</button>
                          </>}
                          {["received", "referred_to_board", "handed_to_supplier", "handed_to_board"].includes(ticket.status) && <button className="small-action" onClick={() => {
                            if (rejectIfDayClosed()) return;
                            if (window.confirm("Mark this ticket as rejected? This records the rejection and does not apply its prize to the customer.")) {
                              setData({ ...data, winningTickets: data.winningTickets.map((item) => item.id === ticket.id ? { ...item, status: "rejected" } : item) });
                              setNotice("Ticket marked rejected; no customer or supplier credit was applied.");
                            }
                          }}>Reject</button>}
                        </div></td>
                      </tr>;
                    })}
                  </tbody></table></div>
                </section>
              )}
              <div className="ledger-note"><BookOpen size={17} /><span>A prize only reduces a customer balance after supplier or board credit is confirmed. Large prizes above your configured limit are referred to the board.</span></div>
            </PageSection>
          )}

          {view === "suppliers" && (
            <PageSection
              eyebrow="SUPPLIER LEDGERS"
              title="Supplier accounts"
              subtitle="Balances are calculated from opening amounts, deliveries, returns, payments, deposits, and credited prizes."
              action={<div className="inline-actions"><button className={buttonClass("secondary")} onClick={() => setModal("supplierOpening")}>Opening balance</button><button className={buttonClass("secondary")} onClick={() => setModal("supplierPayment")}><Banknote size={16} /> Cash payment</button><button className={buttonClass("primary")} onClick={() => navigate("cash")}><Landmark size={16} /> Bank deposit</button></div>}
            >
              {data.settings.suppliers.length === 0 ? (
                <section className="panel"><EmptyState icon={Landmark} title="No suppliers set up" detail="Add your supplier names in Settings before recording supplier balances or payments." action="Open settings" onAction={() => navigate("settings")} /></section>
              ) : (
                <>
                  <div className="supplier-account-grid">
                    {data.settings.suppliers.map((supplier) => {
                      const balance = supplierBalanceFor(data, supplier);
                      return <button key={supplier} className={`supplier-account-card ${supplier === (selectedSupplier || data.settings.suppliers[0]) ? "supplier-account-selected" : ""}`} onClick={() => setSelectedSupplier(supplier)}>
                        <span className="supplier-card-icon"><Landmark size={18} /></span><span className="supplier-card-name">{supplier}</span><strong>{formatLkr(Math.abs(balance))}</strong><small>{balance >= 0 ? "We owe this supplier" : "Supplier owes us"}</small>
                      </button>;
                    })}
                  </div>
                  {(() => {
                    const supplier = selectedSupplier && data.settings.suppliers.includes(selectedSupplier) ? selectedSupplier : data.settings.suppliers[0];
                    const rows = supplierLedgerRows(data, supplier);
                    let runningBalance = 0;
                    return <section className="panel supplier-ledger-panel">
                      <div className="panel-heading"><div><h2>{supplier} ledger</h2><p>Each line changes the running amount we owe.</p></div><strong className={supplierBalanceFor(data, supplier) < 0 ? "credit-amount" : "debt-amount"}>{supplierBalanceFor(data, supplier) < 0 ? "Supplier owes us " : "We owe "}{formatLkr(Math.abs(supplierBalanceFor(data, supplier)))}</strong></div>
                      {rows.length === 0 ? <EmptyState icon={BookOpen} title="No ledger entries yet" detail="Record an opening balance or a delivery to start this account." action="Set opening balance" onAction={() => setModal("supplierOpening")} /> :
                        <div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Entry</th><th>Change</th><th>Balance</th></tr></thead><tbody>{rows.map((row) => {
                          runningBalance += row.changeCents;
                          return <tr key={row.id}><td>{new Date(row.date).toLocaleDateString("en-LK")}</td><td>{row.description}</td><td className={row.changeCents < 0 ? "credit-amount" : "debt-amount"}>{row.changeCents < 0 ? "−" : "+"}{formatLkr(Math.abs(row.changeCents))}</td><td><strong>{formatLkr(runningBalance)}</strong></td></tr>;
                        })}</tbody></table></div>}
                    </section>;
                  })()}
                  <div className="ledger-note"><CircleHelp size={17} /><span>Deposits linked to a supplier reduce that account once; they are not duplicated as separate payments. Winning tickets only count after they are marked credited.</span></div>
                </>
              )}
            </PageSection>
          )}

          {view === "cash" && (() => {
            const date = todayString();
            const todayClose = [...data.dayCloses].reverse().find((close) => close.date === date);
            const openingCash = todayClose?.openingCashCents ?? openingCashFor(data, date);
            const openingCashPreview = parseLkrToCents(cashOpeningInput) ?? openingCash;
            const expectedCash = openingCashPreview === null ? null : dailyCashExpectedCents(date, openingCashPreview, data.sales, data.payments, data.supplierPayments, data.bankDeposits, data.expenses);
            const isClosed = lastDayStatus(data.dayStatusEvents, date) === "closed";
            return <PageSection
              eyebrow="CASH CONTROL"
              title="Bank & day close"
              subtitle="Record deposits and expenses, then compare expected cash with the physical count."
              action={<div className="inline-actions"><button className={buttonClass("secondary")} onClick={() => setModal("expense")}>Record expense</button><button className={buttonClass("primary")} onClick={() => setModal("deposit")}><Plus size={17} /> Add deposit</button></div>}
            >
              <div className="metric-grid cash-metrics">
                <MetricCard title="Expected cash in hand" value={todayClose ? formatLkr(todayClose.expectedCashCents) : expectedCash === null ? "Set opening cash" : formatLkr(expectedCash)} caption="Opening + collected − outgoings" icon={Wallet} color="green" />
                <MetricCard title="Bank deposits today" value={formatLkr(data.bankDeposits.filter((deposit) => localDateKey(deposit.createdAt) === date).reduce((sum, deposit) => sum + deposit.amountCents, 0))} caption="Counted once as cash leaving" icon={Landmark} color="blue" />
                <MetricCard title="Cash expenses today" value={formatLkr(data.expenses.filter((expense) => localDateKey(expense.createdAt) === date).reduce((sum, expense) => sum + expense.amountCents, 0))} caption="Including prize change paid" icon={ArrowUpRight} color="amber" />
                <MetricCard title="Bank accounts" value={String(data.settings.bankAccounts.length)} caption="Configured in Settings" icon={CreditCard} color="violet" />
              </div>
              {isClosed && todayClose ? (
                <section className="panel close-summary">
                  <div className="close-status"><div className="check-circle">✓</div><div><strong>Day closed</strong><span>{new Date(todayClose.createdAt).toLocaleString("en-LK")}</span></div><button className={buttonClass("secondary")} onClick={reopenBusinessDay}>Reopen day</button></div>
                  <div className="close-values"><div><span>Expected</span><strong>{formatLkr(todayClose.expectedCashCents)}</strong></div><div><span>Counted</span><strong>{formatLkr(todayClose.countedCashCents)}</strong></div><div><span>Difference</span><strong className={todayClose.countedCashCents === todayClose.expectedCashCents ? "credit-amount" : "debt-amount"}>{formatLkr(todayClose.countedCashCents - todayClose.expectedCashCents)}</strong></div></div>
                  {todayClose.varianceNote && <div className="field-hint"><CircleHelp size={15} /> {todayClose.varianceNote}</div>}
                </section>
              ) : (
                <form className="panel day-close-form" onSubmit={closeBusinessDay}>
                  <div className="panel-heading"><div><h2>End-of-day cash count</h2><p>{new Date(`${date}T00:00:00`).toLocaleDateString("en-LK", { weekday: "long", day: "numeric", month: "long" })}</p></div><span className="status-pill status-credit">Open</span></div>
                  <div className="close-input-grid">
                    <label className="field"><span>Opening cash <small>LKR</small></span><div className="amount-field"><b>LKR</b><input name="openingCash" inputMode="decimal" value={cashOpeningInput || (openingCash === null ? "" : (openingCash / 100).toFixed(2))} onChange={(event) => setCashOpeningInput(event.target.value)} placeholder="Enter counted opening cash" required /></div></label>
                    <div className="expected-preview"><span>Calculated expected cash</span><strong>{expectedCash === null ? "Enter opening cash" : formatLkr(expectedCash)}</strong></div>
                    <label className="field"><span>Physical cash count <small>LKR</small></span><div className="amount-field"><b>LKR</b><input name="countedCash" inputMode="decimal" placeholder="Count the cash in hand" required /></div></label>
                    <label className="field"><span>Variance note <small>Required if count differs</small></span><input name="varianceNote" placeholder="Explain any shortage or excess" /></label>
                  </div>
                  <div className="field-hint"><CircleHelp size={15} /> Expected = opening cash + cash from sales and customer payments − supplier cash payments − deposits − expenses. A linked deposit reduces cash and the supplier balance once.</div>
                  <div className="form-footer"><span className="form-hint">Closing locks today's sales, payments, deposits, and expenses. Reopening requires an owner reason.</span><button type="submit" className={buttonClass("primary")}>Close business day</button></div>
                </form>
              )}
              <div className="cash-record-grid">
                <section className="panel settings-panel"><div className="panel-heading"><div><h2>Recent deposits</h2><p>Bank slip references and supplier allocation</p></div></div>{data.bankDeposits.length === 0 ? <p className="muted-copy">No bank deposits recorded.</p> : <div className="compact-record-list">{[...data.bankDeposits].reverse().slice(0, 6).map((deposit) => <div className="compact-record" key={deposit.id}><div><strong>{deposit.bankAccount}</strong><span>{deposit.supplierId ? `For ${deposit.supplierId}` : "Own account"}{deposit.slipReference ? ` · Slip ${deposit.slipReference}` : ""}</span></div><strong>{formatLkr(deposit.amountCents)}</strong></div>)}</div>}</section>
                <section className="panel settings-panel"><div className="panel-heading"><div><h2>Recent expenses</h2><p>Cash out including prize change paid</p></div></div>{data.expenses.length === 0 ? <p className="muted-copy">No cash expenses recorded.</p> : <div className="compact-record-list">{[...data.expenses].reverse().slice(0, 6).map((expense) => <div className="compact-record" key={expense.id}><div><strong>{expense.category}</strong><span>{new Date(expense.createdAt).toLocaleDateString("en-LK")}</span></div><strong>{formatLkr(expense.amountCents)}</strong></div>)}</div>}</section>
              </div>
              <section className="panel day-history-panel"><div className="panel-heading"><div><h2>Day-close history</h2><p>Close counts and owner reopen actions are retained.</p></div></div>{data.dayCloses.length === 0 ? <p className="muted-copy">No days closed yet.</p> : <div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Opening</th><th>Expected</th><th>Counted</th><th>Variance</th><th>Reason</th></tr></thead><tbody>{[...data.dayCloses].reverse().map((close) => <tr key={close.id}><td>{close.date}</td><td>{formatLkr(close.openingCashCents)}</td><td>{formatLkr(close.expectedCashCents)}</td><td>{formatLkr(close.countedCashCents)}</td><td>{formatLkr(close.countedCashCents - close.expectedCashCents)}</td><td>{close.varianceNote || "—"}</td></tr>)}</tbody></table></div>}
                {data.dayStatusEvents.length > 0 && <div className="day-audit-list"><strong>Owner audit history</strong>{[...data.dayStatusEvents].reverse().map((event) => <div className="compact-record" key={event.id}><div><strong>{event.date} · {event.status === "closed" ? "Day closed" : "Day reopened"}</strong><span>{event.reason}</span></div><small>{new Date(event.createdAt).toLocaleString("en-LK")}</small></div>)}</div>}
              </section>
            </PageSection>;
          })()}

          {view === "settings" && (
            <PageSection eyebrow="WORKSPACE" title="Settings" subtitle="Set your selling prices and record supplier terms only when confirmed.">
              <form className="settings-stack" onSubmit={saveSettings}>
                <section className="panel settings-panel">
                  <div className="panel-heading"><div><h2>Ticket selling price</h2><p>Effective for new sales; old sales keep their recorded amount.</p></div><div className="settings-icon"><Ticket size={19} /></div></div>
                  <div className="price-fields">
                    {LOTTERIES.map((lottery) => <label className="field" key={lottery}><span>{lottery} selling price <small>LKR per ticket</small></span><div className="amount-field"><b>LKR</b><input key={`${lottery}-${hydrated}`} name={`price-${lottery}`} inputMode="decimal" defaultValue={(data.settings.prices[lottery] / 100).toFixed(2)} aria-label={`${lottery} selling price`} required /></div></label>)}
                  </div>
                  <div className="field-hint"><CircleHelp size={15} /> The current selling price starts at LKR 40 as you specified. Change it here when needed.</div>
                </section>
                <section className="panel settings-panel">
                  <div className="panel-heading"><div><h2>Suppliers & terms</h2><p>Costs, commissions, and return cutoffs are not assumed.</p></div><div className="settings-icon"><Users size={19} /></div></div>
                  <div className="supplier-editor">
                    <label className="field"><span>Add supplier</span><input name="newSupplier" placeholder="Supplier / higher agent name" /></label>
                    <label className="field"><span>Choose supplier to set terms</span><select name="termSupplier" defaultValue=""><option value="">Select a supplier</option>{data.settings.suppliers.map((supplier) => <option key={supplier} value={supplier}>{supplier}</option>)}</select></label>
                    <label className="field"><span>Lottery</span><select name="termLottery" defaultValue="NLB"><option value="NLB">NLB</option><option value="DLB">DLB</option></select></label>
                    <label className="field"><span>Actual supplier cost <small>LKR per ticket</small></span><div className="amount-field"><b>LKR</b><input name="termCost" inputMode="decimal" placeholder="Leave blank until confirmed" /></div></label>
                    <label className="field"><span>Commission <small>LKR per ticket</small></span><div className="amount-field"><b>LKR</b><input name="termCommission" inputMode="decimal" placeholder="Leave blank until confirmed" /></div></label>
                    <label className="field"><span>Return cutoff <small>Local time</small></span><input name="termCutoff" type="time" /></label>
                  </div>
                  {data.settings.suppliers.length > 0 && <div className="supplier-chips">{data.settings.suppliers.map((supplier) => <span className="supplier-chip" key={supplier}>{supplier}<small>{LOTTERIES.map((lottery) => {
                    const terms = data.settings.terms[`${supplier}::${lottery}`];
                    return `${lottery}: ${terms?.costCents === null || terms?.costCents === undefined ? "cost not set" : formatLkr(terms.costCents)}`;
                  }).join(" · ")}</small></span>)}</div>}
                  <div className="field-hint"><CircleHelp size={15} /> Enter each supplier's actual terms after confirming them. A return without a configured cutoff asks you to confirm before recording.</div>
                </section>
                <section className="panel settings-panel">
                  <div className="panel-heading"><div><h2>Banks & prize limit</h2><p>Configure accounts for deposits and the maximum prize you accept.</p></div><div className="settings-icon"><Landmark size={19} /></div></div>
                  <div className="supplier-editor">
                    <label className="field"><span>Add bank account</span><input name="newBankAccount" placeholder="Bank and account name" /></label>
                    <label className="field"><span>Maximum prize accepted <small>LKR</small></span><div className="amount-field"><b>LKR</b><input key={`max-prize-${hydrated}`} name="maxPrize" inputMode="decimal" defaultValue={data.settings.maxPrizeCents === null ? "" : (data.settings.maxPrizeCents / 100).toFixed(2)} placeholder="Set before recording prizes" /></div></label>
                  </div>
                  {data.settings.bankAccounts.length > 0 && <div className="supplier-chips">{data.settings.bankAccounts.map((account) => <span className="supplier-chip" key={account}>{account}<small>Available for deposit entries</small></span>)}</div>}
                  <div className="field-hint"><CircleHelp size={15} /> Prizes above your limit are referred to the board. A winning ticket does not change customer or supplier balances until it is confirmed as credited.</div>
                </section>
                <section className="panel settings-panel">
                  <div className="panel-heading"><div><h2>Language</h2><p>Choose English, Sinhala, or both on the screen.</p></div><div className="settings-icon"><Languages size={19} /></div></div>
                  <div className="language-options">
                    {[["en", "English"], ["si", "සිංහල"], ["both", "English + Sinhala"]].map(([value, title]) => <button type="button" key={value} className={`language-option ${language === value ? "language-selected" : ""}`} onClick={() => setLanguage(value as Language)}>{title}{language === value && <span>Selected</span>}</button>)}
                  </div>
                </section>
                <div className="settings-footer"><span><CreditCard size={16} /> Your data stays in a local SQLite database on this computer.</span><div className="inline-actions"><button type="button" className={buttonClass("secondary")} onClick={backupDatabase}>Create backup</button><button type="submit" className={buttonClass("primary")}>Save settings</button></div></div>
              </form>
            </PageSection>
          )}
        </div>
      </section>

      {modal && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeModal(); }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <div className="modal-heading"><div><span className="eyebrow">QUICK ENTRY</span><h2 id="modal-title">{modalTitle[modal]}</h2></div><button className="icon-button" onClick={closeModal} aria-label="Close"><X size={20} /></button></div>
            {modal === "sale" && <SaleForm data={data} selectedCustomer={selectedCustomer} onSubmit={saveSale} onCancel={closeModal} />}
            {modal === "purchase" && <PurchaseForm data={data} onSubmit={savePurchase} onCancel={closeModal} />}
            {modal === "return" && <ReturnForm data={data} onSubmit={saveReturn} onCancel={closeModal} />}
            {modal === "payment" && <PaymentForm data={data} selectedCustomer={selectedCustomer} onSubmit={savePayment} onCancel={closeModal} />}
            {modal === "customer" && <CustomerForm onSubmit={saveCustomer} onCancel={closeModal} />}
            {modal === "winning" && <WinningTicketForm data={data} onSubmit={saveWinningTicket} onCancel={closeModal} />}
            {modal === "handover" && <HandoverForm data={data} ticketId={selectedTicketId} onSubmit={saveHandover} onCancel={closeModal} />}
            {modal === "supplierOpening" && <SupplierOpeningForm data={data} selectedSupplier={selectedSupplier} onSubmit={saveSupplierOpening} onCancel={closeModal} />}
            {modal === "supplierPayment" && <SupplierPaymentForm data={data} selectedSupplier={selectedSupplier} onSubmit={saveSupplierPayment} onCancel={closeModal} />}
            {modal === "deposit" && <DepositForm data={data} onSubmit={saveDeposit} onCancel={closeModal} />}
            {modal === "expense" && <ExpenseForm onSubmit={saveExpense} onCancel={closeModal} />}
          </section>
        </div>
      )}

      {notice && <div className="toast" role="status">{notice}<button onClick={() => setNotice("")} aria-label="Dismiss"><X size={16} /></button></div>}
    </main>
  );
}

function MetricCard({ title, value, caption, icon: Icon, color }: { title: string; value: string; caption: string; icon: typeof Ticket; color: string }) {
  return <article className="metric-card"><div className="metric-top"><span>{title}</span><div className={`metric-icon metric-${color}`}><Icon size={18} strokeWidth={1.9} /></div></div><strong className="metric-value">{value}</strong><span className="metric-caption">{caption}</span></article>;
}

function PageSection({ eyebrow, title, subtitle, action, children }: { eyebrow: string; title: string; subtitle: string; action?: React.ReactNode; children: React.ReactNode }) {
  return <><div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> {eyebrow}</div><h1>{title}<span className="heading-period">.</span></h1><p className="page-subtitle">{subtitle}</p></div>{action}</div>{children}</>;
}

function EmptyState({ icon: Icon, title, detail, action, onAction }: { icon: typeof Ticket; title: string; detail: string; action: string; onAction: () => void }) {
  return <div className="empty-state"><div className="empty-icon"><Icon size={22} /></div><strong>{title}</strong><p>{detail}</p><button className="text-link" onClick={onAction}>{action} <ArrowUpRight size={14} /></button></div>;
}

function QuickAction({ icon: Icon, title, subtitle, onClick }: { icon: typeof Ticket; title: string; subtitle: string; onClick: () => void }) {
  return <button className="quick-action" onClick={onClick}><div className="quick-icon"><Icon size={19} /></div><span><strong>{title}</strong><small>{subtitle}</small></span><ArrowUpRight size={16} className="quick-arrow" /></button>;
}

function SalesTable({ data, sales }: { data: AppData; sales: Sale[] }) {
  return <div className="table-scroll"><table className="data-table"><thead><tr><th>Customer</th><th>Lottery / draw</th><th>Tickets</th><th>Sale total</th><th>Payment</th><th>Status</th></tr></thead><tbody>
    {sales.map((sale) => {
      const customer = data.customers.find((item) => item.id === sale.customerId);
      const due = saleOutstandingCents(sale, data.payments);
      const totalPaid = sale.totalCents - due;
      return <tr key={sale.id}><td><strong>{customer?.name ?? "Customer"}</strong><small>{new Date(sale.createdAt).toLocaleString("en-LK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</small></td><td><span className={`lottery-tag lottery-${sale.lottery.toLowerCase()}`}>{sale.lottery}</span><small>{new Date(`${sale.drawDate}T00:00:00`).toLocaleDateString("en-LK", { day: "numeric", month: "short", year: "numeric" })}</small></td><td>{sale.quantity}</td><td>{formatLkr(sale.totalCents)}</td><td>{formatLkr(totalPaid)}</td><td><span className={`status-pill ${due ? "status-credit" : "status-paid"}`}>{due ? `${formatLkr(due)} due` : "Paid"}</span></td></tr>;
    })}
  </tbody></table></div>;
}

function PurchasesTable({ data }: { data: AppData }) {
  return <div className="table-scroll"><table className="data-table"><thead><tr><th>Supplier</th><th>Lottery / draw</th><th>Serial range</th><th>Received</th><th>Returned</th><th>On hand</th><th>Unit cost</th></tr></thead><tbody>
    {[...data.purchases].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((purchase) => {
      const returned = data.returns.filter((ticketReturn) => ticketReturn.purchaseId === purchase.id).reduce((total, ticketReturn) => total + ticketReturn.quantity, 0);
      const onHand = availableForPurchase(data, purchase);
      return <tr key={purchase.id}><td><strong>{purchase.supplier}</strong><small>{new Date(purchase.createdAt).toLocaleDateString("en-LK")}</small></td><td><span className={`lottery-tag lottery-${purchase.lottery.toLowerCase()}`}>{purchase.lottery}</span><small>{new Date(`${purchase.drawDate}T00:00:00`).toLocaleDateString("en-LK", { day: "numeric", month: "short" })}</small></td><td>{purchase.serialStart || "—"}{purchase.serialEnd && purchase.serialEnd !== purchase.serialStart ? ` – ${purchase.serialEnd}` : ""}</td><td>{purchase.quantity}</td><td>{returned}</td><td><strong>{onHand}</strong></td><td>{purchase.unitCostCents === null ? "Not set" : formatLkr(purchase.unitCostCents)}</td></tr>;
    })}
  </tbody></table></div>;
}

function FormFooter({ onCancel }: { onCancel: () => void }) {
  return <div className="form-footer"><button type="button" className={buttonClass("quiet")} onClick={onCancel}>Cancel</button><button type="submit" className={buttonClass("primary")}>Save record</button></div>;
}

function SaleForm({ data, selectedCustomer, onSubmit, onCancel }: { data: AppData; selectedCustomer: string; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void }) {
  const [lottery, setLottery] = useState<LotteryCode>("NLB");
  const [quantity, setQuantity] = useState("1");
  const [mode, setMode] = useState("paid");
  const customer = data.customers.find((item) => item.id === selectedCustomer);
  const [drawDate, setDrawDate] = useState(todayString());
  const stock = inventorySummary(data.purchases, data.sales, data.returns, lottery, drawDate).closing;
  const total = data.settings.prices[lottery] * (Number(quantity) || 0);
  return <form className="entry-form" onSubmit={onSubmit}>
    <label className="field"><span>Customer name</span><input name="customerName" list="customer-options" placeholder="Type or choose a customer" defaultValue={customer?.name} autoFocus required /><datalist id="customer-options">{data.customers.map((customer) => <option key={customer.id} value={customer.name} />)}</datalist></label>
    <label className="field"><span>Phone <small>Optional</small></span><input name="phone" inputMode="tel" placeholder="07X XXX XXXX" defaultValue={customer?.phone} /></label>
    <div className="field-row"><label className="field"><span>Lottery</span><select name="lottery" value={lottery} onChange={(event) => setLottery(event.target.value as LotteryCode)}><option value="NLB">NLB</option><option value="DLB">DLB</option></select></label><label className="field"><span>Draw date</span><input name="drawDate" type="date" value={drawDate} onChange={(event) => setDrawDate(event.target.value)} required /></label></div>
    <div className="field-row"><label className="field"><span>Number of tickets</span><input name="quantity" type="number" min="1" step="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} required /></label><div className="stock-hint"><Ticket size={16} /><span>{stock} in stock for this draw</span></div></div>
    <div className="sale-total"><span>{quantity || 0} × {formatLkr(data.settings.prices[lottery])}</span><strong>{formatLkr(total)}</strong></div>
    <fieldset className="payment-choice"><legend>Payment</legend><div className="choice-grid"><label className={mode === "paid" ? "choice-selected" : ""}><input type="radio" name="paymentMode" value="paid" checked={mode === "paid"} onChange={() => setMode("paid")} /><span>Paid now</span></label><label className={mode === "partial" ? "choice-selected" : ""}><input type="radio" name="paymentMode" value="partial" checked={mode === "partial"} onChange={() => setMode("partial")} /><span>Part paid</span></label><label className={mode === "credit" ? "choice-selected" : ""}><input type="radio" name="paymentMode" value="credit" checked={mode === "credit"} onChange={() => setMode("credit")} /><span>Credit</span></label></div></fieldset>
    {mode === "partial" && <label className="field"><span>Paid now <small>LKR</small></span><div className="amount-field"><b>LKR</b><input name="paidNow" inputMode="decimal" placeholder="0.00" required /></div></label>}
    <div className="form-hint"><CreditCard size={15} /> Unpaid amounts are added to the customer balance.</div>
    <FormFooter onCancel={onCancel} />
  </form>;
}

function PurchaseForm({ data, onSubmit, onCancel }: { data: AppData; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void }) {
  return <form className="entry-form" onSubmit={onSubmit}>
    <label className="field"><span>Supplier / higher agent</span><input name="supplier" list="supplier-options" placeholder="Supplier name" autoFocus required /><datalist id="supplier-options">{data.settings.suppliers.map((supplier) => <option key={supplier} value={supplier} />)}</datalist></label>
    <div className="field-row"><label className="field"><span>Lottery</span><select name="lottery"><option value="NLB">NLB</option><option value="DLB">DLB</option></select></label><label className="field"><span>Draw date</span><input name="drawDate" type="date" defaultValue={todayString()} required /></label></div>
    <label className="field"><span>Quantity received</span><input name="quantity" type="number" min="1" step="1" placeholder="Number of tickets" required /></label>
    <div className="field-row"><label className="field"><span>First serial <small>Optional</small></span><input name="serialStart" placeholder="Serial number" /></label><label className="field"><span>Last serial <small>Optional</small></span><input name="serialEnd" placeholder="Serial number" /></label></div>
    <label className="field"><span>Actual unit cost <small>LKR per ticket</small></span><div className="amount-field"><b>LKR</b><input name="unitCost" inputMode="decimal" placeholder="Enter from supplier bill" required /></div></label>
    <div className="form-hint"><CircleHelp size={15} /> Record the cost shown on the bill. This value is never pre-filled.</div>
    <FormFooter onCancel={onCancel} />
  </form>;
}

function ReturnForm({ data, onSubmit, onCancel }: { data: AppData; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void }) {
  const available = data.purchases.filter((purchase) => availableForPurchase(data, purchase) > 0);
  return <form className="entry-form" onSubmit={onSubmit}>
    {available.length === 0 ? <div className="form-empty">There are no unaccounted tickets available to return.</div> : <>
      <label className="field"><span>Delivery to return from</span><select name="purchaseId" required defaultValue=""><option value="" disabled>Select a supplier delivery</option>{available.map((purchase) => <option key={purchase.id} value={purchase.id}>{purchase.supplier} · {purchase.lottery} · {purchase.drawDate} · {availableForPurchase(data, purchase)} left</option>)}</select></label>
      <label className="field"><span>Quantity returned</span><input name="quantity" type="number" min="1" step="1" placeholder="Number of tickets" required /></label>
      <label className="field"><span>Serials returned <small>Optional</small></span><input name="serials" placeholder="Serials or range" /></label>
      <label className="field"><span>Received by</span><input name="receivedBy" placeholder="Name of receiving supplier/person" required /></label>
      <div className="form-hint warning-hint"><Clock3 size={15} /> Confirm the supplier's return cutoff first. If none is set, you will be asked to confirm before saving.</div>
    </>}
    <FormFooter onCancel={onCancel} />
  </form>;
}

function PaymentForm({ data, selectedCustomer, onSubmit, onCancel }: { data: AppData; selectedCustomer: string; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void }) {
  return <form className="entry-form" onSubmit={onSubmit}>
    <label className="field"><span>Customer</span><select name="customerId" defaultValue={selectedCustomer} required><option value="" disabled>Select a customer</option>{data.customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name} · {formatLkr(balanceFor(data, customer.id))}</option>)}</select></label>
    <label className="field"><span>Amount received <small>LKR</small></span><div className="amount-field"><b>LKR</b><input name="amount" inputMode="decimal" placeholder="0.00" autoFocus required /></div></label>
    <div className="form-hint"><ArrowDownLeft size={15} /> Payment is applied to the oldest outstanding sale first. Any excess remains as customer credit.</div>
    <FormFooter onCancel={onCancel} />
  </form>;
}

function CustomerForm({ onSubmit, onCancel }: { onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void }) {
  return <form className="entry-form" onSubmit={onSubmit}>
    <label className="field"><span>Customer name</span><input name="name" placeholder="Full name" autoFocus required /></label>
    <label className="field"><span>Phone <small>Optional</small></span><input name="phone" inputMode="tel" placeholder="07X XXX XXXX" /></label>
    <label className="field"><span>Credit limit <small>Optional · LKR</small></span><div className="amount-field"><b>LKR</b><input name="creditLimit" inputMode="decimal" placeholder="Leave blank for no limit" /></div></label>
    <label className="field"><span>Customer-specific commission <small>Optional · LKR per ticket</small></span><div className="amount-field"><b>LKR</b><input name="commission" inputMode="decimal" placeholder="Leave blank until confirmed" /></div></label>
    <div className="field-row"><label className="field"><span>Opening balance <small>Optional · LKR</small></span><div className="amount-field"><b>LKR</b><input name="openingBalance" inputMode="decimal" placeholder="0.00" /></div></label><label className="field"><span>Balance direction</span><select name="openingDirection"><option value="owes">Customer owes</option><option value="credit">Customer credit</option></select></label></div>
    <div className="form-hint"><BookOpen size={15} /> Opening balances are recorded as ledger entries, not typed over later.</div>
    <FormFooter onCancel={onCancel} />
  </form>;
}

function WinningTicketForm({ data, onSubmit, onCancel }: { data: AppData; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void }) {
  return <form className="entry-form" onSubmit={onSubmit}>
    {data.settings.maxPrizeCents === null && <div className="form-hint warning-hint"><CircleHelp size={15} /> Configure the maximum accepted prize in Settings first.</div>}
    <div className="field-row"><label className="field"><span>Lottery</span><select name="lottery"><option value="NLB">NLB</option><option value="DLB">DLB</option></select></label><label className="field"><span>Draw number</span><input name="drawNumber" placeholder="Draw identifier" required /></label></div>
    <label className="field"><span>Ticket serial</span><input name="serial" placeholder="Serial printed on ticket" required /></label>
    <label className="field"><span>Prize amount <small>LKR</small></span><div className="amount-field"><b>LKR</b><input name="prize" inputMode="decimal" placeholder="Confirmed prize amount" required /></div></label>
    <label className="field"><span>Customer</span><select name="customerId" defaultValue="" required><option value="" disabled>Select the customer who gave you the ticket</option>{data.customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></label>
    <div className="form-hint"><Ticket size={15} /> Duplicate lottery + draw + serial combinations are blocked. Above-limit prizes are referred to the board and do not create customer credit.</div>
    <FormFooter onCancel={onCancel} />
  </form>;
}

function HandoverForm({ data, ticketId, onSubmit, onCancel }: { data: AppData; ticketId: string; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void }) {
  const ticket = data.winningTickets.find((item) => item.id === ticketId);
  return <form className="entry-form" onSubmit={onSubmit}>
    <label className="field"><span>Winning ticket</span><select name="ticketId" defaultValue={ticketId} required><option value="" disabled>Select a ticket</option>{data.winningTickets.filter((item) => item.status === "received").map((item) => <option key={item.id} value={item.id}>{item.lottery} · {item.drawNumber} · {item.serial} · {formatLkr(item.prizeCents)}</option>)}</select></label>
    {ticket && <div className="sale-total"><span>{ticket.lottery} · serial {ticket.serial}</span><strong>{formatLkr(ticket.prizeCents)}</strong></div>}
    <label className="field"><span>Supplier receiving ticket</span><select name="supplierId" defaultValue="" required><option value="" disabled>Choose supplier</option>{data.settings.suppliers.map((supplier) => <option key={supplier} value={supplier}>{supplier}</option>)}</select></label>
    <label className="field"><span>Supplier representative / signature confirmation</span><input name="receivedBy" placeholder="Name confirming receipt" required /></label>
    <label className="field"><span>Receipt reference <small>Optional</small></span><input name="receiptReference" placeholder="Leave blank to generate a receipt number" /></label>
    <div className="form-hint"><BookOpen size={15} /> Keep the supplier's signed receipt or photo with this reference. This ticket remains pending until credit is confirmed.</div>
    <FormFooter onCancel={onCancel} />
  </form>;
}

function SupplierOpeningForm({ data, selectedSupplier, onSubmit, onCancel }: { data: AppData; selectedSupplier: string; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void }) {
  return <form className="entry-form" onSubmit={onSubmit}>
    <label className="field"><span>Supplier</span><select name="supplierId" defaultValue={selectedSupplier || data.settings.suppliers[0] || ""} required><option value="" disabled>Choose supplier</option>{data.settings.suppliers.map((supplier) => <option key={supplier} value={supplier}>{supplier}</option>)}</select></label>
    <label className="field"><span>Agreed opening balance <small>LKR</small></span><div className="amount-field"><b>LKR</b><input name="amount" inputMode="decimal" placeholder="Amount agreed with supplier" required /></div></label>
    <label className="field"><span>Balance direction</span><select name="direction"><option value="we_owe">We owe the supplier</option><option value="they_owe">Supplier owes us</option></select></label>
    <div className="form-hint"><BookOpen size={15} /> Opening balances are added to the supplier ledger and are not overwritten by later transactions.</div>
    <FormFooter onCancel={onCancel} />
  </form>;
}

function SupplierPaymentForm({ data, selectedSupplier, onSubmit, onCancel }: { data: AppData; selectedSupplier: string; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void }) {
  return <form className="entry-form" onSubmit={onSubmit}>
    <label className="field"><span>Supplier</span><select name="supplierId" defaultValue={selectedSupplier || data.settings.suppliers[0] || ""} required><option value="" disabled>Choose supplier</option>{data.settings.suppliers.map((supplier) => <option key={supplier} value={supplier}>{supplier}</option>)}</select></label>
    <label className="field"><span>Cash paid <small>LKR</small></span><div className="amount-field"><b>LKR</b><input name="amount" inputMode="decimal" placeholder="Amount handed over" required /></div></label>
    <label className="field"><span>Receipt / note <small>Optional</small></span><input name="note" placeholder="Receipt number or payment note" /></label>
    <div className="form-hint"><Banknote size={15} /> Cash is removed from expected cash and from this supplier's balance once.</div>
    <FormFooter onCancel={onCancel} />
  </form>;
}

function DepositForm({ data, onSubmit, onCancel }: { data: AppData; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void }) {
  return <form className="entry-form" onSubmit={onSubmit}>
    {data.settings.bankAccounts.length === 0 && <div className="form-hint warning-hint"><CircleHelp size={15} /> Add a bank account in Settings before recording a deposit.</div>}
    <label className="field"><span>Bank account</span><select name="bankAccount" defaultValue="" required><option value="" disabled>Choose bank account</option>{data.settings.bankAccounts.map((account) => <option key={account} value={account}>{account}</option>)}</select></label>
    <label className="field"><span>Deposit amount <small>LKR</small></span><div className="amount-field"><b>LKR</b><input name="amount" inputMode="decimal" placeholder="Amount deposited" required /></div></label>
    <label className="field"><span>Supplier this deposit pays <small>Optional</small></span><select name="supplierId" defaultValue=""><option value="">Own account / no supplier payment</option>{data.settings.suppliers.map((supplier) => <option key={supplier} value={supplier}>{supplier}</option>)}</select></label>
    <label className="field"><span>Slip reference <small>Optional</small></span><input name="slipReference" placeholder="Bank slip number" /></label>
    <div className="form-hint"><Landmark size={15} /> A linked deposit reduces cash and the selected supplier balance once. It is not entered again as a separate payment.</div>
    <FormFooter onCancel={onCancel} />
  </form>;
}

function ExpenseForm({ onSubmit, onCancel }: { onSubmit: (event: FormEvent<HTMLFormElement>) => void; onCancel: () => void }) {
  return <form className="entry-form" onSubmit={onSubmit}>
    <label className="field"><span>Expense category</span><select name="category">{EXPENSE_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
    <label className="field"><span>Cash amount <small>LKR</small></span><div className="amount-field"><b>LKR</b><input name="amount" inputMode="decimal" placeholder="Amount paid" required /></div></label>
    <div className="form-hint"><Wallet size={15} /> Expenses reduce the expected cash balance for today.</div>
    <FormFooter onCancel={onCancel} />
  </form>;
}
