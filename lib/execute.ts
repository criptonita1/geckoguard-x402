import { base58 } from "@scure/base";
import { assertDevnetSendAllowed, clusterName, type ClusterName } from "./cluster";

export type ExecutionReceipt = {
  status: "not_submitted" | "submitted" | "refused";
  cluster: ClusterName;
  detail: string;
  signature: string | null;
  jupiterExecute: "not_called";
};

const MEMO_PROGRAM = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

async function genesisHash(rpcUrl: string): Promise<string | null> {
  const response = await fetch(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getGenesisHash" }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) return null;
  const body = (await response.json()) as { result?: unknown };
  return typeof body.result === "string" ? body.result : null;
}

export async function anchorAllowRoute(memo: string): Promise<ExecutionReceipt> {
  const cluster = clusterName();
  const refused = (detail: string): ExecutionReceipt => ({
    status: "refused",
    cluster,
    detail,
    signature: null,
    jupiterExecute: "not_called",
  });
  const idle = (detail: string): ExecutionReceipt => ({
    status: "not_submitted",
    cluster,
    detail,
    signature: null,
    jupiterExecute: "not_called",
  });

  if (cluster !== "devnet") {
    return refused("SOLANA_CLUSTER is not devnet. Jupiter /execute was not called, and no transaction was sent.");
  }

  const secret = process.env.AGENT_SOLANA_PRIVATE_KEY?.trim();
  if (!secret) {
    return idle(
      "AGENT_SOLANA_PRIVATE_KEY is unset. The ALLOW route is ready and was not signed. Jupiter /execute was not called because it lands on mainnet.",
    );
  }

  const rpcUrl = process.env.SOLANA_RPC_URL?.trim() || "https://api.devnet.solana.com";
  let genesis: string | null = null;
  try {
    genesis = await genesisHash(rpcUrl);
  } catch {
    return refused("Devnet RPC genesis check failed. No transaction was sent.");
  }
  try {
    assertDevnetSendAllowed({ cluster, genesis });
  } catch (error) {
    return refused(error instanceof Error ? error.message : "Cluster check failed.");
  }

  try {
    const signature = await sendMemo(rpcUrl, secret, memo.slice(0, 200));
    return {
      status: "submitted",
      cluster,
      detail: "Devnet memo transaction submitted. It anchors the ALLOW decision. It is not a swap, and Jupiter /execute was not called.",
      signature,
      jupiterExecute: "not_called",
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "send failed";
    return idle(`Devnet memo was not submitted (${message}). Jupiter /execute was not called.`);
  }
}

async function sendMemo(rpcUrl: string, secret: string, memo: string): Promise<string> {
  const kit = await import("@solana/kit");
  const bytes = secret.startsWith("[") ? new Uint8Array(JSON.parse(secret) as number[]) : base58.decode(secret);
  const signer = await kit.createKeyPairSignerFromBytes(bytes);
  const rpc = kit.createSolanaRpc(rpcUrl);
  const latest = await rpc.getLatestBlockhash().send();
  const instruction = {
    programAddress: kit.address(MEMO_PROGRAM),
    accounts: [{ address: signer.address, role: kit.AccountRole.WRITABLE_SIGNER }],
    data: kit.getUtf8Encoder().encode(memo),
  };
  const message = kit.pipe(
    kit.createTransactionMessage({ version: 0 }),
    (value) => kit.setTransactionMessageFeePayerSigner(signer, value),
    (value) => kit.setTransactionMessageLifetimeUsingBlockhash(latest.value, value),
    (value) => kit.appendTransactionMessageInstruction(instruction, value),
  );
  const signed = await kit.signTransactionMessageWithSigners(message);
  const wire = kit.getBase64EncodedWireTransaction(signed);
  const signature = await rpc.sendTransaction(wire, { encoding: "base64" }).send();
  return signature;
}
