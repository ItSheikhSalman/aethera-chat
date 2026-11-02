import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBoundedFile } from '../services/whatsapp-bot/protectedFiles.mjs';

// Accept a normalized operator export, never connect to or reconfigure hosting.
export function summarizeConsumers(text,{start,end,ownedOrigins=[]}) {
  const from=Date.parse(start),to=Date.parse(end);
  if(!Number.isFinite(from)||!Number.isFinite(to)||from>=to||to-from>366*86400000||Buffer.byteLength(text)>16*1024*1024)throw Error('Bounded export window required');
  const counts={requests:0,upgrades:0,upgradeRequired:0,ownedOrigin:0,unknownOrigin:0,missingOrigin:0,outsideWindow:0};
  const days=new Set();let lines=0;
  for(const line of text.split(/\r?\n/)) {
    if(!line.trim())continue;
    if(++lines>100000||Buffer.byteLength(line)>65536)throw Error('Export exceeds bounds');
    const row=JSON.parse(line),at=Date.parse(row.timestamp);
    if(!Number.isFinite(at)||typeof row.path!=='string'||!Number.isInteger(row.status)||row.status<100||row.status>599)throw Error('Invalid normalized request');
    if(at<from||at>=to){counts.outsideWindow++;continue;}
    if(row.path.split('?')[0]!=='/api/signal')continue;
    days.add(new Date(at).toISOString().slice(0,10));counts.requests++;
    if(row.status===101)counts.upgrades++;
    if(row.status===426)counts.upgradeRequired++;
    if(!row.origin)counts.missingOrigin++;else if(ownedOrigins.includes(row.origin))counts.ownedOrigin++;else counts.unknownOrigin++;
  }
  return {classification:'INCOMPLETE',window:{start,end},counts,daysWithRequests:days.size,consumerAbsenceProven:false,retirementApproved:false,requiredEvidence:'Provider export completeness, WebSocket coverage, deployment aliases, full client-retention window and owned integration acknowledgements'};
}
async function main(){
  const args=process.argv.slice(2),option=name=>{const index=args.indexOf('--'+name);return index<0?undefined:args[index+1];};
  const bytes=await readBoundedFile(option('input'),16*1024*1024);
  const result=summarizeConsumers(new TextDecoder('utf-8',{fatal:true}).decode(bytes),{start:option('start'),end:option('end'),ownedOrigins:['https://muvlk.vercel.app']});
  if(option('output'))await fs.writeFile(option('output'),JSON.stringify(result,null,2),{flag:'wx',mode:0o600});
  console.log(JSON.stringify(result));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(()=>{console.error('Consumer export refused; no raw request values are logged.');process.exitCode=1;});
