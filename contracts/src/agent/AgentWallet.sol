// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface ITokenDomain {
    function DOMAIN_SEPARATOR() external view returns (bytes32);
    function transfer(address to, uint256 value) external returns (bool);
}

interface IRegistryCancel {
    function cancel(address from, bytes32 nonce, uint8 v, bytes32 r, bytes32 s) external;
}

/// @title AgentWallet
/// @notice An ERC-1271 payer for Chequebook that an AI agent (or any automated key) can run with a hard spending cap.
///
/// The wallet holds the tUSD8. A human `owner` sets an `agent` key and two caps. The agent writes cheque books through
/// the normal Chequebook API, but a cheque only verifies if the agent first approved it here, on-chain, where the caps
/// are enforced:
///  - `approveCheques` computes each cheque's EIP-3009 `ReceiveWithAuthorization` digest itself, with `to` fixed to the
///    registry. The agent can't approve a transfer to anyone else, or any other kind of signature.
///  - each cheque must be ≤ `perChequeCap`, and everything ever approved (cashed or outstanding) must stay ≤ `totalCap`.
///    A cancelled cheque gives its amount back.
///  - `isValidSignature` accepts a digest only if it was approved AND the signature is the current agent's ECDSA
///    signature over it. So the stored cheque shows who wrote it, and `revoke()` voids every outstanding cheque at once.
contract AgentWallet {
    bytes4 internal constant MAGIC = 0x1626ba7e;
    bytes4 internal constant INVALID = 0xffffffff;
    bytes32 public constant RECEIVE_WITH_AUTHORIZATION_TYPEHASH = keccak256(
        "ReceiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"
    );
    bytes32 public constant CANCEL_AUTHORIZATION_TYPEHASH =
        keccak256("CancelAuthorization(address authorizer,bytes32 nonce)");
    uint256 internal constant HALF_N = 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0;

    struct Cheque {
        uint256 amount;
        uint256 validAfter;
        uint256 validBefore;
        bytes32 nonce;
    }

    ITokenDomain public immutable token;
    address public immutable registry;
    address public owner;
    address public agent;
    uint256 public perChequeCap;
    uint256 public totalCap;
    /// @notice Sum of every approved cheque not cancelled through this wallet (cashed ones stay counted).
    uint256 public committed;
    /// @notice Approved cheque digest → amount (0: not approved).
    mapping(bytes32 => uint256) public approved;
    /// @notice Cheque nonce → its approved digest, so a cancel can give the amount back.
    mapping(bytes32 => bytes32) public digestOf;
    /// @dev The CancelAuthorization digest being submitted by `cancelCheque`, valid only during that call.
    bytes32 private pendingCancel;

    event AgentSet(address indexed agent);
    event CapsSet(uint256 perChequeCap, uint256 totalCap);
    event ChequesApproved(address indexed agent, uint256 count, uint256 total, uint256 committed);
    event ChequeCancelled(bytes32 indexed nonce, uint256 amount);

    error NotOwner();
    error NotAgent();
    error NotOwnerOrAgent();
    error OverChequeCap(uint256 amount, uint256 cap);
    error OverTotalCap(uint256 committed, uint256 cap);
    error ZeroAmount();
    error AlreadyApproved(bytes32 nonce);
    error UnknownCheque(bytes32 nonce);

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(
        address token_,
        address registry_,
        address owner_,
        address agent_,
        uint256 perChequeCap_,
        uint256 totalCap_
    ) {
        token = ITokenDomain(token_);
        registry = registry_;
        owner = owner_;
        agent = agent_;
        perChequeCap = perChequeCap_;
        totalCap = totalCap_;
        emit AgentSet(agent_);
        emit CapsSet(perChequeCap_, totalCap_);
    }

    // ───────────────────────── agent ─────────────────────────

    /// @notice Approve cheques before posting the book to the API. Reverts (approving none) if any cheque breaks a cap.
    function approveCheques(Cheque[] calldata cheques) external {
        if (msg.sender != agent) revert NotAgent();
        uint256 c = committed;
        uint256 sum;
        bytes32 domain = token.DOMAIN_SEPARATOR();
        for (uint256 k; k < cheques.length; ++k) {
            Cheque calldata q = cheques[k];
            if (q.amount == 0) revert ZeroAmount();
            if (q.amount > perChequeCap) revert OverChequeCap(q.amount, perChequeCap);
            if (digestOf[q.nonce] != bytes32(0)) revert AlreadyApproved(q.nonce);
            bytes32 d = chequeDigest(domain, q);
            approved[d] = q.amount;
            digestOf[q.nonce] = d;
            sum += q.amount;
        }
        c += sum;
        if (c > totalCap) revert OverTotalCap(c, totalCap);
        committed = c;
        emit ChequesApproved(msg.sender, cheques.length, sum, c);
    }

    /// @notice Cancel an unused cheque on-chain (through the registry, so Chequebook's indexer sees it) and give its
    ///         amount back to the cap. Reverts if the cheque was already cashed or cancelled.
    function cancelCheque(bytes32 nonce) external {
        if (msg.sender != owner && msg.sender != agent) revert NotOwnerOrAgent();
        bytes32 d = digestOf[nonce];
        if (d == bytes32(0)) revert UnknownCheque(nonce);
        uint256 amount = approved[d];
        pendingCancel = keccak256(
            abi.encodePacked(
                "\x19\x01",
                token.DOMAIN_SEPARATOR(),
                keccak256(abi.encode(CANCEL_AUTHORIZATION_TYPEHASH, address(this), nonce))
            )
        );
        IRegistryCancel(registry).cancel(address(this), nonce, 0, bytes32(0), bytes32(0));
        delete pendingCancel;
        delete approved[d];
        delete digestOf[nonce];
        committed -= amount;
        emit ChequeCancelled(nonce, amount);
    }

    // ───────────────────────── owner ─────────────────────────

    /// @notice Stop the agent: every outstanding cheque stops verifying, so the registry can't cash any of them.
    function revoke() external onlyOwner {
        agent = address(0);
        emit AgentSet(address(0));
    }

    /// @notice Hand the wallet to a new agent key. Cheques the old agent signed stop verifying.
    function setAgent(address agent_) external onlyOwner {
        agent = agent_;
        emit AgentSet(agent_);
    }

    function setCaps(uint256 perChequeCap_, uint256 totalCap_) external onlyOwner {
        perChequeCap = perChequeCap_;
        totalCap = totalCap_;
        emit CapsSet(perChequeCap_, totalCap_);
    }

    function withdraw(address to, uint256 amount) external onlyOwner {
        require(token.transfer(to, amount), "transfer failed");
    }

    // ───────────────────────── ERC-1271 ─────────────────────────

    function isValidSignature(bytes32 hash, bytes calldata signature) external view returns (bytes4) {
        if (hash == pendingCancel && hash != bytes32(0)) return MAGIC; // only while cancelCheque is running
        address a = agent;
        if (a == address(0) || approved[hash] == 0 || signature.length != 65) return INVALID;
        bytes32 r = bytes32(signature[0:32]);
        bytes32 s = bytes32(signature[32:64]);
        uint8 v = uint8(signature[64]);
        if (uint256(s) > HALF_N || (v != 27 && v != 28)) return INVALID;
        return ecrecover(hash, v, r, s) == a ? MAGIC : INVALID;
    }

    /// @notice The tUSD8 digest of a cheque from this wallet to the registry (what the agent signs with EIP-712).
    function chequeDigest(bytes32 domain, Cheque calldata q) public view returns (bytes32) {
        return keccak256(
            abi.encodePacked(
                "\x19\x01",
                domain,
                keccak256(
                    abi.encode(
                        RECEIVE_WITH_AUTHORIZATION_TYPEHASH,
                        address(this),
                        registry,
                        q.amount,
                        q.validAfter,
                        q.validBefore,
                        q.nonce
                    )
                )
            )
        );
    }
}
