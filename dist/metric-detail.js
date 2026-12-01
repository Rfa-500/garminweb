import {localDate} from './analytics.js';

const categories = {
  movement: {name:'Movement & effort', icon:'run', color:'#0093E7'},
  sleep: {name:'Sleep', icon:'moon', color:'#7BA1BB'},
  recovery: {name:'Recovery', icon:'activity', color:'#67AEE6'},
  energy: {name:'Energy & stress', icon:'bolt', color:'#00D89A'},
  training: {name:'Training', icon:'trend', color:'#A998F1'},
  daily: {name:'Daily totals', icon:'drop', color:'#FFBA65'}
};
const fields = {
  steps:['movement','bar','Steps counted by the device during the local calendar day.'],
  stepsGoal:['movement','line','The step target saved by Garmin for that day. A target can change from one day to the next.'],
  distanceKm:['movement','bar','Distance summed from workouts with a recorded distance.'],
  intensityMinutes:['movement','bar','Intensity minutes credited by the connected source.'],
  weeklyIntensityMinutes:['movement','bar','Intensity minutes credited for the current training week.'],
  moderateIntensityMinutes:['movement','bar','Recorded minutes at moderate intensity before any weighting.'],
  vigorousIntensityMinutes:['movement','bar','Recorded minutes at vigorous intensity before any weighting.'],
  heartRate:['recovery','line','The latest timestamped heart-rate reading on the selected day.'],
  hrv:['recovery','line','Your overnight heart-rate variability. Comparing several nights at a time helps reveal changes in your usual pattern.'],
  hrvStatus:['recovery','status','Garmin’s assessment of your recent overnight HRV against its personal baseline.'],
  restingHr:['recovery','line','Garmin’s daily resting heart rate. Compare successive days with similar sleep and training schedules.'],
  minHr:['recovery','line','The lowest heart rate reported in the daily summary.'],
  maxHr:['recovery','line','The highest heart rate reported in the daily summary.'],
  respiration:['recovery','line','Average breathing rate reported in the day’s summary.'],
  pulseOx:['recovery','line','Daily oxygen saturation supplied by the device. Wear time and contact can affect the reading.'],
  skinTemperature:['recovery','line','Garmin’s overnight wrist-temperature difference from your personal reference, in degrees Celsius.'],
  skinTemperatureAbsolute:['recovery','line','Overnight skin temperature at the wrist, in degrees Celsius.'],
  readiness:['recovery','line','Garmin’s recorded training readiness for the day.'],
  recoveryHours:['recovery','line','Recovery time reported by the device at its most recent observation.'],
  sleepScore:['sleep','line','Garmin’s overall score for the night assigned to this wake-up date.'],
  sleepMinutes:['sleep','bar','Time asleep during the main sleep period, excluding awake time.'],
  sleepNeedMinutes:['sleep','line','Sleep duration recommended by the source for this date.'],
  napMinutes:['sleep','bar','Recorded sleep outside your main sleep period.'],
  sleepStress:['sleep','line','Average device-reported stress during the recorded sleep period.'],
  sleepAvgHr:['sleep','line','Average heart rate during the recorded sleep period.'],
  sleepRespiration:['sleep','line','Average breaths per minute during the recorded sleep period.'],
  sleepPulseOx:['sleep','line','Average oxygen saturation during the recorded sleep period.'],
  awakeCount:['sleep','bar','Number of awakenings detected during the main sleep period.'],
  restlessMoments:['sleep','bar','Restless moments identified by Garmin during the main sleep period.'],
  bodyBattery:['energy','line','Garmin’s recorded energy reserve on the CIRQA’s 5–100 scale.'],
  bodyBatteryCharged:['energy','bar','Body Battery points gained throughout the day.'],
  bodyBatteryDrained:['energy','bar','Body Battery points used throughout the day.'],
  stress:['energy','line','Daily average of the device’s recorded stress readings.'],
  stressRestMinutes:['energy','bar','Recorded time Garmin classified as restful.'],
  stressHighMinutes:['energy','bar','Recorded time Garmin classified as high stress.'],
  activeCalories:['daily','bar','Garmin’s estimate of energy used through activity.'],
  restingCalories:['daily','bar','Garmin’s estimate of energy used at rest.'],
  calories:['daily','bar','Garmin’s estimate of resting and active energy combined.'],
  hydrationMl:['daily','bar','Water logged in Garmin Connect.'],
  hydrationGoalMl:['daily','line','The hydration target saved in Garmin Connect for this date.'],
  acuteLoad:['training','line','Garmin’s short-term training load. Compare it with the longer-term load from the same day.'],
  chronicLoad:['training','line','Garmin’s longer-term training load, used alongside acute load.'],
  loadRatio:['training','line','The acute-to-chronic training load ratio reported by Garmin.'],
  loadStatus:['training','status','The training load category reported by Garmin.'],
  trainingStatus:['training','status','The training status assigned by Garmin on the recorded date.'],
  workoutBenefit:['training','status','The primary training benefit assigned by Garmin to the most recent recorded workout on the day.'],
  vo2max:['training','line','Garmin’s recorded estimate of aerobic fitness from eligible activities.']
};
const additions = {
  moderateIntensityMinutes:['Moderate activity','min'], vigorousIntensityMinutes:['Vigorous activity','min'],
  restlessMoments:['Restless moments',''],loadStatus:['Load status',''],distanceKm:['Workout distance','km']
};
const aliases = {awakeCount:'sleepAwakenings'};
const durations = new Set(['sleepMinutes','sleepNeedMinutes','napMinutes','stressRestMinutes','stressHighMinutes']);
const hundred = new Set(['sleepScore','readiness','bodyBattery','stress','sleepStress']);
const numeric = Number.isFinite;
const validValue = value => numeric(value) || (typeof value==='string' && value.trim().length>0);
const text = value => String(value ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dateShift = (date,days) => new Date(Date.parse(date+'T12:00:00Z')+days*86400000).toISOString().slice(0,10);
const dayShort = new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
const dayLong = new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
const numberFormats = [0,1,2].map(maximumFractionDigits=>new Intl.NumberFormat('en-US',{maximumFractionDigits}));
const compactNumber = new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:1});
const dayLabel = (day,long=false) => (long?dayLong:dayShort).format(new Date(day+'T12:00:00Z'));
const formatNumber=(n,precision=1)=>numberFormats[precision].format(n);
const mean=items=>items.length?items.reduce((a,b)=>a+b,0)/items.length:null;
const median=items=>{if(!items.length)return null;const sorted=[...items].sort((a,b)=>a-b),mid=Math.floor(sorted.length/2);return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;};
const trait=key=>fields[key]??['daily','line',''];
function prettyStatus(value){return value.replaceAll('_',' ').toLowerCase().replace(/^./,c=>c.toUpperCase());}
function formatValue(key,value,unit='',withUnit=true) {
  if(!validValue(value))return '—';
  if(typeof value==='string')return prettyStatus(value);
  if(durations.has(key)){
    const total=Math.round(value),hours=Math.floor(total/60),minutes=total%60;
    return hours?(hours+'h'+(minutes?' '+minutes+'m':'')):minutes+' min';
  }
  const number=formatNumber(value,key==='loadRatio'||key==='skinTemperature'?2:1);
  if(!withUnit||!unit||unit==='ratio'||unit==='times')return number;
  if(unit==='°C from baseline')return number+' °C';
  return number+(/^(%|\/)/.test(unit)?'':' ')+unit;
}
function measurementCatalog(metricNames={},units={}){
  const catalog={};
  for(const [key,label] of Object.entries(metricNames))catalog[key]={label,unit:units[key]||''};
  for(const [key,[label,unit]] of Object.entries(additions))catalog[key]??={label,unit};
  return catalog;
}
function historyValue(row,key){return row?.[key]??(aliases[key]?row?.[aliases[key]]:null);}
function observedOn(snapshot,record,day){return record?.status==='available'&&localDate(record.observedAt,snapshot.timezone)===day;}
function sourceActivities(snapshot,date) {
  return (snapshot.activities||[]).filter(a=>localDate(a.endAt||a.date,snapshot.timezone)===date).sort((a,b)=>Date.parse(b.endAt||b.date)-Date.parse(a.endAt||a.date));
}
function sampleValue(snapshot,key,date) {
  if(key==='heartRate'){
    let latest;
    for(const p of snapshot.heartRateSeries||[])if(numeric(p.bpm)&&localDate(p.timestamp,snapshot.timezone)===date&&(!latest||Date.parse(p.timestamp)>Date.parse(latest.timestamp)))latest=p;
    return latest?.bpm??null;
  }
  if(key==='workoutBenefit'||key==='vo2max'){
    const values=sourceActivities(snapshot,date).map(a=>key==='workoutBenefit'?a.benefit:a.vo2max);
    return values.find(v=>validValue(v)&&v!=='Not provided')??null;
  }
  return null;
}
function getValue(snapshot,key,date,rows){
  const value=historyValue(rows.get(date),key),record=snapshot.metrics?.[key];
  if(validValue(value))return value;
  if(observedOn(snapshot,record,date)&&validValue(record.value))return record.value;
  return sampleValue(snapshot,key,date);
}
function readingsByDay(snapshot,key,selectedDate,currentValue) {
  const values=new Map();
  for(const row of snapshot.history||[]){
    const value=historyValue(row,key);
    if(row.date<=selectedDate&&validValue(value))values.set(row.date,value);
  }
  const record=snapshot.metrics?.[key];
  if(record?.status==='available'&&validValue(record.value)){
    const d=localDate(record.observedAt,snapshot.timezone);
    if(d&&d<=selectedDate&&!values.has(d))values.set(d,record.value);
  }
  if(key==='heartRate'||key==='workoutBenefit'||key==='vo2max'){
    const list= key==='heartRate'?snapshot.heartRateSeries||[]:snapshot.activities||[];
    const newest=new Map();
    for(const row of list){
      const at=key==='heartRate'?row.timestamp:(row.endAt||row.date),d=localDate(at,snapshot.timezone);
      const v=key==='heartRate'?row.bpm:key==='workoutBenefit'?row.benefit:row.vo2max;
      if(!d||d>selectedDate||!validValue(v)||v==='Not provided')continue;
      if(!newest.has(d)||Date.parse(at)>newest.get(d).at)newest.set(d,{at:Date.parse(at),v});
    }
    for(const [day,{v}] of newest)if(!values.has(day))values.set(day,v);
  }
  if(validValue(currentValue))values.set(selectedDate,currentValue);
  return values;
}
export function metricSeries(snapshot,key,date,period=7,currentValue){
  const days=[7,28,90,180].includes(period)?period:7;
  const byDay=readingsByDay(snapshot,key,date,currentValue);
  const history=Array.from({length:days},(_,i)=>{const day=dateShift(date,i-days+1);return {date:day,value:byDay.get(day)??null};});
  const start=history[0].date;
  const previousStart=dateShift(start,-days),baseStart=dateShift(date,-28);
  const prior=[],base=[];
  for(const [day,value] of byDay){
    if(!numeric(value))continue;
    if(day>=previousStart&&day<start)prior.push(value);
    if(day>=baseStart&&day<date)base.push(value);
  }
  const values=history.filter(p=>validValue(p.value)),numbers=values.map(p=>p.value).filter(numeric);
  const last=[...byDay.entries()].sort(([a],[b])=>b.localeCompare(a))[0];
  return {value:byDay.get(date)??null,history,values,days,average:mean(numbers),previousAverage:mean(prior),previousCount:prior.length,baseline:base.length>=7?median(base):null,baselineCount:base.length,last:last?{date:last[0],value:last[1]}:null};
}
function bucketReadings(history,width) {
  const result=[];
  for(let start=0;start<history.length;start+=width){
    const slice=history.slice(start,start+width),values=slice.map(p=>p.value).filter(numeric);
    result.push({date:slice[0].date,end:slice.at(-1).date,count:values.length,days:slice.length,value:mean(values)});
  }
  return result;
}

