'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import AppNav from '@/components/AppNav';
export default function StatusPage() {
  const [check, setCheck] = useState(null), [busy, setBusy] = useState(false), [capabilities, setCapabilities] = useState(null);
  const controller = useRef(null);
  const refresh = useCallback(async () => {
    controller.current?.abort();
    const request = new AbortController(); controller.current = request;
    setBusy(true); const start = performance.now();
    const timer = setTimeout(() => request.abort(), 10000);
    try {
      const response = await fetch('/api/status', { cache: 'no-store', signal: request.signal });
      if (!response.ok) throw new Error('endpoint_unavailable');
      const data = await response.json();
      if (!['operational', 'degraded', 'unavailable', 'unknown'].includes(data.status) || !Array.isArray(data.services)) throw new Error('invalid_status');
      if (controller.current === request) setCheck({ state: data.status, latency: Math.round(performance.now() - start), at: new Date().toISOString(), serverAt: data.timestamp, services: data.services });
    } catch {
      if (controller.current === request) setCheck({ state: 'unavailable', at: new Date().toISOString(), services: [] });
    } finally { clearTimeout(timer); if (controller.current === request) setBusy(false); }
  }, []);
  useEffect(() => {
    setCapabilities({ webrtc: typeof RTCPeerConnection !== 'undefined', media: typeof RTCRtpScriptTransform !== 'undefined' && typeof Worker !== 'undefined', secure: window.isSecureContext });
    refresh(); const timer = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 30000);
    return () => { clearInterval(timer); const pending = controller.current; controller.current = null; pending?.abort(); };
  }, [refresh]);
  const labels = { operational: 'Operational', degraded: 'Degraded', unavailable: 'Unavailable', unknown: 'Unknown / Not tested' };
  const services = check?.services?.length ? check.services : [
    { id: 'rest_api', name: 'Application status endpoint', status: check ? 'unavailable' : 'unknown', detail: 'Measured from this browser.' },
    { id: 'signaling', name: 'WebSocket signaling', status: 'unknown', detail: 'Separate service; no probe performed.' },
    { id: 'stun_turn', name: 'STUN / TURN connectivity', status: 'unknown', detail: 'No connectivity probe performed.' },
  ];
  return <div className="service-page"><AppNav section="Status"/><main id="main-content" className="service-main"><div className="service-heading"><div><span className="section-kicker">SERVICE STATUS</span><h1>What we can verify.</h1><p>Last browser check: {check ? <time dateTime={check.at}>{check.at}</time> : 'Not checked yet'}.</p></div><button className="product-button secondary" onClick={refresh} disabled={busy}>{busy ? 'Checking...' : 'Refresh status'}</button></div>
    <section className="service-summary" aria-live="polite"><div><h2>{labels[check?.state || 'unknown']}</h2><p>This checks the application status endpoint only. It does not certify other API workflows, signaling, TURN, payments or storage. No historical uptime is collected here.</p></div></section>
    <div className="service-measures"><article><span>Endpoint round trip</span><strong>{check?.latency !== undefined ? check.latency + ' ms' : 'Not measured'}</strong><small>This browser and this request only</small></article><article><span>Secure context</span><strong>{capabilities ? capabilities.secure ? 'Available' : 'Unavailable' : 'Not checked'}</strong><small>HTTPS or trusted local context</small></article><article><span>WebRTC API</span><strong>{capabilities ? capabilities.webrtc ? 'Available' : 'Unavailable' : 'Not checked'}</strong><small>API presence is not connectivity</small></article></div>
    <section className="service-list" aria-label="Service checks">{services.map(service => <article key={service.id}><div><h3>{service.name}</h3><p>{service.detail}</p></div><span className={'status-pill ' + (service.status === 'operational' ? 'success' : '')}>{labels[service.status] || labels.unknown}</span></article>)}</section>
    <p className="service-detail">Encoded frame transform support: {capabilities ? capabilities.media ? 'Available in this browser' : 'Unavailable in this browser' : 'Not checked'}. Calls require this support on both peers, a reachable worker and user permissions. Capability detection is not a successful call test.</p><p className="service-detail">Visible pages refresh every 30 seconds. Standard chat uses session history by default; optional SDK storage has separate policies. See <Link href="/docs/deployment">deployment requirements</Link> and <Link href="/docs/troubleshooting">troubleshooting</Link>.</p>
  </main></div>;
}
