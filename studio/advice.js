'use strict';
// Interpret explicit requests independently of the trained topic classifier.
// Returned objects are proposals. No edit runs until the visitor selects it.
(() => {
  const clean = raw => raw.normalize('NFKC').toLowerCase()
    .replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[٫]/g,'.')
    .replace(/[\u064B-\u065Fـ]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه')
    .replace(/\s+/g,' ').trim();
  const seconds = value => {
    const parts = value.split(':').map(Number);
    return parts.length === 1 ? parts[0] : parts[1] < 60 ? parts[0]*60+parts[1] : NaN;
  };
  function range(raw, duration) {
    const s = clean(raw);
    if (/دقيق|ساعه|ديسيبل|\bdb\b|ميجابايت|نسبه|٪|%|bpm|نبض|ايقاع|ريتم|كتم|تدرج|تسريع|تبطي|fade/.test(s)) return null;
    const value = '(?:الثانيه\\s*)?(\\d{1,4}(?::\\d{1,2})?(?:\\.\\d{1,2})?)';
    const between = s.match(new RegExp('(?:من|from)\\s*'+value+'\\s*(?:ثانيه|ثواني|ثوان|ث|s)?\\s*(?:الي|لين|لحد|حتي|ل|to|[-–])\\s*'+value));
    const first = s.match(new RegExp('(?:اول|first|البدايه (?:الي|حتي|لين))\\s*'+value));
    const last = s.match(new RegExp('(?:اخر|last)\\s*'+value));
    const after = s.match(new RegExp('(?:من|بعد|from)\\s*'+value+'(?:\\s*(?:ثانيه|ثواني|ثوان|ث|s))?\\s*(?:وطالع|الي (?:الاخر|النهايه|نهايه)|للنهايه|لين (?:النهايه|الاخر)|الين|$)'));
    const drop = /احذف|حذف|امسح|شيل|استبعد|remove|delete/.test(s);
    let a=0,b=duration;
    if (between) {
      a=seconds(between[1]);b=seconds(between[2]);
      if(a<0||b>duration+.005||b-a<.05||!Number.isFinite(a+b))return {error:'تأكّد أن البداية تسبق النهاية وأن الوقتين ضمن مدة التسجيل.'};
      if(drop) {
        if(a===0) {a=b;b=duration;}
        else if(Math.abs(b-duration)<.005) {b=a;a=0;}
        else return {error:'التصدير يحفظ جزءًا متصلًا. لو حذفت وسط التسجيل بيبقى جزآن. تقدر تحدّد كل جزء وتصدّره على حدة.'};
      }
    } else if(first) {
      if(drop) a=seconds(first[1]);else b=seconds(first[1]);
    } else if(last) {
      if(drop) b=duration-seconds(last[1]);else a=duration-seconds(last[1]);
    } else if(after) {
      if(drop) b=seconds(after[1]);else a=seconds(after[1]);
    } else return null;
    if(!Number.isFinite(a+b)||a<0||b>duration+.005||b-a<.05||a>=duration) return {error:'الوقت المطلوب خارج التسجيل أو أن النهاية تسبق البداية. اكتب وقتين ضمن مدة التسجيل، مثل «من ٥ إلى ١٥ ثانية».'};
    return {a,b:Math.min(b,duration)};
  }
  function style(raw,previous) {
    const s=clean(raw);
    const female=/نسائ|نساي|انث|بنت|مطربه|مغني[ه]|صوت حرمه|female/.test(s);
    const male=/رجال|رجل|ذكور|صوت ولد|\bmale\b/.test(s);
    const instrumental=/موسيقي فقط|بدون (?:صوت|غناء|غنا|مطرب|كلمات)|عزف (?:فقط|بس)|بدون اي غناء|instrumental/.test(s);
    const onlyOud=/عود (?:فقط|لوحده|لحاله|بس|وحيد)|فقط (?:ال)?عود|solo oud|oud only/.test(s);
    const free=/تقاسيم|تقاسيم حره|حره|حر بلا|taqsim/.test(s);
    const voice=instrumental?'Instrumental only, no vocals':female?(/ناعم|هادئ|هادي|soft/.test(s)?'Soft, intimate female voice':'Powerful, expressive female voice with a clear upper register'):male?'Warm, resonant male voice':free?'Instrumental only, no vocals':previous?.voice||'Expressive Gulf Arabic lead vocal';
    const pace=s.match(/(?:سرع[هت]|تمبو|bpm)\s*(?:الاغنيه|المقطع|التسجيل|الايقاع)?\s*(\d{2,3})|\b(\d{2,3})\s*(?:bpm|نبضه)/);
    const bpm=pace?Number(pace[1]||pace[2]):previous?.bpm;
    if(pace&&(bpm<30||bpm>260))return {error:'اكتب سرعة بين 30 و260 BPM، أو اترك السرعة مفتوحة.'};
    const meter=s.match(/(?:^|\s)([6234]\s*\/\s*[48])(?=$|\s|[،,.])/);
    const rhythm=free||onlyOud||/بدون ايقاع/.test(s)?'':meter?meter[1].replace(/\s/g,''):previous?.rhythm||'';
    const genre=free?'Free-time Arabic oud taqsim':/موال/.test(s)?'Free-time Arabic mawwal opening, then a measured Khaleeji verse':/شعبي/.test(s)?'Traditional Saudi shaabi session':previous?.genre||'Intimate live Khaleeji session';
    const noDrums=onlyOud||free||/بدون (?:ايقاع|مرواس|طبول)|بلا ايقاع|no (?:drums|percussion)/.test(s);
    const extra=[[/كمان|violin/,'violin'],[/ناي|ney flute/,'ney flute'],[/قانون|qanun/,'qanun'],[/بيانو|piano/,'piano'],[/(?:^|\s)دف(?:\s|$)/,'frame drum']].filter(([test])=>test.test(s)).map(([,name])=>name);
    const lead=/بدون عود/.test(s)?'Acoustic arrangement':onlyOud?'Acoustic oud as the only instrument, crisp risha strokes, no percussion':/عود|مرواس|mirwas|oud/.test(s)||noDrums||extra.length?'Lead acoustic oud, clear risha attacks and short melodic replies'+(noDrums?', no percussion':', very soft mirwas behind the oud')+(extra.length?', subtle '+extra.join(' and '):''):previous?.lead||'Lead acoustic oud, clear risha attacks and short melodic replies, very soft mirwas behind the oud';
    const singing=!voice.startsWith('Instrumental');
    const lines=[genre,voice,lead,singing?'Natural Gulf Arabic diction, distinct consonants and unhurried vowels, short breaths at poetic line breaks':'Let the lead instrument carry the complete melodic line',bpm&&bpm+' BPM',rhythm&&rhythm+' meter','If a reference is supplied, follow its melodic contour, phrase entrances, held notes and cadences','Natural room sound, no synths, clean final cadence'];
    return {voice,genre,bpm,rhythm,lead,text:lines.filter(Boolean).join('. ')+'.'};
  }
  globalThis.studioAdvice={range,style,clean};
})();