function dateSpan(a,b){return a===b?dayLabel(a):`${dayLabel(a)} – ${dayLabel(b)}`;}

function dailyChart(info,key,title,unit) {
  const mode=trait(key)[1],width=info.days>28?7:1;
  const points=bucketReadings(info.history,width);
  const figures=points.map(p=>p.value).filter(numeric);
  if (figures.length<2) return '';
  const baseline=info.baseline;
  const all=numeric(baseline)?[...figures,baseline]:figures;
  const extrema=[Math.min(...all),Math.max(...all)];
  const stepUnits=['bpm','steps','kcal','ml','min','points','times','/100','load'];
  const discrete=stepUnits.includes(unit)||key==='awakeCount'||key==='restlessMoments';
  const span=extrema[1]-extrema[0];
  const pad=Math.max(span*.22,discrete?1:.2);
  const min=mode==='bar'||hundred.has(key)?0:Math.max(key==='skinTemperature'?-Infinity:0,extrema[0]-pad);
  const max=hundred.has(key)?100:key==='pulseOx'||key==='sleepPulseOx'?Math.min(100,extrema[1]+pad):Math.max(extrema[1]+pad,min+pad);
  const left=43,right=331,top=19,bottom=151;
  const gap=(right-left)/points.length;
  const x=i=>left+(i+.5)*gap;
  const y=n=>bottom-(n-min)/Math.max(max-min,.01)*(bottom-top);
  const axis=n=>durations.has(key)?`${formatNumber(n/60,1)}h`:Math.abs(n)>=1000?compactNumber.format(n):formatNumber(n,discrete?0:1);
  const spanPx=bottom-top;
  const ticks=[max,(min+max)/2,min].map((v,i)=>`<line x1="${left}" x2="${right}" y1="${top+i*spanPx/2}" y2="${top+i*spanPx/2}" class="md-grid"/><text x="${left-7}" y="${top+i*spanPx/2+4}" text-anchor="end" class="md-tick">${text(axis(v))}</text>`).join('');
  const id=`metric-${key}`;
  let path='',continueLine=false;
  const marks=points.map((p,i)=>{
    if(!numeric(p.value)){continueLine=false;return '';}
    const px=x(i),py=y(p.value),last=i===points.length-1;
    path+=`${continueLine?'L':'M'}${px.toFixed(2)},${py.toFixed(2)} `;
    continueLine=true;
    const tooltip=`${dateSpan(p.date,p.end)} · ${formatValue(key,p.value,unit)}${width>1?` daily average · ${p.count}/${p.days} days`:''}`;
    const shape=mode==='bar'?`<rect x="${px-gap*.32}" width="${Math.max(1,gap*.64)}" y="${py}" height="${Math.max(p.value===0?1.2:1,bottom-py)}" rx="${Math.min(3,gap*.14)}" fill="currentColor" opacity="${last?1:.72}"/>`:`<circle cx="${px}" cy="${py}" r="${points.length<=8?3.5:2.4}" fill="currentColor"/>`;
    return `<g data-chart-point="${text(tooltip)}" data-readout="${text(id)}"><title>${text(tooltip)}</title>${shape}</g>`;
  }).join('');
  const baselineLine=numeric(baseline)?`<line class="md-reference" x1="${left}" x2="${right}" y1="${y(baseline)}" y2="${y(baseline)}"/>`:'';
  const dateTicks=[0,Math.floor((points.length-1)/2),points.length-1].map((i,n)=>`<text class="md-tick" x="${n===0?left:n===2?right:x(i)}" y="176" text-anchor="${['start','middle','end'][n]}">${text(dayLabel(n===2?points[i].end:points[i].date))}</text>`).join('');
  return `<div class="md-plot chart-wrap"><svg viewBox="0 0 342 186" role="img" aria-label="${text(title)} over ${info.days} days">${ticks}${mode==='line'?`<path d="${path}" class="md-value-line"/>`:''}${marks}${baselineLine}${dateTicks}</svg></div>
  <div class="chart-readout" id="readout-${text(id)}">${text(formatValue(key,figures.at(-1),unit))}</div>
  <div class="md-chart-key"><span><i></i>${width>1?'7-day blocks · daily average':'Daily reading'}</span>${numeric(baseline)?`<span><i class="md-dashed"></i>28-day personal median</span>`:''}</div>`;
}

