// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint8, euint16, euint256, externalEuint16} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";

import {HermesWeekly} from "./HermesWeekly.sol";

contract HermesRanked is ZamaEthereumConfig, EIP712, HermesWeekly {
    bytes32 public constant RULESET = keccak256("hermes/strait-run/v1");
    uint64 public constant CHALLENGE_ENTRY_WINDOW = 12 hours;
    uint64 public constant RUN_WINDOW = 5 minutes;
    uint64 public constant MAX_SESSION_TIME = 15 minutes;
    uint8 public constant MAX_ATTEMPTS = 5;
    bytes32 private constant SESSION_TYPEHASH = keccak256(
        "RankedSession(address pilot,address relayer,bytes32 ruleset,bytes32 nonce,uint64 expiresAt,uint8 maxAttempts)"
    );
    bytes32 private constant CHALLENGE_RESULT_V1 = keccak256("hermes/challenge-result/v1");

    enum ChallengeStatus { Unknown, Open, AwaitingProof, Finalized, Expired }

    struct Session {
        address pilot;
        address relayer;
        bytes32 ruleset;
        bytes32 nonce;
        uint64 expiresAt;
        uint8 maxAttempts;
    }

    struct SessionUsage {
        bytes32 digest;
        uint8 attempts;
    }

    struct Challenge {
        address creator;
        address invited;
        uint32 seed;
        uint64 entryDeadline;
        uint64 submissionDeadline;
    }

    struct Run {
        address pilot;
        uint256 challengeId;
        bytes32 ruleset;
        uint32 seed;
        uint64 deadline;
        bytes32 scoreHandle;
        uint256 weekId;
    }

    struct ChallengeResult {
        ChallengeStatus status;
        uint8 outcome;
        bytes32 outcomeHandle;
        bytes32 contextHandle;
    }

    address public immutable relayer;
    address public immutable scoreSubmitter;
    uint256 public challengeCount;
    uint256 public runCount;

    mapping(uint256 => Challenge) private challenges;
    mapping(uint256 => Run) private runs;
    mapping(uint256 => ChallengeResult) private challengeResults;
    mapping(address => mapping(bytes32 => SessionUsage)) public sessionUsage;
    mapping(address => mapping(bytes32 => uint256)) public runByRequest;
    mapping(uint256 => mapping(address => uint256)) public runByChallenge;
    mapping(bytes32 => bool) private consumedScoreInputs;

    error InvalidConfiguration();
    error InvalidInvite();
    error UnknownChallenge();
    error EntriesClosed();
    error NotAPilot();
    error InvalidAuthorization();
    error DuplicateRequest();
    error AlreadyEntered();
    error NonceAlreadyBound();
    error AttemptsExhausted();
    error UnauthorizedSubmitter();
    error UnknownRun();
    error RunExpired();
    error AlreadyScored();
    error InvalidScoreInput();
    error ResultNotPending();
    error InvalidChallengeResult();

    event ChallengeCreated(uint256 indexed challengeId, address indexed creator, address indexed invited);
    event RunCommitted(uint256 indexed runId, uint256 indexed challengeId, address indexed pilot, bytes32 requestId);
    event WeeklyRunCommitted(uint256 indexed runId, uint256 indexed weekId, address indexed pilot, bytes32 requestId);
    event WeeklyScoreRecorded(uint256 indexed runId, uint256 indexed weekId, address indexed pilot);
    event ScoreRecorded(uint256 indexed runId, uint256 indexed challengeId, address indexed pilot);
    event ChallengeResultReady(uint256 indexed challengeId);
    event ChallengeFinalized(uint256 indexed challengeId, uint8 outcome);

    constructor(address startRelayer, address submitter) EIP712("Hermes Ranked", "1") {
        if (startRelayer == address(0) || submitter == address(0) || startRelayer == submitter) {
            revert InvalidConfiguration();
        }
        relayer = startRelayer;
        scoreSubmitter = submitter;
    }

    function createChallenge(address invited) external returns (uint256 challengeId) {
        return _createChallenge(invited);
    }

    function _createChallenge(address invited) internal returns (uint256 challengeId) {
        if (invited == address(0) || invited == msg.sender) revert InvalidInvite();
        challengeId = ++challengeCount;
        uint64 entryDeadline = uint64(block.timestamp) + CHALLENGE_ENTRY_WINDOW;
        // The public seed identifies a reproducible course for both invited pilots.
        uint32 seed = uint32(uint256(keccak256(abi.encode(block.chainid, address(this), challengeId))));
        challenges[challengeId] = Challenge(msg.sender, invited, seed, entryDeadline, entryDeadline + RUN_WINDOW);
        emit ChallengeCreated(challengeId, msg.sender, invited);
    }

    function getChallenge(uint256 challengeId) external view returns (Challenge memory) {
        return challenges[challengeId];
    }

    function getRun(uint256 runId) external view returns (Run memory) {
        return runs[runId];
    }

    function getChallengeResult(uint256 challengeId)
        external view returns (ChallengeResult memory result, bool creatorRecorded, bool invitedRecorded)
    {
        Challenge storage challenge = challenges[challengeId];
        result = challengeResults[challengeId];
        if (challenge.creator == address(0)) return (result, false, false);
        if (result.status == ChallengeStatus.Unknown) {
            result.status = block.timestamp < challenge.submissionDeadline
                ? ChallengeStatus.Open : ChallengeStatus.Expired;
        }
        creatorRecorded = runs[runByChallenge[challengeId][challenge.creator]].scoreHandle != bytes32(0);
        invitedRecorded = runs[runByChallenge[challengeId][challenge.invited]].scoreHandle != bytes32(0);
    }

    function startRun(uint256 challengeId, bytes32 requestId, Session calldata permit, bytes calldata signature)
        external returns (uint256 runId)
    {
        _consumeRankedAttempt(requestId, permit, signature);
        Challenge storage challenge = challenges[challengeId];
        if (challenge.creator == address(0)) revert UnknownChallenge();
        if (block.timestamp >= challenge.entryDeadline) revert EntriesClosed();
        if (permit.pilot != challenge.creator && permit.pilot != challenge.invited) revert NotAPilot();
        if (runByChallenge[challengeId][permit.pilot] != 0) revert AlreadyEntered();
        _checkDuelStart(challengeId);

        runId = _commitRun(permit.pilot, requestId, challengeId, 0, challenge.seed, uint64(block.timestamp) + RUN_WINDOW);
        runByChallenge[challengeId][permit.pilot] = runId;
        emit RunCommitted(runId, challengeId, permit.pilot, requestId);
    }

    function startWeeklyRun(uint256 weekId, bytes32 requestId, Session calldata permit, bytes calldata signature)
        external returns (uint256 runId)
    {
        _consumeRankedAttempt(requestId, permit, signature);
        (uint32 seed, uint64 cutoff) = _registerWeeklyRun(weekId, permit.pilot);
        uint64 deadline = uint64(block.timestamp) + RUN_WINDOW;
        runId = _commitRun(permit.pilot, requestId, 0, weekId, seed, deadline < cutoff ? deadline : cutoff);
        emit WeeklyRunCommitted(runId, weekId, permit.pilot, requestId);
    }

    function _consumeRankedAttempt(bytes32 requestId, Session calldata permit, bytes calldata signature) private {
        if (
            msg.sender != relayer || permit.relayer != msg.sender || permit.ruleset != RULESET ||
            permit.nonce == bytes32(0) || requestId == bytes32(0) || permit.maxAttempts == 0 ||
            permit.maxAttempts > MAX_ATTEMPTS || block.timestamp >= permit.expiresAt ||
            permit.expiresAt > block.timestamp + MAX_SESSION_TIME
        ) revert InvalidAuthorization();

        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(
            SESSION_TYPEHASH, permit.pilot, permit.relayer, permit.ruleset, permit.nonce,
            permit.expiresAt, permit.maxAttempts
        )));
        if (ECDSA.recover(digest, signature) != permit.pilot) revert InvalidAuthorization();

        if (runByRequest[permit.pilot][requestId] != 0) revert DuplicateRequest();
        SessionUsage storage usage = sessionUsage[permit.pilot][permit.nonce];
        if (usage.digest == bytes32(0)) usage.digest = digest;
        else if (usage.digest != digest) revert NonceAlreadyBound();
        if (usage.attempts >= permit.maxAttempts) revert AttemptsExhausted();
        ++usage.attempts;
    }

    function _commitRun(address pilot, bytes32 requestId, uint256 challengeId, uint256 weekId, uint32 seed, uint64 deadline)
        private returns (uint256 runId)
    {
        runId = ++runCount;
        runs[runId] = Run(pilot, challengeId, RULESET, seed, deadline, bytes32(0), weekId);
        runByRequest[pilot][requestId] = runId;
    }

    function recordScore(uint256 runId, externalEuint16 encryptedScore, bytes calldata inputProof) external {
        if (msg.sender != scoreSubmitter) revert UnauthorizedSubmitter();
        Run storage run = runs[runId];
        if (run.pilot == address(0)) revert UnknownRun();
        if (run.scoreHandle != bytes32(0)) revert AlreadyScored();
        if (block.timestamp >= run.deadline) revert RunExpired();
        bytes32 input = externalEuint16.unwrap(encryptedScore);
        // The pinned library also accepts an empty-proof handle, which this entry point disallows.
        if (input == bytes32(0) || inputProof.length == 0 || consumedScoreInputs[input]) revert InvalidScoreInput();
        euint16 score = FHE.fromExternal(encryptedScore, inputProof);
        consumedScoreInputs[input] = true;
        FHE.allowThis(score);
        FHE.allow(score, run.pilot);
        run.scoreHandle = euint16.unwrap(score);
        if (run.weekId == 0) {
            emit ScoreRecorded(runId, run.challengeId, run.pilot);
            _freezeChallengeResult(run.challengeId);
        } else {
            _recordWeeklyBest(run.weekId, run.pilot, runId, score);
            emit WeeklyScoreRecorded(runId, run.weekId, run.pilot);
        }
    }

    function finalizeChallenge(uint256 challengeId, bytes calldata clearValues, bytes calldata proof) external {
        ChallengeResult storage result = challengeResults[challengeId];
        if (result.status != ChallengeStatus.AwaitingProof) revert ResultNotPending();
        if (clearValues.length != 64) revert InvalidChallengeResult();
        (uint8 outcome, uint256 context) = abi.decode(clearValues, (uint8, uint256));
        if (outcome > 2 || context != _challengeContext(challengeId)) revert InvalidChallengeResult();
        bytes32[] memory handles = new bytes32[](2);
        handles[0] = result.outcomeHandle;
        handles[1] = result.contextHandle;
        FHE.checkSignatures(handles, clearValues, proof);
        result.outcome = outcome;
        result.status = ChallengeStatus.Finalized;
        _afterDuelFinalized(challengeId);
        emit ChallengeFinalized(challengeId, outcome);
    }

    function _checkDuelStart(uint256 challengeId) internal view virtual {}

    function _afterDuelFinalized(uint256 challengeId) internal virtual {}

    function _freezeChallengeResult(uint256 challengeId) private {
        Challenge storage challenge = challenges[challengeId];
        bytes32 creatorScore = runs[runByChallenge[challengeId][challenge.creator]].scoreHandle;
        bytes32 invitedScore = runs[runByChallenge[challengeId][challenge.invited]].scoreHandle;
        if (creatorScore == bytes32(0) || invitedScore == bytes32(0)) return;

        euint16 creator = euint16.wrap(creatorScore);
        euint16 invited = euint16.wrap(invitedScore);
        // Score comparisons stay encrypted. Only the final winner/draw code is public.
        euint8 outcome = FHE.select(
            FHE.gt(creator, invited),
            FHE.asEuint8(1),
            FHE.select(FHE.gt(invited, creator), FHE.asEuint8(2), FHE.asEuint8(0))
        );
        euint256 context = FHE.asEuint256(_challengeContext(challengeId));
        FHE.allowThis(outcome);
        FHE.allowThis(context);
        FHE.makePubliclyDecryptable(outcome);
        FHE.makePubliclyDecryptable(context);
        challengeResults[challengeId] =
            ChallengeResult(ChallengeStatus.AwaitingProof, 0, euint8.unwrap(outcome), euint256.unwrap(context));
        emit ChallengeResultReady(challengeId);
    }

    function _challengeContext(uint256 challengeId) private view returns (uint256) {
        return uint256(keccak256(abi.encode(block.chainid, address(this), CHALLENGE_RESULT_V1, challengeId)));
    }
}
