import { isAddress, type Address } from "viem";
const suppliedAddress = import.meta.env.VITE_GAME_ADDRESS?.trim();
export const GAME_ADDRESS: Address | undefined =
  suppliedAddress &&
  isAddress(suppliedAddress) &&
  BigInt(suppliedAddress) !== 0n
    ? suppliedAddress
    : undefined;
export const RPC_URL =
  import.meta.env.VITE_SEPOLIA_RPC_URL ||
  "https://ethereum-sepolia-rpc.publicnode.com";
export const DEPLOYMENT_BLOCK = /^\d+$/.test(
  import.meta.env.VITE_DEPLOYMENT_BLOCK || "",
)
  ? BigInt(import.meta.env.VITE_DEPLOYMENT_BLOCK)
  : undefined;
export const CONFIG_ERROR =
  suppliedAddress && !GAME_ADDRESS
    ? "The configured contract address is invalid. Correct VITE_GAME_ADDRESS."
    : undefined;
