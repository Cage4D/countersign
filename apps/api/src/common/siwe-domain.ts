/**
 * Which SIWE `domain` a sign-in may name. The deployed frontend's host, this API's own host, and a local dev
 * frontend (localhost / 127.0.0.1 on any port): `next dev` proxies /v1 here, so its messages say localhost:3000.
 * A wallet only produces a localhost-domain message for a page actually served from localhost (MetaMask flags a
 * domain that doesn't match the requesting site), so accepting it doesn't let another site reuse a signature.
 */
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/;

export function siweDomainAllowed(domain: string, frontendOrigin: string, requestHost?: string): boolean {
  const hosts = [new URL(frontendOrigin).host, requestHost].filter(Boolean);
  return hosts.includes(domain) || LOCAL.test(domain);
}

export function siweDomainHint(frontendOrigin: string, requestHost?: string): string {
  return [...new Set([new URL(frontendOrigin).host, requestHost].filter(Boolean)), "localhost"].join(", ");
}
