// The Personal API describes each array column. Never assume the device
// returned timestamp and level in a particular order.
export function batteryReadings(report) {
  const descriptors=report?.bodyBatteryValueDescriptorDTOList||[];
  const column=key=>descriptors.find(d=>d.bodyBatteryValueDescriptorKey===key)?.bodyBatteryValueDescriptorIndex;
  const ti=column('timestamp'),vi=column('bodyBatteryLevel');
  if(!Number.isInteger(ti)||ti<0||!Number.isInteger(vi)||vi<0)return [];
  const points=new Map();
  for(const row of report.bodyBatteryValuesArray||[]) {
    if(!Array.isArray(row))continue;
    const time=row[ti],level=row[vi];
    if(Number.isSafeInteger(time)&&time>=1e11&&time<=8.64e15&&Number.isFinite(level)&&level>=5&&level<=100)
      points.set(time,level);
  }
  return [...points].sort((a,b)=>a[0]-b[0]);
}

export function mergeBatteryReports(previous,incoming) {
  const byDate=new Map();
  for(const report of [...previous,...incoming]) {
    if(!/^\d{4}-\d{2}-\d{2}$/.test(report?.date))continue;
    const old=byDate.get(report.date);
    if(!old){byDate.set(report.date,report);continue;}
    if(old===report)continue;
    const fresh=batteryReadings(report);
    if(!fresh.length)continue;
    const points=new Map([...batteryReadings(old),...fresh]);
    byDate.set(report.date,{...old,...report,
      bodyBatteryValueDescriptorDTOList:[
        {bodyBatteryValueDescriptorIndex:0,bodyBatteryValueDescriptorKey:'timestamp'},
        {bodyBatteryValueDescriptorIndex:1,bodyBatteryValueDescriptorKey:'bodyBatteryLevel'}],
      bodyBatteryValuesArray:[...points].sort((a,b)=>a[0]-b[0])});
  }
  return [...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
