const minutes = value => Number.isInteger(value) && value >= 0 && value <= 1440;
const recorded = value => Number.isFinite(value) && value >= 0;
const offsetDay = (day, offset) => new Date(Date.parse(day+'T12:00:00Z')+offset*86400000).toISOString().slice(0,10);

// Garmin sends elapsed moderate/vigorous minutes in the daily record. The
// legacy export may instead contain only an already-credited total.
export function intensityCredit(moderate, vigorous, savedTotal = null) {
  if (minutes(moderate) && minutes(vigorous) && moderate + vigorous <= 1440) return moderate + 2 * vigorous;
  return recorded(savedTotal) && savedTotal <= 2880 ? savedTotal : null;
}

export function intensityWeek(history, through) {
  const elapsed = (new Date(through+'T12:00:00Z').getUTCDay()+6)%7;
  const start = offsetDay(through,-elapsed);
  const byDate = new Map(history.map(row => [row.date,row]));
  const days = Array.from({length:7},(_,i)=>{
    const date=offsetDay(start,i), row=i<=elapsed?byDate.get(date):null;
    const moderate=row?.moderateIntensityMinutes, vigorous=row?.vigorousIntensityMinutes;
    const split = intensityCredit(moderate,vigorous) !== null;
    return {date, future:i>elapsed, moderate:split?moderate:null, vigorous:split?vigorous:null,
      total:intensityCredit(moderate,vigorous,row?.intensityMinutes)};
  });
  const usable=days.filter(day=>recorded(day.total));
  const sourceGoal=[...byDate.values()].filter(r=>r.date<=through&&Number.isFinite(r.garminWeeklyIntensityGoal)&&r.garminWeeklyIntensityGoal>0)
    .sort((a,b)=>b.date.localeCompare(a.date))[0];
  const sum=key=>usable.length&&usable.every(day=>recorded(day[key]))?usable.reduce((n,d)=>n+d[key],0):null;
  return {start,end:days[6].date,through,days,elapsed:elapsed+1,observed:usable.length,
    total:sum('total'),moderate:sum('moderate'),vigorous:sum('vigorous'),previousThrough:offsetDay(through,-7),
    sourceGoal:sourceGoal?.garminWeeklyIntensityGoal??null,sourceGoalDate:sourceGoal?.date??null};
}

export function energyPoints(snapshot,date) {
  const points=new Map();
  const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:snapshot.timezone,year:'numeric',month:'2-digit',day:'2-digit'});
  const start=Date.parse(date+'T00:00:00Z')-86400000, end=start+3*86400000;
  for (const p of snapshot.bodyBatterySeries||[]) {
    const t=Date.parse(p.timestamp);
    if(t>=start&&t<end&&p.value>=5&&p.value<=100&&Number.isFinite(p.value)&&formatter.format(t)===date)points.set(t,p.value);
  }
  return [...points].sort((a,b)=>a[0]-b[0]).map(([time,value])=>({time,value,timestamp:new Date(time).toISOString()}));
}
export function dailyStrain(history,date,weeklyGoal) {
  const week=intensityWeek(history,date),reading=week.days.find(day=>day.date===date);
  const target=Number.isFinite(weeklyGoal)&&weeklyGoal>0?Math.round(weeklyGoal/7*10)/10:null;
  const value=reading?.total??null;
  const scale=Math.max(target?target*2:0,value||0,1);
  return {value,target,scale,progress:value===null?null:value/scale*100,marker:target===null?null:target/scale*100};
}
