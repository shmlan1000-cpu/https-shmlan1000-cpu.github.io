'use strict';
function drawPoster(){
 const canvas=$('poster'),[w,h]=$('size').value.split('x').map(Number);
 canvas.width=w;canvas.height=h;
 const g=canvas.getContext('2d'),img=$('cover'),mode=$('fit').value;
 g.fillStyle='black';g.fillRect(0,0,w,h);
 if(!img.naturalWidth)return;
 const iw=img.naturalWidth,ih=img.naturalHeight;
 function paint(r){g.drawImage(img,(w-iw*r)/2,(h-ih*r)/2,iw*r,ih*r)}
 if(mode==='blur'){
  g.save();g.filter='blur(46px)';paint(1.21*Math.max(w/iw,h/ih));g.restore();
  g.fillStyle='#0008';g.fillRect(0,0,w,h)
 }
 paint((mode==='fill'?Math.max:Math.min)(w/iw,h/ih));
 const label=$('caption').value.trim();
 if(label){
  const grad=g.createLinearGradient(0,h*.68,0,h);grad.addColorStop(0,'transparent');grad.addColorStop(1,'#000d');g.fillStyle=grad;g.fillRect(0,h*.68,w,h*.32);
  g.textAlign='center';g.direction='rtl';g.font='700 '+Math.min(w,h)*.056+'px Vazir, sans-serif';g.fillStyle='white';g.fillText(label,w/2,h*.91,w*.86)
 }
}
for(const id of ['size','fit','caption'])$(id).oninput=()=>{dirty=true;drawPoster()};
async function mixdown(input,st,rate=44100){
 const channels=Math.min(2,input.numberOfChannels),len=Math.max(1,Math.round((st.b-st.a)/st.speed*rate));
 const ac=new OfflineAudioContext(channels,len,rate),src=ac.createBufferSource(),amp=ac.createGain();
 src.buffer=input;src.playbackRate.value=st.speed;src.connect(amp);amp.connect(ac.destination);
 envelope(amp.gain,st,st.a,0,false);src.start(0,st.a);return await ac.startRendering()
}
function wav(b){
 const nch=b.numberOfChannels,count=b.length*2*nch,arr=new ArrayBuffer(44+count),d=new DataView(arr);
 const tag=(o,t)=>{for(let i=0;i<t.length;i++)d.setUint8(o+i,t.charCodeAt(i))};
 tag(0,'RIFF');d.setUint32(4,count+36,true);tag(8,'WAVEfmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);
 d.setUint16(22,nch,true);d.setUint32(24,b.sampleRate,true);d.setUint32(28,b.sampleRate*2*nch,true);
 d.setUint16(32,nch*2,true);d.setUint16(34,16,true);tag(36,'data');d.setUint32(40,count,true);
 for(let c=0;c<nch;c++){
  let channel=b.getChannelData(c);
  for(let i=0;i<b.length;i++){let v=clamp(channel[i],-1,1);d.setInt16(44+2*(i*nch+c),Math.round(v*(v<0?32768:32767)),true)}
 }
 return new Blob([arr],{type:'audio/wav'})
}
let mp3Enabled=false,aacEnabled=false;
async function encode(b,ext,kbps=192,onProgress=()=>{}){
 if(ext==='wav')return wav(b);
 const M=Mediabunny,isMp3=ext==='mp3',isWebm=ext==='webm';
 if(isMp3&&!mp3Enabled){MediabunnyMp3Encoder.registerMp3Encoder();mp3Enabled=true}
 if(!isMp3&&!isWebm&&!aacEnabled&&!(await M.canEncodeAudio('aac',{sampleRate:b.sampleRate,numberOfChannels:b.numberOfChannels,bitrate:192000}))){
  MediabunnyAacEncoder.registerAacEncoder();aacEnabled=true
 }
 const out=new M.Output({format:isMp3?new M.Mp3OutputFormat():isWebm?new M.WebMOutputFormat():new M.Mp4OutputFormat({fastStart:'in-memory'}),target:new M.BufferTarget()});
 const a=new M.AudioBufferSource({codec:isMp3?'mp3':isWebm?'opus':'aac',bitrate:kbps*1000});
 out.addAudioTrack(a);let v;
 if(!isMp3){
  v=new M.CanvasSource($('poster'),{codec:isWebm?'vp9':'avc',bitrate:3500000,keyFrameInterval:3,hardwareAcceleration:'no-preference'});
  out.addVideoTrack(v)
 }
 try{
  await out.start();
  async function addVideo(){
   if(!v)return;
   for(let i=0;i/2<b.duration;i++){
    await v.add(i/2,Math.min(.5,b.duration-i/2));onProgress((i/2)/b.duration)
   }
   v.close()
  }
  async function addAudio(){
   const step=b.sampleRate*4;
   for(let i=0;i<b.length;i+=step){
    let part=b;
    if(b.length>step){
     part=new AudioBuffer({numberOfChannels:b.numberOfChannels,length:Math.min(step,b.length-i),sampleRate:b.sampleRate});
     for(let c=0;c<b.numberOfChannels;c++)part.copyToChannel(b.getChannelData(c).subarray(i,i+part.length),c)
    }
    await a.add(part);if(!v)onProgress((i+part.length)/b.length)
   }
   a.close()
  }
  await Promise.all([addAudio(),addVideo()]);await out.finalize();
  return new Blob([out.target.buffer],{type:isMp3?'audio/mpeg':'video/'+ext})
 }catch(err){try{await out.cancel()}catch{}throw err}
}
let outputUrl='';
function releaseUrl(){
 const url=outputUrl;outputUrl='';if(url)setTimeout(()=>URL.revokeObjectURL(url),60000)
}
modal.addEventListener('close',()=>{if(!modal.open)releaseUrl()});
function deliver(blob,name,video){
 releaseUrl();outputUrl=URL.createObjectURL(blob);
 show('ملفك جاهز','<p id="fileInfo" dir="auto" style="overflow-wrap:anywhere"></p>'+(video?'<video id="resultMedia" playsinline controls style="max-height:38vh;width:100%;border-radius:8px"></video>':'<audio id="resultMedia" controls style="width:100%"></audio>')+'<a id="download" class="primary button">'+icon('Download')+'تنزيل الملف</a><button id="share" hidden>مشاركة أو حفظ في الملفات</button><p>إذا فتح الملف في نافذة جديدة على الآيفون، استخدم زر المشاركة ثم «حفظ في الملفات».</p>');
 txt('fileInfo',name+' · '+(blob.size/1048576).toFixed(2)+' MB');
 $('download').href=outputUrl;$('download').download=name;$('resultMedia').src=outputUrl;
 const item=new File([blob],name,{type:blob.type});
 if(navigator.canShare?.({files:[item]})){
  $('share').hidden=false;$('share').onclick=async()=>{try{await navigator.share({files:[item]})}catch(e){if(e.name!=='AbortError')$('share').textContent='جرّب زر تنزيل الملف'}}
 }
}
async function make(ext,kbps){
 if(!buffer)return toast('انتظر قراءة الصوت.');
 pause();let isVideo=ext==='mp4'||ext==='webm';
 progress(isVideo?'تجهيز الفيديو…':'تجهيز الصوت…');
 try{
  if(isVideo){await document.fonts.ready;await $('cover').decode();drawPoster()}
  let edited=await mixdown(buffer,{...state},isVideo?48000:44100);
  $('bar').value=15;
  const blob=await encode(edited,ext,kbps,p=>{$('bar').value=Math.floor(15+p*83)});
  const name=trackTitle.slice(0,80).replace(/[\\/:*?"<>|]/g,'-')+'-'+time(edited.duration,0).replace(':','m')+'s.'+ext;
  deliver(blob,name,isVideo)
 }catch(err){
  console.error(err);
  if(ext==='mp4'){show('تعذّر ترميز MP4','<p>قد لا يدعم المتصفح ترميز الفيديو المطلوب. جرّب Safari أو Chrome المحدّث على الماك، أو صدّر بصيغة WebM.</p><button class="primary" id="tryWebM">تجربة WebM</button>');
  $('tryWebM').onclick=()=>make('webm',160)}
  else if(ext==='mp3'){show('تعذّر ترميز MP3','<p>جرّب صيغة WAV أو افتح الاستوديو في متصفح محدّث.</p><button class="primary" id="tryWav">تصدير WAV</button>');$('tryWav').onclick=()=>make('wav')}
  else fail('جرّب مقطعًا أقصر أو استخدم متصفحًا محدّثًا على الماك.')
 }
}
$('makeVideo').onclick=()=>make('mp4',192);
$('export').onclick=()=>{
 if(!buffer)return toast('انتظر قراءة الصوت.');pause();
 show('تصدير الصوت','<p>سيُحفَظ التحديد مع التعديلات. المدة <bdi>'+time(span()/state.speed,2)+'</bdi> من أصل <bdi>'+time(dur(),2)+'</bdi>.</p><label>صيغة الملف<select id="ext"><option value="192">MP3 · 192 kbps</option><option value="320">MP3 · 320 kbps</option><option value="wav">WAV · 16 bit / 44.1 kHz</option></select></label>'+(peak*10**(state.gain/20)>1?'<p class="warn">قد يتشوّه الصوت في الأجزاء المرتفعة. جرّب خفض مستوى الصوت قليلًا.</p>':'')+'<button class="primary" id="goExport">'+icon('Download')+'تجهيز الملف</button>');
 $('goExport').onclick=()=>{const v=$('ext').value;make(v==='wav'?'wav':'mp3',Number(v)||192)}
};
