/**
 * Which SIWE `domain` a sign-in may name: the deployed frontend's host(s) (FRONTEND_ORIGIN may list several,
 * comma-separated, the same list CORS uses) and this API's own host, plus, only when
 * ALLOW_LOCAL_SIWE is on, a local dev frontend (localhost / 127.0.0.1 / [::1] on any port), because `next dev`
 * proxies /v1 here and its messages say localhost:3000.
 * A wallet only produces a localhost-domain message for a page actually served from localhost (MetaMask flags a
 * domain that doesn't match the requesting site), but a production deployment has no reason to accept one, so it's
 * opt-in per deployment.
 */
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/;

function frontendHosts(frontendOrigin: string): string[] {
  return frontendOrigin.split(",").map(s => s.trim()).filter(Boolean).map(o => new URL(o).host);
}

export function siweDomainAllowed(domain: string, frontendOrigin: string, requestHost?: string, allowLocal = false): boolean {
  const hosts = [...frontendHosts(frontendOrigin), requestHost].filter(Boolean);
  return hosts.includes(domain) || (allowLocal && LOCAL.test(domain));
}

export function siweDomainHint(frontendOrigin: string, requestHost?: string, allowLocal = false): string {
  return [...new Set([...frontendHosts(frontendOrigin), requestHost].filter(Boolean)), ...(allowLocal ? ["localhost"] : [])].join(", ");
}
