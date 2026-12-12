'use strict';

// Local, deliberately conservative. A language hint can lower the minimum
// sample slightly, but never nominates a language or breaks a close vote.
const LIMIT=12288;
const base=value=>{
  if(typeof value!=='string'||value.length>48||!/^([a-z]{2})(?:[-_][a-z0-9]{1,8})*$/i.test(value))return '';
  return value.slice(0,2).toLowerCase();
};

function lexicon(entries){
  const index=new Map();
  for(const [code,words] of Object.entries(entries)){
    for(const word of words.split(/\s+/)){
      if(!index.has(word))index.set(word,[]);
      index.get(word).push(code);
    }
  }
  return index;
}

// Whole words only. Sharing the vote for words such as "in", "de" and
// "на" keeps related languages from being inferred from a single stop word.
const latin=lexicon({
  en:`the a an is are was were be been being in to and or but if as for of by at on from with into about out
    over more other have has had do does did should can may will could would not when where what who which
    how why that this these those there here each than then all some any most one only also so we our us you
    your their they them he she his her it its use find get see learn read make latest information people
    today using need available please welcome english up through such must might after before many still
    first world while even know own during`,
  de:`der die das den dem des ein eine einem einer einen eines ist sind war wird werden haben hat sein sie wir
    nicht und mit für von im am aus zu zum zur auf als in auch über nach oder es sich wie an so noch wenn bei
    aber kann können durch mehr hier ihr ihre ihnen dieser diese dieses man um was dass vor alle zwischen nur
    unter bis neue finden erfahren unsere unser lesen wichtigsten nachrichten heute seite deutsch willkommen
    ohne denn möchten`,
  fr:`le la les un une des du de en est sont et ou par pour aux au pas ne se sur avec dans ce cet cette ces
    plus que qui il elle on vous nous votre nos notre vos ses leur leurs à je ils peut comme mais entre sans
    tous tout aussi son afin ici quand bien faire ont avez être pouvez toutes depuis comment encore où lire
    trouver dernières nouvelles informations aujourd hui français bienvenue page jour actualités vie très ans`,
  es:`el la los las un una unos unas de del al a en es son está están y para con por que como su sus se si lo
    no más este esta estos estas le te nos nuestro nuestra nuestros sobre cuando cómo desde sin entre todo
    todos todas también pero hay puede pueden puedes qué aquí muy han donde encontrar noticias hoy español
    información página bienvenido`,
  pt:`o a os as um uma em na no nos nas ao aos da do de das dos por pelo pela é são está estão e ou com para
    que se não mais sobre sua seu seus suas nosso nossa nossos você nós ele ela eles como também quando pode
    podem há entre sem foi mas já onde até todos hoje leia aqui notícias informações página português`,
  it:`il la lo i gli le un una uno del dei delle della di da in sul sulla al alla per con e è che sono si su
    non più anche o nel come ci ha hai questo questa questi queste loro sua suo noi nostra nostro tra fra ma
    dal quando ogni tutti tutte qui oggi puoi possono trovare leggi informazioni notizie italiano pagina`,
  nl:`de het een is zijn van en in met voor op die dat om te aan er als bij niet maar ook of door uit nog meer
    naar kunt kunnen dit deze ons onze u wij we je uw ze hebben heeft wat vind hier hoe lees over alle
    laatste nieuws informatie vandaag pagina`,
  af:`die van en om in te is op met vir het wat word deur aan dat maar na as hulle sy ons jy oor hier ook dit
    kan nie mense hierdie daar vandag nuus`,
  pl:`i w na z do się jest są dla oraz że nie jak to za od przez po ale co o czy ten ta tylko też lub już aby
    ich które który jego przy także więcej można nas nasze tej stronie tutaj znajdziesz informacje polski
    dziś`,
  tr:`bir ve bu için ile de da daha çok ne en olarak olan gibi nasıl siz yeni veya tüm var ama sonra her kadar
    ilgili hakkında burada bilgi şimdi bizim bugün türkçe`,
  id:`yang dan dari dengan untuk di ke pada dalam atau ini itu adalah tidak anda kami akan bisa dapat telah
    juga lebih ada sebagai oleh tentang semua orang berikut hari cara berita informasi terbaru`,
  sv:`och att det som en är på de med för av den har till i ett om vi du inte från eller kan när kommer här mer
    våra ditt finns alla idag senaste nyheter`
});
const cyrillic=lexicon({
  ru:`и в на не что я с как а по это из к о для от у но за все вы мы его так то или же если при до вам вас они
    он она есть этот эта этом эти здесь можно где кто быть был было б уже когда чтобы только также со об во
    под между который которые будет чем еще ещё очень больше без свой свои нас наш наша наши ваш том добро
    пожаловать найдёте найдете можете узнать читать сейчас сегодня последние новости статьи информация
    информацию сайте сайта страницу русском языке могут должен время человек года через потому которым всей
    выберите обычно кажется теперь дня всегда каждый сказал перед такие много несколько новых надо главный
    вопрос нашего нашем наших нашей вашей этого тому новую новый новые может стоит будут языка язык странице
    страницы страница поэтому такой своих данный любой после помощью пока например сделать использовать
    работу`,
  uk:`і й у в з на не для що до та це як по від ми про за із він вона його ви всі вони але або вже є ще щоб які
    можна коли також де чи якщо під між тут буде більше цього нас наш наші можете знайти сьогодні новини
    сайті українською мовою треба бути було мають останні свій свої якій над тому`,
  be:`і ў на не з што як для да ад па за гэта пра мы вы ён яна або ўжо каб яшчэ ёсць тут можна калі таксама але
    толькі усе дзе якія сёння навіны беларускай мове`,
  bg:`на и в с за от е се да не по че като са или но при до може ще това как тук всички които има ви още новини
    повече тази можете днес нашата добре дошли нашия една един друг най аз вашите бъде той нашите`,
  sr:`и у на за са се је су да од о или из као који не још што како ово можете све више овде данас вести нашој
    информације нашу страницу пронађете`
});
const arabic=lexicon({
  ar:`في من على إلى هذا هذه الذي التي هو هي مع عن أن كان ما أو لا كل هنا و يمكنك يمكن كما بين المزيد اليوم آخر
    الأخبار العربية العالم يمكنكم الحصول الموقع`,
  fa:`و در به از با که برای این است را یک می شما های خود آن هم اما ما امروز اینجا بیشتر درباره اطلاعات فارسی`,
  ur:`اور کے کی کا ہے میں سے کو یہ پر ہیں آپ ایک ہم آج لئے لیے کیا نہیں اپنی اس ساتھ بارے`
});

