'use client';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import AppNav from '@/components/AppNav';
import MessagingComparison from '@/components/MessagingComparison';
import RoomGuide from '@/components/RoomGuide';
import SecurityVerification from '@/components/SecurityVerification';
import ProductIcon from '@/components/ProductIcon';
import { MuvlkLogo } from '@/components/Icons';
import { generateHostAuthority } from '@/lib/crypto/production/hostAuth';
import { purgeRoomStorage } from '@/lib/sessionPrivacy';
export default function Home() { return <Suspense fallback={<div className="console-loading">Opening Muvlk...</div>}><RoomHome/></Suspense>; }
function RoomHome() {
  const query = useSearchParams();
  const [mode,setMode] = useState('create'), [name,setName] = useState(''), [invite,setInvite] = useState(''), [password,setPassword] = useState(''), [title,setTitle] = useState('');
  const [approval,setApproval] = useState(false), [routing,setRouting] = useState('direct'), [busy,setBusy] = useState(false), [ready,setReady] = useState(false), [error,setError] = useState('');
  function roomTabKey(event) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 'create' : event.key === 'End' ? 'join' : mode === 'create' ? 'join' : 'create';
    setMode(next); setError(''); document.getElementById(next + '-room-tab')?.focus();
  }
  useEffect(() => { purgeRoomStorage('', { allLegacy: true }); if (query.get('action') === 'join' || query.get('room')) { setMode('join'); setInvite(query.get('room') || ''); } setReady(true); }, [query]);
  async function enterRoom(event) {
    event.preventDefault(); if (busy) return; setError('');
    if (!name.trim()) { setError('Enter your display name to continue.'); return; }
    if (!window.isSecureContext || !crypto.subtle) { setError('Open this site over HTTPS to create a private room.'); return; }
    setBusy(true);
    try {
      let code, room, authority;
      if (mode === 'create') {
        authority = await generateHostAuthority();
        const response = await fetch('/api/rooms', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ title:title.trim() || 'Private room', password, requiresApproval:approval, hostPub:authority.pubKeyHex }) });
        room = await response.json(); if (!response.ok) throw new Error(room.error); code = room.roomId;
      } else {
        const value = invite.trim();
        if (/^https?:/i.test(value)) { const url = new URL(value); if (url.origin !== location.origin || !/^\/(j|chat)\/[A-Z0-9]{6}$/.test(url.pathname)) throw new Error('Paste a room link from this website.'); code = url.pathname.split('/').pop(); }
        else code = value.toUpperCase();
        if (!/^[A-Z0-9]{6}$/.test(code || '')) throw new Error('Enter a six-character room code or invite link.');
      }
      const prefix = 'muvlk:room:' + code + ':';
      sessionStorage.setItem(prefix+'username',name.trim()); sessionStorage.setItem(prefix+'connectionMode',routing);
      if (room) sessionStorage.setItem(prefix+'setup', JSON.stringify({...room,username:name.trim(),hostPriv:authority.privKeyJwk,connectionMode:routing}));
      location.assign('/chat/'+code);
    } catch (error) { setError(error.message || 'Could not open your room. Try again.'); setBusy(false); }
  }
  return <div className="room-home" data-ready={ready}><a className="site-skip" href="#main-content">Skip to content</a><AppNav/>
    <main id="main-content" tabIndex={-1} className="home-main">
      <section className="home-hero">
        <div className="home-introduction"><h1>Private rooms with post-quantum chat.</h1><p>Invite someone by link. Your browsers agree on keys for V3 chat, then you can talk, share a screen or send a file. Guests join without an account.</p>
          <div className="hero-capabilities"><span><ProductIcon name="video" size={18}/>Video & voice</span><span><ProductIcon name="message" size={18}/>Private chat</span><span><ProductIcon name="screen" size={18}/>Screen sharing</span></div>
          <div className="home-destinations"><Link className="home-guide-link" href="/docs/quickstart">Add chat to your website<ProductIcon name="arrow" size={15}/></Link><a className="home-guide-link" href="#room-cryptography">Explore room encryption</a></div>
        </div>
        <section className="room-launch mv-hero-dock" id="start" aria-label="Open a private room">
          <h2>{mode==='create'?'Open a private room':'Join a private room'}</h2><p>{mode==='create'?'Choose a display name. You can invite guests once the room opens.':'Use the code or link shared by your host.'}</p>
          <div className="room-mode-tabs" role="tablist" aria-label="Room action"><button id="create-room-tab" type="button" role="tab" tabIndex={mode==='create'?0:-1} aria-selected={mode==='create'} aria-controls="room-form" disabled={busy} onKeyDown={roomTabKey} onClick={()=>{setMode('create');setError('');}}><ProductIcon name="plus" size={16}/>Create a room</button><button id="join-room-tab" type="button" role="tab" tabIndex={mode==='join'?0:-1} aria-selected={mode==='join'} aria-controls="room-form" disabled={busy} onKeyDown={roomTabKey} onClick={()=>{setMode('join');setError('');}}><ProductIcon name="users" size={16}/>Join a room</button></div>
          <form id="room-form" role="tabpanel" aria-labelledby={mode+'-room-tab'} onSubmit={enterRoom}>
            <label htmlFor="name-input">Your display name</label><input id="name-input" placeholder="Enter your display name" value={name} onChange={e=>setName(e.target.value)} maxLength={24} required autoComplete="off" disabled={!ready||busy}/>
            {mode==='join'&&<><label htmlFor="room-invite">Room code or invite link</label><input id="room-invite" placeholder="e.g. ABC234 or paste an invite link" value={invite} onChange={e=>setInvite(e.target.value)} maxLength={2048} required autoComplete="off"/><p className="field-hint">If the host set a password, we will ask for it next.</p></>}
            <details className="room-options"><summary><span>Room options</span><ProductIcon name="plus" size={14}/></summary><div className="room-options-fields">
              {mode==='create'&&<><label htmlFor="room-title">Room name</label><input id="room-title" value={title} onChange={e=>setTitle(e.target.value)} maxLength={100} placeholder="e.g. Design review"/><label htmlFor="room-password">Room password</label><input id="room-password" type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Optional" maxLength={128} autoComplete="new-password"/><p className="field-hint">Everyone must enter this password, including invite-link users.</p><label className="checkbox-row"><input type="checkbox" checked={approval} onChange={e=>setApproval(e.target.checked)}/>Require host approval</label><p className="field-hint">Off by default. Turn on to review each join request.</p></>}
              <label htmlFor="room-routing">Connection mode</label><select id="room-routing" value={routing} onChange={e=>setRouting(e.target.value)}><option value="direct">Direct, with relay when needed</option><option value="relay">Relay only - hide my IP from peers</option><option value="lan">Local network only</option></select>
            </div></details>
            {error&&<p className="room-form-error" role="alert">{error}</p>}
            <button className="room-submit" disabled={!ready||busy}>{busy?'Opening your room...':mode==='create'?'Create room':'Join room'}<ProductIcon name="chevron" size={17}/></button>
          </form><div className="room-launch-footer"><ProductIcon name="lock" size={13}/>Private by design. Yours to control.</div>
        </section>
      </section>
      <RoomGuide/>
      <section className="home-developer-banner"><div><span className="home-eyebrow">For your next build</span><h2>Your application. Our room.</h2><p>Choose ready-made rooms, the direct TypeScript SDK, or an isolated text interface.</p></div><Link href="/developers" className="product-button secondary">Explore the developer platform<ProductIcon name="arrow" size={16}/></Link></section>
      <MessagingComparison/>
      <SecurityVerification/>
    </main><footer className="home-footer"><Link href="/" className="product-wordmark"><MuvlkLogo size={24}/>muvlk</Link><span>Bring your people together.</span><nav aria-label="Footer"><Link href="/docs">Documentation</Link><Link href="/developers">Developers</Link><Link href="/status">Service status</Link></nav></footer>
  </div>;
}
