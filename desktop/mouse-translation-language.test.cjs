'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {detectLanguage}=require('./mouse-translation-language.cjs');

const examples={
  ru:'Добро пожаловать на наш сайт! Здесь вы найдёте последние новости и полезные статьи.',
  en:'Welcome to our website! Here you can find the latest news and information about our products and services.',
  de:'Die Bundesregierung hat heute neue Regeln für den öffentlichen Verkehr in Berlin vorgestellt.',
  fr:'Aujourd’hui, la météo devrait rester ensoleillée dans les régions du sud, avec des températures en hausse.',
  es:'Bienvenido a nuestro sitio web. Aquí encontrarás las últimas noticias y artículos de interés.',
  pt:'Bem-vindo ao nosso site. Aqui você encontra as últimas notícias e informações sobre nossos serviços.',
  it:'Benvenuti nel nostro sito, qui potete trovare le ultime notizie e informazioni sui nostri servizi.',
  nl:'Welkom op onze website. Hier vindt u het laatste nieuws en informatie over onze producten.',
  af:'Dit is die nuutste nuus oor die ekonomie van die land en die mense wat hier woon.',
  pl:'Witamy na naszej stronie internetowej. Tutaj znajdziesz najnowsze wiadomości i informacje.',
  tr:'Bu sayfada yeni ürünlerimiz hakkında daha fazla bilgi bulabilir ve bize ulaşabilirsiniz.',
  id:'Selamat datang di situs kami. Anda dapat membaca berita terbaru dan informasi tentang berbagai layanan kami.',
  sv:'Välkommen till vår hemsida. Här hittar du de senaste nyheterna och information om våra produkter.',
  uk:'Ласкаво просимо на наш сайт! Тут ви знайдете останні новини та цікаві статті українською мовою.',
  be:'Сардэчна запрашаем на наш сайт. Тут вы знойдзеце апошнія навіны і важную інфармацыю на беларускай мове.',
  bg:'Добре дошли в нашия сайт. Тук можете да намерите най-новите новини и интересни статии.',
  sr:'Добро дошли на нашу страницу. Овде можете да пронађете све вести и информације о нашим производима.',
  zh:'欢迎访问我们的网站，在这里您可以找到最新的新闻和资讯。',
  ja:'このウェブサイトでは最新のニュースや便利な情報を読むことができます。',
  ko:'저희 웹사이트에 오신 것을 환영합니다. 여기에서 최신 뉴스와 유용한 정보를 확인하실 수 있습니다.',
  ar:'مرحبا بكم في موقعنا على الإنترنت، هنا يمكنك العثور على آخر الأخبار والمعلومات المفيدة.',
  fa:'به سایت ما خوش آمدید. در این صفحه می توانید اطلاعات بیشتری درباره محصولات ما پیدا کنید.',
  ur:'ہماری ویب سائٹ پر خوش آمدید۔ یہاں آپ کو ہمارے بارے میں تازہ خبریں اور معلومات مل سکتی ہیں۔',
  he:'ברוכים הבאים לאתר שלנו. כאן תוכלו למצוא את החדשות והמידע העדכניים ביותר על המוצרים והשירותים שלנו.',
  el:'Καλώς ήρθατε στην ιστοσελίδα μας όπου μπορείτε να διαβάσετε όλες τις τελευταίες ειδήσεις.',
  th:'ยินดีต้อนรับสู่เว็บไซต์ของเรา ที่นี่คุณจะพบข่าวสารและข้อมูลล่าสุดเกี่ยวกับบริการของเรา'
};

test('visible text decides the source, never the document hint alone',()=>{
  for(const [language,text] of Object.entries(examples)){
    assert.equal(detectLanguage(text,language,language),'',language);
    for(const target of ['ru','en']){
      const expected=target===language?'':language;
      assert.equal(detectLanguage(text,'',target),expected,language+' into '+target);
      assert.equal(detectLanguage(text,target,target),expected,language+' with mismatched declaration');
    }
  }
});

test('region, case, punctuation and combining accents do not force a redundant offer',()=>{
  assert.equal(detectLanguage(examples.en.toUpperCase(),'fr','EN_gb'),'');
  assert.equal(detectLanguage(examples.ru.toUpperCase(),'uk','rU-Ru'),'');
  assert.equal(detectLanguage(examples.fr.normalize('NFD'),'FR-ca','ru-RU'),'fr');
  assert.equal(detectLanguage(examples.pt,'pt-BR','pt-PT'),'');
  const traditional='歡迎訪問我們的網站，這裡有最新的消息和實用資訊可以閱讀。';
  assert.equal(detectLanguage(traditional,'zh-Hant-TW','zh-CN'),'');
  assert.equal(detectLanguage(traditional,'zh-Hant','en'),'zh');
});

