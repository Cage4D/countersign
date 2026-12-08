/**
 * The live agent-as-payer run on Aevum (docs/INTEGRATION.md §8), shown on the home page. Static, so the page makes no
 * requests for it; e2e/home-agent.spec.ts checks it against the live API. Update with
 * deployments/aevum-44005/agent-wallet.json when the wallet or the run changes.
 */
export const AGENT_RUN = {
  wallet: "0x3D8B23FB93Ff1dd571cba4592B85e858467b6B70",
  perCheque: "0.50",
  total: "1.50",
  book: "cmxe7e8kh000007le4hn5ifge",
  plan: "Northwind Hosting · Starter",
  approveTx: "0xae3a7f41e1230fc11611f6e2282ac5bdf9ff5f7598b0dcc2701d5cd6d2d8d83d",
  cheques: 3,
} as const;
