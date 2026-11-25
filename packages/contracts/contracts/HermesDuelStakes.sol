// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {HermesRanked} from "./HermesRanked.sol";

interface IDuelStakeToken {
    function decimals() external view returns (uint8);
    function confidentialTransfer(address to, euint64 amount) external returns (euint64);
    function confidentialTransferAndCall(
        address to, externalEuint64 amount, bytes calldata inputProof, bytes calldata data
    ) external returns (euint64);
}

/// @notice Holds Sepolia cUSDC stakes for one immutable ranked deployment.
contract HermesDuelStakes is ZamaEthereumConfig, ReentrancyGuard {
    address public constant SEPOLIA_CUSDC = 0x7c5BF43B851c1dff1a4feE8dB225b87f2C223639;
    uint64 public constant PROOF_GRACE = 1 days;
    IDuelStakeToken public immutable token;
    uint8 public immutable tokenDecimals;
    HermesRanked public immutable ranked;

    enum Funding { Empty, Pending, Funded, Incorrect }
    enum Disposition { Open, Refund, Draw, Host, Guest }

    struct Deposit {
        euint64 balance;
        bytes32 fundingProof;
        bytes32 payoutProof;
        Funding funding;
        bool payoutStarted;
        bool paid;
    }

    struct DepositView {
        bytes32 fundingProof;
        bytes32 payoutProof;
        Funding funding;
        bool payoutStarted;
        bool paid;
    }

    struct StakeView {
        uint64 amount;
        uint64 entryDeadline;
        uint64 proofDeadline;
        address host;
        address guest;
        Funding hostFunding;
        Funding guestFunding;
        Disposition outcome;
        bool fundingOpen;
    }

    mapping(uint256 => uint64) public stake;
    mapping(uint256 => uint64) public finalizedAt;
    mapping(uint256 => mapping(address => Deposit)) private deposits;

    error InvalidStakeToken();
    error InvalidStake();
    error InvalidDeposit();
    error InvalidProof();
    error NotRanked();
    error NoClaim();

    event StakeOpened(uint256 indexed duelId, uint64 amount);
    event DepositPending(uint256 indexed duelId, address indexed pilot);
    event DepositChecked(uint256 indexed duelId, address indexed pilot, Funding funding);
    event PayoutPending(uint256 indexed duelId, address indexed pilot);
    event PayoutChecked(uint256 indexed duelId, address indexed pilot, bool paid);

    constructor(address tokenAddress) {
        if (
            (block.chainid != 31337 && (block.chainid != 11155111 || tokenAddress != SEPOLIA_CUSDC)) ||
            tokenAddress.code.length == 0
        ) revert InvalidStakeToken();
        ranked = HermesRanked(msg.sender);
        token = IDuelStakeToken(tokenAddress);
        tokenDecimals = token.decimals();
    }

    function open(uint256 duelId, uint64 amount) external {
        if (msg.sender != address(ranked)) revert NotRanked();
        if (amount == 0 || amount > type(uint64).max / 2 || stake[duelId] != 0) revert InvalidStake();
        stake[duelId] = amount;
        emit StakeOpened(duelId, amount);
    }

    function noteFinalized(uint256 duelId) external {
        if (msg.sender != address(ranked)) revert NotRanked();
        if (stake[duelId] != 0) finalizedAt[duelId] = uint64(block.timestamp);
    }

    function isFunded(uint256 duelId) public view returns (bool) {
        HermesRanked.Challenge memory duel = ranked.getChallenge(duelId);
        return _bothFunded(duelId, duel);
    }

    function getDeposit(uint256 duelId, address pilot) external view returns (DepositView memory) {
        Deposit storage entry = deposits[duelId][pilot];
        return DepositView(entry.fundingProof, entry.payoutProof, entry.funding, entry.payoutStarted, entry.paid);
    }

    function getStake(uint256 duelId) external view returns (StakeView memory) {
        HermesRanked.Challenge memory duel = ranked.getChallenge(duelId);
        return StakeView(
            stake[duelId], duel.entryDeadline, duel.submissionDeadline + PROOF_GRACE,
            duel.creator, duel.invited, deposits[duelId][duel.creator].funding,
            deposits[duelId][duel.invited].funding, _disposition(duelId, duel),
            block.timestamp < duel.entryDeadline
        );
    }

    function disposition(uint256 duelId) public view returns (Disposition) {
        HermesRanked.Challenge memory duel = ranked.getChallenge(duelId);
        return _disposition(duelId, duel);
    }

    // The token supplies the actual receipt, which may be zero after an insufficient-balance attempt.
    function onConfidentialTransferReceived(
        address operator, address from, euint64 actual, bytes calldata data
    ) external nonReentrant returns (ebool accepted) {
        if (msg.sender != address(token) || operator != from || data.length != 32) revert InvalidDeposit();
        uint256 duelId = abi.decode(data, (uint256));
        HermesRanked.Challenge memory duel = ranked.getChallenge(duelId);
        uint64 price = stake[duelId];
        Deposit storage entry = deposits[duelId][from];
        if (
            price == 0 || !_isPilot(duel, from) || block.timestamp >= duel.entryDeadline ||
            entry.funding != Funding.Empty
        ) revert InvalidDeposit();

        // Keep the actual receipt for refunds. Publish only the funding classification.
        entry.balance = FHE.allowThis(actual);
        euint8 classification = FHE.select(
            FHE.eq(actual, price),
            FHE.asEuint8(uint8(Funding.Funded)),
            FHE.select(FHE.eq(actual, uint64(0)), FHE.asEuint8(0), FHE.asEuint8(uint8(Funding.Incorrect)))
        );
        FHE.makePubliclyDecryptable(classification);
        entry.fundingProof = euint8.unwrap(classification);
        entry.funding = Funding.Pending;
        emit DepositPending(duelId, from);

        accepted = FHE.asEbool(true);
        FHE.allowTransient(accepted, address(token));
    }

    function verifyDeposit(
        uint256 duelId, address pilot, bytes calldata clearValues, bytes calldata proof
    ) external {
        Deposit storage entry = deposits[duelId][pilot];
        if (entry.funding != Funding.Pending || entry.payoutStarted ||
            block.timestamp >= ranked.getChallenge(duelId).entryDeadline
        ) revert InvalidDeposit();
        _verify(entry.fundingProof, clearValues, proof);
        uint8 value = abi.decode(clearValues, (uint8));
        if (value == uint8(Funding.Pending) || value > uint8(Funding.Incorrect)) revert InvalidProof();
        if (value == 0) {
            delete deposits[duelId][pilot];
        } else {
            entry.funding = Funding(value);
            delete entry.fundingProof;
        }
        emit DepositChecked(duelId, pilot, Funding(value));
    }

    function claim(uint256 duelId) external nonReentrant {
        Deposit storage entry = deposits[duelId][msg.sender];
        if (entry.funding == Funding.Empty || entry.paid || entry.payoutProof != bytes32(0)) revert NoClaim();
        HermesRanked.Challenge memory duel = ranked.getChallenge(duelId);
        Disposition result = _disposition(duelId, duel);
        if (result == Disposition.Open && entry.funding != Funding.Incorrect) revert NoClaim();
        if (result == Disposition.Host || result == Disposition.Guest) {
            address winner = result == Disposition.Host ? duel.creator : duel.invited;
            if (msg.sender != winner) revert NoClaim();
            if (!entry.payoutStarted) {
                address other = winner == duel.creator ? duel.invited : duel.creator;
                Deposit storage opponent = deposits[duelId][other];
                entry.balance = FHE.allowThis(FHE.add(entry.balance, opponent.balance));
                opponent.balance = euint64.wrap(bytes32(0));
            }
        }

        entry.payoutStarted = true;
        FHE.allowTransient(entry.balance, address(token));
        euint64 paid = token.confidentialTransfer(msg.sender, entry.balance);
        // Debit only what the token actually sent, so even a failed transfer can be retried.
        entry.balance = FHE.allowThis(FHE.sub(entry.balance, paid));
        ebool complete = FHE.eq(entry.balance, uint64(0));
        FHE.makePubliclyDecryptable(complete);
        entry.payoutProof = ebool.unwrap(complete);
        emit PayoutPending(duelId, msg.sender);
    }

    function verifyPayout(
        uint256 duelId, address pilot, bytes calldata clearValues, bytes calldata proof
    ) external {
        Deposit storage entry = deposits[duelId][pilot];
        _verify(entry.payoutProof, clearValues, proof);
        bool paid = abi.decode(clearValues, (bool));
        delete entry.payoutProof;
        if (paid) {
            if (entry.funding == Funding.Incorrect && block.timestamp < ranked.getChallenge(duelId).entryDeadline) {
                delete deposits[duelId][pilot];
            } else {
                entry.paid = true;
            }
        }
        emit PayoutChecked(duelId, pilot, paid);
    }

    function _disposition(uint256 duelId, HermesRanked.Challenge memory duel) private view returns (Disposition) {
        if (stake[duelId] == 0) return Disposition.Open;
        (HermesRanked.ChallengeResult memory result, bool hostScored, bool guestScored) =
            ranked.getChallengeResult(duelId);
        uint64 proofDeadline = duel.submissionDeadline + PROOF_GRACE;
        if (result.status == HermesRanked.ChallengeStatus.Finalized && finalizedAt[duelId] < proofDeadline) {
            return Disposition(uint8(Disposition.Draw) + result.outcome);
        }
        if (block.timestamp < duel.entryDeadline) return Disposition.Open;
        if (!_bothFunded(duelId, duel) || block.timestamp >= proofDeadline ||
            (block.timestamp >= duel.submissionDeadline && !(hostScored && guestScored))
        ) return Disposition.Refund;
        return Disposition.Open;
    }

    function _bothFunded(uint256 duelId, HermesRanked.Challenge memory duel) private view returns (bool) {
        return deposits[duelId][duel.creator].funding == Funding.Funded &&
            deposits[duelId][duel.invited].funding == Funding.Funded;
    }

    function _isPilot(HermesRanked.Challenge memory duel, address pilot) private pure returns (bool) {
        return pilot != address(0) && (pilot == duel.creator || pilot == duel.invited);
    }

    function _verify(bytes32 handle, bytes calldata clearValues, bytes calldata proof) private {
        if (handle == bytes32(0) || clearValues.length != 32) revert InvalidProof();
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = handle;
        FHE.checkSignatures(handles, clearValues, proof);
    }
}