test('news, science and browser text with no declaration',()=>{
  for(const text of [
    'Сегодня в Москве ожидается переменная облачность и небольшой дождь. Температура воздуха составит десять градусов.',
    'Настройки браузера. Здесь можно выбрать язык, разрешить уведомления и изменить внешний вид страницы.',
    'В Москве прошла встреча президента с представителями молодежных организаций.',
    'Мы используем файлы cookie, чтобы улучшить работу сайта и персонализировать контент.',
    'Новости на русском языке со всего мира. Читайте самые свежие материалы о технологиях и науке.'
  ])assert.equal(detectLanguage(text,null,'en'),'ru');
  assert.equal(detectLanguage('Earth is the third planet from the Sun and the only astronomical object known to harbor life.',null,'ru'),'en');
  assert.equal(detectLanguage('In den kommenden Tagen wird das Wetter im Norden Deutschlands zunehmend wechselhaft.',null,'en'),'de');
  assert.equal(detectLanguage('C’est un exemple de texte français qui vous permet de vérifier le fonctionnement de la traduction.',null,'en'),'fr');
});

test('substantial text in the chosen language suppresses the prompt even within one script',()=>{
  for(const [first,second] of [['ru','en'],['en','fr'],['en','de'],['ru','uk'],['en','zh'],['fr','es'],['zh','ja']]){
    const text=examples[first]+'\n'+examples[second];
    for(const target of [first,second])assert.equal(detectLanguage(text,first,target),'',first+' + '+second+' into '+target);
  }
  assert.equal(detectLanguage(examples.de+' Learn more about our services.','de','en'),'');
  assert.equal(detectLanguage(examples.en+' На нашем сайте есть свежие новости мира.','en','ru'),'');
  assert.equal(detectLanguage('Mouse 2026. '+examples.ru,'ru','en'),'ru');
  assert.equal(detectLanguage('Новости • '+examples.en,'ru','ru'),'en');
});

test('reject short, repetitive, unrecognised or ambiguous text despite the declared language',()=>{
  for(const text of [
    null,{},42,'','Добро пожаловать!', 'Welcome to our website!', 'Bonjour le monde !', '欢迎访问我们的网站',
    'The quick brown fox jumps over the lazy dog.',
    'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
    '東京駅東海道新幹線新大阪駅名古屋駅横浜駅京都駅時刻表',
    'Мен Қазақстан туралы ақпаратты осы сайттан таба аламын. Қазақ тіліндегі жаңа хабарлар мен жаңалықтар.',
    'English Français Español Deutsch Русский Italiano 中文',
    'Home About Contact Login Help News Search Privacy Terms Services Products Careers Sign In Register',
    'Sign in or sign up. '.repeat(2000), 'Главная Каталог Контакты '.repeat(500),'😀 123456 !!! 😊 '.repeat(100)
  ])assert.equal(detectLanguage(text,'en-US','ru'),'');
  assert.equal(detectLanguage('Бүгінгі күннің басты жаңалықтары мен оқиғалары туралы ақпарат алыңыз.','ru','en'),'');
  for(const target of [undefined,'',false,'not a language'])assert.equal(detectLanguage(examples.en,'en',target),'');
});

test('URLs, mail, code and identifiers do not vote, other prose still counts',()=>{
  const noise=[
    'https://www.example.com/what/is/the/best/way/to/learn/english',
    'www.news.example.net/read/more/about/our/new/products/and/services',
    'this.is.our.website@domain.invalid contact_us_now 2026-12-10',
    'if (this.isReady && value) return false; const a = new Array(); for (const i of data) { doSomething(i); }'
  ].join('\n');
  assert.equal(detectLanguage(noise,'en','ru'),'');
  assert.equal(detectLanguage(noise+'\n'+examples.ru,'en','en'),'ru');
  assert.equal(detectLanguage(noise+'\n'+examples.en,'ru','ru'),'en');
});

test('large samples include middle and end, with bounded repetitive input',()=>{
  const english=(examples.en+' ').repeat(10000),russian=(examples.ru+' ').repeat(5000);
  assert.equal(detectLanguage(english,'ru','ru'),'en');
  assert.equal(detectLanguage(english+russian,'en','ru'),'');
  assert.equal(detectLanguage(english+russian+english,'en','ru'),'');
  assert.equal(detectLanguage('a'.repeat(2000000),'en','ru'),'');
});
