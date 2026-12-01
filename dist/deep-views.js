import {stageWheel,stageTrend,sleepStages,alignmentPanel} from './sleep-charts.js';
import {durationText} from './sessions.js';
import {periodComparison,sleepValue,sleepAfterSport,weeklyVolume,categorySummary} from './deep-analytics.js';
import {localDate} from './analytics.js';

export function stageIntervals(timeline,start,end) {
  if (!Number.isFinite(start)||!Number.isFinite(end)||end<=start) return [];
  const changes=new Map([[start,[]],[end,[]]]);
  for (const s of timeline||[]) {
    const a=Math.max(start,Date.parse(s.start)), b=Math.min(end,Date.parse(s.end));
    if (!Number.isFinite(a)||!Number.isFinite(b)||a>=b) continue;
    const stage=['awake','rem','light','deep'].includes(s.stage)?s.stage:'unclassified';
    for(const [at,delta] of [[a,1],[b,-1]]) {
      if (!changes.has(at)) changes.set(at,[]);
      changes.get(at).push([stage,delta]);
    }
  }
  const active=new Map(), result=[];
  let cursor=start;
  for (const t of [...changes.keys()].sort((a,b)=>a-b)) {
    if (t>cursor) {
      const stage=active.size===0?'missing':active.size===1?active.keys().next().value:'unclassified';
      const previous=result.at(-1);
      if(previous?.stage===stage) previous.end=t;
      else result.push({stage,start:cursor,end:t});
    }
    for(const [stage,delta] of changes.get(t)) {
      const n=(active.get(stage)||0)+delta;
      if(n>0) active.set(stage,n); else active.delete(stage);
    }
    cursor=t;
  }
  return result;
}

export function sleepBuckets(rows,metric,days) {
  const width=days>28?7:1, groups=[];
  for(let i=0;i<rows.length;i+=width) {
    const chunk=rows.slice(i,i+width), values=chunk.map(r=>sleepValue(r,metric)).filter(Number.isFinite);
    groups.push({start:chunk[0].date,end:chunk.at(-1).date,count:values.length,days:chunk.length,
      value:values.length?values.reduce((a,b)=>a+b,0)/values.length:null});
  }
  return groups;
}

