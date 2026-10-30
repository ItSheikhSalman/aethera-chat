'use client';
import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
export default function InvitePage(){const {roomId}=useParams(),router=useRouter();useEffect(()=>{if(roomId)router.replace('/chat/'+roomId);},[roomId,router]);return <div className="console-loading"><p>Opening your room...</p></div>;}
