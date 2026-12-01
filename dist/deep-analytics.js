import {localDate,activityStats} from './analytics.js';
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const average=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
const shift=(date,n)=>new Date(Date.parse(date+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
export function sleepValue(row,key){
 if(key==='efficiency'){
  const inBed=(Date.parse(row.sleepEnd)-Date.parse(row.sleepStart))/60000;
  return finite(row.sleepMinutes)&&row.sleepMinutes>=0&&inBed>0&&row.sleepMinutes<=inBed+1?Math.min(100,100*row.sleepMinutes/inBed):null;
 }
 if(key==='deepRemMinutes'||key==='deepRemPct'){
  const deep=row.sleepStages?.deep,rem=row.sleepStages?.rem;
  if(!finite(deep)||!finite(rem)||deep<0||rem<0)return null;
  const minutes=deep+rem;
  if(key==='deepRemMinutes')return minutes;
  return row.sleepMinutes>0&&minutes<=row.sleepMinutes+1?Math.min(100,100*minutes/row.sleepMinutes):null;
 }
 return finite(row[key])?row[key]:null;
}
export function periodComparison(snapshot,date,days,key){
 const current=snapshot.history.filter(r=>r.date>shift(date,-days)&&r.date<=date).map(r=>sleepValue(r,key)).filter(finite);
 const earlier=snapshot.history.filter(r=>r.date>shift(date,-days*2)&&r.date<=shift(date,-days)).map(r=>sleepValue(r,key)).filter(finite);
 const now=average(current),previous=average(earlier);
 return {now,previous,delta:now!=null&&previous!=null?now-previous:null,count:current.length,previousCount:earlier.length};
}
export function sleepAfterSport(snapshot,sport,date){
 const workouts=snapshot.activities.filter(a=>localDate(a.date,snapshot.timezone)<date),allDays=new Set(workouts.map(a=>localDate(a.date,snapshot.timezone))),sportDays=new Set(workouts.filter(a=>a.type===sport).map(a=>localDate(a.date,snapshot.timezone)));
 const after=[],without=[];
 for(const r of snapshot.history.filter(r=>r.date<=date&&r.date>shift(date,-28)&&finite(r.sleepMinutes))){const before=shift(r.date,-1);if(sportDays.has(before))after.push(r.sleepMinutes);else if(!allDays.has(before))without.push(r.sleepMinutes);}
 return {after:average(after),without:average(without),afterCount:after.length,withoutCount:without.length,sufficient:after.length>=3&&without.length>=3};
}
export function weeklyVolume(snapshot,date){
 return Array.from({length:4},(_,i)=>{const start=shift(date,-27+i*7),end=shift(start,6);const rows=snapshot.activities.filter(a=>{const d=localDate(a.date,snapshot.timezone);return d>=start&&d<=end;});return {start,end,sessions:rows.length,minutes:rows.reduce((sum,a)=>sum+a.durationSec/60,0),categories:[...new Set(rows.map(a=>a.type))]};});
}
export function categorySummary(snapshot,date){
 const cutoff=shift(date,-28),activities=snapshot.activities.filter(a=>{const d=localDate(a.date,snapshot.timezone);return d>cutoff&&d<=date;});
 return [...new Set(activities.map(a=>a.type))].map(type=>{const rows=activities.filter(a=>a.type===type),stats=rows.map(activityStats);return {type,sessions:rows.length,minutes:rows.reduce((sum,a)=>sum+a.durationSec/60,0),loadPerHour:average(stats.map(s=>s.loadPer60).filter(finite)),averageHr:average(stats.map(s=>s.avgHr).filter(finite))};}).sort((a,b)=>b.minutes-a.minutes);
}
