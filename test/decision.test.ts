import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decide } from "../lib/decision";
import { assertDevnetSendAllowed } from "../lib/cluster";
import { SOLANA_MAINNET_GENESIS } from "../lib/policy";
import { BRS_MINT, BRS_THIN_POOL, WEIRDCAT_MINT, WEIRDCAT_POOL, fixtureSnapshot } from "../lib/snapshot";
import { SOL_MINT } from "../lib/policy";

const NOW = 1_796_215_900;

describe("recorded market decisions", () => {
  it("blocks WEIRDCAT because the pool and the Jupiter route are both too thin", () => {
    const snapshot = fixtureSnapshot(WEIRDCAT_MINT, "50000000");
    const report = decide(
      { outputMint: WEIRDCAT_MINT, amountUsd: 50, amountRaw: "50000000", poolAddress: WEIRDCAT_POOL, symbol: "WEIRDCAT" },
      snapshot,
      NOW,
    );
    assert.equal(report.verdict, "BLOCK");
    assert.equal(report.pool?.reserveText, "38.966");
    assert.equal(report.alternative?.verdict, "BLOCK");
    assert.ok(report.reasons.some((reason) => reason.code === "thin_pool" && reason.severity === "BLOCK"));
    assert.ok(report.alternative?.reasons.some((reason) => reason.code === "price_deviation" && reason.severity === "BLOCK"));
    assert.ok(report.money.avoidedLossUsd != null && report.money.avoidedLossUsd > 20);
    assert.equal(report.quote, null);
    const quote = report.alternative?.quote;
    assert.ok(quote?.inUsd != null && quote.outUsd != null);
    assert.equal(report.money.avoidedLossUsd, quote.inUsd! - quote.outUsd!);
    assert.equal(report.fair.provider, "geckoterminal");
    assert.match(report.notes.join(" "), /CoinGecko had no price/);
  });

  it("blocks the thin BRS pool and keeps the Jupiter route at WARN on holder concentration", () => {
    const snapshot = fixtureSnapshot(BRS_MINT, "50000000");
    const report = decide(
      { outputMint: BRS_MINT, amountUsd: 50, amountRaw: "50000000", poolAddress: BRS_THIN_POOL, symbol: "BRS" },
      snapshot,
      NOW,
    );
    assert.equal(report.verdict, "BLOCK");
    assert.equal(report.pool?.reserveText, "53.9199");
    assert.equal(report.fair.priceUsd, 0.178636);
    assert.equal(report.fair.provider, "coingecko");
    assert.ok(report.reasons.some((reason) => reason.code === "thin_pool"));
    assert.ok(report.reasons.some((reason) => reason.code === "stale_pool"));
    assert.equal(report.alternative?.verdict, "WARN");
    assert.ok(report.alternative?.reasons.some((reason) => reason.code === "holder_concentration"));
    const deviation = report.alternative?.quote?.deviationBps;
    assert.ok(deviation != null && Math.abs(deviation) < 200);
    assert.equal(report.money.avoidedLossUsd, null);
    assert.equal(report.attribution, "Data by CoinGecko API");
  });

  it("allows the recorded SOL Jupiter quote", () => {
    const snapshot = fixtureSnapshot(SOL_MINT, "50000000");
    const report = decide({ outputMint: SOL_MINT, amountUsd: 50, amountRaw: "50000000", symbol: "SOL" }, snapshot, NOW);
    assert.equal(report.verdict, "ALLOW");
    assert.equal(report.fair.priceUsd, 72.37);
    assert.equal(report.alternative, null);
    assert.ok(report.quote);
    assert.ok(report.quote.deviationBps != null && Math.abs(report.quote.deviationBps) < 200);
    assert.equal(report.money.avoidedLossUsd, null);
  });

  it("does not reuse the 50 USDC fixture for a different size", () => {
    const snapshot = fixtureSnapshot(SOL_MINT, "10000000");
    assert.equal(snapshot.quote, null);
    const report = decide({ outputMint: SOL_MINT, amountUsd: 10, amountRaw: "10000000", symbol: "SOL" }, snapshot, NOW);
    assert.equal(report.verdict, "WARN");
    assert.ok(report.reasons.some((reason) => reason.code === "jupiter_unavailable"));
  });
});

describe("cluster gate", () => {
  it("refuses a mainnet genesis and a non-devnet cluster", () => {
    assert.throws(() => assertDevnetSendAllowed({ cluster: "devnet", genesis: SOLANA_MAINNET_GENESIS }), /mainnet/);
    assert.throws(() => assertDevnetSendAllowed({ cluster: "mainnet", genesis: "devnet-hash" }), /devnet/);
    assert.throws(() => assertDevnetSendAllowed({ cluster: "devnet", genesis: null }), /genesis/);
    assert.doesNotThrow(() => assertDevnetSendAllowed({ cluster: "devnet", genesis: "EtWTRABZaYq6iMfeYKouRu166VU2xqa1devnet" }));
  });
});
