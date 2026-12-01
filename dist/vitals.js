import {ringGraphic,sparkline,weekRows} from './visuals.js';
export function ring({value,progress=value,label,color,unit='',rating=''}) {
  const arc=Number.isFinite(progress)?Math.min(100,Math.max(0,progress)):0;
  return `<div class="score-ring" style="--ring-color:${color};--fill:${arc}">
    ${ringGraphic(arc,color,6)}
    <div class="ring-center"><span class="ring-wordmark">CIRQA</span><strong>${Number.isFinite(value)?Math.round(value):'—'}<small>${unit}</small></strong><b>${label}</b>${rating?`<span class="ring-rating">${rating}</span>`:''}</div></div>`;
}

export function createVitals({state,ui}) {
  const {num,esc,metric,icon,dateLabel,shortTime,hm,pageTitle,healthTile,latestHrSamples,lineChart,trendCard,deep,experience}=ui;
  const numeric=Number.isFinite;
  const fmt=(v,u='',digits=0)=>numeric(v)?num(v,digits)+u:'—';
  const summary=(body,link='insights',label='View insights')=>`<section class="v-coach"><p>${body}</p><button data-page="${link}">${label} ${icon('arrow')}</button></section>`;
  function contributors(rows,caption){
    return `<div class="v-factors">${rows.map(([glyph,label,value,hint,key])=>`<${key?'button':'div'} class="v-row" ${key?`data-metric="${key}"`:''}>${icon(glyph)}<span>${label}</span><strong>${value}</strong>${hint?`<small>${hint}</small>`:''}${key?icon('chevron','v-disclose'):''}</${key?'button':'div'}>`).join('')}<div class="v-foot">${caption}</div></div>`;
  }
  function dateCaption(){
    const {selectedDate}=state();
    return dateLabel(selectedDate,{weekday:'short',month:'short',day:'numeric',year:'numeric'});
  }
  function sleepHero(){
    const {day}=state(),night=day.sleep,row=day.day||{};
    const kind=['EXCELLENT','GOOD','FAIR','POOR'].includes(row.sleepScoreRating)?row.sleepScoreRating:'';
    const source=state().snapshot.mode==='demo'?'Demo':(row.sleepScoreSource||(row.sleepObservedAt?'Garmin Connect':'Garmin export'));
    return `<section class="v-score">
      ${ring({value:night.score,label:'Sleep score',color:'#7BA1BB',rating:kind})}
      <div class="v-source">${dateCaption()} · ${source}</div>
      ${contributors([
        ['moon','Time asleep',hm(night.durationMinutes),'','sleepMinutes'],
        ['target','Of sleep goal',fmt(night.goalPct,'%'),''],
        ['clock','Sleep efficiency',fmt(night.efficiencyPct,'%',1),''],
        ['activity','Average sleep stress',fmt(metric('sleepStress')),'','sleepStress']
      ],`${shortTime(night.start)} – ${shortTime(night.end)} · woke ${dateLabel(state().selectedDate)}`)}
      ${numeric(night.durationMinutes)&&numeric(state().goals.sleepHours)?`<div class="v-coach"><p><strong>${hm(night.durationMinutes)}</strong> asleep of your ${hm(state().goals.sleepHours*60)} goal.${night.durationMinutes<state().goals.sleepHours*60?` Another ${num(state().goals.sleepHours*60-night.durationMinutes)} min would meet it.`:' You met your sleep goal.'}</p><button data-sleep-view="night">Explore your night ${icon('arrow')}</button></div>`:''}
    </section>`;
  }
  function recovery(){
    const {day}=state(),ready=metric('readiness'),battery=metric('bodyBattery');
    const usingReadiness=numeric(ready);
    const rows=[['activity','Heart rate variability','hrv',' ms'],['heart','Resting heart rate','restingHr',' bpm'],['lungs','Respiratory rate','respiration',' /min'],['moon','Sleep score','sleepScore','']];
    const items=rows.map(([ic,name,key,unit])=>{
      const b=day.health.metrics[key];
      const delta=b?.sufficient&&numeric(b.delta)?`${b.delta>0?'↑':b.delta<0?'↓':'·'} ${num(Math.abs(b.delta),1)}`:'';
      return [ic,name,fmt(metric(key),unit,key==='respiration'?1:0),delta,key];
    });
    const insight=day.health.primaryInsight;
    return `${pageTitle('RECOVERY')}<div class="v-detail-grid"><section class="v-score">
      ${usingReadiness?ring({value:ready,label:'Training readiness',color:'#16EC06'}):`<div class="recovery-heading">${icon('heart')}<h1>Recovery signals</h1></div>`}
      <div class="v-source">${dateCaption()}${usingReadiness?' · Garmin · out of 100':''}</div>
      ${contributors(items,'Change from your previous 28-day median.')}
      ${insight?summary(esc(insight.body)):''}</section>
      <section><div class="v-subhead">Energy & recovery</div>${contributors([
        ['bolt','Body Battery',fmt(battery),'','bodyBattery'],['plus','Energy gained',fmt(metric('bodyBatteryCharged'),' pts'),'','bodyBatteryCharged'],['down','Energy used',fmt(metric('bodyBatteryDrained'),' pts'),'','bodyBatteryDrained']
      ],'Daily charge and drain recorded by Garmin.')}
      ${trendCard({key:'hrv',tabs:false})}</section></div>${deep.recoveryPanels()}`;
  }
  const monitors=[['respiration','RESP','lungs'],['pulseOx','SpO₂','drop'],['restingHr','RHR','heart'],['hrv','HRV','activity'],['skinTemperature','TEMP','thermo']];
  function monitorCard(){
    const {day}=state();
    const available=monitors.map(([key])=>day.health.metrics[key]).filter(v=>v?.sufficient&&numeric(v.value));
    const within=available.filter(v=>v.position==='within-typical').length;
    return `<section class="v-monitor"><button class="v-card-head" data-page="healthMonitor">Health monitor ${icon('chevron')}</button>
      <div class="v-monitor-strip">${monitors.map(([key,tag,ic])=>{
        const m=day.health.metrics[key],has=m?.sufficient&&numeric(m.value);
        return `<button data-metric="${key}" aria-label="${ui.metricNames[key]}">${icon(ic)}<b>${tag}</b><span class="${has?(m.position==='within-typical'?'within':'outside'):'unknown'}">${has?(m.position==='within-typical'?'✓':m.position==='above-typical'?'↑':'↓'):'—'}</span></button>`;
      }).join('')}</div>
      <div class="v-foot">${available.length?`${within} of ${available.length} comparable metrics within your usual range`:'Collecting your baseline'}</div></section>`;
  }
  function heartPanel(){
    const records=latestHrSamples(),latest=records.at(-1);
    const pts=records.map(p=>({value:p.bpm,time:Date.parse(p.timestamp),label:shortTime(p.timestamp),tooltip:`${shortTime(p.timestamp)} · ${num(p.bpm)} bpm`}));
    return `<section class="v-heart"><h2>Heart rate</h2><div class="v-heart-grid"><div class="v-heart-reading">${icon('heart')}<strong>${fmt(latest?.bpm)}</strong><small>BPM</small></div><div class="v-mini-chart">${pts.length?lineChart(pts,{id:'health-pulse',color:'#0093E7',timeSeries:true,area:true}):'<p class="empty-note">No samples for this day</p>'}</div></div><div class="v-source">${latest?'Recorded '+shortTime(latest.timestamp):dateCaption()}</div></section>`;
  }
  function stressComposition(){
    const row=state().day.day||{},entries=[['Rest','stressRestMinutes','#86b7d1'],['Low','stressLowMinutes','#2cdbad'],['Medium','stressMediumMinutes','#f2c95e'],['High','stressHighMinutes','#efa04b']];
    const valid=entries.filter(([,key])=>numeric(row[key])),total=valid.reduce((sum,[,key])=>sum+row[key],0);
    if(!total)return '';
    return `<section class="v-monitor"><h2>Time by stress level</h2><div class="stress-proportion">${valid.map(([,key,c])=>`<i style="width:${100*row[key]/total}%;background:${c}"></i>`).join('')}</div><div class="stress-legend">${valid.map(([title,key,c])=>`<span><i style="background:${c}"></i>${title}<b>${hm(row[key])}</b></span>`).join('')}</div><div class="v-foot">Hours and minutes with a recorded classification</div></section>`;
  }
  function stress(){
    const value=metric('stress'),scale=numeric(value)?Math.max(0,Math.min(100,value)):0;
    const angle=(180-scale*1.8)*Math.PI/180;
    const dot=numeric(value)?`<circle cx="${110+90*Math.cos(angle)}" cy="${110-90*Math.sin(angle)}" r="4.5" fill="white"/>`:'';
    const b=state().day.health.metrics.stress;
    return `${pageTitle('STRESS')}<div class="v-detail-grid"><section><div class="v-gauge">
      <svg viewBox="0 0 220 132" aria-hidden="true"><defs><linearGradient id="stress-scale"><stop stop-color="#83b8e0"/><stop offset=".5" stop-color="#00F19F"/><stop offset="1" stop-color="#ffab46"/></linearGradient></defs><path d="M20 110 A90 90 0 0 1 200 110" fill="none" stroke="#323e42" stroke-width="9"/><path d="M20 110 A90 90 0 0 1 200 110" fill="none" stroke="url(#stress-scale)" stroke-width="3"/>${dot}<text x="16" y="127">0</text><text x="182" y="127">100</text></svg>
      <div><strong>${fmt(value)}</strong><b>Daily average stress</b></div></div><p class="v-source">${dateCaption()} · Garmin stress scale</p>${deep.stressChart()}${stressComposition()}</section>
      <section>${summary(numeric(value)&&b?.sufficient?`Your average stress was <strong>${fmt(value)}</strong>. Your median across ${b.count} earlier recorded days was <strong>${fmt(b.baseline)}</strong>.`:'Garmin records stress during periods when usable heart-rate variability is available.')}${trendCard({key:'stress',tabs:false})}</section></div>`;
  }
  function health(){
    return `${pageTitle('HEALTH')}<div class="v-detail-grid"><section>${heartPanel()}${monitorCard()}</section><section>
      <section class="v-monitor"><button class="v-card-head" data-page="stress">Stress monitor ${icon('chevron')}</button><div class="v-stress-preview"><span>High stress<strong>${hm(metric('stressHighMinutes'))} <small>hrs</small></strong></span><span>Daily average<strong>${fmt(metric('stress'))}<small>/100</small></strong></span>${sparkline(weekRows(state().snapshot.history,state().selectedDate),'stress','#00f19f')}</div><div class="v-foot">${dateCaption()}</div></section>
      ${stressComposition()}<button class="v-link" data-page="recovery">${icon('heart')} Recovery signals ${icon('chevron')}</button><button class="v-link" data-page="energy">${icon('bolt')} Body Battery ${icon('chevron')}</button><button class="v-link" data-page="patterns">${icon('trend')} Recovery patterns ${icon('chevron')}</button></section></div>`;
  }
  function healthMonitor(){
    return `${pageTitle('HEALTH MONITOR','health')}<div class="v-detail-grid"><section>${heartPanel()}${monitorCard()}</section><section class="health-grid v-tiles">${monitors.map(([key])=>healthTile(key)).join('')}${healthTile('bodyBattery')}</section></div>`;
  }
  return {sleepHero,recovery,health,healthMonitor,stress};
}
