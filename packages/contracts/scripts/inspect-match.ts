import { ethers } from "hardhat";

async function main() {
  const address = process.env.GAME_ADDRESS;
  const rawId = process.env.MATCH_ID;
  if (!address || !ethers.isAddress(address))
    throw new Error("Set GAME_ADDRESS");
  if (!rawId || !/^[1-9][0-9]*$/.test(rawId))
    throw new Error("Set a positive MATCH_ID");
  if ((await ethers.provider.getNetwork()).chainId !== 11155111n)
    throw new Error("Expected Sepolia");

  const id = BigInt(rawId);
  const game = await ethers.getContractAt("HermesTacticalGame", address);
  const match = await game.getMatch(id);
  const block = await ethers.provider.getBlock("latest");
  const fromBlock = Math.max(0, (block?.number ?? 0) - 5000);
  const actions = await game.queryFilter(game.filters.Action(id), fromBlock);
  const endings = await game.queryFilter(
    game.filters.MatchEnded(id),
    fromBlock,
  );

  console.log(
    JSON.stringify(
      {
        contract: address,
        matchId: rawId,
        block: block?.number,
        status: Number(match.status),
        turn: Number(match.turn),
        activePilot: Number(match.activePilot),
        deadline: Number(match.deadline),
        expired: block ? block.timestamp > Number(match.deadline) : undefined,
        winner: match.winner,
        pilots: match.pilots,
        aircraft: match.aircraft.map((a) => ({
          x: Number(a.x),
          y: Number(a.y),
          altitude: Number(a.altitude),
          facing: Number(a.facing),
          classId: Number(a.classId),
          ready: a.ready,
        })),
        actions: actions.map((log) => ({
          turn: Number(log.args.turn),
          pilot: Number(log.args.pilot),
          kind: Number(log.args.kind),
          tx: log.transactionHash,
        })),
        endings: endings.map((log) => ({
          winner: log.args.winner,
          reason: Number(log.args.reason),
          tx: log.transactionHash,
        })),
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(
    error instanceof Error ? error.message : "Match inspection failed",
  );
  process.exitCode = 1;
});
