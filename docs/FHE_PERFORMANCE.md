# FHE performance

## Weekly arcade leaderboard

The eight-pilot fixture in `packages/contracts/test/HermesWeekly.ts` recorded a peak of 671,960 gas per ranking step. The official Hardhat FHEVM plugin estimated a peak of 968,480 global HCU and 583,032 HCU depth across those steps. These are local fixture measurements. Each step processes one roster slot and persists encrypted standings so another wallet can continue after interruption. [Zama HCU guide](https://docs.zama.org/protocol/solidity-guides/development-guide/hcu)

At Sepolia block `12180364`, the executor used `HCULimit v0.5.0` at `0xa10998783c8CF88D886Bc30307e631D6686F0A22`. Its public getters returned a maximum of 20,000,000 HCU per transaction, a maximum depth of 5,000,000 HCU per transaction, and a global block cap of 281,474,976,710,655 HCU. These are configured ceilings. The settlement command reads them again at each receipt block and records the actual `gasUsed`. Week 2969 can start settlement at 00:05 UTC on November 26, 2026. [Verified limiter implementation](https://eth-sepolia.blockscout.com/api/v2/smart-contracts/0xCd9dC3DD488d8f1bB846A6966D20ecdC507Ed79E) · [Limit observation block](https://sepolia.etherscan.io/block/12180364)
