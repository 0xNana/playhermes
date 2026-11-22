import { getAddress, isAddress } from "viem";

const configured = import.meta.env.VITE_RANKED_SHOP_CONTRACT_ADDRESS;
export const cosmeticShopAddress =
  configured && isAddress(configured) ? getAddress(configured) : undefined;

export const liveries = [
  { id: 0, name: "Standard", paint: 0x748fa7 },
  { id: 1, name: "Signal Red", paint: 0xcf4350 },
  { id: 2, name: "Amber Dawn", paint: 0xda943a },
  { id: 3, name: "Solar Gold", paint: 0xd6c355 },
  { id: 4, name: "Olive Drab", paint: 0x798950 },
  { id: 5, name: "Sea Glass", paint: 0x51b397 },
  { id: 6, name: "Glacier Blue", paint: 0x6ac3df },
  { id: 7, name: "Cobalt", paint: 0x536ad6 },
  { id: 8, name: "Night Violet", paint: 0x8a69b8 },
  { id: 9, name: "Arctic White", paint: 0xe1edf6 },
  { id: 10, name: "Carbon Black", paint: 0x303747 },
];