function recordsList(info,key,unit) {
  if(!info.values.length)return '';
  return `<details class="md-records"><summary>Recorded days <span>${info.values.length}</span></summary><div>${[...info.values].reverse().map(p=>`<div class="md-record-row"><time datetime="${p.date}">${text(dayLabel(p.date,true))}</time><strong>${text(formatValue(key,p.value,unit))}</strong></div>`).join('')}</div></details>`;
}

function formatDelta(key,delta,unit) {
  if(!numeric(delta))return '';
  const label=hundred.has(key)?'points':unit==='%'?'percentage points':unit;
  return formatValue(key,Math.abs(delta),label);
}

function overviewText(info,key,unit,day,asOf,peer,goals) {
  const v=info.value;
  if(v==null){
    return info.last?`The latest recorded value was ${formatValue(key,info.last.value,unit)} on ${dayLabel(info.last.date)}.`:'This date has no recorded reading.';
  }
  if(typeof v==='string'){
    const category=prettyStatus(v);
    const days=info.values.filter(p=>typeof p.value==='string'&&prettyStatus(p.value)===category).length;
    return `${category} on ${days} of ${info.values.length} recorded ${info.values.length===1?'day':'days'} in this period.`;
  }
  const goal=key==='steps'?peer('stepsGoal'):key==='hydrationMl'?peer('hydrationGoalMl'):key==='sleepMinutes'&&numeric(goals?.sleepHours)?goals.sleepHours*60:null;
  if(numeric(goal)&&goal>0){
    const left=goal-v;
    if(key==='steps'||key==='hydrationMl')return left>0?`${formatValue(key,left,unit)} remaining to reach your ${formatValue(key,goal,unit)} goal.`:`Your ${formatValue(key,goal,unit)} goal was reached${left<0?` by ${formatValue(key,-left,unit)}`:''}.`;
    return left===0?'You met your sleep-duration goal.':`${formatValue(key,Math.abs(left),unit)} ${left>0?'below':'above'} your ${formatValue(key,goal,unit)} sleep goal.`;
  }
  const correlate={
    acuteLoad:['chronicLoad','Longer-term load'],chronicLoad:['acuteLoad','Short-term load'],activeCalories:['calories','Total energy'],restingCalories:['activeCalories','Active energy'],calories:['activeCalories','Active energy'],bodyBatteryCharged:['bodyBatteryDrained','Energy used'],bodyBatteryDrained:['bodyBatteryCharged','Energy gained'],minHr:['maxHr','Daily high'],maxHr:['minHr','Daily low'],heartRate:['restingHr','Resting heart rate'],sleepAvgHr:['restingHr','Daily resting heart rate'],sleepRespiration:['respiration','Daytime breathing rate'],sleepPulseOx:['pulseOx','Daily oxygen reading'],sleepNeedMinutes:['sleepMinutes','Time asleep']
  }[key];
  if(correlate&&numeric(peer(correlate[0]))){
    return `${correlate[1]} was ${formatValue(correlate[0],peer(correlate[0]),unit)} on this date.`;
  }
  if(numeric(info.baseline)){
    const delta=v-info.baseline;
    const partial=asOf===day&&trait(key)[1]==='bar';
    const qualifier=partial?' at last sync':'';
    return Math.abs(delta)<.005?`Level with your prior median of ${formatValue(key,info.baseline,unit)}.`:`${formatDelta(key,delta,unit)} ${delta>0?'above':'below'} your usual ${formatValue(key,info.baseline,unit)}${qualifier}.`;
  }
  if(info.values.length>=2){
    const prior=info.values.filter(p=>p.date<day).at(-1);
    if(prior)return `Previous reading: ${formatValue(key,prior.value,unit)} on ${dayLabel(prior.date)}.`;
  }
  return '';
}
function periodControl(period) {
  return `<div class="md-periods" aria-label="Trend period">${[[7,'Week'],[28,'4 weeks'],[90,'3 months'],[180,'6 months']].map(([d,label])=>`<button type="button" data-period="${d}" aria-pressed="${d===period}">${label}</button>`).join('')}</div>`;
}

