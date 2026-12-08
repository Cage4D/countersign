/**
 * The agent's tools, defined once for the MCP server (agent-mcp.ts) and the scripted demo (agent-demo.ts).
 *
 * Deliberately NOT tools: revoke, setAgent, setCaps, withdraw. Those are the wallet owner's, and the owner is a
 * human. An agent can spend within its limits and nothing else; it can't raise them, move the money out, or stop the
 * owner from stopping it.
 */
import { z } from "zod";
import { AgentError, type Agent } from "./lib.ts";

const OWNER_NOTE = "The wallet's owner (a human) set these limits; the agent can't change them, withdraw, or undo a revoke.";

export const TOOLS = {
  list_plans: {
    description: "List a merchant's public subscription plans on Countersign (testnet tUSD8): plan id, name, amount per cheque, number of cheques, interval, total. Omit merchantId to list every merchant's plans.",
    input: { merchantId: z.number().int().positive().optional().describe("Merchant id, e.g. 1 for Northwind Hosting") },
    run: (a: Agent, x: { merchantId?: number }) => a.listPlans(x.merchantId),
  },
  get_plan: {
    description: "One plan's details: name, merchant, amount per cheque, how many cheques, how often, and the total the book would commit.",
    input: { planId: z.number().int().positive() },
    run: (a: Agent, x: { planId: number }) => a.getPlan(x.planId),
  },
  wallet_status: {
    description: `The agent's wallet: its agent key, the per-cheque limit, the total limit, how much is committed so far and how much is left, its tUSD8 balance, and the agent's gas. ${OWNER_NOTE}`,
    input: {},
    run: (a: Agent) => a.status(),
  },
  pay_plan: {
    description: `Subscribe to a plan by writing its whole cheque book from the agent's wallet: approves the cheques on the wallet (where the limits are enforced on-chain), signs them, checks them the way the API does, and posts the book. Returns the book id, its page URL and the approval transaction. With dryRun it checks everything and sends nothing. A book over a limit is refused with the reason. ${OWNER_NOTE}`,
    input: { planId: z.number().int().positive(), dryRun: z.boolean().optional().describe("Check only; send nothing") },
    run: (a: Agent, x: { planId: number; dryRun?: boolean }) => a.payPlan(x.planId, { dryRun: x.dryRun }),
  },
  list_my_books: {
    description: "The cheque books this wallet has written, with each cheque's status (upcoming, cashed, cancelled, …) and a link to each book.",
    input: {},
    run: (a: Agent) => a.listMyBooks(),
  },
} as const;

export type ToolName = keyof typeof TOOLS;

/** Run a tool and return what the model reads: JSON on success, one plain line on failure. Never a stack or a key. */
export async function callTool(agent: Agent, name: string, args: unknown): Promise<{ text: string; isError: boolean }> {
  const tool = TOOLS[name as ToolName];
  if (!tool) return { text: `UnknownTool: there's no tool called ${name}`, isError: true };
  const parsed = z.object(tool.input).safeParse(args ?? {});
  if (!parsed.success) return { text: `BadArguments: ${parsed.error.issues.map(i => `${i.path.join(".") || "input"} ${i.message}`).join("; ")}`, isError: true };
  try {
    return { text: JSON.stringify(await (tool.run as (a: Agent, x: unknown) => Promise<unknown>)(agent, parsed.data), null, 2), isError: false };
  } catch (e) {
    if (e instanceof AgentError) return { text: e.message, isError: true };
    const msg = (e as { shortMessage?: string; message?: string })?.shortMessage ?? (e as Error)?.message ?? String(e);
    return { text: `Error: ${msg.split("\n")[0]}`, isError: true };
  }
}