export function createDeepViews({state,ui,render,sleepHero}){
 const {esc,num,hm,longTime,dateLabel,shortTime,icon,colors,pageTitle,dial,periods,historyWindow,lineChart,barsChart,insightCard}=ui;
 const stagePalette=Object.fromEntries(Object.entries(sleepStages).map(([k,v])=>[k,v.color]));
 let selectedPhase=null;
 let trendSleepKey='sleepMinutes',sleepTab='overview',nightMetric='sleepHeartRate',workoutSignal='speedMps';
 const finite=n=>typeof n==='number'&&Number.isFinite(n);
 const signed=(n,unit='')=>finite(n)?(n>0?'+':'')+num(n,1)+unit:'—';
 const card=(title,subtitle,body,note='')=>`<section class='card detail-panel'><div class='card-head'><div><h2>${esc(title)}</h2>${subtitle?`<p>${esc(subtitle)}</p>`:''}</div></div>${body}${note?`<p class='chart-explanation'>${esc(note)}</p>`:''}</section>`;
 const current=()=>state().snapshot.history.find(r=>r.date===state().selectedDate)||{};
 const stats=items=>`<div class='detail-stat-row'>${items.map(([value,label])=>`<div class='detail-stat'><strong>${value}</strong><span>${label}</span></div>`).join('')}</div>`;
 function timeline(row) {
  const {snapshot,selectedDate}=state();
  const start=Date.parse(row.sleepStart),end=Date.parse(row.sleepEnd);
  const segments=stageIntervals(row.sleepTimeline,start,end);
  if (!segments.some(s=>s.stage!=='missing')) {
    const last=snapshot.history.filter(r=>r.date<selectedDate && r.sleepTimeline?.length && Date.parse(r.sleepEnd)>Date.parse(r.sleepStart)).sort((a,b)=>b.date.localeCompare(a.date))[0];
    return card('Stage timeline',dateLabel(selectedDate),`<p class="sn-empty">No stage-by-stage recording for this night.</p>${last?`<button class="sn-link" data-date="${esc(last.date)}">View ${dateLabel(last.date)} timeline ${icon('chevron')}</button>`:''}`);
  }
  const levels=['awake','rem','light','deep'];
  if (segments.some(s=>s.stage==='missing'||s.stage==='unclassified')) levels.push('gap');
  const labels={awake:'Awake',rem:'REM',light:'Light',deep:'Deep',gap:'No stage',missing:'No sample',unclassified:'Unclassified'};
  const time=t=>shortTime(new Date(t).toISOString());
  const x=t=>65+(t-start)/(end-start)*275;
  const y=level=>16+levels.indexOf(level)*28;
  const h=levels.length*28+46;
  const measured=segments.filter(s=>levels.slice(0,4).includes(s.stage)).reduce((n,s)=>n+s.end-s.start,0);
  const svg=`<div class="chart-wrap sn-timeline"><svg viewBox="0 0 360 ${h}" role="img" aria-label="Sleep stages from ${time(start)} to ${time(end)}">
    <defs><pattern id="sn-gap-hatch" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M0 5L5 0" stroke="#92a4b0" stroke-width="1.6"/></pattern></defs>
    ${levels.map(k=>`<text class="chart-label" x="2" y="${y(k)+14}">${labels[k]}</text><line class="chart-grid" x1="65" x2="340" y1="${y(k)+10}" y2="${y(k)+10}"/>`).join('')}
    ${segments.map(s=>{
      const isGap=s.stage==='missing'||s.stage==='unclassified', rowY=y(isGap?'gap':s.stage);
      const msg=`${labels[s.stage]} · ${time(s.start)}–${time(s.end)} · ${num((s.end-s.start)/60000,1)} min`;
      return `<g tabindex="0" role="button" data-chart-point="${esc(msg)}" data-readout="stages" aria-label="${esc(msg)}"><rect x="${x(s.start)}" y="${rowY}" height="18" width="${x(s.end)-x(s.start)}" fill="${isGap?'url(#sn-gap-hatch)':stagePalette[s.stage]}"/></g>`;
    }).join('')}
    ${[0,.5,1].map(r=>`<text class="chart-label" x="${65+275*r}" y="${h-8}" text-anchor="${r===0?'start':r===1?'end':'middle'}">${time(start+r*(end-start))}</text>`).join('')}</svg></div><div id="readout-stages" class="chart-readout">Explore a sleep stage</div>`;
  return card('Stage timeline',`${hm(measured/60000)} classified · ${time(start)}–${time(end)}`,svg);
}
 function comparison() {
  const {snapshot,selectedDate,period}=state();
  const rows=[['Time asleep','sleepMinutes',' min'],['Sleep score','sleepScore',' pts'],['Efficiency','efficiency',' pp']];
  const parts=rows.map(([label,key,unit])=>{
    const c=periodComparison(snapshot,selectedDate,period,key);
    if(!c.count&&!c.previousCount) return '';
    const format=v=>!finite(v)?'—':key.toLowerCase().includes('minutes')?hm(v):num(v,1)+(key==='efficiency'?'%':'');
    return `<tr><th scope="row">${label}<small>${c.count} / ${c.previousCount} nights</small></th><td>${format(c.now)}</td><td>${format(c.previous)}</td><td>${signed(c.delta,unit)}</td></tr>`;
  }).join('');
  return card('How your sleep changed',`${period}-day averages · current and preceding periods`,parts?`<div class="sn-table-wrap"><table class="sn-table"><thead><tr><th>Metric</th><th>Current</th><th>Prior</th><th>Change</th></tr></thead><tbody>${parts}</tbody></table></div>`:'<p class="sn-empty">No nights recorded in either period.</p>');
}
 function nightVitals(row){
  const fields=[['sleepAvgHr','Overnight heart rate',' bpm'],['restingHr','Resting heart rate',' bpm'],['hrv','Overnight HRV',' ms'],['sleepRespiration','Average breathing',' brpm'],['sleepMinRespiration','Lowest breathing',' brpm'],['sleepPulseOx','Average oxygen','%'],['sleepMinOx','Lowest oxygen','%'],['sleepStress','Average sleep stress',' / 100'],['sleepBatteryChange','Body Battery change',' pts'],['awakeCount','Awakenings',''],['restlessMoments','Restless moments',''],['skinTemperature','Skin temperature change',' °C']];
  const values={...row,awakeCount:row.awakeCount??row.sleepAwakenings};
  const entries=fields.filter(([key])=>finite(values[key]));
  const status=typeof row.hrvStatus==='string'&&row.hrvStatus.trim()?`<div><dt>7-day HRV status</dt><dd>${esc(row.hrvStatus.toLowerCase().replaceAll('_',' '))}</dd></div>`:'';
  return entries.length||status?card('Overnight measurements','',`<dl class="night-vitals">${entries.map(([key,label,unit])=>`<div><dt>${label}</dt><dd>${key==='sleepBatteryChange'&&row[key]>0?'+':''}${num(values[key],1)}<small>${unit}</small></dd></div>`).join('')}${status}</dl>`):'';
 }
 function overnight(row) {
  const options={sleepHeartRate:['Heart rate','bpm','bpm','sleepAvgHr'],sleepHrv:['HRV','value','ms','hrv'],sleepBreathing:['Breathing','value','brpm','sleepRespiration']};
  const available=Object.keys(options).filter(k=>finite(row[options[k][3]])||row[k]?.some(p=>finite(p[options[k][1]])));
  if(!available.length) return '';
  const selected=available.includes(nightMetric)?nightMetric:available[0];
  const [title,key,unit,average]=options[selected];
  const samples=(row[selected]||[]).filter(p=>finite(Date.parse(p.timestamp))&&finite(p[key])).sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
  const metricTabs=`<div class="sn-trend-tabs" aria-label="Overnight metric">${available.map(k=>`<button data-night-metric="${k}" aria-pressed="${selected===k}">${options[k][0]}</button>`).join('')}</div>`;
  const summary=finite(row[average])?`<div class="sn-trend-summary"><strong>${num(row[average],1)}<small> ${unit}</small></strong><span>Overnight average</span></div>`:'';
  const chart=samples.length?lineChart(samples.map(p=>({time:Date.parse(p.timestamp),value:p[key],label:shortTime(p.timestamp),tooltip:`${shortTime(p.timestamp)} · ${num(p[key],1)} ${unit}`})),{timeSeries:true,id:'sleep-vitals',color:selected==='sleepHeartRate'?'#ff907d':selected==='sleepHrv'?'#ae9bfa':'#7bc1e9',unit,area:true}):'<p class="sn-empty">Only the overnight average was recorded.</p>';
  return card('Overnight signals',title,metricTabs+summary+chart);
}
 function scoreFactors(row){const names={quality:'Quality',duration:'Duration',recovery:'Recovery',deep:'Deep sleep',rem:'REM sleep',light:'Light sleep',restfulness:'Restfulness',interruptions:'Interruptions'},values=Object.entries(row.sleepScores||{}).filter(([k,v])=>names[k]&&finite(v));return values.length?card('What shaped your sleep score','Scores reported by Garmin',`<div class='factor-list'>${values.map(([k,v])=>`<div><span>${names[k]}</span><div class='slim-track'><i style='width:${v}%;background:${colors.sleep}'></i></div><b>${num(v)}</b></div>`).join('')}</div>`,'Each component uses Garmin’s 0–100 scale. Higher values indicate stronger component scores.'):'';}
 function temperature(row){if(!finite(row.skinTemperature))return '';return card('Overnight skin temperature','Compared with your Garmin baseline',stats([[signed(row.skinTemperature,'°'),'CHANGE FROM BASELINE'],[num(row.skinTemperatureAbsolute,1)+'°C','RECORDED SKIN TEMPERATURE']]),'This is skin temperature, not core body temperature. Read the trend alongside sleep, your environment, and how you feel.');}
 function durationChart() {
  const {goals,period}=state(), rows=historyWindow();
  const options={sleepMinutes:'Duration',sleepScore:'Score',efficiency:'Efficiency',stages:'Stages'};
  const timed=trendSleepKey.toLowerCase().includes('minutes'),goal=trendSleepKey==='sleepMinutes'&&goals.sleepHours>0?goals.sleepHours*60:null;
  const points=sleepBuckets(rows,trendSleepKey,period);
  const values=rows.map(r=>sleepValue(r,trendSleepKey)).filter(finite);
  const tabs=`<div class="sn-trend-tabs" aria-label="Sleep trend metric">${Object.entries(options).map(([k,label])=>`<button data-sleep-trend="${k}" aria-pressed="${k===trendSleepKey}">${label}</button>`).join('')}</div>`;
  const plot=body=>`<section class="card detail-panel sn-trend-panel" aria-label="Sleep trend">${tabs}${body}</section>`;
  if(trendSleepKey==='stages')return plot(stageTrend(rows,period,dateLabel));
  if(!values.length) return plot('<p class="sn-empty">No readings in this period.</p>');
  const max=timed?Math.max(60,Math.ceil(Math.max(...values,goal||0)/60)*60):100;
  const y=v=>139-Math.min(v,max)/max*104;
  const format=v=>timed?durationText(v):num(v,1)+(trendSleepKey==='efficiency'?'%':' / 100');
  const axis=v=>timed?num(v/60,1)+'h':num(v);
  const width=296/Math.max(1,points.length), group=(p)=>p.days>1?`${dateLabel(p.start)}–${dateLabel(p.end)}`:dateLabel(p.start);
  const summary=values.reduce((n,v)=>n+v,0)/values.length;
  const c=periodComparison(state().snapshot,state().selectedDate,period,trendSleepKey);
  const compared=finite(c.delta)?Math.abs(c.delta)<.05?'Same as the previous period':(timed?durationText(Math.abs(c.delta)):num(Math.abs(c.delta),1)+(trendSleepKey==='efficiency'?' pp':' pts'))+' '+(c.delta>0?'above':'below')+' the previous average':'';
  const summaryHtml=`<div class="sn-average"><span>${options[trendSleepKey]} · average of ${values.length} nights</span><strong>${format(summary)}</strong>${compared?`<small>${compared}</small>`:''}</div>`;
  if(!timed) {
    const measured=points.map(p=>p.value).filter(finite);
    const low=Math.max(0,Math.floor((Math.min(...measured)-2)/2)*2);
    const high=Math.min(100,Math.ceil((Math.max(...measured)+2)/2)*2);
    const trace=points.map(p=>({label:dateLabel(p.start),value:p.value,tooltip:`${group(p)} · ${finite(p.value)?format(p.value):'No reading'}${p.days>1?` · ${p.count}/${p.days} nights`:''}`}));
    return plot(summaryHtml+lineChart(trace,{id:'sleep-trend',color:trendSleepKey==='efficiency'?'#52d9bb':'#94a9ff',min:low,max:high,unit:trendSleepKey==='efficiency'?'%':'pts'}));
  }
  const ticks=new Set([0,Math.floor((points.length-1)/2),points.length-1]);
  const chart=`${summaryHtml}
    <div class="chart-wrap"><svg viewBox="0 0 360 174" role="img" aria-label="${options[trendSleepKey]} by ${period>28?'date range':'wake-up date'}">
    ${[0,max/2,max].map(v=>`<line class="chart-grid" x1="34" x2="343" y1="${y(v)}" y2="${y(v)}"/><text class="chart-label" x="1" y="${y(v)+4}">${axis(v)}</text>`).join('')}
    ${points.map((p,i)=>{
      const measured=finite(p.value), text=`${group(p)} · ${measured?format(p.value):'No reading'}${p.days>1?` · ${p.count}/${p.days} nights`:''}`;
      return `<g tabindex="0" role="button" data-chart-point="${esc(text)}" data-readout="sleep-duration" aria-label="${esc(text)}"><rect x="${39+i*width}" y="${measured?y(p.value):26}" width="${Math.max(1,width*.76)}" height="${measured?Math.max(1,139-y(p.value)):114}" fill="${measured?(goal&&p.value>=goal?'#56cdbb':'#78a4c4'):'transparent'}" rx="1.2"/></g>`;
    }).join('')}
    ${goal?`<line x1="35" x2="343" y1="${y(goal)}" y2="${y(goal)}" stroke="#a6eddc" stroke-width="1.5" stroke-dasharray="5 4"/>`:''}
    ${points.map((p,i)=>ticks.has(i)?`<text class="chart-label" x="${39+i*width+width*.38}" y="163" text-anchor="${i===0?'start':i===points.length-1?'end':'middle'}">${dateLabel(p.start)}</text>`:'').join('')}
    </svg></div><div class="sn-legend"><span>${goal?'Below goal':period>28?'Average per date range':'Nightly reading'}</span>${goal?`<span class="met-key">Goal met</span><span class="sn-goal">${durationText(goal)} goal</span>`:''}</div><div id="readout-sleep-duration" class="chart-readout">Explore readings</div>`;
  return plot(chart);
}
 function schedule() {
  const {snapshot,selectedDate}=state();
  const rows=snapshot.history.filter(r=>r.date<=selectedDate&&Date.parse(r.sleepEnd)>Date.parse(r.sleepStart))
    .sort((a,b)=>a.date.localeCompare(b.date)).slice(-7);
  if (!rows.length) return '';
  const clock=new Intl.DateTimeFormat('en-GB',{timeZone:snapshot.timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  function hour(iso,wake) {
    const [h,m]=clock.format(new Date(iso)).split(':').map(Number);
    const dayDelta=(Date.parse(localDate(iso,snapshot.timezone))-Date.parse(wake))/86400000;
    return h+m/60+24*dayDelta;
  }
  const range=rows.map(r=>({...r,from:hour(r.sleepStart,r.date),to:hour(r.sleepEnd,r.date)})).filter(r=>r.to>r.from);
  if (!range.length) return '';
  const lo=Math.floor(Math.min(...range.map(r=>r.from))), hi=Math.ceil(Math.max(...range.map(r=>r.to)));
  const x=v=>65+(v-lo)/Math.max(1,hi-lo)*270;
  const ticks=[lo,Math.round((lo+hi)/2),hi];
  return card('Sleep schedule',`Last ${range.length} recorded nights · local time`,`<div class="chart-wrap"><svg viewBox="0 0 360 ${46+range.length*28}" role="img" aria-label="Bedtime and wake time by night">
    ${[...new Set(ticks)].map(v=>`<text x="${x(v)}" y="15" text-anchor="middle" class="chart-label">${String(((v%24)+24)%24).padStart(2,'0')}:00</text><line class="chart-grid" x1="${x(v)}" x2="${x(v)}" y1="24" y2="${33+range.length*28}"/>`).join('')}
    ${range.map((r,i)=>{
      const label=`${dateLabel(r.date)} · ${shortTime(r.sleepStart)}–${shortTime(r.sleepEnd)}`;
      return `<g data-chart-point="${esc(label)}" data-readout="schedule" tabindex="0" role="button" aria-label="${esc(label)}"><text class="chart-label" x="1" y="${43+i*28}">${dateLabel(r.date)}</text><rect x="${x(r.from)}" y="${31+i*28}" width="${x(r.to)-x(r.from)}" height="16" rx="4" fill="${colors.sleep}"/></g>`;
    }).join('')}</svg></div><div id="readout-schedule" class="chart-readout">Explore bedtime and wake time</div>`);
}
 function sleep() {
  const {day,selectedDate}=state(),s=day.sleep;
  const row={...current(),sleepStages:current().sleepStages??s.stages,sleepStart:current().sleepStart??s.start,sleepEnd:current().sleepEnd??s.end,date:selectedDate};
  const tabs=`<div class="detail-tabs sn-tabs" aria-label="Sleep detail view">${[['overview','Overview'],['night','Your night'],['trends','Trends']].map(([key,label])=>`<button id="sleep-view-${key}" data-sleep-view="${key}" class="${sleepTab===key?'active':''}" aria-pressed="${sleepTab===key}">${label}</button>`).join('')}</div>`;
  let content;
  if(sleepTab==='night') content=`<div class="two-col"><section>${stageWheel(row,selectedPhase)}${timeline(row)}</section><section>${alignmentPanel(row,state().snapshot.timezone)}${nightVitals(row)}${overnight(row)}</section></div>`;
  else if(sleepTab==='trends') content=`<div class="sn-night-title"><h2>Sleep trends</h2>${periods()}</div><div class="two-col"><section>${durationChart()}${schedule()}</section><section>${comparison()}</section></div>`;
  else {
    const timing=finite(s.bedtimeVariabilityMinutes)?`<li><span>Bedtime variability<small>${s.timingNights} recorded bedtimes · standard deviation</small></span><b>${num(s.bedtimeVariabilityMinutes)} min</b></li>`:'';
    const baseline=s.baseline?.sufficient?`<li><span>Usual time asleep<small>Median of ${s.baseline.count} earlier nights</small></span><b>${hm(s.baseline.baseline)}</b></li>`:'';
    const goal=s.recordedNights>0&&finite(s.nightsAtGoal)?`<li><span>Nights at your goal<small>Last 7 days</small></span><b>${s.nightsAtGoal} / ${s.recordedNights}</b></li>`:'';
    content=`${sleepHero()}<div class="two-col"><section>${scoreFactors(row)}</section><section>${goal||baseline||timing?card('Your sleep in context','',`<ul class="sn-context">${goal}${baseline}${timing}</ul><button class="sn-link" data-sleep-view="trends">View trends ${icon('arrow')}</button>`):''}</section></div>`;
  }
  return `${pageTitle('SLEEP')}<div class="sleep-native">${tabs}${content}</div>`;
}
 function workoutOverlay(c){if(!c.previous)return '';const series=[{a:c.current,color:colors.effort,label:'Selected'},{a:c.previous,color:'#adb9c7',label:'Earlier'}],points=series.flatMap(s=>s.a.heartRateSamples||[]);if(series.some(s=>!s.a.heartRateSamples?.length))return card('Heart rate by session','Two recorded traces required',`<p class='empty-note'>One or both sessions lack recorded heart-rate samples. The session summaries below still show the available comparisons.</p>`);const low=Math.max(40,Math.floor(Math.min(...points.map(p=>p.bpm))/10)*10-10),high=Math.ceil(Math.max(...points.map(p=>p.bpm))/10)*10+10,maxMinutes=Math.max(1,...series.map(s=>Math.max(s.a.durationSec/60,(Date.parse(s.a.heartRateSamples.at(-1).timestamp)-Date.parse(s.a.date))/60000))),x=t=>35+t/maxMinutes*307,y=v=>145-(v-low)/(high-low)*115;
  const plot=series.map((s,index)=>{let previous,previousRecording;let path='';const nodes=(s.a.heartRateSamples||[]).map(p=>{const minute=(Date.parse(p.timestamp)-Date.parse(s.a.date))/60000,px=x(minute),py=y(p.bpm);path+=(previous==null||minute-previous>5||p.recordingId!==previousRecording?'M':'L')+px.toFixed(2)+','+py.toFixed(2)+' ';previous=minute;previousRecording=p.recordingId;const label=s.label+' · '+num(minute,1)+' min · '+p.bpm+' bpm';return `<g tabindex='0' role='button' data-chart-point='${label}' data-readout='compare-hr' aria-label='${label}'><circle cx='${px}' cy='${py}' r='4' fill='transparent'/></g>`;}).join('');return `<path d='${path}' stroke='${s.color}' stroke-width='1.6' ${index?`stroke-dasharray='5 3'`:''} fill='none'/>${nodes}`;}).join('');
  return card('Heart rate by session','Heart rate aligned by elapsed time',`<div class='chart-wrap'><svg viewBox='0 0 360 180' role='img' aria-label='Latest and previous workout heart-rate comparison'>${[low,(low+high)/2,high].map(v=>`<line class='chart-grid' x1='35' x2='343' y1='${y(v)}' y2='${y(v)}'/><text class='chart-label' x='2' y='${y(v)+4}'>${num(v)}</text>`).join('')}${plot}${[0,maxMinutes/2,maxMinutes].map(v=>`<text class='chart-label' x='${x(v)}' y='167' text-anchor='${v===0?'start':v===maxMinutes?'end':'middle'}'>${num(v)} min</text>`).join('')}</svg></div><div class='trace-legend'>${series.map(s=>`<span><i style='background:${s.color}'></i>${s.label} · ${dateLabel(s.a.date)} · ${hm(s.a.durationSec/60)}</span>`).join('')}</div><div class='chart-readout' id='readout-compare-hr'>Touch either trace to explore the recorded heart rate.</div>`,'Time is aligned to the start of each workout. Different lengths remain visible. A lower heart rate alone does not prove better performance.');
 }
 function recordedSignals(activity){
  const samples=activity.recordSamples||[];
  const signals={speedMps:['Speed','km/h',3.6],distanceM:['Distance','km',.001],cadence:['Cadence','cycles/min',1],power:['Power','W',1]};
  const keys=Object.keys(signals).filter(key=>samples.some(p=>finite(p[key])));
  if(!keys.length)return '';
  const key=keys.includes(workoutSignal)?workoutSignal:keys[0], [title,unit,scale]=signals[key];
  const points=samples.filter(p=>finite(p[key])).map(p=>({time:Date.parse(p.timestamp),recordingId:p.recordingId,value:p[key]*scale,label:shortTime(p.timestamp),tooltip:shortTime(p.timestamp)+' · '+num(p[key]*scale,2)+' '+unit}));
  return card('Workout recordings',title+' · '+unit+(key==='distanceM'&&activity.recordings?' · per recording':''),`<div class='metric-tabs'>${keys.map(k=>`<button data-workout-signal='${k}' class='${k===key?'active':''}' aria-pressed='${k===key}'>${signals[k][0]}</button>`).join('')}</div>${lineChart(points,{id:'workout-signal',timeSeries:true,color:colors.effort,unit})}`,'Each point is a recorded sample from the workout file. The chart keeps up to one sample per minute.');
 }
 function trainingPanels(data){const {snapshot,selectedDate,selectedSport}=state(),weeks=weeklyVolume(snapshot,selectedDate),categories=categorySummary(snapshot,selectedDate),after=sleepAfterSport(snapshot,selectedSport,selectedDate);return `<div class='section-heading'><h2>Training summary</h2><span class='mini'>Last 28 days</span></div><div class='two-col'><section>${card('Weekly training time','Recorded activity time in four 7-day blocks',barsChart(weeks.map(w=>({label:dateLabel(w.start),value:w.minutes,tooltip:dateLabel(w.start)+'–'+dateLabel(w.end)+' · '+longTime(w.minutes)+' · '+w.sessions+' sessions'})),{id:'weekly-volume',color:colors.effort}),'Volume counts time across all recorded sports. Zero means no workout recorded in that block, not proof of inactivity.')}${loadChart()}${card('Sleep after '+selectedSport,after.afterCount+' nights after this sport',after.sufficient?stats([[hm(after.after),'AFTER '+esc(selectedSport.toUpperCase())],[hm(after.without),'AFTER NO RECORDED WORKOUT']]):`<p class='empty-note'>At least three nights in each group are needed for this comparison. Currently ${after.afterCount} and ${after.withoutCount}.</p>`,after.sufficient?'Based on '+after.afterCount+' vs '+after.withoutCount+' nights. This is an association, not evidence that training caused the difference.':'Your sleep history will make this comparison more useful over time.')}</section><section>${card('Compare your exercise categories','Time, effort and recorded heart rate',`<div class='category-list'>${categories.map(c=>`<button data-sport='${esc(c.type)}' class='category-row'><div><strong>${esc(c.type)}</strong><span>${c.sessions} sessions · ${longTime(c.minutes)}</span></div><div class='category-mini'><b>${num(c.loadPerHour,1)}</b><small>load / hour</small><b>${num(c.averageHr)}</b><small>avg bpm</small></div><div class='slim-track'><i style='width:${c.minutes/Math.max(...categories.map(c=>c.minutes))*100}%;background:${colors.effort}'></i></div></button>`).join('')}</div>`,'Use categories to explore your own patterns. Heart rate and training load do not rank soccer skill, strength, and running performance on a common scale.')}${data.comparison?card('Your comparable-session baseline',data.comparison.matched.count+' earlier sessions within ±20% of the latest duration',stats([[num(data.comparison.matched.averages.loadPer60,1),'TYPICAL LOAD / HOUR'],[num(data.comparison.matched.averages.avgHr)+' bpm','TYPICAL AVERAGE HR']]),'This baseline includes only earlier sessions in the same category. Small samples should be treated cautiously.'):''}</section></div>`;}
 function loadChart(){const rows=historyWindow(),valid=rows.filter(r=>finite(r.acuteLoad)||finite(r.chronicLoad));if(!valid.length)return '';const {selectedDate}=state(),row=current();return card('Training load over time','Garmin’s recent load and longer-term baseline',`<div class='load-status'><strong>${esc((row.trainingStatus||'Recorded load').replaceAll('_',' ').toLowerCase())}</strong>${finite(row.loadRatio)?`<span>${num(row.loadRatio,2)} load ratio · ${esc((row.loadStatus||'').toLowerCase())}</span>`:''}</div><div class='trace-legend'><span><i style='background:${colors.effort}'></i>Acute load</span><span><i style='background:#8998ae'></i>Chronic load</span></div>${lineChart(rows.map(r=>({value:r.acuteLoad,label:dateLabel(r.date),tooltip:dateLabel(r.date)+' · acute '+num(r.acuteLoad)+' / chronic '+num(r.chronicLoad)})),{id:'acute-load',color:colors.effort,unit:'load'})}${lineChart(rows.map(r=>({value:r.chronicLoad,label:dateLabel(r.date),tooltip:dateLabel(r.date)+' · chronic '+num(r.chronicLoad)})),{id:'chronic-load',color:'#8998ae',unit:'load'})}`,'These are Garmin’s imported load calculations. Compare their direction over time; the two charts have their own labeled scales. Export-only metrics retain their recorded dates.');}
 function recoveryPanels(){const row=current(),factors=row.readinessFactors||{},names={sleep:'Last night’s sleep',recovery:'Recovery time',load:'Training load',stress:'Recent stress',hrv:'HRV',sleepHistory:'Recent sleep'};return `<div class='two-col'><section>${Object.keys(factors).length?card('What shapes your readiness','Garmin factor scores · imported '+dateLabel(row.readinessObservedAt),`<div class='factor-list'>${Object.entries(factors).map(([k,v])=>`<div><span>${names[k]}</span><div class='slim-track'><i style='width:${v}%;background:${colors.recovery}'></i></div><b>${num(v)}</b></div>`).join('')}</div>`,'These are Garmin’s recorded factor scores, not the weights used in its readiness formula. Readiness is different from Body Battery.'):''}${temperature(row)}</section><section>${loadChart()}</section></div>`;}
 function stressChart(){const samples=current().stressSeries||[];return samples.length?card('Stress through your day','Recorded Garmin stress · 0–100',lineChart(samples.map(p=>({time:Date.parse(p.timestamp),value:p.value,label:shortTime(p.timestamp),tooltip:shortTime(p.timestamp)+' · '+num(p.value)})),{id:'stress-day',timeSeries:true,color:colors.recovery,min:0,max:100}),'Negative values representing activity, off-wrist time or unavailable measurements are omitted. A daily average can hide these changes.'):'';}
 document.addEventListener('click',event=>{const button=event.target.closest('button');const phase=event.target.closest('[data-sleep-phase]')?.dataset.sleepPhase;if(phase){selectedPhase=selectedPhase===phase?null:phase;render();document.querySelector('button[data-sleep-phase="'+phase+'"]')?.focus({preventScroll:true});return;}if(button?.dataset.sleepView){sleepTab=button.dataset.sleepView;render();document.getElementById('sleep-view-'+sleepTab)?.focus({preventScroll:true});window.scrollTo(0,0);}if(button?.dataset.sleepTrend){trendSleepKey=button.dataset.sleepTrend;render();document.querySelector('[data-sleep-trend][aria-pressed="true"]')?.focus({preventScroll:true});}if(button?.dataset.workoutSignal){workoutSignal=button.dataset.workoutSignal;render();}if(button?.dataset.nightMetric){nightMetric=button.dataset.nightMetric;render();}});
 return {sleep,workoutOverlay,recordedSignals,trainingPanels,recoveryPanels,stressChart};
}