function metricHeader(back,date,icon) {
  return `<header class="md-top"><button type="button" class="md-top-btn" data-back="${text(back)}" aria-label="Back">${icon('back')}</button><button type="button" class="md-choose-day" data-action="calendar">${text(dayLabel(date,true))}${icon('down')}</button><button type="button" class="md-top-btn" aria-label="About this measurement" data-metric-help>${icon('info')}</button></header>`;
}

function contextRows(info,key,unit) {
  if(typeof info.value==='string'||trait(key)[1]==='status'){
    const counts=new Map();
    for(const p of info.values){if(typeof p.value==='string'){const label=prettyStatus(p.value);counts.set(label,(counts.get(label)||0)+1);}}
    return `<section class="md-panel"><h2>Recorded statuses</h2>${[...counts].sort((a,b)=>b[1]-a[1]).map(([name,count])=>`<div class="md-status"><div><span>${text(name)}</span><b>${count} ${count===1?'day':'days'}</b></div><div class="md-status-track"><i style="width:${100*count/info.values.length}%"></i></div></div>`).join('')||'<p>No status during this period.</p>'}</section>`;
  }
  const averages=[
    [`Last ${info.days} days`,info.average,info.values.length],
    [`Previous ${info.days} days`,info.previousAverage,info.previousCount],
    ['Personal median',info.baseline,info.baselineCount]
  ];
  const valid=averages.filter(([,v])=>numeric(v));
  if(!valid.length)return '';
  const current=info.average,previous=info.previousAverage;
  let comparison='';
  if(numeric(current)&&numeric(previous)&&Math.min(info.values.length,info.previousCount)>=Math.max(3,Math.ceil(info.days*.5))){
    const diff=current-previous;
    comparison=Math.abs(diff)<.005?'Both periods had the same daily average.':`Your daily average was ${formatDelta(key,diff,unit)} ${diff>0?'higher':'lower'} than the previous period.`;
  }
  return `<section class="md-panel"><h2>Your comparison</h2><dl class="md-comparison">${valid.map(([label,value,n])=>`<div><dt>${text(label)}<small>${label==='Personal median'?'Prior 28 days · ':''}${n} recorded ${n===1?'day':'days'}</small></dt><dd>${text(formatValue(key,value,unit))}</dd></div>`).join('')}</dl>${comparison?`<p class="md-compare-note">${text(comparison)}</p>`:''}</section>`;
}

