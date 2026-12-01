import {localDate} from './analytics.js';

const hour=3600000;
const finite=Number.isFinite;
const combined=new WeakMap();

export function recordingEnd(a){
  const start=Date.parse(a.date), reported=Date.parse(a.endAt);
  if(reported>start)return reported;
  const seconds=a.elapsedDurationSec>=a.durationSec?a.elapsedDurationSec:a.durationSec;
  return start+seconds*1000;
}
export function durationText(minutes){
  if(!finite(minutes))return '—';
  const whole=Math.round(minutes),h=Math.floor(whole/60),m=whole%60;
  return h?(h+'h'+(m?' '+m+'m':'')):m+'m';
}
function samples(parts,key){
  const map=new Map();
  for(const p of parts)for(const s of p[key]||[]){
    const t=Date.parse(s.timestamp);
    if(t>=Date.parse(p.date)&&t<=recordingEnd(p))map.set(t,{...s,recordingId:p.id});
  }
  return [...map.entries()].sort((a,b)=>a[0]-b[0]).map(([,s])=>s);
}
function session(parts){
  if(parts.length===1)return parts[0];
  const first=parts[0], end=Math.max(...parts.map(recordingEnd));
  // Identical intervals from different sources count once. Remaining overlapping
  // recordings can establish elapsed coverage, but not additive load or distance.
  const unique=parts.filter((p,i)=>!parts.slice(0,i).some(other=>Date.parse(other.date)===Date.parse(p.date)&&recordingEnd(other)===recordingEnd(p)&&other.durationSec===p.durationSec));
  let previousEnd=-Infinity,overlapSec=0;
  for(const a of unique){
    const start=Date.parse(a.date),to=recordingEnd(a);
    overlapSec+=Math.max(0,Math.min(previousEnd,to)-start)/1000;
    previousEnd=Math.max(previousEnd,to);
  }
  const summable=!overlapSec;
  const sum=k=>summable&&unique.every(p=>finite(p[k]))?unique.reduce((n,p)=>n+p[k],0):null;
  const durationSec=unique.reduce((n,p)=>n+p.durationSec,0)-overlapSec;
  const avgHr=summable&&unique.every(p=>finite(p.avgHr))?unique.reduce((n,p)=>n+p.avgHr*p.durationSec,0)/durationSec:null;
  const merged={id:first.id,date:first.date,endAt:new Date(end).toISOString(),name:first.type,type:first.type,sportKey:first.sportKey,
    source:first.source,benefit:'Not provided',recordings:parts,overlapping:!summable,durationSec,elapsedDurationSec:(end-Date.parse(first.date))/1000,
    avgHr, maxHr:unique.every(p=>finite(p.maxHr))?Math.max(...unique.map(p=>p.maxHr)):null,
    zones:summable&&unique.every(p=>p.zones?.length===5&&p.zones.every(n=>finite(n)&&n>=0))?Array.from({length:5},(_,i)=>unique.reduce((n,p)=>n+p.zones[i],0)):[],
    splits:[],heartRateSamples:samples(unique,'heartRateSamples'),heartRateSource:'session-recordings',
    recordSamples:samples(unique,'recordSamples')};
  for(const k of ['distanceKm','activityTrainingLoad','calories','bodyBatteryImpact','movingDurationSec','elevationM','lapCount','moderateMinutes','vigorousMinutes'])merged[k]=sum(k);
  return merged;
}
export function groupSessions(activities,timezone){
  const groups=[];let group=[],end=-Infinity;
  for(const a of [...activities].sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)||String(a.id).localeCompare(String(b.id)))){
    const from=Date.parse(a.date),to=recordingEnd(a),first=group[0];
    const same=first&&(first.sportKey&&a.sportKey?first.sportKey===a.sportKey:first.type===a.type);
    const valid=finite(from)&&finite(to)&&a.durationSec>0&&to>from;
    const paused=p=>Math.abs((recordingEnd(p)-Date.parse(p.date))/1000-p.durationSec)>1;
    // Overlapping paused timers do not reveal how much active time was shared.
    const ambiguous=from<end&&group.some(p=>recordingEnd(p)>from&&(paused(a)||paused(p))&&!(Date.parse(p.date)===from&&recordingEnd(p)===to&&p.durationSec===a.durationSec));
    if(!valid||!same||from-end>hour||localDate(first?.date,timezone)!==localDate(a.date,timezone)||ambiguous){
      if(group.length)groups.push(session(group));
      group=[];end=-Infinity;
    }
    if(!valid){groups.push(a);continue;}
    group.push(a);end=Math.max(end,to);
  }
  if(group.length)groups.push(session(group));
  return groups.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
}
export function sessionView(snapshot){
  if(!snapshot)return snapshot;
  if(combined.has(snapshot))return combined.get(snapshot);
  const view={...snapshot,activities:groupSessions(snapshot.activities||[],snapshot.timezone)};
  combined.set(snapshot,view);combined.set(view,view);
  return view;
}
