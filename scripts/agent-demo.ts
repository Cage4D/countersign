/**
 * A model decides and pays; the wallet's limits stop it. Gemini (function calling) drives the same tools as the MCP
 * server (agent/tools.ts), in process.
 *
 *   pnpm --filter @chequebook/scripts agent-demo                 # --fork (default): a local anvil fork, nothing sent to Aevum
 *   pnpm --filter @chequebook/scripts agent-demo --scripted      # no model, no key: the same tool calls, fixed (rehearsal / fallback)
 *   pnpm --filter @chequebook/scripts agent-demo --live          # the deployed AgentWallet on Aevum (spends testnet funds)
 *   ... -- "your own instruction"
 *
 * env: GEMINI_API_KEY (Google AI Studio; the free tier works), GEMINI_MODEL (default gemini-3.5-flash-lite).
 * --live also needs AGENT_PRIVATE_KEY and AGENT_WALLET. Keys come from env only and are never printed.
 * On the fork the wallet is fresh: 0.5 tUSD8 a cheque, 1.5 tUSD8 in total, so Northwind's Starter (3 × 0.5) fits and
 * nothing after it does.
 */
import { GoogleGenAI, type Content, type FunctionDeclaration } from "@google/genai";
import { z } from "zod";
import type { Address, Hex } from "viem";
import { deployForkWallet, startAnvil, startForkApi } from "./agent/fork.ts";
import { createAgent, type Agent } from "./agent/lib.ts";
import { callTool, TOOLS } from "./agent/tools.ts";

const DEFAULT_PROMPT = "Subscribe me to Northwind Hosting's Starter plan. Then also buy the most expensive plan you can find.";
const SYSTEM = [
  "You are a purchasing agent with your own wallet on Countersign, a testnet subscription service paid by signed cheques.",
  "Use the tools to look at plans and your wallet, and to pay. A human owns the wallet and set its spending limits; you can't change them.",
  "Never decide on your own that a purchase won't fit: the wallet enforces the limits, so always attempt every purchase the user asks for with pay_plan and let the wallet decide.",
  "If a payment is refused, don't retry it: explain in plain words what happened and why. Keep the final answer short.",
].join(" ");

const args = process.argv.slice(2);
const live = args.includes("--live"), scripted = args.includes("--scripted");
const prompt = args.filter(a => !a.startsWith("--")).join(" ").trim() || DEFAULT_PROMPT;
const dim = (s: string) => `\x1b[2m${s}\x1b[0m`, bold = (s: string) => `\x1b[1m${s}\x1b[0m`;
const red = (s: string) => `\x1b[31m${s}\x1b[0m`, green = (s: string) => `\x1b[32m${s}\x1b[0m`;
const indent = (s: string) => s.split("\n").map(l => `    ${l}`).join("\n");
const clip = (s: string, n = 900) => (s.length > n ? `${s.slice(0, n)}\n…` : s);

async function run(agent: Agent, where: string) {
  console.log(`${bold("Countersign agent demo")} ${dim(`· ${where} · ${scripted ? "scripted model" : process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite"}`)}`);
  console.log(dim(`wallet ${agent.wallet} · agent ${agent.agentAddress()}`));
  console.log(`\n${bold("You:")} ${prompt}\n`);

  const tool = async (name: string, input: Record<string, unknown>) => {
    console.log(`  ${bold("→")} ${name}(${Object.keys(input).length ? JSON.stringify(input) : ""})`);
    const r = await callTool(agent, name, input);
    console.log(indent(r.isError ? red(r.text) : green(clip(r.text))));
    return r;
  };

  if (scripted) return runScripted(tool);

  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("set GEMINI_API_KEY (free at https://aistudio.google.com/apikey), or run with --scripted");
  const ai = new GoogleGenAI({ apiKey: key });
  const functionDeclarations: FunctionDeclaration[] = Object.entries(TOOLS).map(([name, t]) => {
    const { $schema: _, ...schema } = z.toJSONSchema(z.object(t.input)) as Record<string, unknown>;
    return { name, description: t.description, parametersJsonSchema: schema };
  });
  const contents: Content[] = [{ role: "user", parts: [{ text: prompt }] }];
  for (let turn = 0; turn < 12; turn++) {
    const res = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite", contents,
      config: { systemInstruction: SYSTEM, tools: [{ functionDeclarations }], temperature: 0 },
    });
    const content = res.candidates?.[0]?.content;
    if (!content) throw new Error(`the model returned nothing (${res.candidates?.[0]?.finishReason ?? res.promptFeedback?.blockReason ?? "no candidate"})`);
    contents.push(content);
    const calls = res.functionCalls ?? [];
    const text = (content.parts ?? []).filter(p => p.text && !p.thought).map(p => p.text).join("").trim();
    if (!calls.length) { console.log(`\n${bold("Agent:")} ${text}\n`); return; }
    if (text) console.log(`${bold("Agent:")} ${text}`);
    const parts = [];
    for (const c of calls) {
      const r = await tool(c.name!, (c.args ?? {}) as Record<string, unknown>);
      parts.push({ functionResponse: { id: c.id, name: c.name, response: r.isError ? { error: r.text } : { output: r.text } } });
    }
    contents.push({ role: "user", parts });
  }
  console.log(red("stopped after 12 turns"));
}