function relatedRow(snapshot,metricKey,date,rows,catalog,icon) {
  const reading=getValue(snapshot,metricKey,date,rows);
  if(!validValue(reading)||!catalog[metricKey])return '';
  const {label,unit}=catalog[metricKey];
  return `<button class="md-related" type="button" data-metric="${text(metricKey)}"><span>${text(label)}</span><strong>${text(formatValue(metricKey,reading,unit))}</strong>${icon('chevron')}</button>`;
}

export function renderMetricDetail({snapshot,selectedDate,key,period=7,goals={},metricNames={},units={},currentValue,back='metrics',icon=()=>''}) {
  const catalog=measurementCatalog(metricNames,units);
  if(!catalog[key])return `<section class="md-detail">${metricHeader(back,selectedDate,icon)}<h1>Measurement unavailable</h1><button class="md-related" data-page="metrics">All measurements ${icon('chevron')}</button></section>`;
  const {label,unit}=catalog[key],group=categories[trait(key)[0]],info=metricSeries(snapshot,key,selectedDate,period,currentValue);
  const rows=new Map((snapshot.history||[]).filter(r=>r.date<=selectedDate).map(row=>[row.date,row]));
  const peer=k=>getValue(snapshot,k,selectedDate,rows);
  const options=Object.entries(catalog).filter(([k])=>k===key||validValue(peer(k))||[...rows.values()].some(r=>validValue(historyValue(r,k))));
  const picker=`<label class="md-select"><span>${text(group.name)} ${icon('down')}</span><select data-metric-picker aria-label="Choose a measurement">${Object.values(categories).map(c=>{const items=options.filter(([k])=>categories[trait(k)[0]]===c);return items.length?`<optgroup label="${text(c.name)}">${items.map(([k,v])=>`<option value="${text(k)}" ${key===k?'selected':''}>${text(v.label)}</option>`).join('')}</optgroup>`:'';}).join('')}</select></label>`;
  const {value}=info;
  const unitShown=numeric(value)&&!durations.has(key)&&!['steps','ratio','times'].includes(unit)?unit==='°C from baseline'?'°C':unit:'';
  const headline=formatValue(key,value,unit,false);
  const note=overviewText(info,key,unit,selectedDate,localDate(snapshot.dataThrough,snapshot.timezone),peer,goals);
  const goal=key==='steps'?peer('stepsGoal'):key==='hydrationMl'?peer('hydrationGoalMl'):key==='sleepMinutes'&&numeric(goals.sleepHours)?goals.sleepHours*60:null;
  const goalTrack=numeric(goal)&&goal>0&&numeric(value)?`<div class="md-goal"><div><span>${icon('target')} ${key==='sleepMinutes'?'Sleep goal':'Daily goal'}</span><b>${formatNumber(value/goal*100,0)}%</b></div><div class="md-goal-track"><i style="width:${Math.min(100,value/goal*100)}%"></i></div></div>`:'';
  const chart=dailyChart(info,key,label,unit);
  const about=trait(key)[2];
  const related=( {
    hrv:['hrvStatus','restingHr','sleepMinutes'],steps:['stepsGoal','intensityMinutes','distanceKm'],skinTemperature:['skinTemperatureAbsolute','hrv'],loadRatio:['acuteLoad','chronicLoad','loadStatus'],readiness:['hrv','sleepScore','acuteLoad'],bodyBattery:['bodyBatteryCharged','bodyBatteryDrained'],sleepScore:['sleepMinutes','sleepStress','awakeCount'],trainingStatus:['loadStatus','acuteLoad','chronicLoad'],vo2max:['restingHr','acuteLoad'],workoutBenefit:['acuteLoad','intensityMinutes']
  }[key]||Object.keys(catalog).filter(k=>k!==key&&trait(k)[0]===trait(key)[0])).filter(k=>k!==key)
    .map(k=>relatedRow(snapshot,k,selectedDate,rows,catalog,icon)).filter(Boolean).slice(0,3).join('');
  const source=snapshot.mode==='demo'?'Demo data':'Garmin';
  return `<article class="md-detail" style="--metric-hue:${group.color}">${metricHeader(back,selectedDate,icon)}
    <div class="md-layout"><div class="md-primary">
    <div class="md-hero">${picker}<h1>${text(label)}</h1><div class="md-value${typeof value==='string'?' md-text-value':''}">${text(headline)}${unitShown?`<small>${text(unitShown)}</small>`:''}</div>
      ${goalTrack}${note?`<p>${text(note)}</p>`:''}</div>
    <section class="md-trend md-panel"><h2>Trend</h2>${periodControl(info.days)}
      ${chart||(!info.values.length?`<p>No recorded readings in the last ${info.days} days.</p>`:'')}${recordsList(info,key,unit)}
    </section></div>
    <div class="md-secondary">${contextRows(info,key,unit)}
    ${related?`<section class="md-panel md-related-panel"><h2>On the same day</h2>${related}</section>`:''}
    <details id="metric-method" class="md-method"><summary>${icon('info')} About ${text(label.toLowerCase())}</summary><p>${text(about||label+' comes from your connected record.')} ${source==='Demo data'?'Illustrative demo readings.':'Source: Garmin.'}</p></details>
    </div></div></article>`;
}

