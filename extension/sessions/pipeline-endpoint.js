// Public cloud pipeline used by default across all networks.
export const PUBLIC_PIPELINE_WS = 'wss://dtug20--textone-pipeline-serve.modal.run/stream';

// Cleartext WS is allowed only for loopback or the dedicated LAN gateway (192.168.1.198:18802).
export function pipelineEndpoint(value) {
  const url = new URL(value);
  if (url.username || url.password || url.hash) throw new Error('Địa chỉ pipeline không được chứa mật khẩu hoặc fragment.');
  const allowedWs = url.protocol === 'ws:' && (
    url.hostname === 'localhost'
    || url.hostname === '127.0.0.1'
    || (url.hostname === '192.168.1.198' && url.port === '18802')
  );
  if (url.protocol !== 'wss:' && !allowedWs) {
    throw new Error('Dùng WSS, ws://192.168.1.198:18802 hoặc ws://localhost.');
  }
  return url;
}

export function pipelinePermission(value) {
  const url = pipelineEndpoint(value);
  return `${url.protocol === 'wss:' ? 'https:' : 'http:'}//${url.host}/*`;
}

/**
 * Resolve the WebSocket endpoint cleanly for both public users and local dev:
 * 1. Explicit overrideUrl wins if provided.
 * 2. A public WSS endpoint returned by the server is used directly without
 *    probing private LAN or localhost addresses (avoids Chrome PNA / connection errors).
 * 3. A local/LAN ws:// endpoint returned by a local dev server is probed once;
 *    if unreachable, falls back seamlessly to PUBLIC_PIPELINE_WS.
 * 4. If the server omitted an endpoint, falls back to PUBLIC_PIPELINE_WS.
 */
export async function resolvePipelineEndpoint({
  serverEndpoint = '',
  overrideUrl = '',
  fetchImpl = globalThis.fetch,
  debug = () => {},
  probeTimeoutMs = 1200,
} = {}) {
  if (overrideUrl) return pipelineEndpoint(overrideUrl);
  if (serverEndpoint) {
    const parsed = pipelineEndpoint(serverEndpoint);
    if (parsed.protocol === 'wss:') return parsed;
    if (typeof fetchImpl === 'function') {
      const healthUrl = `http://${parsed.host}/health`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), probeTimeoutMs);
      try {
        const res = await fetchImpl(healthUrl, { signal: controller.signal, cache: 'no-store' });
        debug('pipeline:local-probe', { url: healthUrl, status: res.status });
        if (res.ok) return parsed;
      } catch (error) {
        debug('pipeline:local-probe', { url: healthUrl, error: String(error?.message || error) });
      } finally {
        clearTimeout(timer);
      }
    }
  }
  return pipelineEndpoint(PUBLIC_PIPELINE_WS);
}
