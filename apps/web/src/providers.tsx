import { useEffect, useState, type ReactNode } from "react";
import {
  WagmiProvider,
  createConfig,
  createStorage,
  http,
  useAccount,
} from "wagmi";
import { sepolia } from "wagmi/chains";
import {
  connectorsForWallets,
  getDefaultConfig,
  RainbowKitProvider,
  darkTheme,
} from "@rainbow-me/rainbowkit";
import { injectedWallet } from "@rainbow-me/rainbowkit/wallets";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ZamaProvider } from "@zama-fhe/react-sdk";
import { createConfig as createZamaConfig } from "@zama-fhe/react-sdk/wagmi";
import { sepolia as fheSepolia } from "@zama-fhe/sdk/chains";
import { web } from "@zama-fhe/sdk/web";
import { SessionStorage } from "./session";
import { RPC_URL } from "./config";
import "@rainbow-me/rainbowkit/styles.css";

const projectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID;
export const walletConfig = projectId
  ? getDefaultConfig({
      appName: "Hermes",
      projectId,
      chains: [sepolia],
      transports: { [sepolia.id]: http(RPC_URL) },
      ssr: false,
    })
  : createConfig({
      chains: [sepolia],
      connectors: connectorsForWallets(
        [{ groupName: "Browser", wallets: [injectedWallet] }],
        { appName: "Hermes", projectId: "" },
      ),
      transports: { [sepolia.id]: http(RPC_URL) },
      storage: createStorage({ storage: window.sessionStorage }),
    });
const walletQueries = new QueryClient({
  defaultOptions: { queries: { retry: 1 } },
});

function PrivateSession({ children }: { children: ReactNode }) {
  const [resources] = useState(() => {
    const storage = new SessionStorage();
    const queries = new QueryClient({
      defaultOptions: {
        queries: { retry: 1, gcTime: 0 },
        mutations: { retry: false, gcTime: 0 },
      },
    });
    // Explicitly disable SDK telemetry and persistent credential/decryption storage.
    const config = createZamaConfig({
      wagmiConfig: walletConfig,
      chains: [
        {
          ...fheSepolia,
          network: RPC_URL,
          ...(import.meta.env.VITE_RELAYER_URL
            ? { relayerUrl: import.meta.env.VITE_RELAYER_URL }
            : {}),
        },
      ],
      relayers: { [sepolia.id]: web({ offloadEncrypt: false }) },
      storage,
      permitStorage: storage,
      telemetry: false,
    });
    return { storage, queries, config };
  });
  useEffect(
    () => () => {
      resources.storage.dispose();
      resources.queries.clear();
    },
    [resources],
  );
  return (
    <QueryClientProvider client={resources.queries}>
      <ZamaProvider config={resources.config}>{children}</ZamaProvider>
    </QueryClientProvider>
  );
}
function AccountBoundary({ children }: { children: ReactNode }) {
  const { address, chainId } = useAccount();
  return (
    <PrivateSession key={`${address || "disconnected"}:${chainId || 0}`}>
      {children}
    </PrivateSession>
  );
}
export function WalletProviders({ children }: { children: ReactNode }) {
  return (
    <WagmiProvider config={walletConfig}>
      <QueryClientProvider client={walletQueries}>
        <RainbowKitProvider
          theme={darkTheme({
            accentColor: "#ff743e",
            accentColorForeground: "#1d100a",
            borderRadius: "small",
            fontStack: "system",
          })}
        >
          {children}
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <WalletProviders>
      <AccountBoundary>{children}</AccountBoundary>
    </WalletProviders>
  );
}
