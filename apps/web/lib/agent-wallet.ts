import { parseAbi } from "viem";

/** The parts of AgentWallet (contracts/src/agent/AgentWallet.sol) the /agent page reads, and the owner's revoke(). */
export const agentWalletAbi = parseAbi([
  "function owner() view returns (address)",
  "function agent() view returns (address)",
  "function perChequeCap() view returns (uint256)",
  "function totalCap() view returns (uint256)",
  "function committed() view returns (uint256)",
  "function revoke()",
]);
