import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { decide } from "../lib/decision";
import { listEntries, recordReport, totals } from "../lib/ledger";
import { SOL_MINT } from "../lib/policy";
import { fixtureSnapshot } from "../lib/snapshot";

describe("ledger", () => {
  it("counts blocked calls and only sums a value gap that was computed", () => {
    process.env.GECKOGUARD_LEDGER_PATH = path.join(mkdtempSync(path.join(tmpdir(), "gg-")), "ledger.json");
    const report = decide(
      { outputMint: SOL_MINT, amountUsd: 50, amountRaw: "50000000", symbol: "SOL" },
      fixtureSnapshot(SOL_MINT, "50000000"),
      1_796_215_900,
    );
    recordReport({ channel: "api", report, payment: { status: "not_enforced", network: null, amount: null, transaction: null } });
    const summed = totals(listEntries());
    assert.equal(summed.calls, 1);
    assert.equal(summed.allowed, 1);
    assert.equal(summed.paymentsSettled, 0);
    assert.equal(summed.paymentsUsd, null);
    assert.equal(summed.avoidedLossUsd, null);
  });
});
