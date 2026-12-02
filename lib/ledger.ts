import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { GuardReport, Verdict } from "./types";

export type PaymentRecord = {
  status: "settled" | "signature_present" | "payment_required" | "not_enforced";
  network: string | null;
  amount: string | null;
  transaction: string | null;
};

export type LedgerEntry = {
  id: string;
  at: string;
  channel: "api" | "demo-agent" | "mcp";
  symbol: string | null;
  outputMint: string;
  amountUsd: number;
  verdict: Verdict;
  avoidedLossUsd: number | null;
  sources: string[];
  reasonCodes: string[];
  payment: PaymentRecord | null;
};

type LedgerFile = { entries: LedgerEntry[] };

function ledgerPath(): string {
  if (process.env.GECKOGUARD_LEDGER_PATH) return process.env.GECKOGUARD_LEDGER_PATH;
  if (process.env.VERCEL) return "/tmp/geckoguard-ledger.json";
  return path.join(process.cwd(), "data", "ledger.json");
}

function readLedger(): LedgerFile {
  try {
    const parsed = JSON.parse(readFileSync(/* turbopackIgnore: true */ ledgerPath(), "utf8")) as LedgerFile;
    if (!parsed || !Array.isArray(parsed.entries)) return { entries: [] };
    return parsed;
  } catch {
    return { entries: [] };
  }
}

function writeLedger(file: LedgerFile): void {
  const target = ledgerPath();
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, JSON.stringify(file, null, 2));
}

export function listEntries(): LedgerEntry[] {
  return readLedger().entries;
}

export function recordReport(input: {
  channel: LedgerEntry["channel"];
  report: GuardReport;
  payment: PaymentRecord | null;
}): LedgerEntry {
  const file = readLedger();
  const entry: LedgerEntry = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    channel: input.channel,
    symbol: input.report.input.symbol,
    outputMint: input.report.input.outputMint,
    amountUsd: input.report.input.amountUsd,
    verdict: input.report.verdict,
    avoidedLossUsd: input.report.money.avoidedLossUsd,
    sources: input.report.sources,
    reasonCodes: input.report.reasons.filter((reason) => reason.severity !== "INFO").map((reason) => reason.code),
    payment: input.payment,
  };
  file.entries.unshift(entry);
  file.entries = file.entries.slice(0, 200);
  writeLedger(file);
  return entry;
}

export function attachPayment(id: string, payment: PaymentRecord): void {
  const file = readLedger();
  const entry = file.entries.find((item) => item.id === id);
  if (!entry) return;
  entry.payment = payment;
  writeLedger(file);
}

export function totals(entries: LedgerEntry[]): {
  calls: number;
  blocked: number;
  warned: number;
  allowed: number;
  paymentsSettled: number;
  paymentsUsd: number | null;
  avoidedLossUsd: number | null;
  notionalRefusedUsd: number;
} {
  let paymentsUsd = 0;
  let paymentsSettled = 0;
  let avoided = 0;
  let avoidedCount = 0;
  let notionalRefusedUsd = 0;
  let blocked = 0;
  let warned = 0;
  let allowed = 0;
  for (const entry of entries) {
    if (entry.verdict === "BLOCK") {
      blocked += 1;
      notionalRefusedUsd += entry.amountUsd;
    } else if (entry.verdict === "WARN") warned += 1;
    else allowed += 1;
    if (entry.avoidedLossUsd != null) {
      avoided += entry.avoidedLossUsd;
      avoidedCount += 1;
    }
    if (entry.payment?.status === "settled") {
      paymentsSettled += 1;
      if (entry.payment.amount) {
        const amount = Number(entry.payment.amount);
        if (Number.isFinite(amount)) paymentsUsd += amount;
      }
    }
  }
  return {
    calls: entries.length,
    blocked,
    warned,
    allowed,
    paymentsSettled,
    paymentsUsd: paymentsSettled && paymentsUsd > 0 ? paymentsUsd : null,
    avoidedLossUsd: avoidedCount ? avoided : null,
    notionalRefusedUsd,
  };
}
