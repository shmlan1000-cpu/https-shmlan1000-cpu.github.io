'use strict';
const $=id=>document.getElementById(id), $$=q=>Array.from(document.querySelectorAll(q)), clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
const icon=n=>'<svg aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><use href="#i'+n+'"/></svg>';
const txt=(id,value)=>$(id).textContent=value;
function title(id,v){$(id).title=v;$(id).setAttribute('aria-label',v)}
$$('[data-i]').forEach(el=>el.outerHTML=icon(el.dataset.i));
$$('button[title]').forEach(b=>b.setAttribute('aria-label',b.title));
$('projects').setAttribute('aria-label','مشاريعي');
const modal=$('modal');
let noticeId,locked=false;
const localMode=location.protocol==='file:' || document.documentElement.hasAttribute('data-local');
const artSource=()=>window.localArt||'oud.jpg';
function toast(s){clearTimeout(noticeId);txt('toast',s);$('toast').hidden=false;noticeId=setTimeout(()=>$('toast').hidden=true,3900)}
function show(heading,body,lock=false){
 locked=lock;$('close').hidden=lock;txt('modalTitle',heading);$('contents').innerHTML=body;
 if(!modal.open)modal.showModal()
}
function closeDialog(){if(!locked)modal.close()}
$('close').onclick=closeDialog;modal.oncancel=e=>{if(locked)e.preventDefault()};
function fail(msg){show('تعذّر إكمال العملية','<p id="error"></p>');txt('error',msg)}
function progress(label){show(label,'<progress id="bar" max="100"></progress><p id="progressText">اترك النافذة مفتوحة حتى يكتمل التجهيز.</p>',true)}
function n2(v){return String(v).padStart(2,'0')}
function time(sec,precision=1){
 const power=10**precision,n=Math.round(Math.max(0,sec)*power);
 return n2(Math.floor(n/(60*power)))+':'+n2(Math.floor(n/power)%60)+(precision?'.'+String(n%power).padStart(precision,'0'):'')
}
function parseTime(val){
 const str=val.trim().replace(/[٠-٩]/g,n=>'٠١٢٣٤٥٦٧٨٩'.indexOf(n)).replace(/[٫,،]/g,'.');
 if(!/^(?:\d+:)?\d+(?:\.\d+)?$/.test(str))return NaN;
 const a=str.split(':').map(Number);return a.length===1?a[0]:a[1]<60?a[0]*60+a[1]:NaN
}
const defaults={gain:0,speed:1,fadeIn:0,fadeOut:0};
let state={...defaults,a:0,b:60},buffer=null,file=null,photo=null,coverUrl='',trackTitle='تقاسيم المساء',demoMode=true;
let past=[],future=[],cursor=0,zoom=1,peaks=[],peak=0,analyst=null,loading=0,projectId=null,dirty=false;
let ctx=null,source=null,gainNode,volumeNode,started,origin,playRate,cycle=false,raw=false,raf,request=0;
const dur=()=>buffer?buffer.duration:60,span=()=>state.b-state.a,minSpan=()=>Math.min(.05,dur());
const sliders=[
 ['gain','مستوى الصوت',-18,9,.5,n=>(n>0?'+':'')+n+' dB'],
 ['speed','السرعة',.5,1.5,.05,n=>n.toFixed(2)+'×'],
 ['fadeIn','تدرّج البداية',0,5,.1,n=>n.toFixed(1)+' s'],
 ['fadeOut','تدرّج النهاية',0,5,.1,n=>n.toFixed(1)+' s']
];
function tint(r){r.style.setProperty('--pct',(r.value-r.min)*100/(r.max-r.min)+'%')}
for(const [k,name,min,max,step,fmt] of sliders){
 $('sliders').insertAdjacentHTML('beforeend','<label>'+name+'<input id="'+k+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'"><output id="'+k+'Value" dir="ltr"></output></label>');
 let old;
 $(k).oninput=e=>{
  if(!buffer)return;old??={...state};state[k]=Number(e.target.value);renderSliders();updateTimes();
  if(source&&!raw){let c=position();playAt(c)}
 };
 $(k).onchange=()=>{if(old){record(old);old=null}};
}
function renderSliders(){
 for(let [k,,,,,fmt] of sliders){$(k).value=state[k];tint($(k));txt(k+'Value',fmt(state[k]))}
}
function record(before){if(JSON.stringify(before)===JSON.stringify(state))return;
 past.push(before);if(past.length>75)past.shift();future=[];dirty=true;historyButtons()
}
function historyButtons(){$('undo').disabled=!past.length;$('redo').disabled=!future.length}
function restore(from,to){if(!from.length)return;pause();to.push({...state});state=from.pop();dirty=true;cursor=state.a;redraw();follow()}
$('undo').onclick=()=>restore(past,future);$('redo').onclick=()=>restore(future,past);
$('reset').onclick=()=>{pause();const old={...state};Object.assign(state,defaults);record(old);redraw()};
function updateTimes(){
 for(const [id,value] of [['start',state.a],['end',state.b]])if(document.activeElement!==$(id))$(id).value=time(value,2);
 const len=time(span()/state.speed,2);txt('length',len);txt('videoLength',len);
 txt('total',time(dur(),0));txt('full',time(dur(),0));txt('clock',time(cursor));
 for(const [id,v] of [['startHandle',state.a],['endHandle',state.b]]){$(id).setAttribute('aria-valuenow',v.toFixed(2));$(id).setAttribute('aria-valuemax',dur().toFixed(2))}
}
function selectRange(a,b){
 if(!buffer)return;pause();let old={...state};state.a=clamp(a,0,dur()-minSpan());state.b=clamp(b,state.a+minSpan(),dur());cursor=state.a;record(old);redraw();follow()
}
for(const id of ['start','end']){
 $(id).onfocus=e=>e.target.select();
 $(id).onkeydown=e=>{if(e.key==='Enter')e.target.blur()};
 $(id).onchange=e=>{
  let n=parseTime(e.target.value);let a=id==='start'?n:state.a,b=id==='end'?n:state.b;
  if(!Number.isFinite(n)||b-a<minSpan()-.00001||a<0||b>dur()+.006){toast('اكتب الوقت بالثواني أو بصيغة 00:34.00 ضمن مدة الملف.');e.target.value=time(id==='start'?state.a:state.b,2);return}
  selectRange(a,b);e.target.value=time(id==='start'?state.a:state.b,2)
 }
}
$('all').onclick=()=>selectRange(0,dur());$('from').onclick=()=>selectRange(position(),state.b);
$$('[data-first]').forEach(b=>b.onclick=()=>{let n=+b.dataset.first;selectRange(0,Math.min(n,dur()));if(n>dur())toast('التسجيل أقصر من المدة المختارة، فحدّدنا التسجيل كاملًا.')});
// Fixed-resolution peaks preserve narrow transients even when the waveform is zoomed.
function computePeaks(){
 const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
 const N=Math.min(buffer.length,48000);peak=0;peaks=new Float32Array(N);
 for(let i=0;i<N;i++){
  let p=0,hi=Math.floor((i+1)*buffer.length/N);
  for(const data of channels)for(let j=Math.floor(i*buffer.length/N);j<hi;j++)p=Math.max(p,Math.abs(data[j]));
  peaks[i]=p;peak=Math.max(peak,p)
 }
 let db=20*Math.log10(peak||.00001);txt('peak',peak?db.toFixed(1)+' dBFS':'−∞ dBFS');
 $('meter').firstElementChild.style.clipPath='inset(0 '+(100-clamp((db+48)/48*100,0,100))+'% 0 0)'
}
const stage=$('stage'),scroller=$('scroller'),canvas=$('wave'),margin=19;
const xPos=t=>margin+t/dur()*(stage.clientWidth-margin*2);
const getT=e=>clamp((e.clientX-stage.getBoundingClientRect().left-margin)/(stage.clientWidth-2*margin)*dur(),0,dur());
function showNeedle(){$('needle').style.left=xPos(cursor)+'px';txt('clock',time(cursor))}
function follow(){let x=xPos(cursor);if(x<scroller.scrollLeft||x>scroller.scrollLeft+scroller.clientWidth-10)scroller.scrollLeft=Math.max(0,x-60)}
function draw(){
 const w=stage.clientWidth,h=stage.clientHeight;if(w<=40)return;
 const dpr=Math.min(devicePixelRatio||1,2,15000/w);
 canvas.width=w*dpr;canvas.height=h*dpr;let g=canvas.getContext('2d');g.scale(dpr,dpr);
 const left=xPos(state.a),right=xPos(state.b),top=36,bottom=h-14,mid=(top+bottom)/2;
 $('startHandle').style.left=left+'px';$('endHandle').style.left=right+'px';showNeedle();
 g.fillStyle='rgba(247,149,65,.091)';g.fillRect(left,top,right-left,bottom-top);
 g.font='12px Vazir, sans-serif';g.textAlign='center';
 const step=[.1,.2,.5,1,2,3,5,10,15,20,30,45,60,90,120,180,240,300,600,1200,2400].find(v=>v/dur()*(w-2*margin)>64)||3600;
 for(let i=0;i<=Math.round(dur()/step*4);i++){
  let t=i*step/4;if(t>dur()+.002)break;const x=Math.round(xPos(t))+.5;
  g.fillStyle='#45464e';g.fillRect(x,top-(i%4===0?8:4),1,i%4===0?8:4);
  if(i%4===0){
   g.fillStyle='#9b9da9';g.fillText(time(t,step<1?1:0),clamp(x,22,w-22),19);
   g.fillStyle='#ffffff0c';g.fillRect(x,top,1,bottom-top)
  }
 }
 g.fillStyle='#ffffff17';g.fillRect(margin,mid,w-margin*2,1);
 let N=Math.floor((w-2*margin)/(w<480?3.4:3.8)),bw=(w-margin*2)/N;
 let grad=g.createLinearGradient(0,top,0,bottom);grad.addColorStop(0,'#ffb264');grad.addColorStop(.55,'#ffa14c');grad.addColorStop(1,'#ed792f');
 for(let i=0;i<N;i++){
  let x=margin+(i+.5)*bw,p=0,high=Math.ceil((i+1)*peaks.length/N);
  for(let j=Math.floor(i*peaks.length/N);j<high;j++)p=Math.max(p,peaks[j]);
  let a=Math.max(1,Math.pow(p/(peak||1),1.12)*(bottom-top)*.449);
  g.strokeStyle=x>=left&&x<=right?grad:'#585962';g.lineWidth=bw*.68;g.lineCap='round';g.beginPath();g.moveTo(x,mid-a);g.lineTo(x,mid+a);g.stroke();
 }
}
function redraw(){historyButtons();renderSliders();updateTimes();draw()}
function setZoom(z){zoom=clamp(z,1,Math.max(1,Math.min(16,Math.floor(13500/scroller.clientWidth))));stage.style.width=zoom*100+'%';txt('zoom',zoom+'×');$('out').disabled=zoom<=1;$('in').disabled=zoom>=Math.min(16,Math.floor(13500/scroller.clientWidth));draw();scroller.scrollLeft=xPos(cursor)-scroller.clientWidth*.4}
$('out').onclick=()=>setZoom(Math.floor(zoom/2));$('in').onclick=()=>setZoom(zoom*2);$('zoom').onclick=()=>setZoom(1);
new ResizeObserver(()=>draw()).observe(scroller);
let drag=null;
stage.onpointerdown=e=>{
 if(!buffer||e.button!==0||drag)return;
 const t=getT(e),h=e.target.closest('.handle'),kind=h?(h.id==='startHandle'?'a':'b'):'new';
 const was=!!source;pause();drag={id:e.pointerId,x:e.clientX,t,kind,old:{...state},was,moved:false};stage.setPointerCapture(e.pointerId)
};
stage.onpointermove=e=>{
 if(!drag||e.pointerId!==drag.id||(!drag.moved&&Math.abs(e.clientX-drag.x)<3))return;
 drag.moved=true;let t=getT(e),m=minSpan();
 if(drag.kind==='a')state.a=clamp(t,0,state.b-m);
 else if(drag.kind==='b')state.b=clamp(t,state.a+m,dur());
 else{state.a=Math.min(drag.t,t,dur()-m);state.b=Math.max(state.a+m,drag.t,t)}
 cursor=state.a;draw();updateTimes()
};
stage.onpointerup=stage.onpointercancel=e=>{
 if(!drag||drag.id!==e.pointerId)return;
 if(drag.moved){cursor=state.a;record(drag.old);showNeedle()}
 else if(e.type==='pointerup'&&drag.kind==='new'){
  cursor=clamp(drag.t,state.a,state.b);showNeedle();if(drag.was)playAt(cursor)
 }
 drag=null
};
for(const [id,k] of [['startHandle','a'],['endHandle','b']])$(id).onkeydown=e=>{
 if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();let v=state[k]+(e.key==='ArrowLeft'?-1:1)*(e.shiftKey?1:.1);if(k==='a')selectRange(Math.min(state.b-minSpan(),v),state.b);else selectRange(state.a,v)
};
function position(){return source?clamp(origin+(ctx.currentTime-started)*playRate,state.a,state.b):cursor}
function stopNode(){
 request++;cancelAnimationFrame(raf);
 if(source){source.onended=null;try{source.stop()}catch{}source.disconnect();source=null;gainNode.disconnect()}
}
function playLabel(on){
 const name=on?'Pause':'Play';$('play').innerHTML=icon(name);title('play',on?'إيقاف مؤقت':'تشغيل التحديد');$('play').classList.toggle('pause',on);
 $('listen').innerHTML=icon(name)+(on?'إيقاف مؤقت':'سماع المقطع')
}
function pause(){cursor=position();stopNode();playLabel(false);showNeedle()}
function envelope(param,st,p,at,isRaw){
 const vol=isRaw?1:10**(st.gain/20),rate=isRaw?1:st.speed;
 const len=(st.b-st.a)/rate,f1=isRaw?0:Math.min(st.fadeIn,len/2),f2=isRaw?0:Math.min(st.fadeOut,len/2);
 const offset=(p-st.a)/rate,end=at+len-offset;
 param.setValueAtTime(vol*Math.max(0,Math.min(1,f1?offset/f1:1,f2?(len-offset)/f2:1)),at);
 if(offset<f1)param.linearRampToValueAtTime(vol,at+f1-offset);
 if(f2){if(end-f2>at)param.setValueAtTime(vol,end-f2);param.linearRampToValueAtTime(0,end)}
}
function tick(){if(source){cursor=position();showNeedle();follow();raf=requestAnimationFrame(tick)}}
async function playAt(p){
 if(!buffer){toast('انتظر اكتمال قراءة الملف.');return}
 stopNode();const token=request;
 try{
  if(!ctx){ctx=new AudioContext();volumeNode=ctx.createGain();volumeNode.connect(ctx.destination)}
  if(ctx.state!=='running')await ctx.resume();if(token!==request)return;
  volumeNode.gain.value=+$('monitor').value/100;
  origin=p>=state.b-.005?state.a:clamp(p,state.a,state.b);cursor=origin;
  source=ctx.createBufferSource();source.buffer=buffer;playRate=raw?1:state.speed;source.playbackRate.value=playRate;
  gainNode=ctx.createGain();source.connect(gainNode);gainNode.connect(volumeNode);
  started=ctx.currentTime;envelope(gainNode.gain,state,origin,started,raw);
  source.onended=()=>{if(token!==request)return;stopNode();cursor=state.a;showNeedle();if(cycle)playAt(cursor);else playLabel(false)};
  source.start(started,origin);source.stop(started+(state.b-origin)/playRate);playLabel(true);tick()
 }catch(err){console.warn(err);pause();toast('لم يبدأ التشغيل. اضغط تشغيل مرة أخرى.')}
}
function toggle(){if(source)pause();else playAt(cursor)}
$('play').onclick=$('listen').onclick=toggle;
function seek(v){cursor=clamp(v,state.a,state.b);if(source)playAt(cursor);showNeedle();follow()}
$('back').onclick=()=>seek(position()-5);$('next').onclick=()=>seek(position()+5);$('first').onclick=()=>seek(state.a);
$('loop').onclick=()=>{$('loop').setAttribute('aria-pressed',String(cycle=!cycle));toast(cycle?'التكرار مفعّل':'توقّف التكرار')};
let lastLevel=85;
function level(){let r=$('monitor');tint(r);if(volumeNode)volumeNode.gain.value=r.value/100;$('mute').innerHTML=icon(+r.value?'Volume2':'VolumeX');if(+r.value)lastLevel=r.value}
$('monitor').oninput=level;$('mute').onclick=()=>{$('monitor').value=+$('monitor').value?0:lastLevel;level()};level();
function compare(flag){
 raw=flag;$('compare').classList.toggle('comparemode',raw);$('compare').innerHTML=icon('Headphones')+(raw?'سماع التعديلات':'مقارنة مع الأصل');
 $('compare').setAttribute('aria-pressed',String(raw));txt('status',raw?'تسمع الآن التحديد الأصلي':'')
}
$('compare').onclick=()=>{let p=position();compare(!raw);playAt(p);toast(raw?'تسمع الآن التحديد الأصلي. التصدير يحتفظ بالتعديلات.':'تسمع الآن التعديلات.')};
function tab(id){
 pause();compare(false);
 $$('.tab').forEach(v=>v.hidden=v.id!==id);$$('[data-tab]').forEach(b=>{b.classList.toggle('current',b.dataset.tab===id);if(b.dataset.tab===id)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
 if(id==='video')drawPoster();else if(id==='editor')draw();else updatePrompt()
}
$$('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab));
document.onkeydown=e=>{
 if(modal.open||$('studioChat').open||e.target.closest('input,textarea,select,[role=slider]'))return;
 if(e.code==='Space'&&!e.target.closest('button,a')){e.preventDefault();toggle()}
 if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();$(e.shiftKey?'redo':'undo').click()}
};
function setCover(blob){
 if(coverUrl)URL.revokeObjectURL(coverUrl);photo=blob;coverUrl=blob?URL.createObjectURL(blob):'';
 $('cover').onload=()=>{if(!$('video').hidden)drawPoster()};$('cover').src=coverUrl||artSource()
}
async function loadPhoto(f){
 if(!f)return;
 if(f.size>30*1024*1024||!/^image\/(png|jpeg|webp)$/i.test(f.type))return toast('اختر صورة JPG أو PNG أو WebP أصغر من 30 ميجابايت.');
 const url=URL.createObjectURL(f),im=new Image();im.src=url;
 try{await im.decode();setCover(f);dirty=true}catch{toast('تعذّرت قراءة الصورة. جرّب JPG.')}finally{URL.revokeObjectURL(url)}
}
$('artButton').onclick=$('picture').onclick=()=>$('imageFile').click();
$('imageFile').onchange=e=>{loadPhoto(e.target.files[0]);e.target.value=''};
function analyze(){
 analyst?.terminate();for(let k of ['key','bpm'])txt(k,'…');
 try{
  if(localMode){
   const address=URL.createObjectURL(new Blob([document.getElementById('localAnalysis').textContent],{type:'text/javascript'}));
   analyst=new Worker(address);setTimeout(()=>URL.revokeObjectURL(address),2000)
  }else analyst=new Worker('analysis.js');
  analyst.onmessage=e=>{txt('key',e.data.key||'—');txt('bpm',e.data.bpm?e.data.bpm+' BPM':'—');if(!projectId&&!$('tempo').value){$('tempo').value=e.data.bpm||'';updatePrompt()}analyst.terminate()};
  analyst.onerror=()=>{txt('key','—');txt('bpm','—')};
  const n=Math.min(Math.floor(buffer.length/4),44100*100/4),ch=buffer.getChannelData(0),x=new Float32Array(n);
  for(let i=0;i<n;i++)x[i]=(ch[4*i]+ch[4*i+1]+ch[4*i+2]+ch[4*i+3])*.25;
  analyst.postMessage({x,sr:buffer.sampleRate/4},[x.buffer])
 }catch{txt('key','—');txt('bpm','—')}
}
async function openFile(f,opts={}){
 if(!f)return;if(f.size>160*1024*1024)return fail('الملف أكبر من 160 ميجابايت. اختر تسجيلًا أقصر.');
 const id=++loading;pause();
 if(!opts.first)progress('قراءة التسجيل…');
 try{
  const decode=new OfflineAudioContext(2,1,44100);
  const next=await decode.decodeAudioData(await f.arrayBuffer());
  if(id!==loading)return;
  if(!next.length||next.duration<.05)throw Error('empty');
  buffer=next;file=f;demoMode=!!opts.demo;projectId=opts.id||null;
  trackTitle=opts.title||(demoMode?'تقاسيم المساء':f.name.replace(/\.[^.]+$/,'')||'تسجيل جديد');
  txt('name',trackTitle);$('demo').hidden=!demoMode;txt('format',f.name.split('.').pop().slice(0,8).toUpperCase());
  txt('rate',(buffer.sampleRate/1000)+' kHz');txt('channel',buffer.numberOfChannels===1?'أحادي':'ستيريو');
  state=opts.state?{...opts.state}:{...defaults,a:demoMode?6:0,b:demoMode?54:dur()};
  state.b=Math.min(dur(),state.b);cursor=opts.state?state.a:demoMode?18:0;
  past=[];future=[];dirty=false;setCover(opts.photo||null);readForm(opts.form);
  computePeaks();analyze();compare(false);setZoom(1);redraw();
  if(!opts.first){locked=false;closeDialog();tab('editor');toast(opts.id?'فُتح المشروع':'التسجيل جاهز')}
 }catch(err){if(id===loading){console.warn(err);fail('تعذّرت قراءة الصوت. جرّب ملف MP3 أو WAV أو M4A صالحًا. يمكنك استيراد ملف آخر.');}}
}
$('import').onclick=()=>$('audioFile').click();
$('audioFile').onchange=e=>{const f=e.target.files[0];if(f)replaceCurrent(()=>openFile(f));e.target.value=''};
document.ondragover=e=>{e.preventDefault();if(!modal.open&&!$('studioChat').open)$('drop').hidden=false};
document.ondragleave=e=>{if(!e.relatedTarget)$('drop').hidden=true};
document.ondrop=e=>{e.preventDefault();$('drop').hidden=true;const f=e.dataTransfer.files[0];if(!f||modal.open||$('studioChat').open)return;f.type.startsWith('image/')?loadPhoto(f):replaceCurrent(()=>openFile(f))};
$('rename').onclick=()=>{
 show('اسم المشروع','<input id="titleInput" maxlength="90" aria-label="اسم المشروع" dir="auto"><button class="primary" id="titleDone">اعتماد الاسم</button>');
 $('titleInput').value=trackTitle;$('titleInput').select();
 $('titleDone').onclick=()=>{let v=$('titleInput').value.trim();if(!v)return;trackTitle=v;txt('name',v);dirty=true;closeDialog()};
 $('titleInput').onkeydown=e=>{if(e.key==='Enter')$('titleDone').click()}
};