export function renderMetricDirectory({snapshot,selectedDate,metricNames={},units={},back='more',icon=()=>''}) {
  const catalog=measurementCatalog(metricNames,units);
  const rows=new Map((snapshot.history||[]).filter(r=>r.date<=selectedDate).map(r=>[r.date,r]));
  const groups=Object.entries(categories).map(([groupId,group])=>{
    const entries=Object.entries(catalog).filter(([key])=>trait(key)[0]===groupId).map(([key,{label,unit}])=>{
      const today=getValue(snapshot,key,selectedDate,rows);
      if(!validValue(today)){
        const info=metricSeries(snapshot,key,selectedDate,7);
        if(!info.last)return '';
        return `<button type="button" class="md-directory-row" data-metric="${text(key)}"><span>${text(label)}<small>Last recorded ${text(dayLabel(info.last.date))}</small></span><strong>${text(formatValue(key,info.last.value,unit))}</strong>${icon('chevron')}</button>`;
      }
      return `<button type="button" class="md-directory-row" data-metric="${text(key)}"><span>${text(label)}</span><strong>${text(formatValue(key,today,unit))}</strong>${icon('chevron')}</button>`;
    }).filter(Boolean);
    return entries.length?`<details class="md-directory-group" style="--metric-hue:${group.color}" open><summary><span>${icon(group.icon)} ${group.name}</span>${icon('down')}</summary>${entries.join('')}</details>`:'';
  }).filter(Boolean);
  return `<article class="md-directory"><header class="md-top"><button type="button" class="md-top-btn" data-back="${text(back)}" aria-label="Back">${icon('back')}</button><button type="button" class="md-choose-day" data-action="calendar">${text(dayLabel(selectedDate,true))}${icon('down')}</button><span></span></header><h1>Measurements</h1><div class="md-directory-grid">${groups.join('')||'<p>No recorded measurements through this date.</p>'}</div></article>`;
}
