import { useRef, useState } from "react";
import {
  isAddressEqual,
  zeroAddress,
  type Hash,
  type TransactionReceipt,
} from "viem";
import { useAccount, usePublicClient } from "wagmi";
import { getAccount } from "wagmi/actions";
import { RANKED_CHAIN_ID } from "@hermes/shared/ranked";
import { walletConfig } from "../providers";

export function useShopTransaction(
  verified: boolean,
  refresh: () => Promise<unknown>,
  errorMessage: string,
) {
  const account = useAccount();
  const client = usePublicClient({ chainId: RANKED_CHAIN_ID });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const locked = useRef(false);
  const ready = account.address && account.chainId === RANKED_CHAIN_ID;
  const wallet = account.address ?? zeroAddress;
  const walletWrite = { account: wallet, chainId: RANKED_CHAIN_ID } as const;

  function isActiveWallet() {
    const current = getAccount(walletConfig);
    return Boolean(
      current.address &&
      isAddressEqual(current.address, wallet) &&
      current.chainId === RANKED_CHAIN_ID,
    );
  }

  async function transact(
    action: (confirm: (hash: Hash) => Promise<void>) => Promise<Hash>,
    confirmed: string | ((receipt: TransactionReceipt) => string),
  ) {
    if (!client || !verified || !ready || locked.current) return;
    if (!isActiveWallet()) {
      setFailure("Reconnect the same Sepolia wallet and retry.");
      return;
    }
    const publicClient = client;
    async function confirm(hash: Hash) {
      setNotice("Waiting for two Sepolia confirmations…");
      let replaced = false;
      const receipt = await publicClient.waitForTransactionReceipt({
        hash,
        confirmations: 2,
        onReplaced: ({ reason }) => {
          replaced = reason !== "repriced";
        },
      });
      if (replaced || receipt.status !== "success")
        throw new Error("Transaction did not settle");
      return receipt;
    }

    locked.current = true;
    setBusy(true);
    setFailure("");
    setNotice("Confirm the transaction in your wallet.");
    try {
      const receipt = await confirm(
        await action(async (hash) => {
          await confirm(hash);
        }),
      );
      await refresh();
      setNotice(
        isActiveWallet()
          ? typeof confirmed === "string"
            ? confirmed
            : confirmed(receipt)
          : "",
      );
    } catch {
      setNotice("");
      setFailure(errorMessage);
      await refresh();
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return {
    walletWrite,
    busy,
    notice,
    failure,
    setFailure,
    setNotice,
    isActiveWallet,
    transact,
  };
}
