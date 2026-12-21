'use strict';
// An in-memory, supervised nearest-neighbour model. The local guide supplies the
// training corpus and dialect-specific features. No stored questions or network calls.
(() => {
  const stop = new Set(('كيف وش ايش وشلون شلون شنو اي وين ليه ليش لماذا هل ماذا ما ابغي ابغى ابغا ابي اريد ' +
    'ودي ممكن اقدر تقدر تقدرون تكفي لو سمحت من فضلك يا انا عندي عندك فيه في هنا علي هذا هذه هذي اللي الي عن ' +
    'عشان لي مع بعد قبل بس او و هو هي كم ايه ايش كان يتم طريقه عطني اعطني علمني سوي سويلي سو ابيك ' +
    'حق طيب اذا ماقدر اشرح the to i want a how can do my is on me please').split(' '));
  function tokens(value) {
    const clean = String(value ?? '').slice(0, 900).normalize('NFKC').toLowerCase()
      .replace(/[\u064B-\u065F\u0670ـ]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه')
      .replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c))
      .replace(/ام\s*بي\s*ثري|ام بي 3/g,'mp3')
      .replace(/(?:من\s*)?\d{1,3}(?::\d{1,2})?\s*(?:الي|الى|لغاية|لحد)\s*\d{1,3}(?::\d{1,2})?/g,' نطاق زمني ')
      .replace(/(^|[^ء-ي])[لوب]?(?:سونو|سنو)(?=$|[^ء-ي])/g,' suno ')
      .replace(/جي[تث]\s*هب/g,' github ').replace(/يو\s*تيوب/g,' youtube ');
    const words = clean.match(/[a-z0-9]+|[\u0621-\u064A]+/g) || [];
    return [...new Set(words.map(w => stop.has(w) ? '' : w.replace(/^(?:[وبفك]?ال|لل)(?=.{2})/,''))
      .filter(w => w.length > 1 && !stop.has(w) && !/^\d+$/.test(w)))];
  }

  function features(words) {
    const out = new Map();
    for (const word of words) {
      out.set('w:' + word, 1.8);
      const padded = '^' + word + '$';
      for (let i = 0; i < word.length; i++) out.set('c:' + padded.slice(i,i+3), 1);
    }
    return out;
  }

  // Additional dialect variants and contrastive examples for words shared
  // between unrelated intents (e.g. uploading audio vs increasing gain).
  const variants = {
    oud:['عود','عود منفرد','ريشة عود','عزف لحاله'],
    trim:['قص التسجيل','قص','قص جزء','اقص من المقطع'],
    import:['رفع ملف صوتي','ارفع تسجيل من جهاز','ارفع ملف','ارفع ملف من الجوال','ارفع صوت من جهازي','ارفع اغنية','رفع الأغنية'],
    speed:['تعديل السرعة','بطء','ابطاء الصوت'],
    gain:['زيادة مستوى الصوت','ارفع صوت الاغنية','ارفع صوتي','خفض مستوى الصوت'],
    analysis:['تحليل المقام الموسيقي','دقة السلم','حلل اغنية','تحلل مقطعي','قياس سرعة الايقاع'],
    export:['ام بي ثري','تحميل الملف الصوتي','تحميل صوت','حفظ كملف صوتي'],
    privacy:['الملفات تطلع برا الجهاز','هل يطلع التسجيل برا','يرسل بيانات جهازي','هل ترفعون التسجيل'],
    voice:['صوت المغني','عزل صوت المغني','غناء رجالي','اختيار غناء نسائي','اغير صوت الغناء'],
    video:['يوتيوب','دمج صورة وتسجيل','فيديو للآيفون','مقاس يوتيوب'],
    help:['هلا والله','مرحبا','يا هلا'],
  };
  const outside = {objectID:null, examples:[
    'سعر العود','اسعار الالات','اشتري عود','بكم الاسعار','كم عمر المغني','مين يغني','جوال المغني','رقم هاتف',
    'اسم الاغنية','كود برمجة','بيع وشراء','شراء عود','رقم جوال','صوت','اغنية','تسجيلي','اغنيتي','مقطع'
  ]};

  globalThis.createStudioClassifier = function createStudioClassifier(records) {
    const counts = new Map(), classes = [];
    for (const {objectID, title, examples} of [...records,outside]) {
      const samples = [title, ...examples, ...(variants[objectID] || [])].map(t => features(tokens(t))).filter(v => v.size);
      const vocabulary = new Set();
      for (const sample of samples) for (const key of sample.keys()) vocabulary.add(key);
      // Document frequency counts distinct topics, so repeated variants in
      // one training class don't dilute its most informative terms.
      for (const key of vocabulary) counts.set(key,(counts.get(key) || 0) + 1);
      classes.push({id:objectID, samples});
    }
    function vector(input) {
      let norm = 0;
      for (const [key,tf] of input) {
        const count = counts.get(key) || 0;
        const v = tf * (count ? 1 + Math.log((classes.length + 1)/(count + 1)) : 2.1);
        norm += v*v;
        input.set(key, v);
      }
      for (const [key,v] of input) input.set(key,v/Math.sqrt(norm));
      return input;
    }
    for (const {samples} of classes) samples.forEach(vector);

    return raw => {
      const words = tokens(raw);
      if (!words.length) return {id:null,score:0};
      const query = vector(features(words));
      const ranked = classes.map(({id,samples}) => {
        const nearest = samples.map(sample => {
          let dot = 0;
          for (const [key,v] of sample) dot += v * (query.get(key) || 0);
          return dot;
        }).sort((a,b) => b-a);
        const [best=0, next=0, third=0] = nearest;
        return {id,score:Math.min(1,.77*best + .15*next + .08*third)};
      }).sort((a,b) => b.score-a.score);
      // Give the caller a chance to ask for clarification instead of
      // choosing a topic on one shared word or a weak tie.
      const [first,second] = ranked;
      if (!first) return {id:null,score:0};
      const gap = first.score - (second?.score ?? 0);
      const known = words.some(w => counts.has('w:' + w));
      if (first.score < (known ? .32 : .44) || (gap < .042 && first.score < .65)) {
        return {id:null,score:first.score};
      }
      return first;
    };
  };
})();
