// ============================================================
// MUVLK Phase 6 — ICE Configuration
// Centralized ICE server config. No scattered hardcoded servers.
// ============================================================

import { ConnectionMode } from './transportTypes.js';

/**
 * Default MUVLK STUN/TURN endpoints (from environment/configuration).
 * No OpenRelay. No public TURN credentials. When no STUN/TURN host is
 * configured, DIRECT mode falls back to one public STUN server
 * (DEFAULT_PUBLIC_STUN_URL) so peers on different networks can find their
 * public address. Owner decision (2026-12-15): rooms must work without a
 * self-hosted coturn. Set NEXT_PUBLIC_STUN_URL or NEXT_PUBLIC_TURN_HOST to
 * replace it. RELAY_ONLY and LAN_ONLY never use it.
 *
 * Next.js only inlines NEXT_PUBLIC_* values into browser bundles when the code
 * reads the exact expression process.env.NEXT_PUBLIC_NAME. Optional chaining
 * (process.env?.NAME) or a typeof-process guard is not replaced, which left
 * these settings undefined in the browser. Each read is a literal expression,
 * wrapped so plain browsers without a process global do not throw.
 */
const DEFAULT_PUBLIC_STUN_URL = 'stun:stun.l.google.com:19302';

function readPublicIceEnv() {
  const env = { stunUrl: '', turnUrl: '', turnHost: '' };
  try { env.stunUrl = process.env.NEXT_PUBLIC_STUN_URL || ''; } catch { /* no process global */ }
  try { env.turnUrl = process.env.NEXT_PUBLIC_TURN_URL || ''; } catch { /* no process global */ }
  try { env.turnHost = process.env.NEXT_PUBLIC_TURN_HOST || ''; } catch { /* no process global */ }
  if (!env.turnHost && typeof window !== 'undefined' && window.__MUVLK_CONFIG__?.turnHost) {
    env.turnHost = window.__MUVLK_CONFIG__.turnHost;
  }
  return env;
}

function getMuvlkStunUrls() {
  const env = readPublicIceEnv();
  if (env.stunUrl) return [env.stunUrl];
  if (env.turnHost) return [`stun:${env.turnHost}:3478`];
  // Without a configured host, use the public default. (The old fallback,
  // stun:<website host>:3478, pointed at the web host, which runs no STUN
  // server, so cross-network peers never got a public candidate.)
  return [DEFAULT_PUBLIC_STUN_URL];
}

function getMuvlkTurnUrls() {
  const env = readPublicIceEnv();
  if (env.turnUrl) return [env.turnUrl];
  if (env.turnHost) {
    return [
      `turn:${env.turnHost}:3478?transport=udp`,
      `turn:${env.turnHost}:3478?transport=tcp`,
      `turns:${env.turnHost}:5349?transport=tcp`,
    ];
  }
  // Dev fallback
  return [
    'turn:localhost:3478?transport=udp',
    'turn:localhost:3478?transport=tcp',
  ];
}

/**
 * Build RTCConfiguration for a given connection mode.
 *
 * @param {string} mode - ConnectionMode value
 * @param {object} [turnCredentials] - { username, credential, urls, expiresAt }
 * @returns {RTCConfiguration}
 */
export function getIceConfig(mode, turnCredentials = null) {
  switch (mode) {
    case ConnectionMode.DIRECT:
      return buildDirectConfig(turnCredentials);
    case ConnectionMode.RELAY_ONLY:
      return buildRelayOnlyConfig(turnCredentials);
    case ConnectionMode.MANUAL:
      return buildManualConfig(turnCredentials);
    case ConnectionMode.LAN_ONLY:
      return buildLanOnlyConfig();
    default:
      throw new Error(`Unknown connection mode: ${mode}`);
  }
}

function buildDirectConfig(creds) {
  const stunUrls = getMuvlkStunUrls();
  const iceServers = stunUrls.length ? [{ urls: stunUrls }] : [];
  if (creds) {
    iceServers.push({
      urls: creds.urls || getMuvlkTurnUrls(),
      username: creds.username,
      credential: creds.credential,
    });
  }
  return {
    iceServers,
    iceTransportPolicy: 'all',
    bundlePolicy: 'max-bundle',
    rtcpMuxPolicy: 'require',
    iceCandidatePoolSize: 2,
    // Script transforms attach only when negotiated; legacy insertable streams
    // buffer all media indefinitely unless both pipelines are explicitly wired.
  };
}

function buildRelayOnlyConfig(creds) {
  if (!creds) {
    throw new Error(
      'Relay-only mode requires TURN credentials. ' +
      'Connection MUST fail if TURN is unavailable (fail closed).'
    );
  }
  return {
    iceServers: [
      {
        urls: creds.urls || getMuvlkTurnUrls(),
        username: creds.username,
        credential: creds.credential,
      },
    ],
    iceTransportPolicy: 'relay',
    bundlePolicy: 'max-bundle',
    rtcpMuxPolicy: 'require',
    iceCandidatePoolSize: 0,
    // Script transforms attach only when negotiated; legacy insertable streams
    // buffer all media indefinitely unless both pipelines are explicitly wired.
  };
}