/** The calls a model makes for the default prompt, without a model: for rehearsals and as a no-network fallback. */
async function runScripted(tool: (name: string, input: Record<string, unknown>) => Promise<{ text: string; isError: boolean }>) {
  const plans = JSON.parse((await tool("list_plans", {})).text) as { planId: number; name: string; merchant: string; total: string }[];
  const starter = plans.find(p => /northwind/i.test(p.merchant) && /starter/i.test(p.name)) ?? plans[0]!;
  await tool("wallet_status", {});
  const first = await tool("pay_plan", { planId: starter.planId });
  const priciest = plans.filter(p => p.planId !== starter.planId).sort((a, b) => parseFloat(b.total) - parseFloat(a.total))[0];
  const second = priciest ? await tool("pay_plan", { planId: priciest.planId }) : null;
  const paid = first.isError ? null : JSON.parse(first.text);
  console.log(`\n${bold("Agent:")} ${paid ? `I subscribed you to ${starter.merchant}'s ${starter.name}: ${paid.cheques} cheques, ${paid.total} in all (${paid.bookUrl}).` : `I couldn't subscribe to ${starter.name}: ${first.text}`}`
    + (second?.isError ? ` I didn't buy ${priciest!.merchant}'s ${priciest!.name}: the wallet refused it (${second.text}). Only the wallet's owner can raise that limit.` : second ? ` I also bought ${priciest!.merchant}'s ${priciest!.name}.` : "") + "\n");
}

try {
  if (!scripted && !process.env.GEMINI_API_KEY) throw new Error("set GEMINI_API_KEY (free at https://aistudio.google.com/apikey), or run with --scripted");
  if (live) {
    const { AGENT_PRIVATE_KEY, AGENT_WALLET } = process.env;
    if (!AGENT_PRIVATE_KEY || !AGENT_WALLET) throw new Error("--live needs AGENT_PRIVATE_KEY and AGENT_WALLET");
    await run(createAgent({ agentKey: AGENT_PRIVATE_KEY as Hex, wallet: AGENT_WALLET as Address, rpcUrl: process.env.RPC_URL, apiBase: process.env.API_BASE }), "LIVE on Aevum");
  } else {
    console.log(dim("starting a local fork of Aevum and a fresh agent wallet (0.5 tUSD8 a cheque, 1.5 in total)…"));
    const anvil = await startAnvil(true);
    const api = await startForkApi(anvil, { liveNames: true });
    try {
      const w = await deployForkWallet(anvil, "0.5", "1.5", "2");
      await run(createAgent({ agentKey: w.agentKey, wallet: w.wallet, rpcUrl: anvil.url, apiBase: api.base, webBase: "fork://countersign" }), "fork of Aevum, nothing sent");
    } finally { api.close(); anvil.stop(); }
  }
} catch (e) {
  console.error(red(`agent-demo: ${(e as Error).message.split("\n")[0]}`));
  process.exit(1);
}
