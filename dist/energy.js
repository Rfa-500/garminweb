import {ringGraphic} from './visuals.js';
import {energyPoints,intensityWeek,dailyStrain} from './energy-data.js';

export function createEnergyViews({state,ui}) {
  const {pageTitle,icon,esc,num,dateLabel,shortTime}=ui;
  const finite=Number.isFinite;
  let layer='both';
  function orb(value){
    // Stable point positions keep motion continuous and avoid flicker on refresh.
    const dust=['','','',''];
    for(let i=1;i<=950;i++){
      const seed=(i*16807%997)/997;
      const angle=i*2.39996+seed*.2,radius=39.7*Math.sqrt(1-(1-seed)**2);
      const x=50+radius*Math.cos(angle),y=50+radius*Math.sin(angle);
      const band=Math.min(3,Math.floor((radius/40)**3*4));
      dust[band]+=`M${x.toFixed(2)} ${y.toFixed(2)}h.02 `;
    }
    const dots=dust.map((path,i)=>`<path d="${path}" fill="none" stroke="currentColor" stroke-width="${.35+i*.18}" stroke-linecap="round" opacity="${.20+i*.21}"/>`).join('');
    return `<div class="energy-orb"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="40" class="orb-edge"/><g class="orb-dust">${dots}</g></svg><div><span>Body Battery</span><strong>${num(value)}</strong><small>of 100 points</small></div></div>`;
  }
  const title=(text)=>`<h2>${esc(text)}</h2>`;
  const keyed=(name,color)=>`<span class="en-key"><i style="background:${color}"></i>${name}</span>`;
  const fullDate=d=>dateLabel(d,{weekday:'long',month:'short',day:'numeric'});
  function energyPlot(points,date,row,workouts,timezone) {
    const stress=(row.stressSeries||[]).filter(p=>finite(p.value)&&p.value>=0&&p.value<=100&&finite(Date.parse(p.timestamp)));
    if(!points.length&&!stress.length)return `<p class="en-empty">${finite(row.bodyBattery)?'Garmin saved a daily level without a timestamped energy trace.':'No energy readings are available for this day.'}</p>`;
    // Put observations on a continuous elapsed-time scale spanning this local
    // calendar day, including 23/25-hour days when viewing another time zone.
    const midnight=(day)=>{
      const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
      const target=Date.parse(day+'T00:00:00Z');let guess=target;
      for(let i=0;i<3;i++){
        const v=Object.fromEntries(fmt.formatToParts(guess).map(p=>[p.type,p.value]));
        const wall=Date.parse(`${v.year}-${v.month}-${v.day}T${v.hour}:${v.minute}:${v.second}Z`);
        if(wall===target)break;
        guess+=target-wall;
      }
      return guess;
    };
    const start=midnight(date),end=midnight(new Date(Date.parse(date)+86400000).toISOString().slice(0,10));
    const x=t=>29+Math.max(0,Math.min(1,(t-start)/(end-start)))*298;
    const y=v=>153-v*1.26;
    const spans=[];
    const add=(a,b,kind)=>{
      if(finite(a)&&finite(b)&&a<end&&b>start&&b>a)spans.push({a:Math.max(start,a),b:Math.min(end,b),kind});
    };
    add(Date.parse(row.sleepStart),Date.parse(row.sleepEnd),'sleep');
    for(const a of workouts.filter(Boolean).flatMap(a=>a.recordings||[a])){
      const from=Date.parse(a?.date),to=Date.parse(a?.endAt);
      const duration=finite(a?.durationSec)&&a.durationSec>0?a.durationSec*1000:null;
      add(from,to>from?to:duration==null?null:from+duration,'train');
    }
    const parts=[];
    for(const [i,p] of points.entries()) {
      if(!i || p.time-points[i-1].time>30*60000)parts.push([]);
      parts.at(-1).push(`${x(p.time).toFixed(2)},${y(p.value).toFixed(2)}`);
    }
    const grid=[0,25,50,75,100].map(v=>`<line class="en-grid" x1="29" x2="327" y1="${y(v)}" y2="${y(v)}"/><text x="24" y="${y(v)+3}" text-anchor="end">${v}</text>`).join('');
    const marks=spans.map(s=>`<rect class="en-band en-${s.kind}" x="${x(s.a)}" width="${Math.max(.5,x(s.b)-x(s.a))}" y="20" height="133"/><line class="en-band-mark en-${s.kind}" x1="${x(s.a)}" x2="${x(s.b)}" y1="156" y2="156"/>`).join('');
    const high=points.reduce((best,p)=>!best||p.value>best.value?p:best,null);
    const contrast=high&&points.length>1?`<p class="en-annotation">Highest reading <b>${num(high.value)}</b> at ${shortTime(high.timestamp)} · latest <b>${num(points.at(-1).value)}</b> at ${shortTime(points.at(-1).timestamp)}</p>`:'';
    const ticks=[0,.25,.5,.75,1].map((v,i)=>`<text x="${29+298*v}" y="177" text-anchor="${i===0?'start':i===4?'end':'middle'}">${shortTime(new Date(start+(end-start)*v).toISOString()).replace(':00','')}</text>`).join('');
    const readings=stress.filter(p=>Date.parse(p.timestamp)>=start&&Date.parse(p.timestamp)<end).sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
    const trace=points.length>0&&(layer!=='stress'||!readings.length),bars=readings.length>0&&(layer!=='energy'||!points.length);
    const controls=points.length&&readings.length?`<div class="plot-choice" aria-label="Timeline layers">${[['both','Both'],['energy','Energy'],['stress','Stress']].map(([key,label])=>`<button data-energy-layer="${key}" aria-pressed="${layer===key}">${label}</button>`).join('')}</div>`:'';
    const stressBars=bars?readings.map(p=>{
      const t=Date.parse(p.timestamp),w=1.5,c=p.value<=25?'#519ede':'#f9a252';
      const rect=`<rect x="${x(t)-w/2}" y="${y(p.value)}" width="${w}" height="${Math.max(.7,y(0)-y(p.value))}" fill="${c}" opacity=".74"/>`;
      return trace?rect:`<g data-chart-point="${esc(shortTime(p.timestamp)+' · Stress '+num(p.value)+' / 100')}" data-readout="energy-day">${rect}</g>`;
    }).join(''):'';
    return controls+`<div class="en-legend">${trace?keyed('Body Battery','var(--en-energy)'):''}${bars?keyed('Rest ≤25','#519ede')+keyed('Stress >25','#f9a252'):''}${spans.some(s=>s.kind==='sleep')?keyed('Sleep','var(--sleep)'):''}${spans.some(s=>s.kind==='train')?keyed('Workout','var(--effort)'):''}</div>
    <div class="chart-wrap en-plot"><svg viewBox="0 0 340 187" role="img" aria-label="Daily timeline throughout ${esc(fullDate(date))}">
    ${grid}${marks}${stressBars}${(trace?parts:[]).filter(p=>p.length>1).map(p=>`<polyline points="${p.join(' ')}" fill="none" class="en-line"/>`).join('')}
    ${(trace?points:[]).map(p=>`<g data-chart-point="${esc(shortTime(p.timestamp)+' · '+num(p.value)+' / 100')}" data-readout="energy-day"><circle cx="${x(p.time)}" cy="${y(p.value)}" r="${points.length<18?3.2:1.35}" class="en-dot"/></g>`).join('')}
    ${ticks}</svg></div><div class="chart-readout" id="readout-energy-day"></div>${trace?contrast:''}`;
  }
  function energy() {
    const {snapshot,selectedDate,day}=state();
    const row=day.day||{},pts=energyPoints(snapshot,selectedDate),last=pts.at(-1);
    const time=row.bodyBatteryObservedAt||row.observedAt;
    const useSample=last&&(!finite(row.bodyBattery)||!time||last.timestamp>=time);
    const value=useSample?last.value:row.bodyBattery;
    const stamp=useSample?last.timestamp:row.bodyBatteryObservedAt;
    const changes=[['Charged',row.bodyBatteryCharged,'+','gain'],['Drained',row.bodyBatteryDrained,'−','loss']].filter(([,n])=>finite(n));
    const balance=changes.length?`<div class="energy-balance-mini">${changes.map(([label,v,sign,tone])=>`<div class="en-${tone}"><b>${sign}${num(v)}</b><span>${label}</span></div>`).join('')}</div>`:'';
    const ranges=[['High',finite(row.bodyBatteryHigh)?row.bodyBatteryHigh:pts.length?Math.max(...pts.map(p=>p.value)):null],['Low',finite(row.bodyBatteryLow)?row.bodyBatteryLow:pts.length?Math.min(...pts.map(p=>p.value)):null]];
    const rangeLabel=finite(row.bodyBatteryHigh)&&finite(row.bodyBatteryLow)?'Daily range':'Range of available readings';
    const workouts=day.activities||[];
    const affected=workouts.filter(a=>a?.id&&finite(Date.parse(a.date))&&finite(a.bodyBatteryImpact));
    return `${pageTitle('BODY BATTERY','health')}<div class="en-page">
      <div class="energy-opening">${orb(value)}<p class="en-meta">${stamp?(useSample?'Recorded ':'Daily summary updated ')+shortTime(stamp):finite(value)?'Garmin daily summary':'No daily level recorded'}</p>
      ${balance}</div><section class="en-card en-hero"><div class="en-heading"><h2>Daily timeline</h2><small>${esc(fullDate(selectedDate))}</small></div>${energyPlot(pts,selectedDate,row,workouts,snapshot.timezone)}</section>
      <div class="en-secondary">${ranges.every(([,v])=>finite(v))?`<section class="en-card">${title('Recorded levels')}
      <div class="en-range"><span>${rangeLabel}</span><strong>${num(ranges[1][1])}–${num(ranges[0][1])}</strong></div></section>`:''}
      ${finite(row.sleepBatteryChange)?`<section class="en-card">${title('During sleep')}<button class="en-event" data-page="sleep"><span>Overnight change<small>${shortTime(row.sleepStart)} – ${shortTime(row.sleepEnd)}</small></span><b>${row.sleepBatteryChange>0?'+':''}${num(row.sleepBatteryChange)} pts</b>${icon('chevron')}</button></section>`:''}
      ${affected.length?`<section class="en-card">${title('Workout impact')}${affected.map(a=>`<button class="en-event" data-workout="${esc(a.id)}"><span>${esc(a.type)}<small>${esc(shortTime(a.date))}</small></span><b>${a.bodyBatteryImpact>0?'+':''}${num(a.bodyBatteryImpact)} pts</b>${icon('chevron')}</button>`).join('')}</section>`:''}
      <details class="en-card en-help"><summary>How to read your energy</summary><p>Garmin estimates energy reserves from heart rate variability, stress, sleep and activity. CIRQA reports levels from 5 to 100. The chart plots timestamped readings; breaks over 30 minutes stay open. Shaded intervals show when sleep or a workout overlapped the day.</p></details></div></div>`;
  }
  function weeklyPlot(week) {
    const max=Math.max(10,...week.days.map(d=>d.total||0)),limit=Math.ceil(max/10)*10,scale=117/limit;
    const labelDate=d=>dateLabel(d,{month:'short',day:'numeric'});
    const columns=week.days.map((d,i)=>{
      const x=37+i*43,y=146-(d.total||0)*scale;
      const split=finite(d.moderate),mod=split?d.moderate*scale:0,vig=split?2*d.vigorous*scale:0;
      const desc=`${labelDate(d.date)} · ${d.total===null?'No daily reading':`${num(d.total)} credited min${split?` · ${num(d.moderate)} moderate + ${num(d.vigorous)} vigorous × 2`:''}`}`;
      const segment=(top,height,cls)=>height>0?`<rect x="${x}" y="${top}" width="21" height="${height}" class="${cls}"/>`:'';
      const body=d.total==null?`<line class="en-empty-tick" x1="${x}" x2="${x+21}" y1="146" y2="146" ${d.future?'opacity=".3"':''}/>`:d.total===0?`<rect x="${x}" y="144" width="21" height="2" class="en-credit-total"/>`:split?segment(y,vig,'en-vigorous')+segment(y+vig,mod,'en-moderate'):segment(y,146-y,'en-credit-total');
      return `${d.total===null?body:`<g data-chart-point="${esc(desc)}" data-readout="intensity-week"><circle cx="${x+10.5}" cy="${y}" r="0" fill="none"/>${body}</g>`}<text x="${x+10.5}" y="170" text-anchor="middle">${['M','T','W','T','F','S','S'][i]}</text>`;
    }).join('');
    const levels=[0,.5,1].map(r=>`<line class="en-grid" x1="28" x2="329" y1="${146-r*117}" y2="${146-r*117}"/><text x="24" y="${149-r*117}" text-anchor="end">${num(limit*r)}</text>`).join('');
    return `<div class="en-legend">${week.days.some(d=>finite(d.moderate))?keyed('Moderate','var(--en-moderate)')+keyed('Vigorous × 2','var(--en-vigorous)'):''}${week.days.some(d=>finite(d.total)&&d.moderate==null)?keyed('Daily credit','var(--en-credit)'):''}</div><div class="chart-wrap en-plot"><svg viewBox="0 0 340 184" role="img" aria-label="Daily intensity minute credits for the selected week">${levels}${columns}</svg></div><div id="readout-intensity-week" class="chart-readout"></div>`;
  }
  function intensity() {
    const {selectedDate,snapshot,goals}=state(),week=intensityWeek(snapshot.history,selectedDate),prior=intensityWeek(snapshot.history,week.previousThrough);
    const target=goals.weeklyIntensityMinutes||150;
    const change=week.observed===week.elapsed&&prior.observed===prior.elapsed?week.total-prior.total:null;
    const deviceGoal=week.sourceGoal, strain=dailyStrain(snapshot.history,selectedDate,target);
    return `${pageTitle('STRAIN','training')}<div class="en-page"><div class="strain-opening"><div class="strain-orb">${ringGraphic(strain.progress,'#0093e7',6,strain.marker)}<div><span>Daily strain</span><strong>${num(strain.value)}<small>m</small></strong><small>Garmin intensity minutes</small></div></div><p><i></i> Target ${num(strain.target,1)} min · weekly goal ÷ 7</p></div>
      <section class="en-card en-hero en-effort"><div class="en-heading"><span>${icon('activity')}Week to date</span><small>${dateLabel(week.start)} – ${dateLabel(week.through)}</small></div>
      <div class="en-number">${num(week.total)}<small>min</small></div>
      <p class="en-meta">${week.observed<week.elapsed?`${week.observed} of ${week.elapsed} days have a daily reading`:'Credited intensity minutes'}</p>
      ${weeklyPlot(week)}</section>
      <div class="en-secondary"><section class="en-card">${title('Weekly goal')}<div class="en-goal"><b>${num(week.total)} <small>/ ${num(target)} min</small></b><span>${week.total===null?'':week.total>=target?'Goal reached':num(target-week.total)+' to go'}</span></div>
      <div class="en-track"><i style="width:${Math.min(100,(week.total||0)/target*100)}%"></i></div>
      ${finite(deviceGoal)&&deviceGoal!==target?`<p>Your dashboard goal is ${num(target)} minutes. Garmin recorded a ${num(deviceGoal)}-minute goal on ${dateLabel(week.sourceGoalDate)}.</p>`:''}
      ${finite(change)?`<p>${change===0?'Equal to':`${num(Math.abs(change))} min ${change>0?'above':'below'}`} the same weekdays last week (${num(prior.total)} min).</p>`:''}</section>
      ${finite(week.moderate)?`<section class="en-card">${title('How your minutes add up')}<div class="en-pair"><div class="en-mod"><span>Moderate · 1×</span><b>${num(week.moderate)} <small>min</small></b></div><div class="en-vig"><span>Vigorous · 2×</span><b>${num(week.vigorous)} <small>min</small></b></div></div><div class="en-range"><span>Credited minutes</span><strong>${num(week.moderate)} + ${num(week.vigorous*2)} = ${num(week.total)}</strong></div></section>`:''}
      <details class="en-card en-help"><summary>How Garmin counts intensity</summary><p>Garmin’s week runs Monday through Sunday. Each moderate minute earns one credit and each vigorous minute earns two. Daily totals already include workout credit. Older totals without a breakdown appear as a single bar.</p></details></div></div>`;
  }
  function preview() {
    const {selectedDate,snapshot,day}=state();
    const points=energyPoints(snapshot,selectedDate),row=day.day||{},val=finite(row.bodyBattery)?row.bodyBattery:points.at(-1)?.value;
    if(!finite(val))return '';
    return `<button class="en-preview" data-page="energy"><span>${icon('bolt')}Body Battery</span><b>${num(val)} <small>/ 100</small></b>${icon('chevron')}</button>`;
  }
  return {energy,intensity,preview,setLayer(value){if(['both','energy','stress'].includes(value))layer=value;}};

}
