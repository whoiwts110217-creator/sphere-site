const MAX_LAPS = 99;
const MAX_SESSIONS = 12;
const titleOf = text => typeof text === 'string' ? text.trim().slice(0,64) : '';
const whole = value => Number.isSafeInteger(value) && value >= 0;
const cleanNote = text => typeof text === 'string' ? text.trim().slice(0,120) : '';

export function lapRows(sw) {
  let previous = sw.lapPrev || 0;
  return sw.laps.map((total,index) => {
    const number = sw.lapBase + index + 1;
    const row = {number, split:Math.max(0,total-previous), total, note:cleanNote(sw.notes?.[number])};
    previous=total;
    return row;
  });
}
export function lapStats(rows) {
  if (!rows.length) return null;
  const splits = rows.map(row=>row.split);
  return {mean:Math.round(splits.reduce((sum,value)=>sum+value,0)/splits.length),best:Math.min(...splits),
    slowest:Math.max(...splits),delta:rows.length>1?splits.at(-1)-splits.at(-2):null};
}
export function parseSession(data) {
  if (!data || data.format!=='sphere-stopwatch' || data.version!==1 || !titleOf(data.title) || !whole(data.elapsed) ||
      !whole(data.lapBase) || !whole(data.lapPrev) || data.lapPrev>data.elapsed || !Array.isArray(data.laps) ||
      data.laps.length>MAX_LAPS || typeof data.savedAt!=='string' || !Number.isFinite(Date.parse(data.savedAt))) throw Error('Unrecognized stopwatch snapshot.');
  let previous=data.lapPrev;
  const notes={};
  const laps=data.laps.map((total,index)=>{
    if(!whole(total)||total<previous||total>data.elapsed)throw Error('Lap times must be chronological and within the session.');
    previous=total;const number=data.lapBase+index+1;
    const note=cleanNote(data.notes?.[number]);if(note)notes[number]=note;
    return total;
  });
  return {format:'sphere-stopwatch',version:1,title:titleOf(data.title),savedAt:data.savedAt,elapsed:data.elapsed,
    startedAt:typeof data.startedAt==='string' && Number.isFinite(Date.parse(data.startedAt)) ? data.startedAt : null,
    lapBase:data.lapBase,lapPrev:data.lapPrev,laps,notes};
}
export function lapsCsv(rows) {
  const field=value=>'"'+(/^[\s]*[=+@-]/.test(String(value))?"'":'')+String(value).replaceAll('"','""')+'"';
  return ['Lap,Split (ms),Total (ms),Note',...rows.map(r=>[r.number,r.split,r.total,field(r.note)].join(','))].join('\r\n')+'\r\n';
}

