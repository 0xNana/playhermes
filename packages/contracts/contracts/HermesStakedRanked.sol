// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {HermesRanked} from "./HermesRanked.sol";
import {HermesDuelStakes} from "./HermesDuelStakes.sol";

contract HermesStakedRanked is HermesRanked {
    HermesDuelStakes public immutable duelStakes;
    error DuelFundingPending();

    constructor(address startRelayer, address submitter, address token)
        HermesRanked(startRelayer, submitter)
    {
        duelStakes = new HermesDuelStakes(token);
    }

    function createStakedChallenge(address invited, uint64 amount) external returns (uint256 duelId) {
        duelId = _createChallenge(invited);
        duelStakes.open(duelId, amount);
    }

    function _checkDuelStart(uint256 duelId) internal view override {
        if (duelStakes.stake(duelId) != 0 && !duelStakes.isFunded(duelId)) revert DuelFundingPending();
    }

    function _afterDuelFinalized(uint256 duelId) internal override {
        duelStakes.noteFinalized(duelId);
    }
}
