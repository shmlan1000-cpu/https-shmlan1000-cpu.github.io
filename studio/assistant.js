'use strict';
(() => {
 const panel=$('studioChat'),log=$('chatLog'),scroll=$('chatScroll'),input=$('chatInput'),send=$('chatSend');
 const {clean,style,range}=studioAdvice;
 const guides=new Map(studioGuide.map(r=>[r.objectID,r]));
 const predict=createStudioClassifier(studioGuide);
 const agent=document.currentScript.dataset;
 const useAgent=!!agent.agentId;
 const connected=!localMode && !!(agent.appId && agent.searchKey && (agent.indexName || useAgent));
 const modeLabel=useAgent?'مساعد Algolia التوليدي':'بحث الدليل عبر Algolia';
 const localNote=connected?'البحث اختياري. يرسل عنوان الموضوع فقط، وتبقى رسائلك وملفاتك على جهازك.':$('chatNote').textContent;
 let lastStyle=null, topic=null, requestInFlight=null, online=null;
 const tabName=()=>document.querySelector('nav [aria-current="page"]').dataset.tab;
 const make=(type,cls,value)=>{const node=document.createElement(type);node.className=cls;if(value)node.textContent=value;return node};
 const btn=(label,symbol,fn)=>{
   const b=make('button','');b.type='button';b.innerHTML=icon(symbol);b.append(document.createTextNode(label));b.onclick=fn;return b
 };
 const go=(label,symbol,action)=>[label,symbol,()=>{panel.close();action()}];
 const jump=(label,symbol,page,target)=>go(label,symbol,()=>{
   if(tabName()!==page)tab(page);
   const el=$(target);el.scrollIntoView({block:'center'});if(el.matches('input,select,button,textarea'))el.focus({preventScroll:true})
 });
 const editor=jump('فتح تحديد المقطع','Scissors','editor','start');
 const suno=jump('تجهيز Suno','Music2','suno','style');
 const video=jump('فتح صناعة الفيديو','Clapperboard','video','size');
 const exportAudio=go('خيارات التصدير','Download',()=>$('export').click());
 const pickAudio=go('استيراد صوت','Upload',()=>$('import').click());
 const projects=go('مشاريعي','FolderOpen',()=>$('projects').click());
 const effects=(label,id)=>jump(label,'SlidersHorizontal','editor',id);
 const actions={
   import:[pickAudio],trim:[editor,exportAudio],selection:[editor],speed:[effects('ضبط السرعة','speed')],gain:[effects('ضبط مستوى الصوت','gain')],
   fade:[effects('تدرّج النهاية','fadeOut'),effects('تدرّج البداية','fadeIn')],compare:[jump('الانتقال للمقارنة','Headphones','editor','compare')],
   analysis:[jump('عرض التحليل','AudioWaveform','editor','analysisHelp')],export:[exportAudio],video:[video],
   cover:[go('اختيار صورة','ImagePlus',()=>$('artButton').click()),video],
   projects:[projects,go('خيارات الحفظ','Save',()=>$('save').click())],suno:[suno],voice:[jump('اختيار الصوت','Mic','suno','voice')],
   oud:[suno],lyrics:[jump('تجهيز الكلمات','NotebookPen','suno',$('lyrics').disabled?'voice':'lyrics')],melody:[editor,exportAudio],
   copilot:[go('خطوات الربط','Code2',()=>$('copilot').click())],help:[pickAudio,suno,video],mac:localMode?[]:[go('تنزيل نسخة الماك','MonitorDown',()=>$('macDownload').click())]
 };
 function suggest(label,question,symbol='MessageCircle'){return [label,symbol,()=>ask(question)]}
 const ideas=[
   ['Scissors','حدّد أول ٣٤ ثانية'],
   ['WandSparkles','جهّز وصف عود وصوت نسائي قوي لـ Suno'],
   ['Clapperboard','كيف أدمج صورة مع الصوت لليوتيوب؟'],
   ['AudioWaveform','كم سرعة الإيقاع وما السلم؟']
 ];
 function suggestions(){
   const order={editor:[0,1,2,3],suno:[1,3,0,2],video:[2,0,1,3]}[tabName()];
   $('chatIdeas').replaceChildren(...order.map(i=>{const [symbol,q]=ideas[i];return btn(q,symbol,()=>ask(q))}))
 }
 function addMessage(text,commands=[],english='',origin='مساعد الاستوديو'){
   const row=make('div','chat-answer'),head=make('div','chat-from');
   head.innerHTML=icon('AudioLines');head.append(document.createTextNode(origin));row.append(head);
   const content=make('div','',text);content.dir='auto';row.append(content);
   if(english){const box=make('div','chat-style',english);box.dir='ltr';box.lang='en';row.append(box)}
   if(commands.length){const buttons=make('div','chat-commands');buttons.append(...commands.map(p=>btn(...p)));row.append(buttons)}
   log.append(row);scroll.scrollTop=scroll.scrollHeight;
   if(row.offsetHeight>scroll.clientHeight-32)row.scrollIntoView({block:'start'});
   return row
 }
 function manageInput(){
   input.style.height='auto';input.style.height=Math.min(120,input.scrollHeight+2)+'px';
   send.disabled=!input.value.trim() || !!requestInFlight
 }
 function changeMode(reset=false){
   const pending=requestInFlight;
   requestInFlight=null;
   if(pending){
     pending.ctrl.abort();pending.wait.remove();
     if(!reset)pending.fallback('أُلغي البحث · الدليل المحلي')
   }
   const active=online?.checked;
   const badge=$('chatMode');
   badge.innerHTML=icon(active?'BookOpen':'LockKeyhole');
   badge.append(document.createTextNode(active?modeLabel:'يعمل على جهازك'));
   txt('chatNote',active?(useAgent?'نرسل موضوع السؤال فقط إلى Algolia ومزوّد النموذج. تبقى رسائلك وملفاتك على جهازك.':'نرسل عنوان الموضوع فقط إلى Algolia. تبقى رسائلك وملفاتك على جهازك.'):localNote);
   manageInput()
 }
 function resetChat(){
   if(online)online.checked=false;
   changeMode(true);lastStyle=null;topic=null;
   log.replaceChildren();$('chatWelcome').hidden=false;input.value='';scroll.scrollTop=0;suggestions();manageInput()
 }
 function openChat(){
   if(modal.open||panel.open)return;
   suggestions();
   panel.showModal();manageInput();
   if(matchMedia('(pointer:fine)').matches)input.focus({preventScroll:true});
   scroll.scrollTop=log.childElementCount?scroll.scrollHeight:0
 }
 $('askStudio').onclick=openChat;
 $('closeChat').onclick=()=>panel.close();
 $('newChat').onclick=()=>{resetChat();input.focus()};
 panel.addEventListener('click',e=>{
   if(e.target!==panel)return;
   const r=panel.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)panel.close()
 });
 input.oninput=manageInput;
 input.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!send.disabled)$('chatForm').requestSubmit()}};
 $('chatForm').onsubmit=e=>{e.preventDefault();ask(input.value)};
 function proposeRange(r){
   topic='trim';
   if(!buffer)return addMessage('اختر تسجيلًا أو انتظر حتى يكتمل تحميله، ثم أعد طلب التحديد.',[pickAudio]);
   if(r.error)return addMessage(r.error+' مدة التسجيل الحالي ⁦'+time(dur(),2)+'⁩.',[editor]);
   const session=loading;
   const choose=go('تطبيق التحديد','Scissors',()=>{
     if(loading!==session||!buffer)return toast('تغيّر التسجيل. اطلب التحديد مرة أخرى.');
     if(tabName()!=='editor')tab('editor');
     selectRange(r.a,r.b);$('scroller').scrollIntoView({block:'center'});
     toast('تم تحديد المقطع. تقدر تسمعه أو تتراجع عن التحديد.')
   });
   const desc='الجزء المقترح من ⁦'+time(r.a,2)+'⁩ إلى ⁦'+time(r.b,2)+'⁩. مدته بالسرعة الحالية ⁦'+time((r.b-r.a)/state.speed,2)+'⁩. يبقى الملف الأصلي كما هو.';
   return addMessage(desc,[choose,editor])
 }
 function proposeStyle(q,refine){
   const result=style(q,refine?lastStyle:null);
   if(result.error)return addMessage(result.error);
   lastStyle=result;topic='style';
   const copyStyle=['نسخ الوصف','Copy',async()=>{
     try{await navigator.clipboard.writeText(result.text);addMessage('نسخت الوصف. الصقه في خانة Styles في Suno.',[suno])}
     catch{panel.close();show('نسخ وصف Suno','<textarea dir="ltr" readonly id="copyAdvice" rows="7"></textarea>');$('copyAdvice').value=result.text;$('copyAdvice').select()}
   }];
   return addMessage('هذا وصف جاهز لخانة Styles. تقدر تعدّله بطلب مثل «خلّه عود فقط» أو «غيّر الصوت إلى رجالي».',[copyStyle,suno],result.text)
 }
 // All remote queries use a bundled title or a fixed vocabulary item.
 // No visitor text, audio, editor data or chat history enters the request.
 const otherTopics=[
   [/اقتصاص|قطع|اجتزاء/,'تحديد المقطع'],[/اخراج|تنزيل|تحميل/,'تصدير الصوت'],
   [/مزج|الدمج|مونتاج/,'صناعة الفيديو'],[/وتيره|تمبو/,'الإيقاع'],
   [/الات موسيقيه|توزيع/,'تجهيز Suno'],[/مجلد|مشروعي/,'حفظ المشروع']
 ];
 async function searchGuide(id,s){
   const title=guides.get(id)?.title || otherTopics.find(([test])=>test.test(s))?.[1];
   const fallback=origin=>showTopic(id,s,origin);
   if(!title)return fallback('الدليل المحلي · لم يتضح الموضوع');
   const ctrl=new AbortController();
   const wait=addMessage('أبحث في دليل الاستوديو…',[],'',modeLabel);
   const pending={ctrl,wait,fallback};requestInFlight=pending;manageInput();
   const timeout=setTimeout(()=>ctrl.abort(),useAgent?20000:5000);
   try{
     const query=title.trim().slice(0,100);
     const url=useAgent
       ?'https://'+agent.appId+'.algolia.net/agent-studio/1/agents/'+encodeURIComponent(agent.agentId)+'/completions?stream=false&compatibilityMode=ai-sdk-5'
       :'https://'+agent.appId+'-dsn.algolia.net/1/indexes/'+encodeURIComponent(agent.indexName)+'/query';
     const body=useAgent
       ?{messages:[{role:'user',parts:[{type:'text',text:'اشرح باختصار من دليل الاستوديو موضوع «'+query+'».'}]}]}
       :{query,hitsPerPage:3,attributesToRetrieve:['objectID','answer'],attributesToHighlight:[],attributesToSnippet:[],analytics:false,clickAnalytics:false};
     const response=await fetch(url,{method:'POST',signal:ctrl.signal,credentials:'omit',redirect:'error',
       referrerPolicy:'strict-origin',headers:{'Content-Type':'application/json','x-algolia-application-id':agent.appId,'x-algolia-api-key':agent.searchKey},
       body:JSON.stringify(body)});
     if(!response.ok)throw Error('unavailable');
     const data=await response.json();
     if(requestInFlight!==pending)return;
     wait.remove();
     if(useAgent){
       const answer=data.parts?.filter(p=>p.type==='text'&&typeof p.text==='string').map(p=>p.text).join('\n').trim().slice(0,4200);
       if(!answer)return fallback('رد محلي · لم يصل جواب من Algolia');
       return showTopic(id,s,modeLabel,answer)
     }
     const match=data.hits?.find(h=>guides.has(h.objectID)&&(!id||h.objectID===id));
     if(!match)return fallback('الدليل المحلي · لم نجد نتيجة مطابقة في Algolia');
     if(typeof match.answer!=='string'||!match.answer.trim())return fallback('الدليل المحلي · لا توجد إجابة في الفهرس');
     showTopic(match.objectID,s,'بحث Algolia · إجابة من دليل الاستوديو',match.answer.trim().slice(0,1600))
   }catch{
     if(requestInFlight===pending){wait.remove();fallback('الدليل المحلي · تعذّر الاتصال بـ Algolia')}
   }finally{
     clearTimeout(timeout);
     if(requestInFlight===pending){requestInFlight=null;manageInput()}
   }
 }
 function localReply(q){
   const s=clean(q);
   if(/^(مرحبا|اهلا|هلا|السلام عليكم|سلام|هاي|صباح الخير|مساء الخير|hello|hi|شكرا|يعطيك العافيه)[ !،.؟]*$/.test(s))
     return addMessage('حيّاك في استوديو عبدالحكيم. أقدر أساعدك في تحديد مقطع أو تجهيز وصف أغنية أو تصدير فيديو.',[suggest('تحديد مقطع',ideas[0][1]),suggest('وصف جلسة عود',ideas[1][1]),video]);
   if(/لا (?:تقص|تحذف|تشيل)|(?:احذف|شيل|قص|حذف).*(?:واترك|وخلي|واحتفظ)|(?:خلي|احتفظ).*(?:احذف|شيل)/.test(s))
     return addMessage('أي جزء تبي تحتفظ به؟ اكتب وقت البداية والنهاية فقط، مثل «من ٠ إلى ٣٤ ثانية».',[editor]);
   const proposed=range(q,dur());
   if(proposed)return proposeRange(proposed);
   if(/(كم|طول|مده|وش|اعرض|متي).*(التحديد|مده (?:الملف|الصوت|التسجيل|المقطع))|كم طول|التحديد الحالي/.test(s)&&buffer){
     topic='selection';return addMessage('مدة التسجيل ⁦'+time(dur(),2)+'⁩. التحديد من ⁦'+time(state.a,2)+'⁩ إلى ⁦'+time(state.b,2)+'⁩. بعد تعديل السرعة تكون مدته ⁦'+time(span()/state.speed,2)+'⁩.',[editor,exportAudio])
   }
   let id=predict(q).id;
   const composing=/(جهز|وصف|برومبت|ستايل|اكتب|اقترح|style|prompt|خل[يه]|سو لي|عطني|اعطني)/.test(s);
   const musical=/(عود|مرواس|خليجي|شعبي|غنا|اغني|موال|مطرب|نسائ|انث|رجال|تقاسيم|سونو|سنو|suno|موسيقي|oud|vocal|bpm)/.test(s);
   const follow=topic==='style'&&lastStyle&&!/كم|ما هي|كيف|السلم|التحليل|حلل|فيديو|صوره|قص |تصدير|مستوي الصوت/.test(s)&&/(خلي|خله|غير|بدل|بدون|فقط|بس|bpm|ايقاع|اضف|رجال|نسائ|هادئ|قوي|ناعم|\d\s*\/\s*\d)/.test(s);
   if(follow||(composing&&musical&&!/فيديو|صوره|التحليل|المشروع|سرعه الايقاع/.test(s)&&!/كيف|وين|انسخ|لصق|الصق|اكتب الكلمات|ما هو|ماهو|معني/.test(s))||/عود (فقط|بس|ومرواس)|صوت نسائي (قوي|هادئ)/.test(s))
     return proposeStyle(q,follow);
   if(/mp4|فيديو|يوتيوب|youtube|ادمج.*صور|صور.*صوت/.test(s))id='video';
   else if(/سرعه الايقاع|\bbpm\b|السلم|المقام|حلل|تحليل الصوت/.test(s))id='analysis';
   else if(/صيغ|تصدير الصوت|صدر.*صوت|mp3|wav/.test(s)&&!/(استيراد|افتح|قراءه|ارفع)/.test(s))id='export';
   else if(/وضوح النطق|مخارج|تشكيل|كلمات/.test(s))id='lyrics';
   else if(/اللحن|القفل|المدات/.test(s))id='melody';
   else if(/(ربط|اربط).*(github|جيت هب)|copilot|كوبايلوت/.test(s))id='copilot';
   else if(/كيف اقص|قص المقطع|تقطيع|قص الصوت/.test(s))id='trim';
   if(online?.checked)return searchGuide(id,s);
   showTopic(id,s)
 }
 function showTopic(id,s,origin,answer){
   if(!id||!guides.has(id)){
     if(answer)return addMessage(answer,[],'',origin);
     return addMessage('ما فهمت المطلوب بالضبط. جرّب تكتب الوقت مثل «من ٥ إلى ٢٥ ثانية»، أو اسألني عن أداة في الاستوديو.',[suggest('طريقة القص','كيف أقص المقطع؟','Scissors'),suggest('تجهيز وصف',ideas[1][1],'WandSparkles'),suggest('تصدير فيديو',ideas[2][1],'Clapperboard')],'',origin);
   }
   topic=id;
   let text=answer||guides.get(id).answer;
   const choices=[...(actions[id]||[])];
   if(id==='lyrics'&&$('lyrics').disabled)choices[0]=jump('اختيار صوت غنائي','Mic','suno','voice');
   if(id==='analysis'&&buffer){
     const vals=['bpm','key','peak'].map(k=>$(k).textContent);
     if(!vals.includes('…'))text='تقدير التسجيل الحالي للإيقاع ⁦'+vals[0]+'⁩ والسلم ⁦'+vals[1]+'⁩ والذروة ⁦'+vals[2]+'⁩.\n'+text;
   }
   if(id==='export'&&buffer)text='مدة التصدير الحالية ⁦'+time(span()/state.speed,2)+'⁩. '+text;
   if(id==='trim'||id==='selection')choices.push(suggest('أول ٣٤ ثانية',ideas[0][1],'Clock3'));
   if(['suno','voice','oud','melody','lyrics'].includes(id))choices.push(suggest('اقتراح وصف',ideas[1][1],'WandSparkles'));
   if(id==='video'&&/عمودي|ريلز|شورتس|تيك توك|افقي|يوتيوب|مربع/.test(s)){
     const n=/عمودي|ريلز|شورتس|تيك توك/.test(s)?1:/مربع/.test(s)?2:0;
     const option=$('size').options[n];
     choices.unshift(go('تطبيق '+option.textContent.split(' · ')[0],'Clapperboard',()=>{$('size').selectedIndex=n;$('size').dispatchEvent(new Event('input'));tab('video');$('poster').scrollIntoView({block:'center'})}))
   }
   addMessage(text,choices,'',origin)
 }
 function ask(raw){
   const q=raw.trim().slice(0,700);if(!q||requestInFlight)return;
   input.value='';manageInput();$('chatWelcome').hidden=true;
   const user=make('div','chat-user',q);user.dir='auto';log.append(user);
   if(log.childElementCount>60){log.firstChild.remove();log.firstChild.remove()}
   localReply(q)
 }
 if(connected){
   const label=make('label','chat-online');
   online=make('input','');online.type='checkbox';online.id='onlineMode';online.autocomplete='off';
   online.setAttribute('aria-describedby','chatNote');
   label.append(online,modeLabel+' لهذه المحادثة');
   $('chatForm').before(label);online.onchange=()=>changeMode()
 }
 resetChat()
})();
