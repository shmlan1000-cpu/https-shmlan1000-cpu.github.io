'use strict';
const fields=['style','voice','tempo','rhythm','lyrics','caption','size','fit'];
const instruments=[['عود','acoustic oud'],['مرواس','mirwas hand drum'],['كمان','violin'],['قانون','qanun'],['ناي','ney flute'],['بيانو','piano'],['دف','frame drum']];
function updatePrompt(){
 const list=$$('#instruments button[aria-pressed=true]').map(b=>b.value);
 const v=$('voice'),tempo=+$('tempo').value;
 const items=[$('style').value,v.value];
 if(v.selectedIndex!==3)items.push('Natural Gulf Arabic pronunciation, clear consonants and unhurried phrasing, short breaths at line breaks');
 if(list.length)items.push('Use only '+list.join(' and '));
 if(tempo>=30&&tempo<=260)items.push(tempo+' BPM');
 if($('rhythm').value)items.push($('rhythm').value+' meter');
 items.push('Organic dynamics, intimate room sound, gentle ending, no synths');
 $('prompt').value=items.join('. ')+'.';
 $('lyrics').disabled=$('copyLyrics').disabled=v.selectedIndex===3
}
for(const [i,[ar,en]] of instruments.entries()){
 const b=document.createElement('button');b.textContent=ar;b.value=en;b.setAttribute('aria-pressed',String(i<=1));
 b.onclick=()=>{b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));dirty=true;updatePrompt()};
 $('instruments').append(b)
}
function formState(){return {...Object.fromEntries(fields.map(id=>[id,$(id).value])),inst:$$('#instruments button').map(b=>b.getAttribute('aria-pressed')==='true')}}
function readForm(data){
 for(const id of fields){const el=$(id);if(data&&id in data)el.value=data[id];else if(el.tagName==='SELECT')el.selectedIndex=0;else el.value=''}
 $$('#instruments button').forEach((b,i)=>b.setAttribute('aria-pressed',String(data?.inst?.[i]??(i<=1))));updatePrompt()
}
for(let id of fields)$(id).addEventListener('input',()=>{dirty=true;updatePrompt()});
async function copy(s){
 if(!s.trim())return toast('اكتب الكلمات أولًا.');
 try{await navigator.clipboard.writeText(s);toast('تم النسخ')}catch{show('نسخ النص','<textarea id="copyManually" rows="8" dir="auto" readonly></textarea><p>حدّد النص وانسخه يدويًا.</p>');$('copyManually').value=s;$('copyManually').select()}
}
$('copyStyle').onclick=()=>copy($('prompt').value);$('copyLyrics').onclick=()=>copy($('lyrics').value);
$('copyRequest').onclick=()=>copy('استخدم أدوات Suno للقراءة فقط. ابحث في حسابي عن «'+trackTitle+'». إذا تعددت النتائج اعرضها عليّ. إذا وجدت تسجيلًا واحدًا مكتملًا، افحص سرعة الإيقاع والسلم وتوقيت المقاطع إن توفرت للقراءة مجانًا. هذه فكرتي للتوزيع المقترح:\n'+$('prompt').value+'\nأعطني ملاحظاتك بالعربية. لا ترفع ملفات ولا تعدّل حسابي ولا تنشئ أي عمل ولا تستخدم رصيد Suno.');
$('copilot').onclick=()=>show('ربط Copilot بحساب Suno','<ol><li>نزّل ملف الربط وفك الضغط على الماك.</li><li>افتح VS Code وسجّل الدخول بحساب GitHub. من File اختر Open Folder وافتح مجلّد Studio-Copilot كاملًا.</li><li>اختر Copilot في الدردشة وامْنح الاتصال إذنًا بعد التحقق من عنوان Suno الرسمي. أكمل تسجيل الدخول في صفحة Suno.</li><li>إذا لم تظهر أدوات Suno، اضغط <bdi>⌘ ⇧ P</bdi> واختر <code>MCP: Add Server</code> ثم HTTP. أدخل <code>https://api.suno.com/mcp</code> وسمّه suno.</li><li>اطلب عرض عناوين آخر تسجيلين فقط وتحقق أن الدردشة استدعت Suno فعلًا. يعمل الربط في VS Code ولا يُسجّلك تلقائيًا هنا.</li></ol><a class="button" href="Studio-Copilot.zip" download>تنزيل ملف الربط</a>');
function db(){
 return new Promise((resolve,reject)=>{
  const r=indexedDB.open('abdulhakim-studio-1',1);r.onupgradeneeded=()=>r.result.createObjectStore('projects',{keyPath:'id'});
  r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result)
 })
}
async function query(action,arg){
 const d=await db();
 try{
  return await new Promise((resolve,reject)=>{
   const tx=d.transaction('projects',action==='getAll'?'readonly':'readwrite'),store=tx.objectStore('projects');
   const req=action==='getAll'?store.getAll():store[action](arg);
   tx.oncomplete=()=>resolve(req.result);tx.onabort=tx.onerror=()=>reject(tx.error)
  })
 }finally{d.close()}
}
async function saveProject(asCopy=false){
 if(!file)return false;
 const id=(!asCopy&&projectId)||crypto.randomUUID();
 try{
  await query('put',{id,title:trackTitle,file,photo,state:{...state},form:formState(),demo:demoMode,modified:Date.now()});
  projectId=id;dirty=false;toast('حُفظ المشروع في هذا المتصفح');return true
 }catch(err){fail('تعذّر حفظ المشروع. تحقق من مساحة جهازك والسماح بالتخزين المحلي، أو صدّر الصوت لحفظ نسخة.');return false}
}
function replaceCurrent(fn){
 if(!dirty){fn();return}
 show('حفظ التعديلات؟','<p>لديك تعديلات لم تُحفظ. يمكنك حفظها قبل فتح تسجيل آخر. سيبقى الملف الأصلي على جهازك.</p><button class="primary" id="saveThen">حفظ ومتابعة</button><button id="discard">متابعة دون حفظ</button>');
 $('saveThen').onclick=async()=>{if(await saveProject())fn()};$('discard').onclick=fn
}
$('save').onclick=()=>{
 if(!file)return toast('انتظر اكتمال قراءة الملف.');
 show('حفظ المشروع','<label>اسم المشروع<input id="saveName" dir="auto" maxlength="90"></label><p>يُحفظ التسجيل والغلاف والتعديلات والكلمات في هذا المتصفح على جهازك. قد تفقدها إذا مسحت بياناته. صدّر نسخة للاحتفاظ بالصوت.</p><button id="store" class="primary">حفظ المشروع</button>'+(projectId?'<button id="duplicate">حفظ كنسخة جديدة</button>':''));
 $('saveName').value=trackTitle;
 const commit=async asCopy=>{trackTitle=$('saveName').value.trim()||trackTitle;txt('name',trackTitle);if(await saveProject(asCopy))closeDialog()};
 $('store').onclick=()=>commit(false);if(projectId)$('duplicate').onclick=()=>commit(true)
};
$('projects').onclick=async()=>{
 pause();show('مشاريعي','<p>المشاريع المحفوظة في هذا المتصفح فقط.</p><div id="list">جارٍ القراءة…</div><button id="demoButton">'+icon('Disc3')+'فتح المثال التجريبي</button>');
 $('demoButton').onclick=()=>replaceCurrent(()=>initDemo(false));
 try{
  const rows=(await query('getAll')).sort((a,b)=>b.modified-a.modified);
  if(!$('list'))return;
  txt('list',rows.length?'':'ما عندك مشاريع محفوظة بعد. اضغط زر الحفظ بجانب استيراد الصوت.');
  for(const row of rows){
   const el=document.createElement('div');el.className='saved';el.innerHTML='<div><strong dir="auto"></strong><small></small></div><button>فتح</button><button class="plain" aria-label="حذف المشروع">'+icon('Trash2')+'</button>';
   el.querySelector('strong').textContent=row.title;el.querySelector('small').textContent=new Date(row.modified).toLocaleDateString('ar-SA-u-ca-gregory');
   el.querySelector('button').onclick=()=>replaceCurrent(()=>openFile(row.file,row));
   el.lastElementChild.onclick=()=>{
    show('حذف المشروع؟','<p id="deleteName"></p><button id="removeProject">حذف النسخة المحفوظة من هذا المتصفح</button><button id="cancelDelete" class="primary">إلغاء</button>');txt('deleteName',row.title);
    $('cancelDelete').onclick=()=>$('projects').click();
    $('removeProject').onclick=async()=>{try{await query('delete',row.id);if(projectId===row.id){projectId=null;dirty=true}$('projects').click()}catch{fail('لم يتم الحذف. حاول مرة أخرى.')}}
   };$('list').append(el)
  }
 }catch{txt('list','التخزين المحلي غير متاح هنا. استخدم متصفحًا يسمح بتخزين بيانات المواقع.')}
};
$('analysisHelp').onclick=()=>show('عن تحليل الصوت','<p>يقدّر الاستوديو الإيقاع والسلم من أول ١٠٠ ثانية من القناة الأولى للتسجيل الأصلي. قد يظهر نصف الإيقاع أو ضعفه. يعتمد تقدير السلم على ١٢ نغمة متساوية، وقد لا يصف المقامات العربية وربع الصوت بدقة. تعني الشرطة أنّ التقدير غير متاح.</p><p>يشير المقياس إلى أعلى عيّنة في التسجيل الأصلي، قبل أي تعديل. تُجرى المعالجة الصوتية هنا بمعدل 44.1 kHz.</p>');
$('help').onclick=$('guide').onclick=()=>show('دليل الاستوديو','<ol><li><strong>استيراد صوت</strong> يفتح تسجيلك من الجهاز. اسحب ملفًا أيضًا إلى المحرّر على الماك.</li><li>حرّك المقبضين البرتقاليين، أو اكتب البداية والنهاية بالدقائق والثواني. انقر على الموجة لتحريك المؤشر. اضغط تشغيل لسماع التحديد.</li><li>ضبط السرعة يغيّر طبقة الصوت معها. يتدرّج الصوت خلال عدد الثواني المختار حتى نصف طول المقطع. شريط السماعة للمعاينة فقط.</li><li>قارن بالأصل قبل التصدير. عند التصدير تُطبّق التعديلات دائمًا وتبقى ملفاتك الأصلية كما هي.</li><li>احفظ المشروع من رمز الحفظ. توجد النسخ في «مشاريعي» داخل هذا المتصفح فقط.</li><li>لإضافة اختصار على الماك، افتح التطبيق في Safari واختر مشاركة ثم إضافة إلى شريط الأيقونات. على الآيفون اختر إضافة إلى الشاشة الرئيسية.</li></ol><hr><p>المثال التجريبي لحن أصلي بآلات محاكاة. بُني الاستوديو باستخدام <a href="licenses.html" target="_blank" rel="noopener">برمجيات مفتوحة المصدر</a>.</p>'+ (localMode?'':'<a class="button primary" href="Abdulhakim-Studio-Mac.zip" download>تنزيل نسخة الماك مع ملفات Copilot</a>'));
async function initDemo(first){
 try{
  const t=loading;
  let b;
  if(window.localTrack)b=new Blob([Uint8Array.from(atob(window.localTrack),ch=>ch.charCodeAt(0))],{type:'audio/mpeg'});
  else {const r=await fetch('taqasim.mp3');if(!r.ok)throw Error();b=await r.blob()}
  if(t!==loading)return;
  await openFile(new File([b],'Taqasim.mp3',{type:'audio/mpeg'}),{first,demo:true})
 }catch{locked=false;closeDialog();toast('تعذّر فتح المثال. اختر تسجيلًا من جهازك.')}
}
readForm();redraw();initDemo(true);
