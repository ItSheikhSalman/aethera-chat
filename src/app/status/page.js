'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import AppNav from '@/components/AppNav';
import ProductIcon from '@/components/ProductIcon';
export default function StatusPage() {
  const [check,setCheck] = useState(null), [busy,setBusy] = useState(false), [capabilities,setCapabilities] = useState(null);
  const refresh = useCallback(async()=>{
    setBusy(true);const start=performance.now();
    try{const response=await fetch('/api/status',{cache:'no-store',signal:AbortSignal.timeout(10000)});if(!response.ok)throw new Error('Server returned '+response.status);await response.json();setCheck({ok:true,latency:Math.round(performance.now()-start),at:new Date().toLocaleTimeString()});}
    catch(error){setCheck({ok:false,error:error.message,at:new Date().toLocaleTimeString()});}finally{setBusy(false);}
  },[]);
  useEffect(()=>{setCapabilities({webrtc:typeof RTCPeerConnection!=='undefined',media:typeof RTCRtpScriptTransform!=='undefined',secure:window.isSecureContext});refresh();const timer=setInterval(refresh,30000);return()=>clearInterval(timer);},[refresh]);
  return <div className="service-page"><AppNav section="Status"/><main className="service-main"><div className="service-heading"><div><span className="section-kicker">SERVICE STATUS</span><h1>How things are running.</h1><p>Live checks from your browser. Last checked {check?.at||'just now'}.</p></div><button className="product-button secondary" onClick={refresh} disabled={busy}><ProductIcon name="refresh" size={16}/>{busy?'Checking...':'Refresh status'}</button></div>
    <section className="service-summary" aria-live="polite"><ProductIcon name={check?.ok?'shield':'info'} size={32}/><div><h2>{!check?'Checking the application...':check.ok?'The application is responding.':'The application could not be reached.'}</h2><p>{check?.error||'This check measures this application server. Signaling and TURN availability are verified when a room connects.'}</p></div></section>
    <div className="service-measures"><article><span>API round trip</span><strong>{check?.ok?check.latency+' ms':'Unavailable'}</strong><small>Measured from this browser</small></article><article><span>Connection security</span><strong>{capabilities?capabilities.secure?'Secure':'Requires HTTPS':'Checking'}</strong><small>Browser secure-context check</small></article><article><span>WebRTC support</span><strong>{capabilities?capabilities.webrtc?'Supported':'Unavailable':'Checking'}</strong><small>Camera, calls and peer connections</small></article></div>
    <div className="section-title"><h2>Services & capabilities</h2></div><section className="service-list">{[
      ['Application API','Room access, account sessions and billing endpoints.',check?.ok?'Responding':check?'Unreachable':'Checking'],
      ['Signaling','Helps participants find each other. Tested when you connect to a room.','Not probed'],
      ['TURN relay','Needed when direct connections are blocked. Requires operator configuration.','Not probed'],
      ['Additional call encryption','Per-frame encryption through browser script transforms. Both participants must enable it.',capabilities?capabilities.media?'Supported here':'Unavailable here':'Checking'],
      ['Conversation storage','Messages and media stay in the browser session. Optional archives use your own storage.','Session only'],
    ].map(([title,detail,status])=><article key={title}><div><h3>{title}</h3><p>{detail}</p></div><span className={'status-pill '+(status==='Responding'?'success':'')}>{status}</span></article>)}</section><p className="service-detail">Calls need camera and microphone permissions. For connection troubleshooting and deployment requirements, see the <Link href="/docs#deployment">self-hosting guide</Link>. Checks refresh every 30 seconds.</p>
  </main></div>;
}