function identify(words,index,declared,target){
  // Cap the effect of a repeated banner and require independent evidence.
  const counts=new Map(),scores=new Map();
  let letters=0;
  for(const word of words){
    const count=counts.get(word)||0;
    if(count>=3)continue;
    counts.set(word,count+1);
    if(!count)letters+=Math.min(word.length,16);
    const owners=index.get(word);
    if(!owners)continue;
    for(const code of owners){
      let item=scores.get(code);
      if(!item){item={code,points:0,hits:0,distinct:0};scores.set(code,item);}
      item.points+=(count?0.45:1)*(word.length===1?0.5:1)/owners.length;
      if(!count){
        item.hits++;
        if(owners.length===1&&word.length>1)item.distinct++;
      }
    }
  }
  if(counts.size<7)return '';
  // Russian can have very few function words. Require two independent
  // inflections before supplementing the word votes, never spelling alone.
  const ru=scores.get('ru');
  if(ru){
    let endings=0;
    for(const word of counts.keys()){
      if(word.length>4&&/(?:ется|ются|ает|ует|ать|ить|ться|ость|остей|ого|его|ая|ыми|ых|ый|ой|ую|ые|ение|ения|ений|ами|ями|ства|ство|ций)$/u.test(word))endings++;
    }
    if(endings>=2){
      ru.points+=Math.min(3,endings);
      ru.hits+=Math.min(2,endings);
      if(endings>=3)ru.distinct++;
    }
  }
  const [best,next]=[...scores.values()].sort((a,b)=>b.points-a.points);
  if(!best||best.code===target||best.hits<3||!best.distinct)return '';
  const supported=declared===best.code;
  if(letters<(supported?30:36)||best.points<(supported?2.2:2.7)||best.hits<counts.size*0.06)return '';
  if(next&&next.points>=best.points*0.6)return '';
  const own=scores.get(target);
  if(own&&own.distinct>=2&&own.points>=best.points*0.23)return '';
  return best.code;
}

