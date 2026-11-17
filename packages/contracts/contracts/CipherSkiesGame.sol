// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {FHE, ebool, euint8, euint16, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title CipherSkies — visible aircraft, invisible capabilities, verifiable combat.
/// @notice No value is staked. Only positions, classes, turns and minimal outcomes are public.
/// @dev ACL and public decryption follow docs.zama.org/protocol/solidity-guides/smart-contract.
contract CipherSkiesGame is ZamaEthereumConfig {
    uint256 public constant TURN_SECONDS = 180;
    uint256 public constant LOBBY_SECONDS = 600;
    uint256 public constant SETTLEMENT_SECONDS = 600;
    uint32 public constant MAX_TURNS = 32;
    uint8 public constant BUDGET = 24;
    uint8 public constant STAT_CAP = 8;
    uint256 public matchCount;

    enum Status { Lobby, Active, AwaitingResult, Finished, Cancelled }
    struct Aircraft { uint8 x; uint8 y; uint8 altitude; uint8 facing; uint8 classId; bool ready; }
    struct Match {
        address[2] pilots;
        address invited;
        Aircraft[2] aircraft;
        Status status;
        uint8 activePilot;
        uint32 turn;
        uint64 deadline;
        address winner;
        uint32 pendingTurn;
        euint8 result;
    }
    struct PrivateState {
        euint8 armor; euint8 stealth; euint8 ecm; euint8 power;
        euint8 primaryAmmo; euint8 secondaryAmmo; euint8 hp;
        euint8 scanQuality; euint8 lastHit;
        ebool targetLock;
    }
    mapping(uint256 => Match) private matches;
    mapping(uint256 => mapping(uint8 => PrivateState)) private secrets;

    error UnknownMatch(); error InvalidClass(); error InvalidPilot(); error NotInvited();
    error InvalidState(); error NotReady(); error AlreadyReady(); error NotYourTurn();
    error IllegalMove(); error OutOfRange(); error DeadlinePassed(); error TooEarly();
    error StaleResult(); error InvalidResult();
    event MatchCreated(uint256 indexed matchId, address indexed creator, address invited);
    event PilotJoined(uint256 indexed matchId, address indexed pilot, uint8 classId);
    event LoadoutCommitted(uint256 indexed matchId, address indexed pilot);
    event MatchStarted(uint256 indexed matchId);
    event Action(uint256 indexed matchId, uint32 indexed turn, uint8 indexed pilot, uint8 kind, uint8 x, uint8 y, uint8 altitude);
    event ResultRequested(uint256 indexed matchId, uint32 indexed turn, bytes32 handle);
    event ResultVerified(uint256 indexed matchId, uint32 indexed turn, uint8 result);
    event MatchEnded(uint256 indexed matchId, address winner, uint8 reason);

    function createMatch(uint8 classId, address invited) external returns (uint256 id) {
        if (classId > 1) revert InvalidClass();
        if (invited == msg.sender) revert InvalidPilot();
        id = ++matchCount;
        Match storage m = matches[id];
        m.pilots[0] = msg.sender;
        m.invited = invited;
        m.aircraft[0] = Aircraft(2, 5, 1, 1, classId, false);
        m.deadline = uint64(block.timestamp + LOBBY_SECONDS);
        emit MatchCreated(id, msg.sender, invited);
    }

    function joinMatch(uint256 id, uint8 classId) external {
        Match storage m = _match(id);
        if (classId > 1) revert InvalidClass();
        if (m.status != Status.Lobby || m.pilots[1] != address(0)) revert InvalidState();
        if (msg.sender == m.pilots[0]) revert InvalidPilot();
        if (m.invited != address(0) && m.invited != msg.sender) revert NotInvited();
        if (block.timestamp > m.deadline) revert DeadlinePassed();
        m.pilots[1] = msg.sender;
        m.aircraft[1] = Aircraft(9, 6, 1, 3, classId, false);
        emit PilotJoined(id, msg.sender, classId);
    }

    /// @notice Commit once. Inputs are armor, stealth, ECM, power, primary ammo, secondary ammo.
    /// @dev 16-bit sum: six uint8 values can reach 1530. Secret invalidity selects a weak loadout;
    ///      it never reverts or emits a validity flag. Public proof errors still revert.
    function submitLoadout(uint256 id, externalEuint8[6] calldata inputs, bytes calldata proof) external {
        Match storage m = _match(id);
        uint8 p = _pilot(m);
        if (m.status != Status.Lobby) revert InvalidState();
        if (block.timestamp > m.deadline) revert DeadlinePassed();
        if (m.aircraft[p].ready) revert AlreadyReady();
        euint8[6] memory values;
        euint16 sum = FHE.asEuint16(0);
        ebool valid = FHE.asEbool(true);
        for (uint8 i; i < 6; ++i) {
            values[i] = FHE.fromExternal(inputs[i], proof);
            sum = FHE.add(sum, FHE.asEuint16(values[i]));
            valid = FHE.and(valid, FHE.le(values[i], STAT_CAP));
        }
        valid = FHE.and(valid, FHE.le(sum, uint16(BUDGET)));
        for (uint8 i; i < 6; ++i) values[i] = FHE.select(valid, values[i], FHE.asEuint8(i < 4 ? 0 : 1));
        PrivateState storage s = secrets[id][p];
        s.armor = values[0]; s.stealth = values[1]; s.ecm = values[2]; s.power = values[3];
        s.primaryAmmo = values[4]; s.secondaryAmmo = values[5];
        s.hp = FHE.asEuint8(24);
        s.scanQuality = FHE.asEuint8(0); s.lastHit = FHE.asEuint8(0);
        s.targetLock = FHE.asEbool(false); FHE.allowThis(s.targetLock);
        _allow(s.armor, msg.sender); _allow(s.stealth, msg.sender); _allow(s.ecm, msg.sender);
        _allow(s.power, msg.sender); _allow(s.primaryAmmo, msg.sender); _allow(s.secondaryAmmo, msg.sender);
        _allow(s.hp, msg.sender); _allow(s.scanQuality, msg.sender); _allow(s.lastHit, msg.sender);
        m.aircraft[p].ready = true;
        emit LoadoutCommitted(id, msg.sender);
    }

    function startMatch(uint256 id) external {
        Match storage m = _match(id);
        _pilot(m);
        if (m.status != Status.Lobby) revert InvalidState();
        if (block.timestamp > m.deadline) revert DeadlinePassed();
        if (!m.aircraft[0].ready || !m.aircraft[1].ready) revert NotReady();
        m.status = Status.Active; m.turn = 1;
        m.deadline = uint64(block.timestamp + TURN_SECONDS);
        emit MatchStarted(id);
    }

    /// @notice Exactly one cardinal grid step OR altitude step; heading is public and changes with a move.
    function move(uint256 id, uint8 x, uint8 y, uint8 altitude, uint8 facing) external {
        Match storage m = _actionMatch(id);
        Aircraft storage a = m.aircraft[m.activePilot];
        Aircraft storage other = m.aircraft[1 - m.activePilot];
        if (x >= 12 || y >= 12 || altitude > 2 || facing > 3 ||
            _delta(a.x, x) + _delta(a.y, y) + _delta(a.altitude, altitude) != 1 ||
            (other.x == x && other.y == y && other.altitude == altitude)) revert IllegalMove();
        a.x = x; a.y = y; a.altitude = altitude; a.facing = facing;
        // Movement invalidates both firing solutions. Old scan intel is historical only.
        for (uint8 p; p < 2; ++p) {
            secrets[id][p].targetLock = FHE.asEbool(false);
            FHE.allowThis(secrets[id][p].targetLock);
            secrets[id][p].scanQuality = FHE.asEuint8(0);
            _allow(secrets[id][p].scanQuality, m.pilots[p]);
        }
        emit Action(id, m.turn, m.activePilot, 0, x, y, altitude);
        _next(id, m);
    }

    /// @notice Scan gives only the scanner a 0/1/2 quality score. The lock remains contract-owned.
    function scan(uint256 id) external {
        Match storage m = _actionMatch(id);
        uint8 range = _distance(m);
        if (range > 8) revert OutOfRange();
        uint8 p = m.activePilot;
        PrivateState storage s = secrets[id][p];
        PrivateState storage target = secrets[id][1 - p];
        euint8 noise = FHE.add(target.stealth, target.ecm); // bounded <=16
        uint8 signal = 16 - range + (m.aircraft[p].classId == 1 ? 2 : 0);
        s.targetLock = FHE.lt(noise, signal);
        FHE.allowThis(s.targetLock);
        s.scanQuality = FHE.select(FHE.lt(FHE.add(noise, 4), signal), FHE.asEuint8(2),
            FHE.select(s.targetLock, FHE.asEuint8(1), FHE.asEuint8(0)));
        _allow(s.scanQuality, m.pilots[p]);
        Aircraft storage a = m.aircraft[p];
        emit Action(id, m.turn, p, 1, a.x, a.y, a.altitude);
        _next(id, m);
    }

    /// @notice Primary: range4, no lock. Secondary: range6, consumes a private lock.
    /// @dev Secret ammo/lock failures spend the turn but produce zero damage, without revealing why.
    function engage(uint256 id, bool secondary) external {
        Match storage m = _actionMatch(id);
        if (_distance(m) > (secondary ? 6 : 4)) revert OutOfRange();
        uint8 p = m.activePilot;
        PrivateState storage s = secrets[id][p];
        PrivateState storage target = secrets[id][1 - p];
        euint8 ammo = secondary ? s.secondaryAmmo : s.primaryAmmo;
        ebool hasAmmo = FHE.gt(ammo, 0);
        ebool permitted = secondary ? FHE.and(hasAmmo, s.targetLock) : hasAmmo;
        // Roll stays encrypted, has no player ACL, and is freshly generated for EVERY attempt.
        euint8 roll = FHE.randEuint8(16);
        ebool hit = FHE.and(permitted, FHE.ge(roll, target.ecm));
        uint8 base = (secondary ? 6 : 3) + (m.aircraft[p].classId == 0 ? 2 : 0);
        euint8 attack = FHE.add(s.power, base); // <=16
        euint8 damage = FHE.sub(FHE.max(attack, FHE.add(target.armor, 1)), target.armor);
        damage = FHE.select(hit, damage, FHE.asEuint8(0));
        target.hp = FHE.sub(target.hp, FHE.min(target.hp, damage));
        _allow(target.hp, m.pilots[1 - p]);
        ammo = FHE.sub(ammo, FHE.select(hasAmmo, FHE.asEuint8(1), FHE.asEuint8(0)));
        _allow(ammo, m.pilots[p]);
        if (secondary) s.secondaryAmmo = ammo; else s.primaryAmmo = ammo;
        // Reveal only hit/miss to attacker: exact damage would disclose armor and remaining HP.
        s.lastHit = FHE.select(hit, FHE.asEuint8(1), FHE.asEuint8(0)); _allow(s.lastHit, m.pilots[p]);
        s.targetLock = FHE.asEbool(false); FHE.allowThis(s.targetLock);
        s.scanQuality = FHE.asEuint8(0); _allow(s.scanQuality, m.pilots[p]);
        m.result = FHE.select(FHE.eq(target.hp, 0), FHE.asEuint8(p + 1), FHE.asEuint8(0));
        FHE.allowThis(m.result);
        FHE.makePubliclyDecryptable(m.result);
        m.pendingTurn = m.turn;
        m.status = Status.AwaitingResult;
        m.deadline = uint64(block.timestamp + SETTLEMENT_SECONDS);
        Aircraft storage a = m.aircraft[p];
        emit Action(id, m.turn, p, secondary ? 3 : 2, a.x, a.y, a.altitude);
        emit ResultRequested(id, m.turn, FHE.toBytes32(m.result));
    }

    /// @notice Anyone may relay KMS signatures. A zero result resumes play; 1/2 ends it.
    /// @dev Never trust an SDK-returned boolean without verifying its proof onchain.
    function claimWin(uint256 id, uint32 turn, uint8 result, bytes calldata proof) external {
        Match storage m = _match(id);
        if (m.status != Status.AwaitingResult || m.pendingTurn != turn) revert StaleResult();
        if (block.timestamp > m.deadline) revert DeadlinePassed();
        if (result != 0 && result != m.activePilot + 1) revert InvalidResult();
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(m.result);
        FHE.checkSignatures(handles, abi.encode(result), proof);
        emit ResultVerified(id, turn, result);
        m.pendingTurn = 0;
        if (result == 0) _next(id, m);
        else _finish(id, m, m.pilots[result - 1], 0);
    }

    function forfeitTimedOutMatch(uint256 id) external {
        Match storage m = _match(id);
        if (m.status == Status.Finished || m.status == Status.Cancelled) revert InvalidState();
        if (block.timestamp <= m.deadline) revert TooEarly();
        if (m.status == Status.Active) {
            _finish(id, m, m.pilots[1 - m.activePilot], 1);
        } else {
            // Lobby / KMS outage: no competitive result can be established safely.
            m.status = Status.Cancelled;
            emit MatchEnded(id, address(0), 2);
        }
    }

    function getMatch(uint256 id) external view returns (Match memory) { return _match(id); }
    /// @notice Handles are public; the FHE ACL, not getter access restrictions, protects plaintext.
    function getPrivateState(uint256 id, uint8 pilot) external view returns (PrivateState memory) {
        _match(id);
        if (pilot > 1) revert InvalidPilot();
        return secrets[id][pilot];
    }
    function distance(uint256 id) external view returns (uint8) { return _distance(_match(id)); }
    function _match(uint256 id) private view returns (Match storage m) {
        if (id == 0 || id > matchCount) revert UnknownMatch();
        return matches[id];
    }
    function _pilot(Match storage m) private view returns (uint8) {
        if (msg.sender == m.pilots[0]) return 0;
        if (msg.sender == m.pilots[1]) return 1;
        revert InvalidPilot();
    }
    function _actionMatch(uint256 id) private view returns (Match storage m) {
        m = _match(id);
        if (m.status != Status.Active) revert InvalidState();
        if (_pilot(m) != m.activePilot) revert NotYourTurn();
        if (block.timestamp > m.deadline) revert DeadlinePassed();
    }
    function _allow(euint8 value, address owner) private { FHE.allowThis(value); FHE.allow(value, owner); }
    function _delta(uint8 a, uint8 b) private pure returns (uint8) { return a > b ? a - b : b - a; }
    function _distance(Match storage m) private view returns (uint8) {
        Aircraft storage a = m.aircraft[0]; Aircraft storage b = m.aircraft[1];
        return _delta(a.x, b.x) + _delta(a.y, b.y) + _delta(a.altitude, b.altitude);
    }
    function _next(uint256 id, Match storage m) private {
        if (m.turn >= MAX_TURNS) { _finish(id, m, address(0), 3); return; }
        ++m.turn; m.activePilot = 1 - m.activePilot;
        m.status = Status.Active; m.deadline = uint64(block.timestamp + TURN_SECONDS);
    }
    function _finish(uint256 id, Match storage m, address winner, uint8 reason) private {
        m.status = Status.Finished; m.winner = winner;
        emit MatchEnded(id, winner, reason);
    }
}
