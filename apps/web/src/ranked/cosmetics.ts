import { getAddress, isAddress } from "viem";

function shopAddress(configured?: string) {
  return configured && isAddress(configured)
    ? getAddress(configured)
    : undefined;
}

export const confidentialShopAddress = shopAddress(
  import.meta.env.VITE_RANKED_CONFIDENTIAL_SHOP_CONTRACT_ADDRESS,
);
export const cosmeticShopAddress =
  confidentialShopAddress ??
  shopAddress(import.meta.env.VITE_RANKED_SHOP_CONTRACT_ADDRESS);

export const slots = [
  { name: "Paint", standard: "Standard paint" },
  { name: "Wings", standard: "Stock wings" },
  { name: "Engines", standard: "Stock engines" },
  { name: "Tail", standard: "Stock tail" },
] as const;

export const cosmetics = [
  { id: 1, slot: 0, name: "Signal Red", color: 0xcf4350 },
  { id: 2, slot: 0, name: "Solar Gold", color: 0xd6c355 },
  { id: 3, slot: 0, name: "Glacier Blue", color: 0x6ac3df },
  { id: 4, slot: 0, name: "Arctic White", color: 0xe1edf6 },
  { id: 5, slot: 0, name: "Carbon Black", color: 0x303747 },
  { id: 6, slot: 1, name: "Broad Sweep" },
  { id: 7, slot: 1, name: "Short Sweep" },
  { id: 8, slot: 2, name: "Halo Exhaust" },
  { id: 9, slot: 2, name: "Ember Exhaust" },
  { id: 10, slot: 3, name: "Twin Scythe" },
] as const;

export type AircraftBuild = readonly [number, number, number, number];
export const stockBuild: AircraftBuild = [0, 0, 0, 0];
export const stockPaint = 0x748fa7;

export function partName(id: number, slot: number) {
  return cosmetics.find((part) => part.id === id)?.name ?? slots[slot].standard;
}

export function aircraftAppearance([
  paint,
  wings,
  engines,
  tail,
]: AircraftBuild) {
  const finish = cosmetics.find((item) => item.slot === 0 && item.id === paint);
  return {
    paint: finish && "color" in finish ? finish.color : stockPaint,
    wings,
    engines,
    tail,
  };
}

export type AircraftAppearance = ReturnType<typeof aircraftAppearance>;