export function wireStopwatch({watch,elapsed,saveWatch,renderWatch,fmt,timestamp,toast,announce}) {
  const root=document.querySelector('#sw-review');
  const find=id=>root.querySelector('#'+id);
  const historyKey='sphereStopwatchSessions';
  let sessionId='', imported=null,selected=null;
  const make=(tag,value)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=value;return n;};
  const setOptions=(sel,choices,preferred)=>{
    sel.replaceChildren(...choices.map(([k,name])=>new Option(name,k)));
    if(choices.some(([id])=>id===preferred))sel.value=preferred;
  };
  function history(){
    try {
      const records=JSON.parse(localStorage.getItem(historyKey)||'[]');
      if(!Array.isArray(records))return [];
      return records.slice(0,MAX_SESSIONS).flatMap(rec=>{
        try{return typeof rec.id==='string'?[{id:rec.id,...parseSession(rec)}]:[];}catch{return [];}
      });
    }catch{return [];}
  }
  function store(records){
    try{localStorage.setItem(historyKey,JSON.stringify(records));return true;}
    catch{announce('Device storage is unavailable. Download a snapshot to keep it.');return false;}
  }
  function download(name,content,type){
    const href=URL.createObjectURL(new Blob([content],{type})),a=make('a');a.href=href;a.download=name;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(href),1500);
  }
  const snap=()=>parseSession({format:'sphere-stopwatch',version:1,title:titleOf(find('sw-title').value)||'Stopwatch run',
    savedAt:timestamp(new Date()),startedAt:watch.sw.startedAt||null,elapsed:Math.floor(elapsed()),lapBase:watch.sw.lapBase,lapPrev:watch.sw.lapPrev,laps:watch.sw.laps.map(Math.floor),notes:watch.sw.notes});
  const focused=()=>imported||history().find(r=>r.id===sessionId)||null;
  function redraw(){
    const rec=focused(),sw=rec||watch.sw,rows=lapRows(sw),stats=lapStats(rows);
    const status=rec?'Saved run':watch.sw.running?'Running':elapsed()>0?'Paused':'Ready';
    find('sw-status').textContent=status+(rec?' · '+rec.title:'')+' · '+rows.length+' retained lap'+(rows.length===1?'':'s');
    find('sw-statistics').textContent=stats?['Average '+fmt(stats.mean,true),stats.delta===null?'':stats.delta===0?'Latest split matched the previous one':(stats.delta>0?'+':'−')+fmt(Math.abs(stats.delta),true)+(stats.delta>0?' slower':' faster'),
      sw.lapBase?sw.lapBase+' earlier laps omitted':''].filter(Boolean).join(' · '):'No completed laps.';
    const records=history(),order=find('sw-history-sort').value;
    records.sort(order==='duration'?(a,b)=>b.elapsed-a.elapsed:(a,b)=>Date.parse(b.savedAt)-Date.parse(a.savedAt));
    setOptions(find('sw-history'),[['','Current run'],...records.map(r=>[r.id,r.title+' · '+fmt(r.elapsed,true)+' · '+new Date(r.savedAt).toLocaleDateString()]),...(imported?[['import','Imported preview']]:[])],imported?'import':sessionId);
    find('sw-store').disabled=!rec&&(watch.sw.running||elapsed()<=0);
    find('sw-store').textContent=rec?.id?'Rename saved run':imported?'Save imported run':'Save stopped run';
    find('sw-restore').disabled=!rec||watch.sw.running||elapsed()>0;
    find('sw-remove').disabled=!rec?.id;
    find('sw-recent').disabled=!records.length;
    find('sw-storage').textContent=records.length+' of '+MAX_SESSIONS+' saved on this device.';
    if(!root.open)return;
    const list=find('sw-lap-review'),orderLaps=find('sw-sort').value;
    const ordered=orderLaps==='split'?[...rows].sort((a,b)=>a.split-b.split||a.number-b.number):[...rows].reverse();
    list.replaceChildren();
    for(const r of ordered){
      const row=make('div');row.className='sw-lap-row';
      const label=make('label'),check=make('input');check.type='checkbox';check.checked=!selected||selected.has(r.number);
      check.onchange=()=>{if(!selected)selected=new Set(rows.map(x=>x.number));if(check.checked)selected.add(r.number);else selected.delete(r.number);};
      label.append(check,document.createTextNode('Lap '+r.number+' · '+fmt(r.split,true)+' split · '+fmt(r.total,true)+' total'));
      row.append(label);
      if(stats&&rows.length>1&&(r.split===stats.best||r.split===stats.slowest)){
        row.append(make('small',stats.best===stats.slowest?'All splits tied':r.split===stats.best?'Fastest':'Slowest'));
      }
      if(rec){if(r.note)row.append(make('span',r.note));}
      else{
        const input=make('input');input.type='text';input.maxLength=120;input.value=r.note;input.setAttribute('aria-label','Note for lap '+r.number);
        input.onchange=()=>{watch.sw.notes||={};const note=cleanNote(input.value);if(note)watch.sw.notes[r.number]=note;else delete watch.sw.notes[r.number];saveWatch();};
        row.append(input);
      }
      list.append(row);
    }
  }
  function choose(id,record=null){sessionId=id;imported=record;selected=null;find('sw-title').value=focused()?.title||'';redraw();}
  find('sw-history').onchange=e=>choose(e.target.value==='import'?'':e.target.value,e.target.value==='import'?imported:null);
  find('sw-history-sort').onchange=redraw;find('sw-sort').onchange=redraw;
  find('sw-recent').onclick=()=>{const rec=history().sort((a,b)=>Date.parse(b.savedAt)-Date.parse(a.savedAt))[0];if(rec)choose(rec.id);};
  find('sw-store').onclick=()=>{
    const records=history(),rec=focused(),title=titleOf(find('sw-title').value)||rec?.title||'Stopwatch run';
    if(rec?.id){
      if(store(records.map(r=>r.id===rec.id?{...r,title}:r)))choose(rec.id);
      return;
    }
    if(records.length>=MAX_SESSIONS){announce('History is full. Remove a saved run or download the snapshot.');return;}
    if(!imported&&(watch.sw.running||elapsed()<=0))return;
    const item={...(imported||snap()),title,id:crypto.randomUUID()};
    if(store([item,...records])){choose(item.id);announce('Run saved on this device.');}
  };
  find('sw-restore').onclick=()=>{
    const rec=focused();if(!rec||watch.sw.running||elapsed()>0||!confirm('Restore this saved run into the idle stopwatch?'))return;
    Object.assign(watch.sw,{running:false,start:0,acc:rec.elapsed,startedAt:rec.startedAt,lapBase:rec.lapBase,lapPrev:rec.lapPrev,laps:[...rec.laps],notes:{...rec.notes}});
    choose('');saveWatch();renderWatch();announce('Saved stopwatch run restored.');
  };
  find('sw-remove').onclick=()=>{
    const rec=focused();if(!rec?.id)return;
    if(store(history().filter(r=>r.id!==rec.id))){choose('');toast('Saved run removed.',6500,{label:'Undo',run:()=>{
      const records=history();if(records.length<MAX_SESSIONS&&!records.some(r=>r.id===rec.id)&&store([rec,...records]))choose(rec.id);
    }});}
  };
  const exportRecord=()=>focused()||snap();
  for(const type of ['csv','json','txt']){
    find('sw-'+type).onclick=()=>{
      const rec=exportRecord();const rows=lapRows(rec).filter(r=>!selected||selected.has(r.number));
      const name='stopwatch-'+rec.savedAt.slice(0,10)+'.'+type;
      if(type==='json'){const {id,...portable}=rec;download(name,JSON.stringify(portable,null,2),'application/json');}
      if(type==='csv')download(name,lapsCsv(rows),'text/csv;charset=utf-8');
      if(type==='txt')download(name,[rec.title,fmt(rec.elapsed,true)+' total · '+rec.savedAt,rec.lapBase+' earlier laps omitted',
        ...rows.map(r=>'Lap '+r.number+' · '+fmt(r.split,true)+' split · '+fmt(r.total,true)+' total '+r.note)].join('\n'),'text/plain;charset=utf-8');
    };
  }
  find('sw-share').onclick=()=>{const rec=exportRecord(),summary=rec.title+' · '+fmt(rec.elapsed,true)+' · '+(rec.lapBase+rec.laps.length)+' laps';
    const out=find('sw-summary');out.value=summary;out.hidden=false;out.select();
    navigator.clipboard?.writeText(summary).then(()=>announce('Session summary copied.')).catch(()=>announce('Select and copy the summary.'));
  };
  find('sw-import').onchange=async e=>{
    const file=e.target.files?.[0];if(!file)return;
    try{if(file.size>64000)throw Error('Snapshot exceeds 64 KB.');const rec=parseSession(JSON.parse(await file.text()));choose('',rec);announce('Snapshot preview ready.');}
    catch(err){announce(err.message||'Could not read that snapshot.');}finally{e.target.value='';}
  };
  find('sw-expand').onchange=e=>document.querySelector('#laps-wrap').classList.toggle('laps-expanded',e.target.checked);
  find('sw-print').onclick=()=>window.print();
  root.addEventListener('toggle',redraw);
  window.addEventListener('storage',e=>{if(e.key===historyKey)redraw();});
  return redraw;
}
