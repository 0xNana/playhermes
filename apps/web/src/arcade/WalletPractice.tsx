import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useAccount, useReadContract } from "wagmi";
import { hermesCosmeticShopAbi } from "@hermes/shared/cosmetic-shop-abi";
import { RANKED_CHAIN_ID } from "@hermes/shared/ranked";
import { WalletProviders } from "../providers";
import {
  aircraftAppearance,
  cosmeticShopAddress,
  partName,
} from "../ranked/cosmetics";
import { ArcadePractice } from "./ArcadePractice";

function EquippedPractice() {
  const account = useAccount();
  const connected = Boolean(account.address && cosmeticShopAddress);
  const onSepolia = account.chainId === RANKED_CHAIN_ID;
  const build = useReadContract({
    address: cosmeticShopAddress,
    abi: hermesCosmeticShopAbi,
    functionName: "getAircraftBuild",
    args: account.address ? [account.address] : undefined,
    chainId: RANKED_CHAIN_ID,
    query: { enabled: connected && onSepolia, refetchOnMount: "always" },
  });
  const parts = build.data;
  return (
    <ArcadePractice
      appearance={
        parts && connected && onSepolia ? aircraftAppearance(parts) : undefined
      }
      launchDisabled={connected && onSepolia && !parts}
      wallet={
        <ConnectButton
          showBalance={false}
          accountStatus={{ smallScreen: "avatar", largeScreen: "full" }}
          chainStatus="icon"
        />
      }
      aircraftStatus={
        connected ? (
          parts && onSepolia ? (
            <p className="flight-loadout" aria-label="Equipped aircraft">
              {parts.map(partName).join(" · ")}
            </p>
          ) : onSepolia ? (
            build.isError ? (
              <button
                className="arcade-secondary"
                onClick={() => void build.refetch()}
              >
                Retry loading aircraft
              </button>
            ) : (
              <p role="status">Loading your aircraft…</p>
            )
          ) : (
            <p>Switch to Sepolia to use your equipped aircraft.</p>
          )
        ) : (
          <p>Connect a wallet to fly your equipped aircraft.</p>
        )
      }
    />
  );
}

export function WalletPractice() {
  return (
    <WalletProviders>
      <EquippedPractice />
    </WalletProviders>
  );
}
