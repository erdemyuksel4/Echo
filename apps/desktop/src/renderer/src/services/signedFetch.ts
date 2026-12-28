import { signingTime } from './serverClock';

/**
 * Builds Ed25519-signed authentication headers for protected Echo HTTP endpoints.
 * Signature payload format: `echo-auth|<target>|<ts>`
 */
export async function getSignedAuthHeaders(target: string): Promise<Record<string, string>> {
  const ts = await signingTime();
  const signed = await window.echoApi?.signAuth(target, ts);
  if (!signed) {
    return {};
  }
  return {
    'X-Echo-User-Id': signed.userId,
    'X-Echo-Pubkey': signed.pubkey,
    'X-Echo-Ts': String(ts),
    'X-Echo-Sig': signed.sig,
  };
}