function buildManualConfig(creds) {
  // Manual mode may still use STUN/TURN for NAT traversal
  const stunUrls = getMuvlkStunUrls();
  const iceServers = stunUrls.length ? [{ urls: stunUrls }] : [];
  if (creds) {
    iceServers.push({
      urls: creds.urls || getMuvlkTurnUrls(),
      username: creds.username,
      credential: creds.credential,
    });
  }
  return {
    iceServers,
    iceTransportPolicy: 'all',
    bundlePolicy: 'max-bundle',
    rtcpMuxPolicy: 'require',
    iceCandidatePoolSize: 2,
    // Script transforms attach only when negotiated; legacy insertable streams
    // buffer all media indefinitely unless both pipelines are explicitly wired.
  };
}

function buildLanOnlyConfig() {
  // True zero-infrastructure: no STUN, no TURN, no signaling server
  return {
    iceServers: [],
    iceTransportPolicy: 'all',
    bundlePolicy: 'max-bundle',
    rtcpMuxPolicy: 'require',
    iceCandidatePoolSize: 0,
    // Script transforms attach only when negotiated; legacy insertable streams
    // buffer all media indefinitely unless both pipelines are explicitly wired.
  };
}

// ---- Relay Verification (Correction #11) ----

/**
 * Inspect the selected ICE candidate pair to determine actual connection type.
 * iceTransportPolicy: 'relay' alone is NOT sufficient evidence.
 *
 * @param {RTCPeerConnection} pc
 * @returns {Promise<{ connectionType: 'DIRECT'|'RELAYED'|'UNKNOWN', localCandidateType: string, remoteCandidateType: string, localAddress: null, remoteAddress: null }>}
 */
export async function verifyConnectionType(pc) {
  const result = {
    connectionType: 'UNKNOWN',
    localCandidateType: 'unknown',
    remoteCandidateType: 'unknown',
    // Never expose raw IP addresses
    localAddress: null,
    remoteAddress: null,
  };

  try {
    const stats = await pc.getStats();
    let selectedPairId = null;

    // Find the selected candidate pair
    for (const [, report] of stats) {
      if (report.type === 'transport' && report.selectedCandidatePairId) {
        selectedPairId = report.selectedCandidatePairId;
        break;
      }
    }

    if (!selectedPairId) {
      // Fallback: look for nominated pair
      for (const [id, report] of stats) {
        if (report.type === 'candidate-pair' && report.nominated && report.state === 'succeeded') {
          selectedPairId = report.id || id;
          break;
        }
      }
    }

    if (!selectedPairId) return result;

    // Get the candidate pair
    const pair = stats.get(selectedPairId);
    if (!pair) return result;

    if (pair.currentRoundTripTime !== undefined) {
      result.rttMs = Math.round(pair.currentRoundTripTime * 1000);
    }

    // Get local and remote candidates
    const localCandidate = stats.get(pair.localCandidateId);
    const remoteCandidate = stats.get(pair.remoteCandidateId);

    if (localCandidate) {
      result.localCandidateType = localCandidate.candidateType || 'unknown';
    }
    if (remoteCandidate) {
      result.remoteCandidateType = remoteCandidate.candidateType || 'unknown';
    }

    // Determine connection type
    if (result.localCandidateType === 'relay' || result.remoteCandidateType === 'relay') {
      result.connectionType = 'RELAYED';
    } else if (
      result.localCandidateType === 'host' ||
      result.localCandidateType === 'srflx' ||
      result.localCandidateType === 'prflx'
    ) {
      result.connectionType = 'DIRECT';
    }
  } catch (err) {
    // Stats API may not be available in all contexts
    console.warn('[ICEConfig] Connection type verification failed:', err.message);
  }

  return result;
}

/**
 * Validate that no prohibited public infrastructure references exist
 * in an ICE configuration object.
 *
 * @param {RTCConfiguration} config
 * @throws {Error} if prohibited references found
 */
export function auditIceConfig(config) {
  const prohibited = [
    ['stun', 'cloudflare', 'com'].join('.'),
    ['openrelay', 'metered', 'ca'].join('.'),
    ['0', 'peerjs', 'com'].join('.'),
    ['open', 'relay', 'project'].join(''),
  ];

  const serialized = JSON.stringify(config).toLowerCase();
  for (const term of prohibited) {
    if (serialized.includes(term.toLowerCase())) {
      throw new Error(`Prohibited ICE reference detected: ${term}`);
    }
  }
}
