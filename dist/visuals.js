export function ringGraphic(percent,color,weight=6,target=null) {
  const amount=Number.isFinite(percent)?Math.max(0,Math.min(100,percent)):0;
  const r=45, x=50, y=50;
  const angle=(amount/100)*2*Math.PI-Math.PI/2;
  const endpoint=[(x+r*Math.cos(angle)).toFixed(3),(y+r*Math.sin(angle)).toFixed(3)];
  const segment=amount>=100?`<circle cx="50" cy="50" r="45" stroke="${color}"/>`:amount>0?`<path d="M50 5 A45 45 0 ${amount>50?1:0} 1 ${endpoint.join(' ')}" stroke="${color}" stroke-linecap="round"/>`:'';
  let mark='';
  if(Number.isFinite(target)){
    const t=(target/100)*2*Math.PI-Math.PI/2,edge=d=>[50+d*Math.cos(t),50+d*Math.sin(t)].map(n=>n.toFixed(2)).join(' ');
    mark=`<path d="M${edge(r-weight/2-1.5)} L${edge(r+weight/2+1.5)}" stroke="#f8fcff" stroke-width="1.9" stroke-linecap="round"/>`;
  }
  return `<svg class="progress-graphic" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><g fill="none" stroke-width="${weight}"><circle cx="50" cy="50" r="45" stroke="#354047"/>${segment}${mark}</g></svg>`;
}

export function weekRows(history,date) {
  const rows=new Map(history.map(row=>[row.date,row]));
  const end=Date.parse(date+'T12:00:00Z');
  return Array.from({length:7},(_,i)=>rows.get(new Date(end-(6-i)*86400000).toISOString().slice(0,10)));
}

export function sparkline(rows,key,color) {
  const samples=rows.map(r=>r?.[key]), valid=samples.filter(Number.isFinite);
  if(valid.length<2)return '';
  const high=Math.max(...valid),low=Math.min(...valid);
  let path='',last=null;
  for(let i=0;i<samples.length;i++){
    if(!Number.isFinite(samples[i])){last=null;continue;}
    const x=3+74*i/Math.max(1,samples.length-1),y=high===low?15:25-(samples[i]-low)*20/(high-low);
    path+=`${last?'L':'M'}${x.toFixed(1)} ${y.toFixed(1)} `;last={x,y};
  }
  return `<svg class="mini-trace" viewBox="0 0 80 30" aria-hidden="true" focusable="false"><path d="${path}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>${last?`<circle cx="${last.x}" cy="${last.y}" r="2.7" fill="${color}"/>`:''}</svg>`;
}
