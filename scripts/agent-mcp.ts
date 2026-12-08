/**
 * MCP server (stdio) with the agent's tools: list_plans, get_plan, wallet_status, pay_plan, list_my_books.
 * The owner's powers (revoke, setAgent, setCaps, withdraw) are not tools: the human keeps the kill switch.
 * Testnet only (Aevum 44005). See docs/INTEGRATION.md §8, "Agents via MCP".
 *
 * env: AGENT_PRIVATE_KEY, AGENT_WALLET (required); RPC_URL, API_BASE, WEB_BASE (optional).
 * stdout is the MCP channel: nothing else is written there, and keys are never logged or returned.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { Address, Hex } from "viem";
import { createAgent } from "./agent/lib.ts";
import { callTool, TOOLS } from "./agent/tools.ts";

export function buildServer(agent: ReturnType<typeof createAgent>) {
  const server = new McpServer({ name: "countersign-agent", version: "1.0.0" });
  for (const [name, t] of Object.entries(TOOLS)) {
    server.registerTool(name, { description: t.description, inputSchema: t.input }, async (args: unknown) => {
      const r = await callTool(agent, name, args);
      return { content: [{ type: "text" as const, text: r.text }], isError: r.isError };
    });
  }
  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { AGENT_PRIVATE_KEY, AGENT_WALLET } = process.env;
  if (!AGENT_PRIVATE_KEY || !AGENT_WALLET) {
    console.error("agent-mcp: set AGENT_PRIVATE_KEY and AGENT_WALLET (the AgentWallet's address)");
    process.exit(1);
  }
  const agent = createAgent({
    agentKey: AGENT_PRIVATE_KEY as Hex, wallet: AGENT_WALLET as Address,
    rpcUrl: process.env.RPC_URL, apiBase: process.env.API_BASE, webBase: process.env.WEB_BASE,
  });
  await buildServer(agent).connect(new StdioServerTransport());
  console.error(`agent-mcp: ready (wallet ${agent.wallet})`);
}
