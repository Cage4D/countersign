// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Base} from "./Base.t.sol";
import {ChequeRegistry} from "../src/ChequeRegistry.sol";
import {MLDSA65VerifierAdapter} from "../src/pq/MLDSA65VerifierAdapter.sol";
import {AgentWallet} from "../src/agent/AgentWallet.sol";
import {MockFiatToken} from "./mocks/MockFiatToken.sol";

/// The agent-as-payer wallet against the real registry and the FiatToken mock (which, like tUSD8, checks ERC-1271).
contract AgentWalletTest is Base {
    MockFiatToken internal token;
    AgentWallet internal w;
    uint256 internal constant T0 = 1_800_000_000;
    uint256 internal constant AGENT_PK = 0xA6E47;
    uint256 internal constant AMOUNT = 500_000; // 0.5 tUSD8, the plan's amount
    address internal agent = vm.addr(AGENT_PK);
    address internal human = makeAddr("owner");
    uint256 internal planId;

    function setUp() public {
        vm.chainId(CHAIN_ID);
        vm.warp(T0);
        _loadVectors();
        _etchVerifier();
        token = new MockFiatToken();
        adapter = new MLDSA65VerifierAdapter(VERIFIER);
        _deployRegistry(address(token), address(adapter));
        registerM1();
        vm.prank(ADMIN1);
        planId = reg.createPlan(1, AMOUNT, 120, 3, 60, "Starter");
        w = new AgentWallet(address(token), address(reg), human, agent, AMOUNT, 3 * AMOUNT);
        token.mint(address(w), 10 * AMOUNT);
    }

    // ───────────────────────── helpers ─────────────────────────

    function _cheque(uint16 i) internal view returns (AgentWallet.Cheque memory q) {
        (q.validAfter, q.validBefore) = reg.chequeWindow(planId, uint64(T0), i);
        q.amount = AMOUNT;
        q.nonce = reg.chequeNonce(planId, address(w), uint64(T0), i);
    }

    function _book(uint16 n) internal view returns (AgentWallet.Cheque[] memory qs) {
        qs = new AgentWallet.Cheque[](n);
        for (uint16 i; i < n; ++i) qs[i] = _cheque(i);
    }

    function _approve(uint16 n) internal {
        AgentWallet.Cheque[] memory qs = _book(n);
        vm.prank(agent);
        w.approveCheques(qs);
    }

    /// What the agent does off-chain: an ordinary EIP-712 signature over cheque i, with `from` = the wallet.
    function _sign(uint256 key, uint16 i) internal view returns (Sig memory s) {
        AgentWallet.Cheque memory q = _cheque(i);
        (s.v, s.r, s.s) = vm.sign(key, chequeDigest(address(token), address(w), q.amount, q.validAfter, q.validBefore, q.nonce));
    }

    function _cash(uint16 i, Sig memory s) internal returns (bool) {
        vm.warp(T0 + 1 + uint256(i) * 120);
        return reg.tryCash(planId, address(w), uint64(T0), i, s.v, s.r, s.s);
    }

    // ───────────────────────── tests ─────────────────────────

    function test_digest_matches_registry() public view {
        AgentWallet.Cheque memory q = _cheque(1);
        assertEq(
            w.chequeDigest(token.DOMAIN_SEPARATOR(), q),
            chequeDigest(address(token), address(w), q.amount, q.validAfter, q.validBefore, q.nonce)
        );
    }

    function test_approved_and_agent_signed_cheque_cashes() public {
        _approve(3);
        assertEq(w.committed(), 3 * AMOUNT);
        assertTrue(_cash(0, _sign(AGENT_PK, 0)));
        assertEq(token.balanceOf(P1), AMOUNT);
        assertTrue(_cash(1, _sign(AGENT_PK, 1)));
        assertEq(token.balanceOf(P1), 2 * AMOUNT);
    }

    function test_agent_signature_alone_is_not_enough() public {
        Sig memory s = _sign(AGENT_PK, 0); // signed but never approved on-chain, where the caps live
        vm.warp(T0 + 1);
        vm.expectRevert(ChequeRegistry.BadChequeSignature.selector);
        reg.tryCash(planId, address(w), uint64(T0), 0, s.v, s.r, s.s);
    }

    function test_approved_but_signed_by_someone_else() public {
        _approve(1);
        Sig memory s = _sign(0xBAD, 0);
        vm.warp(T0 + 1);
        vm.expectRevert(ChequeRegistry.BadChequeSignature.selector);
        reg.tryCash(planId, address(w), uint64(T0), 0, s.v, s.r, s.s);
    }

    function test_per_cheque_cap() public {
        vm.prank(human);
        w.setCaps(AMOUNT - 1, 10 * AMOUNT);
        AgentWallet.Cheque[] memory qs = _book(1);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(AgentWallet.OverChequeCap.selector, AMOUNT, AMOUNT - 1));
        w.approveCheques(qs);
    }

    function test_total_cap_rejects_the_whole_batch() public {
        vm.prank(human);
        w.setCaps(AMOUNT, 2 * AMOUNT);
        AgentWallet.Cheque[] memory qs = _book(3);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(AgentWallet.OverTotalCap.selector, 3 * AMOUNT, 2 * AMOUNT));
        w.approveCheques(qs);
        assertEq(w.committed(), 0);
        assertEq(w.digestOf(qs[0].nonce), bytes32(0));
    }

    function test_cashed_cheques_stay_counted() public {
        _approve(3);
        _cash(0, _sign(AGENT_PK, 0));
        // A second book on a new start time would need 3 × AMOUNT more: over the lifetime cap.
        AgentWallet.Cheque[] memory more = new AgentWallet.Cheque[](1);
        more[0] = _cheque(0);
        more[0].nonce = reg.chequeNonce(planId, address(w), uint64(T0 + 1000), 0);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(AgentWallet.OverTotalCap.selector, 4 * AMOUNT, 3 * AMOUNT));
        w.approveCheques(more);
    }

    function test_cannot_approve_twice() public {
        _approve(1);
        AgentWallet.Cheque[] memory qs = _book(1);
        vm.prank(agent);
        vm.expectRevert(abi.encodeWithSelector(AgentWallet.AlreadyApproved.selector, qs[0].nonce));
        w.approveCheques(qs);
    }

    function test_only_the_agent_approves() public {
        AgentWallet.Cheque[] memory qs = _book(1);
        vm.prank(human);
        vm.expectRevert(AgentWallet.NotAgent.selector);
        w.approveCheques(qs);
    }

    function test_revoke_voids_every_outstanding_cheque() public {
        _approve(3);
        assertTrue(_cash(0, _sign(AGENT_PK, 0)));
        vm.prank(human);
        w.revoke();
        Sig memory s = _sign(AGENT_PK, 1);
        vm.warp(T0 + 121);
        vm.expectRevert(ChequeRegistry.BadChequeSignature.selector);
        reg.tryCash(planId, address(w), uint64(T0), 1, s.v, s.r, s.s);
        AgentWallet.Cheque[] memory qs = _book(1);
        vm.prank(agent);
        vm.expectRevert(AgentWallet.NotAgent.selector);
        w.approveCheques(qs);
    }

    function test_new_agent_voids_the_old_agents_cheques() public {
        _approve(2);
        vm.prank(human);
        w.setAgent(vm.addr(0xBEEF));
        Sig memory s = _sign(AGENT_PK, 0);
        vm.warp(T0 + 1);
        vm.expectRevert(ChequeRegistry.BadChequeSignature.selector);
        reg.tryCash(planId, address(w), uint64(T0), 0, s.v, s.r, s.s);
    }

    function test_cancel_through_registry_refunds_the_cap() public {
        _approve(3);
        bytes32 nonce = _cheque(2).nonce;
        vm.expectEmit(address(reg));
        emit ChequeRegistry.ChequeCancelled(address(w), nonce);
        vm.prank(agent);
        w.cancelCheque(nonce);
        assertTrue(token.authorizationState(address(w), nonce));
        assertEq(w.committed(), 2 * AMOUNT);
        Sig memory s = _sign(AGENT_PK, 2);
        vm.warp(T0 + 241);
        vm.expectRevert(ChequeRegistry.ChequeUsed.selector);
        reg.tryCash(planId, address(w), uint64(T0), 2, s.v, s.r, s.s);
        vm.prank(human);
        vm.expectRevert(abi.encodeWithSelector(AgentWallet.UnknownCheque.selector, nonce));
        w.cancelCheque(nonce);
    }

    function test_cannot_cancel_a_cashed_cheque() public {
        _approve(1);
        _cash(0, _sign(AGENT_PK, 0));
        bytes32 nonce = _cheque(0).nonce;
        vm.prank(human);
        vm.expectRevert("FiatTokenV2: authorization is used or canceled");
        w.cancelCheque(nonce);
        assertEq(w.committed(), AMOUNT);
    }

    function test_cancel_needs_owner_or_agent() public {
        _approve(1);
        bytes32 nonce = _cheque(0).nonce;
        vm.expectRevert(AgentWallet.NotOwnerOrAgent.selector);
        w.cancelCheque(nonce);
    }

    function test_nothing_else_verifies() public {
        _approve(1);
        // An agent signature over any digest the wallet didn't build (a transfer to the agent, a permit, a cancel)
        // is rejected, so the agent key can't move the funds any other way.
        bytes32 other = keccak256("TransferWithAuthorization to the agent");
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(AGENT_PK, other);
        assertEq(w.isValidSignature(other, abi.encodePacked(r, s, v)), bytes4(0xffffffff));
        bytes32 cancelDigest = keccak256(abi.encodePacked("\x19\x01", token.DOMAIN_SEPARATOR(),
            keccak256(abi.encode(CANCEL_TYPEHASH, address(w), _cheque(0).nonce))));
        (v, r, s) = vm.sign(AGENT_PK, cancelDigest);
        assertEq(w.isValidSignature(cancelDigest, abi.encodePacked(r, s, v)), bytes4(0xffffffff));
        assertEq(w.isValidSignature(bytes32(0), ""), bytes4(0xffffffff));
    }

    function test_only_owner_manages() public {
        vm.startPrank(agent);
        vm.expectRevert(AgentWallet.NotOwner.selector);
        w.setCaps(1e12, 1e12);
        vm.expectRevert(AgentWallet.NotOwner.selector);
        w.setAgent(agent);
        vm.expectRevert(AgentWallet.NotOwner.selector);
        w.withdraw(agent, 1);
        vm.expectRevert(AgentWallet.NotOwner.selector);
        w.revoke();
        vm.stopPrank();
        vm.prank(human);
        w.withdraw(human, AMOUNT);
        assertEq(token.balanceOf(human), AMOUNT);
    }
}
