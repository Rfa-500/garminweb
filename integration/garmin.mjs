import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {mergeBatteryReports} from './energy-reports.mjs';
import {intensityCredit} from '../dist/energy-data.js';
const BASE='https://personal.connectapi.garmin.com';
let accessToken,expiresAt=0;
async function token(){if(accessToken&&Date.now()<expiresAt)return accessToken;let key=process.env.GARMIN_PERSONAL_API_KEY;if(!key){const env=await readFile(new URL('../.env.local',import.meta.url),'utf8');key=env.match(/^GARMIN_PERSONAL_API_KEY=(.+)$/m)?.[1]?.trim();}if(!key)throw Error('Garmin secret is missing');const response=await fetch(BASE+'/personalapitoken-service/personal-api/personal-api-key/token',{method:'POST',headers:{Authorization:'ApiKey '+key},signal:AbortSignal.timeout(20000),redirect:'error'});if(!response.ok)throw Error('Garmin authentication HTTP '+response.status);accessToken=(await response.text()).trim();expiresAt=Date.now()+3600000;return accessToken;}
export async function garminGet(path){if(!path.startsWith('/')||path.startsWith('//'))throw Error('Invalid Garmin path');const response=await fetch(BASE+path,{headers:{Authorization:'Bearer '+await token()},signal:AbortSignal.timeout(20000),redirect:'error'});if(!response.ok){if(response.status===401){accessToken=null;expiresAt=0;}throw Error('Garmin data HTTP '+response.status);}return response.status===204?null:response.json();}

const calendarDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
function sourceTime(value){
  if(typeof value==='number')return Number.isFinite(value)&&value>=1e11?value:null;
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(value))return null;
  let iso=value.replace(' ','T');if(!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso))iso+='Z';
  const timestamp=Date.parse(iso);return Number.isFinite(timestamp)?timestamp:null;
}
function dateInZone(timestamp,timezone){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(timestamp)).map(part=>[part.type,part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
function windowStart(endDate){
  if(!calendarDate(endDate))throw Error('Invalid collection end date');
  return new Date(Date.parse(endDate)-27*86400000).toISOString().slice(0,10);
}

// Daily summaries may arrive in revisions or with a field temporarily absent.
// A cached pair always retains its own observation time; a partial pair must
// never be combined with one component from a different revision.
export function mergeDailyReports(previous,incoming,start,end){
  const byDate=new Map();
  const credit=r=>intensityCredit(r?.intensityMinutes?.moderate,r?.intensityMinutes?.vigorous);
  const when=r=>sourceTime(r?.wellnessChronology?.endTimestampGmt)??-Infinity;
  const hasLevel=r=>Number.isFinite(r?.bodyBattery?.latestValue)&&r.bodyBattery.latestValue>=5&&r.bodyBattery.latestValue<=100;
  for(const row of [...previous,...incoming]){
    if(!calendarDate(row?.calendarDate)||row.calendarDate<start||row.calendarDate>end)continue;
    const old=byDate.get(row.calendarDate);
    if(!old){byDate.set(row.calendarDate,row);continue;}
    if(old===row||when(row)<when(old))continue;
    const next={...row};
    if(credit(row)==null&&credit(old)!=null&&Number.isFinite(when(old))){
      next.intensityMinutes={...old.intensityMinutes,goal:row.intensityMinutes?.goal??old.intensityMinutes.goal};
      next.intensityObservedAt=old.intensityObservedAt||old.wellnessChronology?.endTimestampGmt;
    }
    if(!hasLevel(row)&&hasLevel(old)&&Number.isFinite(when(old))){
      next.bodyBattery={...old.bodyBattery,...Object.fromEntries(Object.entries(row.bodyBattery||{}).filter(([,v])=>v!=null)),latestValue:old.bodyBattery.latestValue};
      next.bodyBatteryObservedAt=old.bodyBatteryObservedAt||old.wellnessChronology?.endTimestampGmt;
    }
    byDate.set(row.calendarDate,next);
  }
  return [...byDate.values()].sort((a,b)=>a.calendarDate.localeCompare(b.calendarDate));
}

// Choose bounded reads from the actual sport mix, rather than assuming running
// or permanently hard-coding soccer. The current day is always requested.
export function selectHeartRateDates(activities,endDate,timezone='America/Panama'){
  const startDate=windowStart(endDate),sports=new Map(),seen=new Set();
  for(const activity of Array.isArray(activities)?activities:[]){
    const sport=activity?.activityType?.typeKey;
    const timestamp=sourceTime(activity?.startTimeGMT)??sourceTime(activity?.beginTimestamp);
    if(typeof sport!=='string'||!sport||timestamp==null)continue;
    const date=dateInZone(timestamp,timezone);
    if(date<startDate||date>endDate)continue;
    const identity=activity.activityId!=null?String(activity.activityId):`${sport}:${timestamp}`;
    if(seen.has(identity))continue;seen.add(identity);
    const entry=sports.get(sport)||{sport,count:0,latest:-Infinity,dates:new Set()};
    entry.count++;entry.latest=Math.max(entry.latest,timestamp);entry.dates.add(date);sports.set(sport,entry);
  }
  const dominant=[...sports.values()].sort((a,b)=>b.count-a.count||b.latest-a.latest||a.sport.localeCompare(b.sport))[0];
  const priorDates=dominant?[...dominant.dates].filter(date=>date!==endDate).sort().reverse().slice(0,2):[];
  return [endDate,...priorDates];
}

function hasRecordedHeartRate(payload){
  const descriptors=Array.isArray(payload?.heartRateValueDescriptors)?payload.heartRateValueDescriptors:[];
  const timeIndex=descriptors.find(item=>item?.key==='timestamp')?.index;
  const valueIndex=descriptors.find(item=>item?.key==='heartrate')?.index;
  if(!Number.isInteger(timeIndex)||!Number.isInteger(valueIndex)||timeIndex<0||valueIndex<0)return false;
  return Array.isArray(payload?.heartRateValues)&&payload.heartRateValues.some(row=>Array.isArray(row)&&sourceTime(row[timeIndex])!=null&&Number.isFinite(row[valueIndex])&&row[valueIndex]>=1&&row[valueIndex]<=300);
}

// Injectable request keeps preservation/selection tests independent of account
// credentials, filesystem caches, and network access.
export async function collectHeartRateDays({activities,endDate,previous=[],request=garminGet,timezone='America/Panama'}){
  const startDate=windowStart(endDate),retained=new Map(),errors={};
  for(const payload of Array.isArray(previous)?previous:[]){
    if(calendarDate(payload?.calendarDate)&&payload.calendarDate>=startDate&&payload.calendarDate<=endDate&&hasRecordedHeartRate(payload))retained.set(payload.calendarDate,payload);
  }
  const requestedDates=selectHeartRateDates(activities,endDate,timezone);
  for(const date of requestedDates){
    try{
      const next=await request('/wellness-service/wellness/dailyHeartRate?date='+date);
      if(next==null||!hasRecordedHeartRate(next))continue;
      if(next.calendarDate!==date)throw Error('Heart-rate response date mismatch');
      retained.set(date,next);
    }catch(error){errors['heartRate:'+date]=error instanceof Error?error.message:'Heart-rate request failed';}
  }
  return {days:[...retained.values()].sort((a,b)=>a.calendarDate.localeCompare(b.calendarDate)),errors,requestedDates};
}

export async function collectGarmin(endDate=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Panama'}).format(new Date()),options={}){
  const request=options.request||garminGet;
  const from=new Date(endDate+'T12:00:00Z');from.setUTCDate(from.getUTCDate()-27);const startDate=from.toISOString().slice(0,10);
  const endpoints={daily:`/usersummary-service/v2/dailysummaries?startDate=${startDate}&endDate=${endDate}`,sleep:`/sleep-service/sleep/dailySleep?date=${endDate}`,sleepHistory:`/sleep-service/sleep/dailySleepSummariesByDate?startDate=${startDate}&endDate=${endDate}`,hrv:`/hrv-service/hrv/${endDate}`,hrvHistory:`/hrv-service/hrv/daily/${startDate}/${endDate}`,activities:`/activitylist-service/activities/search/activities?start=0&limit=100&startDate=${startDate}&endDate=${endDate}`,zones:'/biometric-service/heartRateZones/v2',autoActivities:`/wellnessactivity-service/activity/summary/range/${startDate}/${endDate}`};
  endpoints.activities='/activitylist-service/activities/search/activities?start=0&limit=100';
  // Each chunk returns measured extrema. The default provided as few as six
  // samples per day, leaving much of the energy curve unknowable.
  const batteryStart=new Date(Date.parse(endDate)-6*86400000).toISOString().slice(0,10);
  endpoints.bodyBatteryDays=`/wellness-service/wellness/bodyBattery/reports/daily?startDate=${batteryStart}&endDate=${endDate}&chunks=96`;
  endpoints.pulseOxDay=`/wellness-service/wellness/daily/spo2acclimation/${endDate}`;
  let previous=options.previous||{};if(!options.previous)try{previous=JSON.parse(await readFile(new URL('../.local/garmin-raw.json',import.meta.url),'utf8'));}catch{}
  const result={fetchedAt:new Date().toISOString(),startDate,endDate,errors:{}};
  let freshNight=null;
  for(const[name,path]of Object.entries(endpoints)){
    try{
      let next=await request(path);
      if(name==='activities'&&Array.isArray(next)&&next.length===100){let offset=100;while(offset<=1000){const page=await request(path.replace('start=0','start='+offset));if(!Array.isArray(page))throw Error('Invalid activities page');next.push(...page);if(page.length<100)break;offset+=100;}if(offset>1000)throw Error('Activity pagination limit reached');}
      if(name==='sleep'&&next?.calendarDate===endDate&&sourceTime(next.sleepEndTimestampGMT)!=null)freshNight=next;
      const empty=next==null||(Array.isArray(next)&&next.length===0)||(name==='daily'&&!next.data?.length)||(name==='hrv'&&!next.hrvSummary);
      result[name]=empty&&previous[name]!=null?previous[name]:next;
    }catch(e){result.errors[name]=e.message;if(previous[name]!=null)result[name]=previous[name];}
  }
  if(!result.daily?.data?.length)throw Error('Daily data not available; saved snapshot retained');
  const heartRate=await collectHeartRateDays({activities:result.activities,endDate,previous:previous.heartRateDays,request});
  result.heartRateDays=heartRate.days;Object.assign(result.errors,heartRate.errors);
  if(!previous.historyBackfillComplete){
    const oldest=new Date(Date.parse(endDate)-89*86400000).toISOString().slice(0,10);
    let complete=true;
    for(const [name,path] of [
      ['daily',`/usersummary-service/v2/dailysummaries?startDate=${oldest}&endDate=${endDate}`],
      ['hrvHistory',`/hrv-service/hrv/daily/${oldest}/${endDate}`],
      ...[0,31].map(offset=>{const a=new Date(Date.parse(oldest)+offset*86400000).toISOString().slice(0,10),b=new Date(Date.parse(oldest)+(offset+30)*86400000).toISOString().slice(0,10);return ['olderSleep',`/sleep-service/sleep/dailySleepSummariesByDate?startDate=${a}&endDate=${b}`];})
    ])try{const more=await request(path);if(name==='daily'&&more?.data?.length)result.daily={data:mergeDailyReports(more.data,result.daily?.data||[],oldest,endDate)};else if(name==='hrvHistory'&&more?.hrvSummaries?.length)result.hrvHistory=more;else if(name==='olderSleep'&&Array.isArray(more))result.sleepHistory=[...more,...(result.sleepHistory||[])];}catch{complete=false;}
    result.historyBackfillComplete=complete;
  }else result.historyBackfillComplete=true;
  // Keep older workouts and revised records, keyed by Garmin's stable activity ID.
  result.activities=[...new Map([...(previous.activities||[]),...(result.activities||[])].map(a=>[String(a.activityId),a])).values()];
  const mergeDays=(oldRows,newRows,key='calendarDate')=>[...new Map([...(oldRows||[]),...(newRows||[])].filter(r=>r?.[key]>=new Date(Date.parse(endDate)-365*86400000).toISOString().slice(0,10)).map(r=>[r[key],r])).values()];
  const retainedStart=new Date(Date.parse(endDate)-365*86400000).toISOString().slice(0,10);
  result.daily={data:mergeDailyReports(previous.daily?.data||[],result.daily?.data||[],retainedStart,endDate)};
  // A retained single-night response must never override a newly revised range result.
  const priorNights=[...(previous.sleepHistory||[]),...(previous.sleep?.calendarDate?[previous.sleep]:[])];
  const freshSummaries=(result.sleepHistory||[]).filter(r=>sourceTime(r?.sleepEndTimestampGMT)!=null);
  const nights=mergeDays(priorNights,freshSummaries);
  if(freshNight){
    const summary=freshSummaries.find(r=>r.calendarDate===freshNight.calendarDate);
    if(summary?.sleepScores?.overall?.value!=null&&freshNight.sleepScores?.overall?.value==null)
      freshNight={...freshNight,sleepScores:{...freshNight.sleepScores,overall:summary.sleepScores.overall}};
  }
  result.sleepHistory=mergeDays(nights,freshNight?[freshNight]:[]);
  result.sleep=freshNight||result.sleepHistory.filter(r=>r.calendarDate<=endDate).sort((a,b)=>a.calendarDate.localeCompare(b.calendarDate)).at(-1)||null;
  result.hrvHistory={hrvSummaries:mergeDays(previous.hrvHistory?.hrvSummaries,result.hrvHistory?.hrvSummaries)};
  result.bodyBatteryDays=mergeBatteryReports(previous.bodyBatteryDays||[],Array.isArray(result.bodyBatteryDays)?result.bodyBatteryDays.filter(r=>r?.date>=batteryStart&&r.date<=endDate):[]);
  if(previous.archive)result.archive=previous.archive;
  result.startDate=result.daily.data.map(r=>r.calendarDate).sort()[0]||startDate;
  if(options.persist!==false){await mkdir(new URL('../.local/',import.meta.url),{recursive:true});await writeFile(new URL('../.local/garmin-raw.json',import.meta.url),JSON.stringify(result,null,2),{mode:0o600});}return result;
}
