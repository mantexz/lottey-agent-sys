import {
  Banknote,
  Download,
  FileText,
  Languages,
  Plus,
  Printer,
  Settings,
  Ticket,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ChangeEvent, FormEvent, ReactNode } from "react";
import {
  allocatePooledTickets,
  DEFAULT_LENDING_PRICE_CENTS,
  DEFAULT_PURCHASE_PRICE_CENTS,
  DEFAULT_TICKET_PRICE_CENTS,
  createEmptyAppData,
  correctUnusedBatchPrice,
  correctBatchPurchasePrices,
  createSellerCredit,
  formatLkr,
  getAvailableTicketCount,
  getPooledAvailableTicketCount,
  getSellerBalanceCents,
  getSellerLedger,
  getSupplierBalanceCents,
  getSupplierAccountSummary,
  getSupplierLedger,
  getPurchasePriceForFace,
  rememberPurchasePrice,
  isValidDateKey,
  localDateKey,
  normalizeAppData,
  parseLkrToCents,
  type AppData,
  type SellerTransaction,
  type SupplierId,
  type SupplierTransaction,
} from "@/lib/ledger";
import { getDailyReport, getMonthlyReport, getSalesTrend, type SalesTrendDay } from "@/lib/reports";
import { getReportTables, type ReportRow } from "@/lib/reportTables";
import { checkData, exportDataFile, importDataFile, type DataCheck } from "@/lib/dataTransfer";
import { en } from "@/locales/en";
import { si } from "@/locales/si";

type Language = "en" | "si";
type Page = "daily" | "sellers" | "agents" | "reports" | "settings";

const LANGUAGE_KEY = "lottery-agent-language-v2";
const AGENTS: SupplierId[] = ["NLB", "DLB"];
const TODAY = () => localDateKey(new Date());
const makeId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;

function localDateTimeInput(date = new Date()) {
  return `${localDateKey(date)}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}:${String(date.getSeconds()).padStart(2, "0")}`;
}

