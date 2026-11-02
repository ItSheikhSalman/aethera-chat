import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createPrivateDirectory, assertPrivateTree, readBoundedFile } from '../../services/whatsapp-bot/protectedFiles.mjs';

const refused = () => { throw new Error('Invalid TURN preparation policy or secret.'); };
function publicIPv4(value) {
  if (typeof value !== 'string' || net.isIP(value) !== 4) return false;
  const [a,b,c] = value.split('.').map(Number);
  return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0 || b === 2)) || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113));
}
export function prepareTurn(policy, secret) {
  const fields = ['host', 'publicIp', 'privateIp', 'relayMinPort', 'relayMaxPort', 'ttlSeconds'];
  if (!policy || Array.isArray(policy) || Object.keys(policy).some(key => !fields.includes(key))) refused();
  const { host, publicIp, privateIp, relayMinPort = 49160, relayMaxPort = 49259, ttlSeconds = 1800 } = policy;
  if (typeof host !== 'string' || host.length > 253 || host !== host.toLowerCase() ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) ||
    /(?:^|\.)(?:localhost|example|invalid|test)(?:\.|$)/.test(host) || !publicIPv4(publicIp)) refused();
  if (privateIp !== undefined && (net.isIP(privateIp) !== 4 || !/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2[0-9]|3[01])\.)/.test(privateIp))) refused();
  if (!Number.isInteger(relayMinPort) || !Number.isInteger(relayMaxPort) || relayMinPort < 49152 || relayMaxPort > 65535 ||
    relayMaxPort < relayMinPort || relayMaxPort - relayMinPort + 1 > 1000 || !Number.isInteger(ttlSeconds) || ttlSeconds < 60 || ttlSeconds > 3600) refused();
  if (typeof secret !== 'string' || !/^[A-Za-z0-9_-]{32,128}$/.test(secret) || /change|replace|example|password/i.test(secret) || new Set(secret).size < 12) refused();
  const denied = ['0.0.0.0-0.255.255.255','10.0.0.0-10.255.255.255','100.64.0.0-100.127.255.255','127.0.0.0-127.255.255.255',
    '169.254.0.0-169.254.255.255','172.16.0.0-172.31.255.255','192.0.0.0-192.0.0.255','192.0.2.0-192.0.2.255',
    '192.168.0.0-192.168.255.255','198.18.0.0-198.19.255.255','198.51.100.0-198.51.100.255',
    '203.0.113.0-203.0.113.255','224.0.0.0-255.255.255.255','::1','::ffff:0:0-::ffff:ffff:ffff',
    '2001:db8::-2001:db8:ffff:ffff:ffff:ffff:ffff:ffff','fc00::-fdff:ffff:ffff:ffff:ffff:ffff:ffff:ffff',
    'fe80::-febf:ffff:ffff:ffff:ffff:ffff:ffff:ffff','ff00::-ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff'];
  const configuration = ['# Generated private coturn configuration; never commit.', 'listening-port=3478', 'tls-listening-port=5349',
    'listening-ip=0.0.0.0', 'external-ip=' + publicIp + (privateIp ? '/' + privateIp : ''), 'realm=' + host,
    'use-auth-secret', 'static-auth-secret=' + secret, 'stale-nonce=600', 'fingerprint', 'no-cli', 'no-multicast-peers',
    'no-tcp-relay', 'no-tlsv1', 'no-tlsv1_1', 'no-dtls', 'cert=/etc/coturn/certs/fullchain.pem', 'pkey=/etc/coturn/certs/privkey.pem',
    'min-port=' + relayMinPort, 'max-port=' + relayMaxPort, 'user-quota=6', 'total-quota=100', 'max-bps=1250000',
    'bps-capacity=12500000', ...denied.map(range => 'denied-peer-ip=' + range),
    'no-stdout-log', 'simple-log', 'log-file=/var/log/coturn/turnserver.log', ''].join('\n');
  const render = `TURN_HOST=${host}\nTURN_REALM=${host}\nTURN_CREDENTIAL_TTL_SECONDS=${ttlSeconds}\nTURN_SHARED_SECRET=${secret}\n`;
  const vercel = `NEXT_PUBLIC_TURN_HOST=${host}\n`;
  return { configuration, render, vercel, manifest: { version: 1, host, tlsRequired: true, sharedSecretIncludedOnlyInPrivateServerFiles: true,
    ports: { udp: [3478], tcp: [3478,5349], relayUdp: [relayMinPort,relayMaxPort] }, ttlSeconds,
    allocationVerified: false, twoNetworkMediaVerified: false, deployed: false } };
}

export async function writeTurnBundle(directory, bundle) {
  await createPrivateDirectory(directory);
  await assertPrivateTree(directory);
  for (const [name, value] of Object.entries({ 'turnserver.conf': bundle.configuration, 'render-turn.env': bundle.render,
    'vercel-turn.env': bundle.vercel, 'manifest.json': JSON.stringify(bundle.manifest,null,2) })) {
    await fs.writeFile(path.join(directory,name),value,{flag:'wx',mode:0o600});
  }
  await assertPrivateTree(directory);
}
async function main() {
  const args = process.argv.slice(2), option = name => { const index=args.indexOf(name);return index<0?undefined:args[index+1]; };
  const policy = JSON.parse((await readBoundedFile(option('--policy'),8192)).toString('utf8'));
  const generate = args.includes('--generate-new-turn-secret');
  if (generate && process.env.TURN_SHARED_SECRET) throw new Error('Refuse replacing an existing TURN secret.');
  const secret = process.env.TURN_SHARED_SECRET || (generate ? crypto.randomBytes(32).toString('hex') : '');
  const bundle = prepareTurn(policy,secret);
  await writeTurnBundle(path.resolve(option('--output')),bundle);
  console.log(JSON.stringify({prepared:true,privateFiles:4,existingSecretPreserved:!generate,newDedicatedTurnSecret:generate,
    deployed:false,allocationVerified:false,host:bundle.manifest.host}));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(() => {
  console.error('TURN preparation refused. Check the explicit host/IP policy, existing secret or generation opt-in, and new private output directory. No secrets logged.');process.exitCode=1;
});
