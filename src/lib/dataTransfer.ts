import { normalizeAppData, type AppData } from "./ledger";

const TRANSFER_FORMAT = "lottery-agent-desk";

export interface DataCheck {
  sellers: number;
  sellerTransactions: number;
  supplierTransactions: number;
  sales: number;
  ticketsReceived: number;
  issues: string[];
}

export function checkData(data: AppData): DataCheck {
  const issues: string[] = [];
  const sellers = new Set(data.sellers.map((item) => item.id));
  const batches = new Map(data.supplierTransactions.filter((item) => item.kind === "tickets").map((item) => [item.id, item]));
  if (sellers.size !== data.sellers.length) issues.push("Duplicate seller IDs.");
  if (new Set(data.supplierTransactions.map((item) => item.id)).size !== data.supplierTransactions.length) issues.push("Duplicate supplier transaction IDs.");
  if (new Set(data.sellerTransactions.map((item) => item.id)).size !== data.sellerTransactions.length) issues.push("Duplicate seller transaction IDs.");
  const used = new Map<string, number>();
  for (const sale of data.sellerTransactions) {
    if (sale.sellerId && !sellers.has(sale.sellerId)) issues.push("A seller transaction references a missing seller.");
    if (sale.kind !== "sale") continue;
    const allocated = sale.allocations.reduce((sum, item) => sum + item.quantity, 0);
    if (sale.allocations.length && allocated !== sale.quantity) issues.push("A sale's allocated quantity does not match its ticket count.");
    for (const item of sale.allocations) {
      if (!batches.has(item.supplierTransactionId)) issues.push("A sale references a missing ticket batch.");
      used.set(item.supplierTransactionId, (used.get(item.supplierTransactionId) ?? 0) + item.quantity);
    }
  }
  for (const [id, quantity] of used) {
    if (quantity > (batches.get(id)?.quantity ?? 0)) issues.push("A ticket batch is over-allocated.");
  }
  return {
    sellers: data.sellers.length,
    sellerTransactions: data.sellerTransactions.length,
    supplierTransactions: data.supplierTransactions.length,
    sales: data.sellerTransactions.filter((item) => item.kind === "sale").length,
    ticketsReceived: [...batches.values()].reduce((sum, item) => sum + item.quantity, 0),
    issues: [...new Set(issues)],
  };
}

export function exportDataFile(data: AppData, exportedAt = new Date().toISOString()): string {
  return JSON.stringify({ format: TRANSFER_FORMAT, version: 1, exportedAt, data }, null, 2);
}

export function importDataFile(contents: string): AppData {
  if (contents.length > 10_000_000) throw new Error("Data file is too large.");
  const file: unknown = JSON.parse(contents.replace(/^\uFEFF/, ""));
  if (!file || typeof file !== "object" || !("format" in file) || file.format !== TRANSFER_FORMAT ||
    !("version" in file) || file.version !== 1 || !("data" in file)) {
    throw new Error("Unsupported data file.");
  }
  const normalized = normalizeAppData(file.data);
  if (normalized.migrated) throw new Error("The data file contains an unsupported or invalid record format.");
  if (checkData(normalized.data).issues.length) throw new Error("The data file contains inconsistent records.");
  return normalized.data;
}
