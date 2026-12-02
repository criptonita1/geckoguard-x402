import { SOLANA_DEVNET_CAIP2, SOLANA_MAINNET_CAIP2, SOLANA_MAINNET_GENESIS } from "./policy";

export type ClusterName = "devnet" | "mainnet";

export function clusterName(env: NodeJS.ProcessEnv = process.env): ClusterName {
  const raw = (env.SOLANA_CLUSTER ?? "devnet").toLowerCase();
  if (raw === "mainnet" || raw === "mainnet-beta" || raw === "solana") return "mainnet";
  return "devnet";
}

export function mainnetConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.GECKOGUARD_ALLOW_MAINNET === "1";
}

export function x402Network(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.X402_NETWORK?.trim();
  if (configured) return configured;
  return clusterName(env) === "mainnet" ? SOLANA_MAINNET_CAIP2 : SOLANA_DEVNET_CAIP2;
}

export function assertX402NetworkAllowed(env: NodeJS.ProcessEnv = process.env): void {
  const network = x402Network(env);
  const mainnetId = network === SOLANA_MAINNET_CAIP2 || network === "solana" || network.includes("5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp");
  if (mainnetId && !mainnetConfigured(env)) {
    throw new Error(
      "Refusing to advertise Solana mainnet on x402. Leave SOLANA_CLUSTER=devnet. GECKOGUARD_ALLOW_MAINNET=1 only switches the advertised CAIP-2 network and still does not send a mainnet transaction.",
    );
  }
}

export function assertDevnetSendAllowed(input: {
  cluster: ClusterName;
  genesis: string | null;
}): void {
  if (input.cluster !== "devnet") {
    throw new Error("Refusing to send: SOLANA_CLUSTER is not devnet. This demo never submits a mainnet transaction.");
  }
  if (!input.genesis) {
    throw new Error("Refusing to send: RPC did not return a genesis hash, so the cluster was not verified.");
  }
  if (input.genesis === SOLANA_MAINNET_GENESIS || input.genesis.startsWith("5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp")) {
    throw new Error("Refusing to send: RPC genesis hash is Solana mainnet.");
  }
}
