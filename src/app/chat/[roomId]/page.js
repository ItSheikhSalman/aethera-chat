'use client';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import ChatRoom from '@/components/ChatRoom';
import AppNav from '@/components/AppNav';
import ProductIcon from '@/components/ProductIcon';
import './join.css';

export default function ChatRoomPage() {
  const { roomId } = useParams(), router = useRouter();
  const [room,setRoom]=useState(null),[entry,setEntry]=useState(null),[name,setName]=useState(''),[password,setPassword]=useState(''),[routing,setRouting]=useState('direct');
  const [error,setError]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[retry,setRetry]=useState(0);
  useEffect(()=>{
    let alive=true;
    async function prepare(){
      if(!/^[A-Z0-9]{6}$/.test(roomId||''))throw new Error('This room code is invalid.');
      const prefix='muvlk:room:'+roomId+':';
      let setup=null;
      const hash=new URLSearchParams(location.hash.slice(1));
      if(hash.has('host')){
        try { setup=JSON.parse(atob(hash.get('host').replace(/-/g,'+').replace(/_/g,'/'))); } catch { throw new Error('This host link is invalid.'); }
        history.replaceState(null,'',location.pathname+location.search);
      }else{
        try{const value=sessionStorage.getItem(prefix+'setup');if(value)setup=JSON.parse(value);}catch{}
      }
      if(setup){
        if(setup.roomId!==roomId||!/^[a-f0-9]{64}$/.test(setup.secret||'')||!setup.hostPriv||!setup.hostPub)throw new Error('This host link is invalid.');
        if(!alive)return;
        setEntry({...setup,username:setup.username||'Host',isHost:true});
        setLoading(false);return;
      }
      const remembered=sessionStorage.getItem(prefix+'username')||'';
      const mode=sessionStorage.getItem(prefix+'connectionMode')||'direct';
      if(alive){setName(remembered);setRouting(mode);}
      const response=await fetch('/api/rooms?roomId='+encodeURIComponent(roomId),{cache:'no-store'});
      const details=await response.json();if(!response.ok)throw new Error(details.error);
      if(!alive)return;setRoom(details);setLoading(false);
      if(remembered&&!details.hasPassword&&!details.locked){
        const result=await fetch('/api/rooms',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'join',roomId})});
        const credentials=await result.json();if(!result.ok)throw new Error(credentials.error);
        if(alive)setEntry({...credentials,username:remembered,isHost:false,connectionMode:mode});
      }
    }
    prepare().catch(e=>{if(alive){setError(e.message);setLoading(false);}});
    return()=>{alive=false;};
  },[roomId,retry]);
  async function join(event){
    event.preventDefault();setBusy(true);setError('');
    try{
      const response=await fetch('/api/rooms',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'join',roomId,password})});
      const credentials=await response.json();if(!response.ok)throw new Error(credentials.error);
      setPassword('');setEntry({...credentials,username:name.trim(),isHost:false,connectionMode:routing});
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  if(entry)return <ChatRoom roomId={roomId} username={entry.username} isHost={entry.isHost} options={{inviteSecret:entry.secret,inviteToken:entry.secret,requiresApproval:entry.requiresApproval,hostAuthorityPrivKeyJwk:entry.hostPriv||null,hostAuthorityPubHex:entry.hostPub,connectionMode:entry.connectionMode||routing,directoryToken:entry.manageToken||'',directoryRoom:true,hasPassword:entry.hasPassword}}/>;
  return <div className="room-entry-page"><AppNav/><main className="room-entry-main"><Link href="/" className="room-entry-back"><ProductIcon name="chevron" size={15}/>Back to Muvlk</Link><div className="room-entry-layout"><section className="room-entry-intro"><span className="section-kicker">YOUR PEOPLE. YOUR SPACE.</span><h2>The conversation<br/>starts here.</h2><p>Join your host for messages, calls and shared ideas in one private room.</p><div className="room-entry-assurance"><ProductIcon name="shield" size={20}/>Messages are encrypted between participants.</div></section><section className="room-entry-card"><div className="welcome-symbol"><ProductIcon name={room?.hasPassword?'lock':'video'} size={30}/></div><span className="section-kicker">ROOM {roomId}</span><h1>{loading?'Finding your room...':room?'You\'re invited.':'Let\'s get you connected.'}</h1><p>{room?room.locked?'The host has locked this room. Ask them to unlock it.':room.hasPassword?'Enter your name and the password shared by your host.':'Pick a name and join the conversation.':'Use a room code or link shared by your host.'}</p>{error&&<div className="product-alert" role="alert">{error}</div>}{room&&!room.locked&&<form className="product-form" onSubmit={join}><label htmlFor="guest-name-input">Your display name</label><input id="guest-name-input" placeholder="Enter your display name" value={name} onChange={e=>setName(e.target.value)} maxLength={24} required autoFocus/><>{room.hasPassword&&<><label htmlFor="guest-password">Room password</label><input id="guest-password" type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="off" maxLength={128} required/></>}</><button className="product-button" disabled={busy||!name.trim()||(room.hasPassword&&!password)}>{busy?'Connecting...':room.requiresApproval?'Request Admission':'Join room'}<ProductIcon name="chevron" size={16}/></button><div className="room-entry-note"><ProductIcon name="shield" size={15}/>{room.requiresApproval?'Your host will approve your request.':'Join directly. No host approval required.'}</div></form>}{!loading&&!room&&<div className="room-entry-actions"><button className="product-button" onClick={()=>{setError('');setLoading(true);setRetry(value=>value+1);}}>Try again<ProductIcon name="refresh" size={16}/></button><button className="product-text-button" onClick={()=>router.push('/?action=join')}>Enter a different code</button><p className="room-entry-note">If this room has ended, ask your host for a new invite.</p></div>}</section></div></main></div>;
}
