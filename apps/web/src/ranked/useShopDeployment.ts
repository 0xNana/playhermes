import { erc20Abi, formatUnits, isAddressEqual, zeroAddress } from "viem";
import { useReadContracts } from "wagmi";
import cosmeticPrices from "@hermes/shared/cosmetic-prices";
import { hermesCosmeticShopAbi } from "@hermes/shared/cosmetic-shop-abi";
import { hermesConfidentialShopAbi } from "@hermes/shared/confidential-shop-abi";
import { RANKED_CHAIN_ID, type Hex } from "@hermes/shared/ranked";
import { cosmetics } from "./cosmetics";

const demoToken = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";
export const confidentialToken = "0x7c5BF43B851c1dff1a4feE8dB225b87f2C223639";
const decimals = 6;
export const partPrices = cosmeticPrices.map(BigInt);
export const polling = { refetchInterval: 15_000 };

export function useShopDeployment(
  address: Hex | undefined,
  expectedRanked: Hex | undefined,
  confidential: boolean,
) {
  const paymentToken = confidential ? confidentialToken : demoToken;
  const currency = confidential ? "cUSDC" : "USDC";
  const amount = (value: bigint) =>
    `${formatUnits(value, decimals)} ${currency}`;
  const shop = {
    address,
    abi: hermesCosmeticShopAbi,
    chainId: RANKED_CHAIN_ID,
  } as const;
  const confidentialShop = { ...shop, abi: hermesConfidentialShopAbi } as const;
  const token = {
    address: paymentToken,
    abi: erc20Abi,
    chainId: RANKED_CHAIN_ID,
  } as const;
  const configuration = useReadContracts({
    contracts: [
      confidential
        ? { ...confidentialShop, functionName: "token" }
        : { ...shop, functionName: "demoToken" },
      { ...token, functionName: "decimals" },
      { ...shop, functionName: "getCosmeticPrices" },
      { ...shop, functionName: "ranked" },
      { ...shop, functionName: "COSMETIC_COUNT" },
      { ...shop, functionName: "getAircraftBuild", args: [zeroAddress] },
    ],
    allowFailure: false,
    query: { enabled: Boolean(address) },
  });
  const [
    configuredToken,
    precision,
    prices,
    rankedAddress,
    catalogSize,
    buildSupport,
  ] = configuration.data ?? [];
  const verified =
    address &&
    configuredToken &&
    isAddressEqual(configuredToken, paymentToken) &&
    precision === decimals &&
    prices?.every((price, index) => price === partPrices[index]) &&
    rankedAddress &&
    rankedAddress !== zeroAddress &&
    (!expectedRanked || isAddressEqual(rankedAddress, expectedRanked)) &&
    catalogSize === cosmetics.length &&
    buildSupport !== undefined;
  const verifiedShop = verified && address ? { ...shop, address } : undefined;
  return {
    amount,
    shop,
    token,
    confidentialShop,
    verified,
    verifiedShop,
    rankedAddress,
    configuration,
    currency,
  };
}
