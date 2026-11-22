// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint16, euint32, euint256} from "@fhevm/solidity/lib/FHE.sol";

/// @dev Weekly storage and settlement share the ranked contract's FHEVM configuration.
abstract contract HermesWeekly {
    uint64 public constant WEEKLY_GRACE = 5 minutes;
    uint8 public constant WEEKLY_CAPACITY = 8;
    bytes32 private constant WEEKLY_V1 = keccak256("hermes/weekly-strategy/v1");
    uint256 public immutable firstWeek = currentWeek();

    enum WeeklyStatus { Unknown, EntriesOpen, Grace, Ranking, AwaitingProof, Finalized }

    struct WeeklyEntry {
        uint256 firstScoredRun;
        euint16 best;
        bool registered;
    }

    struct WeeklyBoard {
        address[] roster;
        uint8 cursor;
        uint8 scored;
        WeeklyStatus status;
        euint32[3] keys;
        euint8[3] places;
        bytes32 contextHandle;
        address[3] podium;
    }

    struct WeeklyView {
        WeeklyStatus status;
        uint32 seed;
        uint64 entryDeadline;
        uint64 submissionDeadline;
        uint8 participants;
        uint8 scored;
        uint8 cursor;
        address[3] podium;
    }

    mapping(uint256 => WeeklyBoard) private boards;
    mapping(uint256 => mapping(address => WeeklyEntry)) private entries;

    error UnknownWeek();
    error WeeklyEntriesClosed();
    error WeeklyCapacity();
    error WeeklyStillOpen();
    error WeeklyCursorChanged();
    error WeeklyRankingClosed();
    error WeeklyProofNotReady();
    error InvalidWeeklyResult();

    event WeeklyResultReady(uint256 indexed weekId);
    event WeeklyFinalized(uint256 indexed weekId, address[3] podium);

    function currentWeek() public view returns (uint256) {
        return block.timestamp / 7 days + 1;
    }

    function getWeek(uint256 weekId) external view returns (WeeklyView memory result) {
        if (weekId < firstWeek || weekId > currentWeek()) return result;
        WeeklyBoard storage board = boards[weekId];
        uint64 entryDeadline = _weekDeadline(weekId);
        uint64 submissionDeadline = entryDeadline + WEEKLY_GRACE;
        WeeklyStatus status = board.status;
        if (status == WeeklyStatus.Unknown) {
            status = block.timestamp < entryDeadline ? WeeklyStatus.EntriesOpen
                : block.timestamp < submissionDeadline ? WeeklyStatus.Grace : WeeklyStatus.Ranking;
        }
        return WeeklyView(
            status, uint32(_weekContext(weekId)), entryDeadline, submissionDeadline,
            uint8(board.roster.length), board.scored, board.cursor, board.podium
        );
    }

    function getWeeklyBest(uint256 weekId, address pilot)
        external view returns (bytes32 handle, uint256 firstScoredRun, bool registered)
    {
        WeeklyEntry storage entry = entries[weekId][pilot];
        return (euint16.unwrap(entry.best), entry.firstScoredRun, entry.registered);
    }

    function advanceWeek(uint256 weekId, uint8 expectedCursor) external {
        if (weekId < firstWeek || weekId > currentWeek()) revert UnknownWeek();
        if (block.timestamp < _weekDeadline(weekId) + WEEKLY_GRACE) revert WeeklyStillOpen();
        WeeklyBoard storage board = boards[weekId];
        if (board.status >= WeeklyStatus.AwaitingProof) revert WeeklyRankingClosed();
        if (board.cursor != expectedCursor) revert WeeklyCursorChanged();
        board.status = WeeklyStatus.Ranking;

        if (board.cursor < board.roster.length) {
            uint8 index = ++board.cursor;
            WeeklyEntry storage entry = entries[weekId][board.roster[index - 1]];
            if (entry.firstScoredRun != 0) _insertEntry(weekId, board, entry, index);
        }
        if (board.cursor == board.roster.length) _requestWeeklyProof(weekId, board);
    }

    function weeklyProofHandles(uint256 weekId) public view returns (bytes32[] memory handles) {
        WeeklyBoard storage board = boards[weekId];
        if (board.status != WeeklyStatus.AwaitingProof) revert WeeklyProofNotReady();
        uint8 count = _podiumSize(board);
        handles = new bytes32[](count + 1);
        for (uint8 i = 0; i < count; ++i) handles[i] = euint8.unwrap(board.places[i]);
        handles[count] = board.contextHandle;
    }

    function finalizeWeek(uint256 weekId, bytes calldata clearValues, bytes calldata proof) external {
        bytes32[] memory handles = weeklyProofHandles(weekId);
        uint8 count = uint8(handles.length - 1);
        if (clearValues.length != 32 * handles.length) revert InvalidWeeklyResult();
        // Each value is a static ABI word. The full-width snapshot tag is last.
        uint256 context = abi.decode(clearValues[count * 32:], (uint256));
        if (context != _weekContext(weekId)) revert InvalidWeeklyResult();
        FHE.checkSignatures(handles, clearValues, proof);
        WeeklyBoard storage board = boards[weekId];
        uint256 seen;
        for (uint8 i = 0; i < count; ++i) {
            uint8 index = abi.decode(clearValues[i * 32:(i + 1) * 32], (uint8));
            if (index == 0 || index > board.roster.length || (seen & (1 << index)) != 0) revert InvalidWeeklyResult();
            address pilot = board.roster[index - 1];
            if (entries[weekId][pilot].firstScoredRun == 0) revert InvalidWeeklyResult();
            seen |= 1 << index;
            board.podium[i] = pilot;
        }
        board.status = WeeklyStatus.Finalized;
        emit WeeklyFinalized(weekId, board.podium);
    }

    function _registerWeeklyRun(uint256 weekId, address pilot) internal returns (uint32 seed, uint64 submissionDeadline) {
        if (weekId != currentWeek()) revert WeeklyEntriesClosed();
        WeeklyEntry storage entry = entries[weekId][pilot];
        if (!entry.registered) {
            WeeklyBoard storage board = boards[weekId];
            if (board.roster.length >= WEEKLY_CAPACITY) revert WeeklyCapacity();
            board.roster.push(pilot);
            entry.registered = true;
        }
        return (uint32(_weekContext(weekId)), _weekDeadline(weekId) + WEEKLY_GRACE);
    }

    function _recordWeeklyBest(uint256 weekId, address pilot, uint256 runId, euint16 score) internal {
        WeeklyEntry storage entry = entries[weekId][pilot];
        euint16 best;
        if (entry.firstScoredRun == 0) {
            ++boards[weekId].scored;
            entry.firstScoredRun = runId;
            best = FHE.add(score, uint16(0));
        } else {
            if (runId < entry.firstScoredRun) entry.firstScoredRun = runId;
            best = FHE.select(FHE.gt(score, entry.best), score, entry.best);
        }
        FHE.allowThis(best);
        FHE.allow(best, pilot);
        entry.best = best;
    }

    function _insertEntry(uint256 weekId, WeeklyBoard storage board, WeeklyEntry storage entry, uint8 index) private {
        uint32 priority = WEEKLY_CAPACITY;
        for (uint8 i = 0; i < board.roster.length; ++i) {
            uint256 other = entries[weekId][board.roster[i]].firstScoredRun;
            if (other != 0 && other < entry.firstScoredRun) --priority;
        }
        // A four-bit priority fits all roster positions and keeps even a zero score above an empty slot.
        euint32 candidate = FHE.or(FHE.shl(FHE.asEuint32(entry.best), 4), priority);
        euint8 place = FHE.asEuint8(index);
        for (uint8 slot = 0; slot < 3; ++slot) {
            euint32 incumbent = board.keys[slot];
            euint8 incumbentPlace = board.places[slot];
            ebool ahead = FHE.gt(candidate, incumbent);
            board.keys[slot] = FHE.allowThis(FHE.select(ahead, candidate, incumbent));
            board.places[slot] = FHE.allowThis(FHE.select(ahead, place, incumbentPlace));
            if (slot < 2) {
                candidate = FHE.select(ahead, incumbent, candidate);
                place = FHE.select(ahead, incumbentPlace, place);
            }
        }
    }

    function _requestWeeklyProof(uint256 weekId, WeeklyBoard storage board) private {
        uint8 count = _podiumSize(board);
        for (uint8 i = 0; i < count; ++i) FHE.makePubliclyDecryptable(board.places[i]);
        euint256 context = FHE.asEuint256(_weekContext(weekId));
        FHE.allowThis(context);
        FHE.makePubliclyDecryptable(context);
        board.contextHandle = euint256.unwrap(context);
        board.status = WeeklyStatus.AwaitingProof;
        emit WeeklyResultReady(weekId);
    }

    function _podiumSize(WeeklyBoard storage board) private view returns (uint8) {
        return board.scored < 3 ? board.scored : 3;
    }

    function _weekDeadline(uint256 weekId) private pure returns (uint64) {
        return uint64(weekId * 7 days);
    }

    function _weekContext(uint256 weekId) private view returns (uint256) {
        return uint256(keccak256(abi.encode(block.chainid, address(this), WEEKLY_V1, weekId)));
    }
}