function transactionDateLabel(entry: SellerTransaction) {
  const timestamp = entry.occurredAt ?? (entry.kind === "sale" && entry.netBillCents > entry.cashReceivedCents &&
    localDateKey(entry.createdAt) === entry.date ? entry.createdAt : undefined);
  if (!timestamp || Number.isNaN(Date.parse(timestamp))) return entry.date;
  const time = new Date(timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return `${entry.date} ${time}`;
}

function text(language: Language, key: string, values: Record<string, string | number> = {}) {
  const dictionary = language === "si" ? si : en;
  return (dictionary[key] ?? key).replace(/\{(\w+)\}/g, (match, name: string) =>
    String(values[name] ?? match),
  );
}

function amountInput(form: FormData, key: string) {
  return parseLkrToCents(String(form.get(key) ?? ""));
}

function moneyText(cents: number) {
  return formatLkr(cents);
}

function Status({ cents, language }: { cents: number; language: Language }) {
  const status = cents > 0 ? "due" : cents < 0 ? "advance" : "settled";
  return (
    <span className={`balance-status ${status}`}>
      {cents > 0
        ? `${text(language, "due")} · ${moneyText(cents)}`
        : cents < 0
          ? `${text(language, "advance")} · ${moneyText(Math.abs(cents))}`
          : text(language, "settled")}
    </span>
  );
}

function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

function AmountField({
  label,
  name,
  defaultValue,
  required = true,
  hint,
  value,
  onChange,
  readOnly = false,
}: {
  label: string;
  name: string;
  defaultValue?: string;
  required?: boolean;
  hint?: string;
  value?: string;
  onChange?: (value: string) => void;
  readOnly?: boolean;
}) {
  return (
    <Field label={label} hint={hint}>
      <span className="amount-input">
        <b>Rs.</b>
        <input
          name={name}
          type="text"
          inputMode="decimal"
          pattern="[0-9,]+([.][0-9]{1,2})?"
          defaultValue={defaultValue}
          value={value}
          onChange={onChange ? (event) => onChange(event.target.value) : undefined}
          placeholder="0.00"
          required={required}
          readOnly={readOnly}
        />
      </span>
    </Field>
  );
}

export default function App() {
  const [data, setData] = useState<AppData>(() => createEmptyAppData());
  const [language, setLanguage] = useState<Language>("en");
  const [page, setPage] = useState<Page>("daily");
  const [notice, setNotice] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [search, setSearch] = useState("");
  const [activeSellerId, setActiveSellerId] = useState("");
  const [activeAgent, setActiveAgent] = useState<SupplierId>("NLB");
  const [showSellerForm, setShowSellerForm] = useState(false);
  const [showOpeningForm, setShowOpeningForm] = useState(false);
  const [showCreditForm, setShowCreditForm] = useState(false);
  const [creditDateTime, setCreditDateTime] = useState("");
  const [creditAmount, setCreditAmount] = useState("");
  const [editingId, setEditingId] = useState("");
  const [entrySellerId, setEntrySellerId] = useState("");
  const [entryMode, setEntryMode] = useState("sale");
  const [entryQuantity, setEntryQuantity] = useState("1");
  const [entryLendingPrice, setEntryLendingPrice] = useState("32.50");
  const [entryCash, setEntryCash] = useState("0.00");
  const [purchaseOverrides, setPurchaseOverrides] = useState<Record<string, string>>({});
  const [dailyDate, setDailyDate] = useState(TODAY());
  const [monthlyValue, setMonthlyValue] = useState(TODAY().slice(0, 7));
  const [reportDate, setReportDate] = useState(TODAY());
  const [agentDate, setAgentDate] = useState(TODAY());
  const [supplierPayment, setSupplierPayment] = useState("");
  const [supplierFacePrice, setSupplierFacePrice] = useState<number | null>(DEFAULT_TICKET_PRICE_CENTS);
  const [supplierPurchasePrice, setSupplierPurchasePrice] = useState("");
  const [backupNotice, setBackupNotice] = useState("");
  const [correctingBatchId, setCorrectingBatchId] = useState("");
  const [correctionPrice, setCorrectionPrice] = useState("");
  const [pendingImport, setPendingImport] = useState<AppData | null>(null);
  const [importing, setImporting] = useState(false);
  const [verification, setVerification] = useState<{ check: DataCheck; matches: boolean } | null>(null);
  const [transferNotice, setTransferNotice] = useState("");
  const [chartMeasure, setChartMeasure] = useState<"tickets" | "sales">("tickets");
  const [reportExportNotice, setReportExportNotice] = useState("");
  const skipImportedPersist = useRef(false);
  const importFileInput = useRef<HTMLInputElement>(null);
  const skipFirstPersist = useRef(true);

  useEffect(() => {
    try {
      const savedLanguage = localStorage.getItem(LANGUAGE_KEY);
      if (savedLanguage === "en" || savedLanguage === "si") setLanguage(savedLanguage);
    } catch (error) {
      console.error("Could not read the saved language preference.", error);
    }

    let active = true;
    window.lotteryDesk.loadState()
      .then((saved) => {
        if (!active || !saved) return;
        const parsed: unknown = JSON.parse(saved);
        const normalized = normalizeAppData(parsed);
        setData(normalized.data);
        if (normalized.migrated && parsed !== null) {
          setNotice("previousDataFound");
        }
      })
      .catch((error: unknown) => {
        console.error("Could not load the local database.", error);
        if (active) setNotice("loadError");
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
    if (skipImportedPersist.current) {
      skipImportedPersist.current = false;
      return;
    }
    window.lotteryDesk.saveState(JSON.stringify(data)).catch((error: unknown) => {
      console.error("Could not save the local data.", error);
      setNotice("saveError");
    });
  }, [data, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(LANGUAGE_KEY, language);
    } catch (error) {
      console.error("Could not save the language preference.", error);
    }
  }, [language, hydrated]);

  useEffect(() => {
    if (hydrated && !editingId) {
      setEntryLendingPrice(formatInputCents(data.settings.defaultLendingPriceCents ?? DEFAULT_LENDING_PRICE_CENTS));
    }
  }, [data.settings.defaultLendingPriceCents, editingId, hydrated]);

  useEffect(() => {
    if (!hydrated || page !== "agents") return;
    const face = data.settings.defaultTicketPriceCents;
    const price = getPurchasePriceForFace(data.settings, face);
    setSupplierFacePrice(face);
    setSupplierPurchasePrice(price === null ? "" : formatInputCents(price));
  }, [hydrated, page, activeAgent, data.settings.defaultTicketPriceCents, data.settings.defaultPurchasePriceCents]);

  function changeSupplierFacePrice(face: number | null) {
    setSupplierFacePrice(face);
    const price = getPurchasePriceForFace(data.settings, face);
    setSupplierPurchasePrice(price === null ? "" : formatInputCents(price));
  }

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    setVerification(null);
  }, [data]);

  const todayRows = useMemo(
    () =>
      data.sellerTransactions
        .filter((entry) => entry.date === dailyDate && entry.kind !== "opening")
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [data.sellerTransactions, dailyDate],
  );
  const dailyReport = useMemo(() => getDailyReport(data, reportDate), [data, reportDate]);
  const salesTrend = useMemo(() => getSalesTrend(data, reportDate), [data, reportDate]);
  const dailySalesTrend = useMemo(() => getSalesTrend(data, dailyDate), [data, dailyDate]);
  const [yearText, monthText] = monthlyValue.split("-").map(Number);
  const monthlyReport = useMemo(
    () => getMonthlyReport(data, yearText, monthText),
    [data, yearText, monthText],
  );
  const filteredSellers = data.sellers.filter((seller) =>
    `${seller.name} ${seller.phone}`.toLowerCase().includes(search.toLowerCase()),
  );
  const activeSeller = data.sellers.find((seller) => seller.id === activeSellerId);
  const sellerRows = activeSeller ? getSellerLedger(activeSeller.id, data.sellerTransactions) : [];
  const sellerBalance = activeSeller
    ? getSellerBalanceCents(activeSeller.id, data.sellerTransactions)
    : 0;
  const creditAmountValue = parseLkrToCents(creditAmount);
  const isDirectCashSale = entrySellerId === "__cash__";
  const entryQtyValue = Number(entryQuantity);
  const lendingPriceValue = parseLkrToCents(entryLendingPrice);
  const entryBillCents =
    Number.isSafeInteger(entryQtyValue) &&
    entryQtyValue > 0 &&
    lendingPriceValue !== null && lendingPriceValue > 0
      ? entryQtyValue * lendingPriceValue
      : null;
  const projectedSellerBalance =
    entrySellerId && !isDirectCashSale && entryBillCents !== null
      ? getSellerBalanceCents(entrySellerId, data.sellerTransactions) +
        entryBillCents -
        (entryCash.trim() ? parseLkrToCents(entryCash) ?? 0 : 0)
      : null;
  let estimatedProfitCents: number | null = null;
  let previewPurchaseCost: number | null = null;
  let previewBatches: { batch: SupplierTransaction; quantity: number; priceText: string; price: number | null }[] = [];
  function proposedBatchPrice(batch: SupplierTransaction) {
    const recorded = (batch.ticketPriceCents ?? 0) - batch.commissionPerTicketCents;
    const suggested = batchHasSales(batch.id) ? recorded : getPurchasePriceForFace(data.settings, batch.ticketPriceCents) ?? recorded;
    return purchaseOverrides[batch.id] ?? formatInputCents(suggested);
  }
  if (entryBillCents !== null && Number.isSafeInteger(entryBillCents)) {
    try {
      const allocation = allocatePooledTickets(entryQtyValue, data.supplierTransactions, data.sellerTransactions, dailyDate, editingId || undefined);
      previewBatches = allocation.allocations.map((item) => {
        const batch = data.supplierTransactions.find((entry) => entry.id === item.supplierTransactionId)!;
        const priceText = proposedBatchPrice(batch);
        return { batch, quantity: item.quantity, priceText, price: parseLkrToCents(priceText) };
      });
      if (previewBatches.every(({ batch, price }) => price !== null && price > 0 && price <= (batch.ticketPriceCents ?? 0))) {
        const cost = previewBatches.reduce((sum, item) => sum + item.quantity * (item.price ?? 0), 0);
        if (Number.isSafeInteger(cost)) {
          previewPurchaseCost = cost;
          estimatedProfitCents = entryBillCents - cost;
        }
      }
    } catch {
      // Stock may not yet be available for the selected date.
    }
  }
  const reportTables = useMemo(() => getReportTables(data, reportDate, monthlyValue), [data, reportDate, monthlyValue]);
  const correctingBatch = data.supplierTransactions.find((batch) => batch.id === correctingBatchId);
  const correctedUnitPrice = parseLkrToCents(correctionPrice);
  const supplierSummary = getSupplierAccountSummary(activeAgent, data.supplierTransactions);
  const paymentValue = parseLkrToCents(supplierPayment);

  function batchHasSales(id: string) {
    return data.sellerTransactions.some((sale) => sale.allocations.some((item) => item.supplierTransactionId === id));
  }

  function openBatchCorrection(id: string, suggested = false) {
    const batch = data.supplierTransactions.find((item) => item.id === id);
    if (!batch || batchHasSales(id)) return;
    const currentPrice = (batch.ticketPriceCents ?? 0) - batch.commissionPerTicketCents;
    const suggestedPrice = getPurchasePriceForFace(data.settings, batch.ticketPriceCents);
    setCorrectionPrice(formatInputCents(suggested ? suggestedPrice ?? currentPrice : currentPrice));
    setCorrectingBatchId(id);
  }

  function saveBatchCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const price = parseLkrToCents(correctionPrice);
    if (price === null) return setNotice("purchasePriceInvalid");
    try {
      const corrected = correctUnusedBatchPrice(data, correctingBatchId, price);
      setData(corrected);
      setCorrectingBatchId("");
      setNotice("purchasePriceSaved");
    } catch {
      setNotice("purchasePriceInvalid");
    }
  }

  function t(key: string, values?: Record<string, string | number>) {
    return text(language, key, values);
  }

  function setSavedNotice() {
    setNotice("entrySaved");
  }

  function saveSeller(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const phone = String(form.get("phone") ?? "").trim();
    const commissionInput = String(form.get("commission") ?? "").trim();
    const commission = commissionInput ? parseLkrToCents(commissionInput) : null;
    if (!name) return setNotice("nameRequired");
    if (commissionInput && (commission === null || commission < 0)) return setNotice("commissionInvalid");

    setData((current) => ({
      ...current,
      sellers: [
        ...current.sellers,
        {
          id: makeId(),
          name,
          phone,
          defaultCommissionCents: commission,
          createdAt: new Date().toISOString(),
        },
      ],
    }));
    setShowSellerForm(false);
    setSavedNotice();
  }

  function saveSellerEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const date = String(form.get("date") ?? "");
    const sellerId = String(form.get("sellerId") ?? "");
    const mode = String(form.get("mode") ?? "sale");
    const quantity = Number(form.get("quantity"));
    const price = amountInput(form, "price");
    const rawCash = String(form.get("cash") ?? "").trim();
    const cash = rawCash ? parseLkrToCents(rawCash) : 0;
    const note = String(form.get("note") ?? "").trim();
    const seller = data.sellers.find((item) => item.id === sellerId);
    const isCashSale = sellerId === "__cash__";
    if (!isValidDateKey(date)) return setNotice("dateInvalid");
    if (!seller && !isCashSale) return setNotice("sellerRequired");
    if (cash === null) return setNotice("amountInvalid");

    if (mode === "payment") {
      const payment = amountInput(form, "cash");
      if (payment === null || payment <= 0) return setNotice("paymentRequired");
      if (!seller) return setNotice("sellerRequired");
      const transaction: SellerTransaction = {
        id: makeId(),
        kind: "payment",
        sellerId,
        date,
        agentId: null,
        ticketPriceCents: null,
        quantity: 0,
        grossValueCents: 0,
        netBillCents: 0,
        sellerCommissionPerTicketCents: 0,
        commissionEarnedCents: 0,
        cashReceivedCents: payment,
        allocations: [],
        note,
        createdAt: new Date().toISOString(),
      };
      setData((current) => ({
        ...current,
        sellerTransactions: [...current.sellerTransactions, transaction],
      }));
      event.currentTarget.reset();
      setEntryCash("0.00");
      setEntryMode("sale");
      setSavedNotice();
      return;
    }

    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      return setNotice("quantityInvalid");
    }
    if (price === null || price <= 0) return setNotice("amountInvalid");
    if (isCashSale && cash !== price * quantity) return setNotice("directCashOnly");

    const existing = data.sellerTransactions.find((entry) => entry.id === editingId);
    let allocations: SellerTransaction["allocations"] = [];
    let commissionEarnedCents = 0;
    let purchaseCostCents = 0;
    let gross = 0;
    let priceChanges: Record<string, number> = {};
    try {
      const initial = allocatePooledTickets(
        quantity,
        data.supplierTransactions,
        data.sellerTransactions,
        date,
        existing?.id,
      );
      for (const allocation of initial.allocations) {
        const batch = data.supplierTransactions.find((item) => item.id === allocation.supplierTransactionId)!;
        const proposed = parseLkrToCents(proposedBatchPrice(batch));
        const recorded = (batch.ticketPriceCents ?? 0) - batch.commissionPerTicketCents;
        if (proposed === null || proposed <= 0 || proposed > (batch.ticketPriceCents ?? 0)) {
          return setNotice("purchasePriceInvalid");
        }
        if (proposed !== recorded) priceChanges[batch.id] = proposed;
      }
      if (Object.keys(priceChanges).length && !window.confirm(t("confirmBatchPriceChanges"))) return;
      const corrected = correctBatchPurchasePrices(data, priceChanges);
      const result = allocatePooledTickets(quantity, corrected.supplierTransactions, corrected.sellerTransactions, date, existing?.id);
      allocations = result.allocations;
      commissionEarnedCents = result.commissionEarnedCents;
      purchaseCostCents = result.purchaseCostCents;
      gross = result.faceValueCents;
    } catch (error) {
      if (error instanceof Error && error.message.includes("Not enough tickets")) {
        setNotice("stockShortage");
      } else {
        console.error("Ticket allocation failed.", error);
        setNotice("purchasePriceInvalid");
      }
      return;
    }

    const netBill = price * quantity;
    if (!Number.isSafeInteger(gross) || !Number.isSafeInteger(netBill)) {
      return setNotice("amountInvalid");
    }
    const transaction: SellerTransaction = {
      id: existing?.id ?? makeId(),
      kind: "sale",
      sellerId: isCashSale ? null : sellerId,
      date,
      agentId: null,
      ticketPriceCents: null,
      quantity,
      grossValueCents: gross,
      netBillCents: netBill,
      sellerCommissionPerTicketCents: 0,
      commissionEarnedCents,
      lendingPriceCents: price,
      purchaseCostCents,
      sellerDiscountCents: gross - netBill,
      cashReceivedCents: isCashSale ? netBill : cash,
      allocations,
      note,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    if (cash < 0 || !Number.isSafeInteger(cash)) return setNotice("amountInvalid");
    setData((current) => {
      const corrected = correctBatchPurchasePrices(current, priceChanges);
      return {
        ...corrected,
        sellerTransactions: existing
          ? corrected.sellerTransactions.map((entry) => entry.id === existing.id ? transaction : entry)
          : [...corrected.sellerTransactions, transaction],
      };
    });
    event.currentTarget.reset();
    setEntrySellerId("");
    setEntryMode("sale");
    setEntryQuantity("1");
    setEntryLendingPrice(formatInputCents(data.settings.defaultLendingPriceCents ?? DEFAULT_LENDING_PRICE_CENTS));
    setEntryCash("0.00");
    setPurchaseOverrides({});
    setEditingId("");
    setSavedNotice();
  }

  function openSellerCredit() {
    setCreditDateTime(localDateTimeInput());
    setCreditAmount("");
    setShowCreditForm(true);
  }

  function saveSellerCredit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeSeller) return;
    const amount = parseLkrToCents(creditAmount);
    const form = new FormData(event.currentTarget);
    if (amount === null || amount <= 0) return setNotice("amountInvalid");
    try {
      const entry = createSellerCredit(makeId(), activeSeller.id, creditDateTime, amount,
        String(form.get("note") ?? "").trim(), new Date().toISOString());
      setData((current) => ({ ...current, sellerTransactions: [...current.sellerTransactions, entry] }));
      setShowCreditForm(false);
      setSavedNotice();
    } catch {
      setNotice("dateInvalid");
    }
  }

  function saveSellerOpening(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeSeller) return;
    const form = new FormData(event.currentTarget);
    const date = String(form.get("date") ?? "");
    const amount = amountInput(form, "amount");
    const balanceType = String(form.get("balanceType"));
    if (!isValidDateKey(date)) return setNotice("dateInvalid");
    if (amount === null || amount <= 0) return setNotice("amountInvalid");
    const opening: SellerTransaction = {
      id: makeId(),
      kind: "opening",
      sellerId: activeSeller.id,
      date,
      agentId: null,
      ticketPriceCents: null,
      quantity: 0,
      grossValueCents: 0,
      netBillCents: balanceType === "due" ? amount : 0,
      sellerCommissionPerTicketCents: 0,
      commissionEarnedCents: 0,
      cashReceivedCents: balanceType === "advance" ? amount : 0,
      allocations: [],
      note: String(form.get("note") ?? "").trim(),
      createdAt: new Date().toISOString(),
    };
    setData((current) => ({
      ...current,
      sellerTransactions: [...current.sellerTransactions, opening],
    }));
    setShowOpeningForm(false);
    setSavedNotice();
  }

  function saveAgentTickets(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const date = String(form.get("date") ?? "");
    const price = amountInput(form, "price");
    const quantity = Number(form.get("quantity"));
    const purchasePrice = amountInput(form, "purchasePrice");
    if (!isValidDateKey(date)) return setNotice("dateInvalid");
    if (!Number.isSafeInteger(quantity) || quantity <= 0) return setNotice("quantityInvalid");
    if (price === null || price <= 0 || purchasePrice === null || purchasePrice <= 0 || purchasePrice > price) {
      return setNotice("purchasePriceInvalid");
    }
    const commission = price - purchasePrice;
    const gross = price * quantity;
    const netPayable = (price - commission) * quantity;
    if (!Number.isSafeInteger(gross) || !Number.isSafeInteger(netPayable)) return setNotice("amountInvalid");
    const entry: SupplierTransaction = {
      id: makeId(),
      kind: "tickets",
      agentId: activeAgent,
      date,
      ticketPriceCents: price,
      quantity,
      commissionPerTicketCents: commission,
      grossValueCents: gross,
      netPayableCents: netPayable,
      amountPaidCents: 0,
      note: String(form.get("note") ?? "").trim(),
      createdAt: new Date().toISOString(),
    };
    setData((current) => ({
      ...current,
      settings: form.has("rememberPurchasePrice") ? rememberPurchasePrice(current.settings, price, purchasePrice) : current.settings,
      supplierTransactions: [...current.supplierTransactions, entry],
    }));
    event.currentTarget.reset();
    setSavedNotice();
  }

  function saveAgentPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const date = String(form.get("date") ?? "");
    const amount = amountInput(form, "amount");
    if (!isValidDateKey(date)) return setNotice("dateInvalid");
    if (amount === null || amount <= 0) return setNotice("amountInvalid");
    const entry: SupplierTransaction = {
      id: makeId(),
      kind: "payment",
      agentId: activeAgent,
      date,
      ticketPriceCents: null,
      quantity: 0,
      commissionPerTicketCents: 0,
      grossValueCents: 0,
      netPayableCents: 0,
      amountPaidCents: amount,
      note: String(form.get("note") ?? "").trim(),
      createdAt: new Date().toISOString(),
    };
    setData((current) => ({
      ...current,
      supplierTransactions: [...current.supplierTransactions, entry],
    }));
    event.currentTarget.reset();
    setSupplierPayment("");
    setSavedNotice();
  }

  function saveAgentOpening(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const date = String(form.get("date") ?? "");
    const amount = amountInput(form, "amount");
    if (!isValidDateKey(date)) return setNotice("dateInvalid");
    if (amount === null || amount <= 0) return setNotice("amountInvalid");
    const entry: SupplierTransaction = {
      id: makeId(),
      kind: "opening",
      agentId: activeAgent,
      date,
      ticketPriceCents: null,
      quantity: 0,
      commissionPerTicketCents: 0,
      grossValueCents: 0,
      netPayableCents: amount,
      amountPaidCents: 0,
      note: String(form.get("note") ?? "").trim(),
      createdAt: new Date().toISOString(),
    };
    setData((current) => ({
      ...current,
      supplierTransactions: [...current.supplierTransactions, entry],
    }));
    setShowOpeningForm(false);
    setSavedNotice();
  }

  function deleteSellerEntry(id: string) {
    if (!window.confirm(t("confirmDelete"))) return;
    setData((current) => ({
      ...current,
      sellerTransactions: current.sellerTransactions.filter((entry) => entry.id !== id),
    }));
    setNotice("entryDeleted");
  }

  function editSale(entry: SellerTransaction) {
    if (entry.kind !== "sale") return;
    setPurchaseOverrides({});
    setEditingId(entry.id);
    setPage("daily");
    setDailyDate(entry.date);
    setEntrySellerId(entry.sellerId ?? "__cash__");
    setEntryMode("sale");
    setEntryQuantity(String(entry.quantity));
    setEntryLendingPrice(formatInputCents(entry.lendingPriceCents ?? Math.round(entry.netBillCents / entry.quantity)));
    setEntryCash(formatInputCents(entry.cashReceivedCents));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function exportExcelReport() {
    try {
      if (typeof window.lotteryDesk.exportReportWorkbook !== "function") throw new Error("Restart the desktop app to enable Excel export.");
      const file = await window.lotteryDesk.exportReportWorkbook(JSON.stringify(data), reportDate, monthlyValue);
      setReportExportNotice(file ? "reportExported" : "");
    } catch (error) {
      setReportExportNotice(`${t("reportExportFailed")} ${error instanceof Error ? error.message : ""}`);
    }
  }

  function downloadArchive() {
    if (data.legacyArchive === null) return;
    const blob = new Blob([JSON.stringify(data.legacyArchive, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "lottery-agent-previous-records.json";
    anchor.click();
    URL.revokeObjectURL(url);
    setNotice("archiveDownloaded");
  }

  async function createBackup() {
    try {
      const backupPath = await window.lotteryDesk.createBackup();
      setBackupNotice(backupPath ? `${t("backupDatabase")}: ${backupPath}` : "");
    } catch (error) {
      console.error("Could not create database backup.", error);
      setBackupNotice(`${t("backupError")} ${error instanceof Error ? error.message : ""}`);
    }
  }

  async function verifySavedRecords() {
    try {
      const saved = await window.lotteryDesk.loadState();
      if (!saved) {
        setVerification({ check: checkData(createEmptyAppData()), matches: false });
        setTransferNotice("noSavedRecords");
        return;
      }
      const normalized = normalizeAppData(JSON.parse(saved));
      if (normalized.migrated) throw new Error("Saved data needs migration.");
      const current = normalizeAppData(data).data;
      setVerification({ check: checkData(normalized.data), matches: JSON.stringify(normalized.data) === JSON.stringify(current) });
      setTransferNotice("");
    } catch {
      setVerification(null);
      setTransferNotice("verificationFailed");
    }
  }

  async function exportPortableData() {
    const contents = exportDataFile(data);
    try {
      if (typeof window.lotteryDesk.exportData !== "function") throw new Error("Desktop export is unavailable.");
      const file = await window.lotteryDesk.exportData(contents);
      setTransferNotice(file ? "dataExported" : "");
    } catch (error) {
      console.warn("Desktop export unavailable; starting a file download.", error);
      try {
        const url = URL.createObjectURL(new Blob([contents], { type: "application/json;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = `lottery-agent-data-${TODAY()}.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
        setTransferNotice("exportStarted");
      } catch (downloadError) {
        setTransferNotice(`${t("exportFailed")} ${downloadError instanceof Error ? downloadError.message : ""}`);
      }
    }
  }

  async function readPortableFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    try {
      if (file.size > 10_000_000) throw new Error("Data file is too large.");
      setPendingImport(importDataFile(await file.text()));
      setTransferNotice("");
    } catch (error) {
      setTransferNotice(`${t("importInvalid")} ${error instanceof Error ? error.message : ""}`);
    }
  }

  async function confirmPortableImport() {
    if (!pendingImport || importing) return;
    setImporting(true);
    try {
      await window.lotteryDesk.saveState(JSON.stringify(data));
      try {
        if (typeof window.lotteryDesk.importData !== "function") throw new Error("Desktop import is unavailable.");
        await window.lotteryDesk.importData(JSON.stringify(pendingImport));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (!/unavailable|no handler registered/i.test(message)) throw error;
        const backup = await window.lotteryDesk.createBackup();
        if (!backup) {
          setTransferNotice("importBackupCanceled");
          return;
        }
        await window.lotteryDesk.saveState(JSON.stringify(pendingImport));
      }
      skipImportedPersist.current = true;
      setData(pendingImport);
      setPendingImport(null);
      setVerification(null);
      setActiveSellerId("");
      setEditingId("");
      setTransferNotice("dataImported");
    } catch (error) {
      setTransferNotice(`${t("importFailed")} ${error instanceof Error ? error.message : ""}`);
    } finally {
      setImporting(false);
    }
  }

  const nav: Array<{ id: Page; key: string; icon: typeof Ticket }> = [
    { id: "daily", key: "dailyEntry", icon: Ticket },
    { id: "sellers", key: "sellers", icon: Users },
    { id: "agents", key: "upperAgents", icon: Banknote },
    { id: "reports", key: "reports", icon: FileText },
    { id: "settings", key: "settingsTitle", icon: Settings },
  ];

  function pageTitle() {
    const item = nav.find((entry) => entry.id === page);
    return item ? t(item.key) : t("dailyEntry");
  }

  const dailyTotals = getDailyReport(data, dailyDate);

  return (
    <div className="app-shell" lang={language}>
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark"><Ticket size={21} /></span><strong>{t("appName")}</strong></div>
        <nav className="main-nav" aria-label={t("appName")}>
          {nav.map(({ id, key, icon: Icon }) => (
            <button key={id} className={`nav-item ${page === id ? "nav-active" : ""}`} onClick={() => setPage(id)}>
              <Icon size={20} /><span>{t(key)}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">{t("changesSavedLocally")}</div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <div className="top-title"><h1>{pageTitle()}</h1><span>{t("today")}: {TODAY()}</span></div>
          <label className="language-control"><Languages size={18} /><select aria-label={t("language")} value={language} onChange={(event) => setLanguage(event.target.value as Language)}><option value="en">English</option><option value="si">සිංහල</option></select></label>
        </header>

        <div className="page-content">
          {data.legacyArchive !== null && (
            <div className="notice archive-notice">
              <span>{t("previousDataFound")}</span>
              <button className="button button-secondary" onClick={downloadArchive}><Download size={17} />{t("downloadArchive")}</button>
            </div>
          )}
          {page === "daily" && (
            <>
              <section className="metrics">
                <Metric title={t("ticketsRemaining")} value={getPooledAvailableTicketCount(data.supplierTransactions, data.sellerTransactions, dailyDate)} detail={`${t("ticketsSoldToday")}: ${dailyTotals.ticketsSold}`} />
                <Metric title={t("cashCollectedToday")} value={moneyText(dailyTotals.cashCollectedCents)} />
                <Metric title={t("creditGivenToday")} value={moneyText(dailyTotals.creditGivenCents)} />
                <Metric title={t("todayProfit")} value={moneyText(dailyTotals.netProfitCents)} />
              </section>
              <section className="panel">
                <PanelHeading title={editingId ? t("editEntry") : t("newEntry")} subtitle={t("cashSaleHelp")} />
                <form key={editingId || "new-entry"} className="form-grid sale-form" onSubmit={saveSellerEntry}>
                  <Field label={t("date")}><input type="date" name="date" required defaultValue={data.sellerTransactions.find((entry) => entry.id === editingId)?.date ?? dailyDate} onChange={(event) => { if (isValidDateKey(event.target.value)) setDailyDate(event.target.value); }} /></Field>
                  <Field label={t("seller")}><select name="sellerId" value={entrySellerId} onChange={(event) => setEntrySellerId(event.target.value)}><option value="">{t("chooseSeller")}</option>{data.sellers.map((seller) => <option key={seller.id} value={seller.id}>{seller.name}</option>)}<option value="__cash__">{t("cashSale")}</option></select></Field>
                  <Field label={t("transactionType")}><select name="mode" value={entryMode} onChange={(event) => setEntryMode(event.target.value)}><option value="sale">{t("ticketsAndPayment")}</option>{!editingId && <option value="payment">{t("paymentOnly")}</option>}</select></Field>
                  {entryMode === "sale" && <>
                    <AmountField label={t("lendingPrice")} name="price" value={entryLendingPrice} onChange={setEntryLendingPrice} />
                    <Field label={t("quantity")}><input type="number" name="quantity" min="1" step="1" required value={entryQuantity} onChange={(event) => setEntryQuantity(event.target.value)} /></Field>
                  </>}
                  <AmountField label={t("cashPaid")} name="cash" required={entryMode === "payment"} value={entryMode === "sale" && isDirectCashSale && entryBillCents !== null ? formatInputCents(entryBillCents) : entryCash} onChange={setEntryCash} readOnly={entryMode === "sale" && isDirectCashSale} />
                  <Field label={t("noteOptional")}><input name="note" defaultValue={data.sellerTransactions.find((entry) => entry.id === editingId)?.note ?? ""} /></Field>
                  {entryMode === "sale" && previewBatches.length > 0 && <div className="purchase-cost-editor">
                    <p>{t("inlineCostHelp")}</p>
                    {previewBatches.map(({ batch, quantity, priceText }) => <AmountField
                      key={batch.id}
                      label={`${t("purchaseCostPerTicket")} · ${batch.agentId} · ${moneyText(batch.ticketPriceCents ?? 0)} · ${quantity} ${t("tickets")}`}
                      name={`purchase-${batch.id}`}
                      value={priceText}
                      onChange={(value) => setPurchaseOverrides((current) => ({ ...current, [batch.id]: value }))}
                      hint={`${t("recordedBatchCost")}: ${moneyText((batch.ticketPriceCents ?? 0) - batch.commissionPerTicketCents)}`}
                    />)}
                  </div>}
                  {entryMode === "sale" && <div className="calc-preview"><span>{t("netBill")}: <strong>{entryBillCents === null ? "—" : moneyText(entryBillCents)}</strong></span><span>{t("allocatedCost")}: <strong>{previewPurchaseCost === null ? "—" : moneyText(previewPurchaseCost)}</strong></span><span>{t("estimatedProfit")}: <strong>{estimatedProfitCents === null ? "—" : moneyText(estimatedProfitCents)}</strong></span>{projectedSellerBalance !== null && <span>{t("runningBalance")}: <Status cents={projectedSellerBalance} language={language} /></span>}</div>}
                  <div className="form-actions"><button className="button button-primary" type="submit">{editingId ? t("saveEntry") : t("addEntry")}</button>{editingId && <button className="button button-secondary" type="button" onClick={() => { setEditingId(""); setPurchaseOverrides({}); setEntrySellerId(""); setEntryMode("sale"); setEntryQuantity("1"); setEntryCash("0.00"); }}>{t("cancel")}</button>}</div>
                </form>
              </section>
              <section className="panel">
                <PanelHeading title={t("todaysTransactions")} />
                <TransactionsTable
                  entries={todayRows}
                  sellers={data.sellers}
                  language={language}
                  onEdit={editSale}
                  onDelete={deleteSellerEntry}
                  onSeller={(id) => { setActiveSellerId(id); setPage("sellers"); }}
                />
              </section>
              <section className="panel">
                <PanelHeading title={t("salesChart")} subtitle={t("dailySalesChartHelp")} />
                <div className="chart-controls">
                  <button className={`button ${chartMeasure === "tickets" ? "button-primary" : "button-secondary"}`} onClick={() => setChartMeasure("tickets")}>{t("ticketsLabel")}</button>
                  <button className={`button ${chartMeasure === "sales" ? "button-primary" : "button-secondary"}`} onClick={() => setChartMeasure("sales")}>{t("salesValue")}</button>
                </div>
                <SalesChart days={dailySalesTrend} measure={chartMeasure} />
              </section>
            </>
          )}

          {page === "sellers" && (
            <section className="panel">
              {!activeSeller ? (
                <>
                  <div className="panel-toolbar">
                    <input className="search-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("searchSeller")} />
                    <button className="button button-primary" onClick={() => setShowSellerForm(true)}><Plus size={18} />{t("newSeller")}</button>
                  </div>
                  {filteredSellers.length === 0 ? <Empty text={t("noSellers")} /> : (
                    <div className="seller-list">
                      {filteredSellers.map((seller) => {
                        const balance = getSellerBalanceCents(seller.id, data.sellerTransactions);
                        return <button className="seller-row" key={seller.id} onClick={() => setActiveSellerId(seller.id)}>
                          <span><strong>{seller.name}</strong><small>{seller.phone || "—"}</small></span><Status cents={balance} language={language} /><span className="button button-secondary">{t("sellerLedger")}</span>
                        </button>;
                      })}
                    </div>
                  )}
                  {showSellerForm && <Modal title={t("newSeller")} onClose={() => setShowSellerForm(false)}>
                    <form className="stack-form" onSubmit={saveSeller}>
                      <Field label={t("sellerName")}><input name="name" required autoFocus /></Field>
                      <Field label={t("phoneOptional")}><input name="phone" type="tel" /></Field>
                      <ModalActions onCancel={() => setShowSellerForm(false)} cancel={t("cancel")} save={t("saveSeller")} />
                    </form>
                  </Modal>}
                </>
              ) : (
                <>
                  <div className="detail-heading">
                    <button className="button button-secondary" onClick={() => setActiveSellerId("")}>{t("sellerList")}</button>
                    <div><h2>{activeSeller.name}</h2><p>{activeSeller.phone || "—"}</p></div>
                    <Status cents={sellerBalance} language={language} />
                    <button className="button button-secondary" onClick={() => {
                      setPage("daily");
                      setEntrySellerId(activeSeller.id);
                      setEntryLendingPrice(formatInputCents(data.settings.defaultLendingPriceCents ?? DEFAULT_LENDING_PRICE_CENTS));
                    }}>{t("addEntry")}</button>
                    <button className="button button-secondary" onClick={() => setShowOpeningForm(true)}>{t("addOpeningBalance")}</button>
                    <button className="button button-primary" onClick={openSellerCredit}>{t("addDue")}</button>
                  </div>
                  <h3>{t("transactionHistory")}</h3>
                  {sellerRows.length === 0 ? <Empty text={t("noSellerEntries")} /> : (
                    <div className="table-wrap"><table className="data-table"><thead><tr><th>{t("date")}</th><th>{t("type")}</th><th>{t("agent")}</th><th>{t("quantity")}</th><th className="money">{t("netBill")}</th><th className="money">{t("cashPaid")}</th><th className="money">{t("runningBalance")}</th><th /></tr></thead><tbody>
                      {sellerRows.map(({ transaction, runningBalanceCents }) => <tr key={transaction.id}>
                        <td>{transactionDateLabel(transaction)}</td><td>{entryTypeLabel(transaction, t)}</td><td>{transaction.agentId ?? (transaction.kind === "sale" ? t("sharedStock") : "—")}</td><td>{transaction.quantity || "—"}</td>
                        <td className="money">{moneyText(transaction.netBillCents)}</td><td className="money">{moneyText(transaction.cashReceivedCents)}</td><td className="money"><Status cents={runningBalanceCents} language={language} /></td>
                        <td><button className="icon-button" aria-label={t("deleteEntry")} onClick={() => deleteSellerEntry(transaction.id)}><Trash2 size={17} /></button></td>
                      </tr>)}
                    </tbody></table></div>
                  )}
                  {showOpeningForm && <Modal title={t("addOpeningBalance")} onClose={() => setShowOpeningForm(false)}>
                    <p className="help-text">{t("openingBalanceHelp")}</p>
                    <form className="stack-form" onSubmit={saveSellerOpening}>
                      <Field label={t("date")}><input type="date" name="date" required defaultValue={TODAY()} /></Field>
                      <Field label={t("transactionType")}><select name="balanceType"><option value="due">{t("openingDue")}</option><option value="advance">{t("openingAdvance")}</option></select></Field>
                      <AmountField label={t("startingAmount")} name="amount" />
                      <Field label={t("noteOptional")}><input name="note" /></Field>
                      <ModalActions onCancel={() => setShowOpeningForm(false)} cancel={t("cancel")} save={t("saveEntry")} />
                    </form>
                  </Modal>}
                  {showCreditForm && <Modal title={t("addDue")} onClose={() => setShowCreditForm(false)}>
                    <p className="help-text">{activeSeller.name} · {t("addDueHelp")}</p>
                    <form className="stack-form" onSubmit={saveSellerCredit}>
                      <Field label={t("dueDateTime")}><input type="datetime-local" step="1" required value={creditDateTime} onChange={(event) => setCreditDateTime(event.target.value)} /></Field>
                      <AmountField label={t("dueAmount")} name="dueAmount" value={creditAmount} onChange={setCreditAmount} />
                      <Field label={t("noteOptional")}><input name="note" /></Field>
                      <div className="calc-preview"><span>{t("currentDue")}: <Status cents={sellerBalance} language={language} /></span>
                        <span>{t("balanceAfterDue")}: <Status cents={sellerBalance + (creditAmountValue ?? 0)} language={language} /></span></div>
                      <ModalActions onCancel={() => setShowCreditForm(false)} cancel={t("cancel")} save={t("saveEntry")} />
                    </form>
                  </Modal>}
                </>
              )}
            </section>
          )}

          {page === "agents" && (
            <>
              <div className="agent-tabs">{AGENTS.map((agent) => <button key={agent} className={`agent-tab ${activeAgent === agent ? "selected" : ""}`} onClick={() => { setActiveAgent(agent); setSupplierPayment(""); }}>{agent}</button>)}</div>
              <section className="metrics two">
                <Metric title={t("agentBalance")} value={moneyText(getSupplierBalanceCents(activeAgent, data.supplierTransactions))} detail={activeAgent} />
                <Metric title={t("availableTickets")} value={getAvailableTicketCount(activeAgent, data.supplierTransactions, data.sellerTransactions)} detail={activeAgent} />
              </section>
              <div className="two-panels">
                <section className="panel">
                  <PanelHeading title={t("recordTickets")} />
                  <form className="form-grid" onSubmit={saveAgentTickets}>
                    <Field label={t("date")}><input type="date" name="date" required defaultValue={agentDate} onChange={(event) => setAgentDate(event.target.value)} /></Field>
                    <PriceField key={`${activeAgent}-${data.settings.defaultTicketPriceCents}`} label={t("ticketPrice")} settingsPrice={data.settings.defaultTicketPriceCents} otherLabel={t("customPrice")} onPriceChange={changeSupplierFacePrice} />
                    <Field label={t("quantity")}><input type="number" name="quantity" min="1" step="1" defaultValue="1" required /></Field>
                    <AmountField label={t("purchasePrice")} name="purchasePrice" value={supplierPurchasePrice} onChange={setSupplierPurchasePrice} hint={supplierFacePrice === null ? t("enterFacePriceFirst") : t("purchasePriceHelp")} />
                    <label className="remember-price"><input type="checkbox" name="rememberPurchasePrice" defaultChecked /> {t("rememberPurchasePrice")}</label>
                    <Field label={t("noteOptional")}><input name="note" /></Field>
                    <button className="button button-primary" type="submit">{t("recordTickets")}</button>
                  </form>
                  <div className="divider" />
                  <PanelHeading title={t("recordPayment")} />
                  <form className="form-grid" onSubmit={saveAgentPayment}>
                    <Field label={t("date")}><input type="date" name="date" required defaultValue={agentDate} /></Field>
                    <AmountField label={`${t("amountPaidTo")} ${activeAgent}`} name="amount" value={supplierPayment} onChange={setSupplierPayment} />
                    <Field label={t("noteOptional")}><input name="note" /></Field>
                    <button className="button button-primary" type="submit">{t("recordPayment")}</button>
                  </form>
                  {paymentValue !== null && paymentValue > 0 && <div className="calc-preview payment-preview" aria-live="polite">
                    <span>{t("balanceAfterPayment")}: <strong>{moneyText(supplierSummary.balance - paymentValue)}</strong></span>
                  </div>}
                  <button className="text-button" onClick={() => setShowOpeningForm(true)}>{t("recordOpeningPayable")}</button>
                </section>
                <section className="panel">
                  <PanelHeading title={t("supplierAccount")} subtitle={activeAgent} />
                  <ReportGrid items={[
                    [t("ticketPurchases"), moneyText(supplierSummary.purchases)],
                    [t("openingPayable"), moneyText(supplierSummary.opening)],
                    [t("paymentsMade"), moneyText(supplierSummary.paid)],
                    [t("agentBalance"), moneyText(supplierSummary.balance)],
                  ]} />
                  <div className="divider" />
                  {data.supplierTransactions.filter((entry) => entry.agentId === activeAgent && entry.kind === "tickets" && !batchHasSales(entry.id)).map((entry) =>
                    <div className="batch-price-row" key={entry.id}>
                      <span>{entry.date} · {entry.quantity} {t("ticketsLabel")} · {moneyText((entry.ticketPriceCents ?? 0) - entry.commissionPerTicketCents)} / {t("perTicket")}</span>
                      <button className="button button-secondary" onClick={() => openBatchCorrection(entry.id)}>{t("correctPurchasePrice")}</button>
                    </div>)}
                  <div className="divider" />
                  <PanelHeading title={t("supplierHistory")} />
                  <SupplierTable agent={activeAgent} entries={data.supplierTransactions} language={language} />
                </section>
              </div>
              {showOpeningForm && <Modal title={t("recordOpeningPayable")} onClose={() => setShowOpeningForm(false)}>
                <p className="help-text">{t("openingBalanceHelp")}</p>
                <form className="stack-form" onSubmit={saveAgentOpening}>
                  <Field label={t("date")}><input type="date" name="date" required defaultValue={TODAY()} /></Field>
                  <AmountField label={t("startingAmount")} name="amount" />
                  <Field label={t("noteOptional")}><input name="note" /></Field>
                  <ModalActions onCancel={() => setShowOpeningForm(false)} cancel={t("cancel")} save={t("saveEntry")} />
                </form>
              </Modal>}
            </>
          )}

          {page === "reports" && (
            <>
            <div className="report-layout screen-report">
              <section className="panel">
                <PanelHeading title={t("reportExportTitle")} subtitle={t("reportExportHelp")} />
                <div className="report-toolbar">
                  <Field label={t("selectDate")}><input type="date" value={reportDate} onChange={(event) => { if (isValidDateKey(event.target.value)) setReportDate(event.target.value); }} /></Field>
                  <Field label={t("selectMonth")}><input type="month" value={monthlyValue} min="2000-01" max="9999-12" onChange={(event) => {
                    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(event.target.value) && Number(event.target.value.slice(0, 4)) >= 2000) setMonthlyValue(event.target.value);
                  }} /></Field>
                  <button className="button button-primary" onClick={exportExcelReport}><Download size={17} />{t("exportExcel")}</button>
                  <button className="button button-secondary" onClick={() => window.print()}><Printer size={17} />{t("printPdf")}</button>
                </div>
                {reportExportNotice && <p className="help-text" role="status">{t(reportExportNotice)}</p>}
              </section>
              <section className="panel">
                <PanelHeading title={t("salesChart")} subtitle={t("salesChartHelp")} />
                <div className="chart-controls">
                  <button className={`button ${chartMeasure === "tickets" ? "button-primary" : "button-secondary"}`} onClick={() => setChartMeasure("tickets")}>{t("ticketsLabel")}</button>
                  <button className={`button ${chartMeasure === "sales" ? "button-primary" : "button-secondary"}`} onClick={() => setChartMeasure("sales")}>{t("salesValue")}</button>
                </div>
                <SalesChart days={salesTrend} measure={chartMeasure} />
              </section>
              <section className="panel">
                <PanelHeading title={t("dailyReport")} />
                <ReportGrid items={[
                  [t("nlbTicketsSold"), dailyReport.ticketsSoldByAgent.NLB],
                  [t("dlbTicketsSold"), dailyReport.ticketsSoldByAgent.DLB],
                  [t("grossSales"), moneyText(dailyReport.grossSalesCents)],
                  [t("cashCollectedToday"), moneyText(dailyReport.cashCollectedCents)],
                  [t("creditGivenToday"), moneyText(dailyReport.creditGivenCents)],
                  [t("commissionEarned"), moneyText(dailyReport.commissionEarnedCents)],
                  [t("sellerCommission"), moneyText(dailyReport.sellerCommissionCents)],
                  [t("todayProfit"), moneyText(dailyReport.netProfitCents)],
                  [t("paidToNlb"), moneyText(dailyReport.paidToAgentsByAgentCents.NLB)],
                  [t("paidToDlb"), moneyText(dailyReport.paidToAgentsByAgentCents.DLB)],
                ]} />
              </section>
              <section className="panel">
                <PanelHeading title={t("monthlyReport")} />
                <ReportGrid items={[
                  [t("nlbTicketsBought"), monthlyReport.ticketsPurchasedByAgent.NLB],
                  [t("dlbTicketsBought"), monthlyReport.ticketsPurchasedByAgent.DLB],
                  [t("nlbTicketsSold"), monthlyReport.ticketsSoldByAgent.NLB],
                  [t("dlbTicketsSold"), monthlyReport.ticketsSoldByAgent.DLB],
                  [t("grossSales"), moneyText(monthlyReport.grossSalesCents)],
                  [t("cashCollectedToday"), moneyText(monthlyReport.cashCollectedCents)],
                  [t("commissionEarned"), moneyText(monthlyReport.commissionEarnedCents)],
                  [t("sellerCommission"), moneyText(monthlyReport.sellerCommissionCents)],
                  [t("monthlyProfit"), moneyText(monthlyReport.netProfitCents)],
                  [t("paidToNlb"), moneyText(monthlyReport.paidToAgentsByAgentCents.NLB)],
                  [t("paidToDlb"), moneyText(monthlyReport.paidToAgentsByAgentCents.DLB)],
                  [t("outstandingReceivables"), moneyText(monthlyReport.outstandingReceivablesCents)],
                  [t("nlbPayable"), moneyText(monthlyReport.outstandingPayablesByAgentCents.NLB)],
                  [t("dlbPayable"), moneyText(monthlyReport.outstandingPayablesByAgentCents.DLB)],
                ]} />
                <p className="help-text">{t("reportsNote")}</p>
              </section>
            </div>
            <PrintReport tables={reportTables} />
            </>
          )}

          {page === "settings" && (
            <>
            <section className="panel settings-panel">
              <PanelHeading title={t("priceDefaults")} />
              <form className="form-grid settings-form" onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                const defaultPrice = amountInput(form, "defaultPrice");
                const lendingPrice = amountInput(form, "lendingPrice");
                const purchasePrice = amountInput(form, "purchasePrice");
                if (!defaultPrice || !lendingPrice || !purchasePrice || purchasePrice > defaultPrice) {
                  setNotice("amountInvalid");
                  return;
                }
                setData((current) => ({
                  ...current,
                  settings: rememberPurchasePrice({
                    ...current.settings,
                    defaultTicketPriceCents: defaultPrice,
                    defaultLendingPriceCents: lendingPrice,
                    defaultPurchasePriceCents: purchasePrice,
                  }, defaultPrice, purchasePrice),
                }));
                setNotice("settingsSaved");
              }}>
                <AmountField label={t("defaultTicketPrice")} name="defaultPrice" defaultValue={formatInputCents(data.settings.defaultTicketPriceCents)} />
                <AmountField label={t("defaultFacePurchasePrice")} name="purchasePrice" defaultValue={formatInputCents(data.settings.defaultPurchasePriceCents ?? DEFAULT_PURCHASE_PRICE_CENTS)} />
                <AmountField label={t("lendingPrice")} name="lendingPrice" defaultValue={formatInputCents(data.settings.defaultLendingPriceCents ?? DEFAULT_LENDING_PRICE_CENTS)} />
                <button className="button button-primary" type="submit">{t("saveSettings")}</button>
              </form>
              <p className="help-text">{t("commissionHelp")}</p>
            </section>
            <section className="panel settings-panel">
              <PanelHeading title={t("dataManagement")} subtitle={t("dataManagementHelp")} />
              <div className="backup-row">
                <button className="button button-secondary" disabled={!hydrated} onClick={verifySavedRecords}>{t("verifyRecords")}</button>
                <button className="button button-secondary" disabled={!hydrated} onClick={exportPortableData}><Download size={18} />{t("exportData")}</button>
                <button className="button button-secondary" disabled={!hydrated} onClick={() => importFileInput.current?.click()}>{t("importData")}</button>
                <input ref={importFileInput} type="file" accept=".json,application/json" hidden onChange={readPortableFile} />
                <button className="button button-secondary" onClick={createBackup}>{t("backupDatabase")}</button>
              </div>
              {backupNotice && <p className="help-text">{backupNotice}</p>}
              {transferNotice && <p role="status" className="help-text">{t(transferNotice)}</p>}
              {verification && <div className="verification-result" role="status">
                <strong>{t(verification.matches ? "savedMatches" : "savedDiffers")}</strong>
                <DataSummary check={verification.check} label={t} />
              </div>}
            </section>
            </>
          )}
        </div>
      </main>
      {pendingImport && <Modal title={t("confirmImport")} onClose={() => { if (!importing) setPendingImport(null); }}>
        <p className="help-text">{t("importExplanation")}</p>
        <DataSummary check={checkData(pendingImport)} label={t} />
        {transferNotice && <p role="status">{t(transferNotice)}</p>}
        <div className="form-actions">
          <button className="button button-secondary" disabled={importing} onClick={() => setPendingImport(null)}>{t("cancel")}</button>
          <button className="button button-primary" disabled={importing} onClick={confirmPortableImport}>{t("confirmImport")}</button>
        </div>
      </Modal>}
      {correctingBatch && <Modal title={t("correctPurchasePrice")} onClose={() => setCorrectingBatchId("")}>
        <p className="help-text">{correctingBatch.agentId} · {correctingBatch.date} · {correctingBatch.quantity} {t("ticketsLabel")}</p>
        <p className="help-text">{t("correctionExplanation")}</p>
        <form className="stack-form" onSubmit={saveBatchCorrection}>
          <AmountField label={t("purchasePrice")} name="purchasePrice" value={correctionPrice} onChange={setCorrectionPrice} />
          {correctedUnitPrice !== null && correctingBatch.ticketPriceCents !== null && correctedUnitPrice > 0 && correctedUnitPrice <= correctingBatch.ticketPriceCents &&
            <div className="calc-preview"><span>{t("balanceAfterCorrection")}: <strong>{moneyText(
              getSupplierBalanceCents(correctingBatch.agentId, data.supplierTransactions) +
              (correctedUnitPrice * correctingBatch.quantity - correctingBatch.netPayableCents)
            )}</strong></span></div>}
          <ModalActions onCancel={() => setCorrectingBatchId("")} cancel={t("cancel")} save={t("savePurchasePrice")} />
        </form>
      </Modal>}
      {notice && <div className="toast" role="status">{t(notice)}<button aria-label={t("close")} onClick={() => setNotice("")}><X size={16} /></button></div>}
    </div>
  );
}

function formatInputCents(cents: number) {
  return (cents / 100).toFixed(2);
}

function PrintReport({ tables }: { tables: ReturnType<typeof getReportTables> }) {
  const month = tables.monthLabel;
  const date = new Intl.DateTimeFormat("en-US", { month: "2-digit", day: "2-digit", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${tables.date}T00:00:00Z`));
  function tableRows(rows: ReportRow[]) {
    return rows.map((row) => <tr key={row.label} className={row.highlight ? "print-highlight" : undefined}>
      <th scope="row">{row.label}</th>
      {row.values.map((value, index) => <td key={index}>{value === null ? "—" : row.unit === "money" ? moneyText(Math.round(value * 100)) : value.toLocaleString("en-US")}</td>)}
    </tr>);
  }
  return createPortal(<div className="print-report">
    <header><h1>NLB &amp; DLB Lottery Sales &amp; Profit Report</h1><p>Report date {date} · Selected month {month}</p></header>
    <div className="print-summary-grid">
      <section><h2>Daily Sales Summary · {date}</h2><table><thead><tr><th>Metric</th><th>Value</th></tr></thead><tbody>{tableRows(tables.dailyRows)}</tbody></table></section>
      <section><h2>Monthly Summary &amp; Profit · {month}</h2><table><thead><tr><th>Metric</th><th>NLB</th><th>DLB</th><th>Total</th></tr></thead><tbody>{tableRows(tables.monthlyRows)}</tbody></table></section>
    </div>
    <section><h2>Sales Over Last 7 Days · {tables.trend[0].date} to {tables.date}</h2>
      <table><thead><tr><th>Metric</th>{tables.trend.map((day) => <th key={day.date}>{day.date.slice(5)}</th>)}<th>7-Day Total</th></tr></thead>
        <tbody><tr><th scope="row">Sales (billed)</th>{tables.trend.map((day) => <td key={day.date}>{moneyText(day.salesCents)}</td>)}<td>{moneyText(tables.trend.reduce((sum, day) => sum + day.salesCents, 0))}</td></tr>
          <tr><th scope="row">Tickets sold</th>{tables.trend.map((day) => <td key={day.date}>{day.tickets}</td>)}<td>{tables.trend.reduce((sum, day) => sum + day.tickets, 0)}</td></tr></tbody>
      </table>
    </section>
    <p className="print-note">{tables.notes}</p>
  </div>, document.body);
}

function DataSummary({ check, label }: { check: DataCheck; label: (key: string) => string }) {
  return <div className="data-summary">
    <span>{label("sellers")}: <strong>{check.sellers}</strong></span>
    <span>{label("salesRecords")}: <strong>{check.sales}</strong></span>
    <span>{label("sellerTransactions")}: <strong>{check.sellerTransactions}</strong></span>
    <span>{label("supplierTransactions")}: <strong>{check.supplierTransactions}</strong></span>
    <span>{label("ticketsReceived")}: <strong>{check.ticketsReceived}</strong></span>
    {check.issues.length === 0 ? <span>{label("noRecordIssues")}</span> : <ul>{check.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>}
  </div>;
}

function SalesChart({ days, measure }: { days: SalesTrendDay[]; measure: "tickets" | "sales" }) {
  const values = days.map((day) => measure === "tickets" ? day.tickets : day.salesCents);
  const maximum = Math.max(1, ...values);
  return <div className="chart-scroll"><div className="sales-chart">
    {days.map((day, index) => {
      const value = measure === "tickets" ? String(day.tickets) : moneyText(day.salesCents);
      return <div className="chart-column" key={day.date} aria-label={`${day.date}: ${value}`}>
        <span className="chart-value">{value}</span>
        <div className="chart-track"><div className="chart-bar" style={{ height: `${values[index] / maximum * 100}%` }} /></div>
        <span className="chart-date">{day.date.slice(5)}</span>
      </div>;
    })}
  </div></div>;
}

function Metric({ title, value, detail }: { title: string; value: string | number; detail?: string }) {
  return <article className="metric-card"><span>{title}</span><strong>{value}</strong>{detail && <small>{detail}</small>}</article>;
}

function PanelHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return <div className="panel-heading"><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>;
}

function Empty({ text: value }: { text: string }) {
  return <div className="empty-state">{value}</div>;
}

function PriceField({
  label,
  settingsPrice,
  entry,
  otherLabel,
  onPriceChange,
}: {
  label: string;
  settingsPrice: number;
  entry?: SellerTransaction;
  otherLabel: string;
  onPriceChange?: (price: number | null) => void;
}) {
  const initialPrice = entry?.ticketPriceCents ?? settingsPrice;
  const [preset, setPreset] = useState(
    initialPrice === 4000 ? "4000" : initialPrice === 10000 ? "10000" : "custom",
  );
  const [customValue, setCustomValue] = useState(formatInputCents(initialPrice));
  const custom = preset === "custom";
  return (
    <Field label={label}>
      <select value={preset} onChange={(event) => {
        const nextPreset = event.target.value;
        setPreset(nextPreset);
        onPriceChange?.(nextPreset === "4000" ? 4000 : nextPreset === "10000" ? 10000 : parseLkrToCents(customValue));
      }}>
        <option value="4000">Rs. 40</option>
        <option value="10000">Rs. 100</option>
        <option value="custom">{otherLabel}</option>
      </select>
      {custom
        ? <input name="price" type="text" inputMode="decimal" required placeholder="Rs." value={customValue} onChange={(event) => {
          setCustomValue(event.target.value);
          onPriceChange?.(parseLkrToCents(event.target.value));
        }} />
        : <input name="price" type="hidden" value={preset === "4000" ? "40" : preset === "10000" ? "100" : formatInputCents(settingsPrice)} readOnly />}
    </Field>
  );
}

function entryTypeLabel(entry: SellerTransaction, t: (key: string) => string) {
  if (entry.kind === "sale") return t("ticketSale");
  if (entry.kind === "payment") return t("cashPayment");
  if (entry.kind === "credit") return t("creditEntry");
  return t("startingBalance");
}

function TransactionsTable({
  entries,
  sellers,
  language,
  onEdit,
  onDelete,
  onSeller,
}: {
  entries: SellerTransaction[];
  sellers: AppData["sellers"];
  language: Language;
  onEdit: (entry: SellerTransaction) => void;
  onDelete: (id: string) => void;
  onSeller: (id: string) => void;
}) {
  const t = (key: string) => text(language, key);
  if (!entries.length) return <Empty text={t("noTransactionsToday")} />;
  return <div className="table-wrap"><table className="data-table"><thead><tr><th>{t("seller")}</th><th>{t("agent")}</th><th>{t("quantity")}</th><th className="money">{t("netBill")}</th><th className="money">{t("cashPaid")}</th><th>{t("type")}</th><th /></tr></thead><tbody>
    {entries.map((entry) => {
      const seller = sellers.find((item) => item.id === entry.sellerId);
      return <tr key={entry.id}><td>{seller ? <button className="link-button" onClick={() => onSeller(seller.id)}>{seller.name}</button> : t("cashSaleLabel")}</td><td>{entry.agentId ?? (entry.kind === "sale" ? t("sharedStock") : "—")}</td><td>{entry.quantity || "—"}</td><td className="money">{moneyText(entry.netBillCents)}</td><td className="money">{moneyText(entry.cashReceivedCents)}</td><td>{entryTypeLabel(entry, t)}</td><td className="row-actions">{entry.kind === "sale" && <button className="icon-button" aria-label={t("editEntry")} onClick={() => onEdit(entry)}><Settings size={16} /></button>}<button className="icon-button danger" aria-label={t("deleteEntry")} onClick={() => onDelete(entry.id)}><Trash2 size={16} /></button></td></tr>;
    })}
  </tbody></table></div>;
}

function SupplierTable({ entries, language, agent }: {
  entries: SupplierTransaction[]; language: Language; agent: SupplierId;
}) {
  const t = (key: string) => text(language, key);
  const rows = getSupplierLedger(agent, entries);
  if (!rows.length) return <Empty text={t("noAgentEntries")} />;
  return <div className="table-wrap"><table className="data-table"><thead><tr><th>{t("date")}</th><th>{t("type")}</th><th className="money">{t("payableAdded")}</th><th className="money">{t("paymentsMade")}</th><th className="money">{t("runningBalance")}</th></tr></thead><tbody>
    {rows.map(({ entry, balanceCents }) => <tr key={entry.id}><td>{entry.date}</td><td>{entry.kind === "tickets" ? t("ticketsReceived") : entry.kind === "payment" ? t("paymentsMade") : t("openingPayable")}</td><td className="money">{entry.kind === "payment" ? "—" : moneyText(entry.netPayableCents)}</td><td className="money">{entry.kind === "payment" ? moneyText(entry.amountPaidCents) : "—"}</td><td className="money"><Status cents={balanceCents} language={language} /></td></tr>)}
  </tbody></table></div>;
}

function ReportGrid({ items }: { items: Array<[string, string | number]> }) {
  return <div className="report-grid">{items.map(([label, value]) => <div key={label} className="report-item"><span>{label}</span><strong>{value}</strong></div>)}</div>;
}

function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal-card" role="dialog" aria-modal="true" aria-label={title}><header><h2>{title}</h2><button className="icon-button" aria-label="Close" onClick={onClose}><X size={20} /></button></header>{children}</section></div>;
}

function ModalActions({ onCancel, cancel, save }: { onCancel: () => void; cancel: string; save: string }) {
  return <div className="form-actions"><button className="button button-secondary" type="button" onClick={onCancel}>{cancel}</button><button className="button button-primary" type="submit">{save}</button></div>;
}