function sample(text){
  if(text.length>LIMIT){
    const n=LIMIT/3,half=Math.floor((text.length-n)/2);
    text=text.slice(0,n)+' '+text.slice(half,half+n)+' '+text.slice(-n);
  }
  return text.normalize('NFC').toLowerCase().split(/[\r\n]+/).filter(line=>
    !/[{}();=]/.test(line)||!/\b(?:const|let|var|function|import|export|return|def)\b/.test(line)
  ).join(' ').replace(/\S+/gu,part=>
    /(?:https?:\/\/|www\.|[@_={}<>]|^[a-z0-9-]+\.[a-z]{2,}(?:\/|$))/u.test(part)?' ':part);
}

function detectLanguage(text,declared,target){
  if(typeof text!=='string'||text.length<16)return '';
  const dest=base(target),hint=base(declared);
  if(!dest)return '';
  const source=sample(text);
  const letters=source.match(/\p{L}/gu)||[];
  if(letters.length<16||new Set(letters).size<9)return '';
  const matches=pattern=>source.match(pattern)||[];
  const han=matches(/\p{Script=Han}/gu);
  const kana=matches(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu).length;
  const hangul=matches(/\p{Script=Hangul}/gu).length;
  // Give compact CJK writing more weight than the same number of Latin
  // letters, e.g. a product name in a Chinese paragraph.
  const total=letters.length+han.length+kana+hangul;
  const dominant=count=>count>=total*0.8;
  const other=code=>code===dest?'':code;
  if(dominant((han.length+kana)*2)){
    const size=han.length+kana;
    if(size<20)return '';
    if(kana>=6&&kana>=size*0.15){
      // Long unbroken Chinese spans next to kana can indicate parallel text.
      const blocks=matches(/\p{Script=Han}{7,}/gu).join('');
      if(blocks.length>=size*0.2&&/[這这您们們的了]/u.test(blocks))return '';
      return other('ja');
    }
    if(kana)return '';
    const particles=new Set(han.filter(c=>'的是在和了有为為不也我们們您你这這会會与與可以於于从從个個将將让讓该該而很都'.includes(c)));
    return particles.size>=(hint==='zh'?2:3)?other('zh'):'';
  }
  if(hangul>=20&&dominant(hangul*2))return other('ko');
  if(letters.length<32)return '';
  for(const [pattern,index] of [[/\p{Script=Latin}+/gu,latin],[/\p{Script=Cyrillic}+/gu,cyrillic],[/\p{Script=Arabic}+/gu,arabic]]){
    const words=matches(pattern);
    if(!dominant(words.reduce((n,w)=>n+w.length,0)))continue;
    const code=identify(words,index,hint,dest);
    // Do not mistake closely related or unlisted Cyrillic languages for Russian.
    if(code==='ru'&&/[^а-яё]/u.test(words.join('')))return '';
    return code;
  }
  if(dominant(matches(/\p{Script=Greek}/gu).length))return other('el');
  if(dominant(matches(/\p{Script=Hebrew}/gu).length))return other('he');
  if(dominant(matches(/\p{Script=Thai}/gu).length))return other('th');
  return '';
}
module.exports={detectLanguage};
