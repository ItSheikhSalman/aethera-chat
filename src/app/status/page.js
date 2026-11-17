'use client';
import { useEffect, useState } from 'react';
import { Header } from '@/components/portal/Portal';
export default function Status(){const [status,setStatus]=useState('Checking'),[busy,setBusy]=useState(false);async function check(){setBusy(true);try{const r=await fetch('/api/healthz',{cache:'no-store'});setStatus(r.ok?'Account storage is ready':'Account storage is unavailable');}catch{setStatus('Could not reach the service');}finally{setBusy(false);}}useEffect(()=>{void check();},[]);return <><Header/><main id="main-content" className="p-docs"><h1>Service status</h1><p role="status">{status}</p><button className="p-button primary" onClick={check} disabled={busy}>{busy?'Checking...':'Check again'}</button></main></>;}
