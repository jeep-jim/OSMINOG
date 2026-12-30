'use strict';
const el=id=>document.getElementById(id);
const form=document.querySelector('form');
const ru={offline:'Оплата на сайте пока недоступна.',check:'Проверить доступ',cost:'300 USD в год',terms:'Размещайте до 5 продуктов. Доступ действует 12 месяцев с момента подтверждения оплаты. Без автопродления.',heading:'Доступ разработчика',pw:'Пароль Mouse ID',mail:'Электронная почта для Lava.top',info:'Для выставления счёта передадим почту в Lava.top. Доступ получит указанный Mouse ID. После оплаты вернитесь сюда и проверьте доступ.',pay:'Перейти к оплате · $300'};
const en=Object.fromEntries(Object.keys(ru).map(k=>[k,el(k).textContent]));
const plans={
 "sq": [
  "Deri në 5 produkte për 12 muaj. Pa rinovim automatik.",
  "Qasja e zhvilluesit"
 ],
 "am": [
  "ለ12 ወራት እስከ 5 ምርቶች። በራስ ሰር አይታደስም።",
  "የገንቢ መዳረሻ"
 ],
 "ar": [
  "انشر حتى 5 منتجات لمدة 12 شهرًا. لا يوجد تجديد تلقائي.",
  "وصول المطوّر"
 ],
 "hy": [
  "Մինչև 5 ապրանք՝ 12 ամսով։ Առանց ավտոմատ երկարաձգման։",
  "Մշակողի մուտք"
 ],
 "bn": [
  "১২ মাসে সর্বোচ্চ ৫টি পণ্য। স্বয়ংক্রিয় নবায়ন নেই।",
  "ডেভেলপার অ্যাক্সেস"
 ],
 "bs": [
  "Do 5 proizvoda na 12 mjeseci. Bez automatske obnove.",
  "Pristup za programere"
 ],
 "bg": [
  "До 5 продукта за 12 месеца. Без автоматично подновяване.",
  "Достъп за разработчици"
 ],
 "my": [
  "၁၂ လအတွက် ထုတ်ကုန် ၅ ခုအထိ။ အလိုအလျောက် သက်တမ်းမတိုးပါ။",
  "ဆော့ဖ်ဝဲရေးသူ ဝင်ခွင့်"
 ],
 "ca": [
  "Fins a 5 productes durant 12 mesos. Sense renovació automàtica.",
  "Accés per a desenvolupadors"
 ],
 "zh-Hans": [
  "12 个月内可发布最多 5 个产品。不会自动续费。",
  "开发者权限"
 ],
 "zh-Hant": [
  "12 個月內可發布最多 5 項產品。不會自動續訂。",
  "開發者權限"
 ],
 "hr": [
  "Do 5 proizvoda na 12 mjeseci. Bez automatske obnove.",
  "Pristup za razvojne programere"
 ],
 "cs": [
  "Až 5 produktů na 12 měsíců. Bez automatického obnovení.",
  "Přístup pro vývojáře"
 ],
 "da": [
  "Op til 5 produkter i 12 måneder. Ingen automatisk fornyelse.",
  "Udvikleradgang"
 ],
 "nl": [
  "Tot 5 producten gedurende 12 maanden. Geen automatische verlenging.",
  "Toegang voor ontwikkelaars"
 ],
 "et": [
  "Kuni 5 toodet 12 kuuks. Automaatset pikendamist ei ole.",
  "Arendaja juurdepääs"
 ],
 "fi": [
  "Enintään 5 tuotetta 12 kuukaudeksi. Ei automaattista uusimista.",
  "Kehittäjän käyttöoikeus"
 ],
 "fr": [
  "Publiez jusqu’à 5 produits pendant 12 mois. Sans renouvellement automatique.",
  "Accès développeur"
 ],
 "ka": [
  "5-მდე პროდუქტი 12 თვით. ავტომატური განახლების გარეშე.",
  "დეველოპერის წვდომა"
 ],
 "de": [
  "Bis zu 5 Produkte für 12 Monate. Keine automatische Verlängerung.",
  "Entwicklerzugang"
 ],
 "el": [
  "Έως 5 προϊόντα για 12 μήνες. Χωρίς αυτόματη ανανέωση.",
  "Πρόσβαση προγραμματιστή"
 ],
 "gu": [
  "12 મહિના માટે 5 પ્રોડક્ટ સુધી. આપમેળે નવીકરણ નહીં.",
  "ડેવલપર ઍક્સેસ"
 ],
 "hi": [
  "12 महीनों के लिए अधिकतम 5 उत्पाद। अपने आप नवीनीकरण नहीं होगा।",
  "डेवलपर ऐक्सेस"
 ],
 "hu": [
  "Legfeljebb 5 termék 12 hónapra. Automatikus megújítás nélkül.",
  "Fejlesztői hozzáférés"
 ],
 "is": [
  "Allt að 5 vörur í 12 mánuði. Engin sjálfvirk endurnýjun.",
  "Aðgangur þróunaraðila"
 ],
 "id": [
  "Hingga 5 produk selama 12 bulan. Tanpa perpanjangan otomatis.",
  "Akses pengembang"
 ],
 "it": [
  "Fino a 5 prodotti per 12 mesi. Nessun rinnovo automatico.",
  "Accesso sviluppatori"
 ],
 "ja": [
  "12か月間、最大5件の製品を公開できます。自動更新はありません。",
  "開発者アクセス"
 ],
 "kn": [
  "12 ತಿಂಗಳಿಗೆ 5 ಉತ್ಪನ್ನಗಳವರೆಗೆ. ಸ್ವಯಂಚಾಲಿತ ನವೀಕರಣವಿಲ್ಲ.",
  "ಡೆವಲಪರ್ ಪ್ರವೇಶ"
 ],
 "kk": [
  "12 айға 5 өнімге дейін. Автоматты түрде ұзартылмайды.",
  "Әзірлеушіге кіру"
 ],
 "ko": [
  "12개월 동안 제품을 최대 5개까지 게시할 수 있습니다. 자동 갱신되지 않습니다.",
  "개발자 이용권"
 ],
 "lv": [
  "Līdz 5 produktiem uz 12 mēnešiem. Bez automātiskas atjaunošanas.",
  "Izstrādātāja piekļuve"
 ],
 "lt": [
  "Iki 5 produktų 12 mėnesių. Be automatinio pratęsimo.",
  "Kūrėjo prieiga"
 ],
 "mk": [
  "До 5 производи за 12 месеци. Без автоматско обновување.",
  "Пристап за програмери"
 ],
 "ms": [
  "Sehingga 5 produk selama 12 bulan. Tiada pembaharuan automatik.",
  "Akses pembangun"
 ],
 "ml": [
  "12 മാസത്തേക്ക് 5 ഉൽപ്പന്നങ്ങൾ വരെ. സ്വയമേവ പുതുക്കില്ല.",
  "ഡെവലപ്പർ ആക്‌സസ്"
 ],
 "mr": [
  "१२ महिन्यांसाठी ५ उत्पादनांपर्यंत. आपोआप नूतनीकरण होणार नाही.",
  "डेव्हलपर प्रवेश"
 ],
 "mn": [
  "12 сарын хугацаанд 5 хүртэл бүтээгдэхүүн. Автоматаар сунгахгүй.",
  "Хөгжүүлэгчийн эрх"
 ],
 "nb": [
  "Opptil 5 produkter i 12 måneder. Ingen automatisk fornyelse.",
  "Utviklertilgang"
 ],
 "fa": [
  "تا ۵ محصول برای ۱۲ ماه. بدون تمدید خودکار.",
  "دسترسی توسعه‌دهنده"
 ],
 "pl": [
  "Do 5 produktów przez 12 miesięcy. Bez automatycznego odnawiania.",
  "Dostęp dla deweloperów"
 ],
 "pt-BR": [
  "Até 5 produtos por 12 meses. Sem renovação automática.",
  "Acesso de desenvolvedor"
 ],
 "pt-PT": [
  "Até 5 produtos durante 12 meses. Sem renovação automática.",
  "Acesso de programador"
 ],
 "pa": [
  "12 ਮਹੀਨਿਆਂ ਲਈ 5 ਉਤਪਾਦਾਂ ਤੱਕ। ਆਪਣੇ ਆਪ ਨਵੀਨੀਕਰਨ ਨਹੀਂ ਹੋਵੇਗਾ।",
  "ਡਿਵੈਲਪਰ ਪਹੁੰਚ"
 ],
 "ro": [
  "Până la 5 produse timp de 12 luni. Fără reînnoire automată.",
  "Acces pentru dezvoltatori"
 ],
 "sr": [
  "До 5 производа током 12 месеци. Без аутоматске обнове.",
  "Приступ за програмере"
 ],
 "sk": [
  "Až 5 produktov na 12 mesiacov. Bez automatického obnovenia.",
  "Prístup pre vývojárov"
 ],
 "sl": [
  "Do 5 izdelkov za 12 mesecev. Brez samodejnega podaljšanja.",
  "Dostop za razvijalce"
 ],
 "so": [
  "Ilaa 5 badeeco muddo 12 bilood ah. Iskeed uma cusboonaato.",
  "Gelitaanka horumariyaha"
 ],
 "es": [
  "Publica hasta 5 productos durante 12 meses. Sin renovación automática.",
  "Acceso para desarrolladores"
 ],
 "sw": [
  "Hadi bidhaa 5 kwa miezi 12. Hakuna usasishaji wa kiotomatiki.",
  "Ufikiaji wa wasanidi"
 ],
 "sv": [
  "Upp till 5 produkter i 12 månader. Ingen automatisk förnyelse.",
  "Utvecklaråtkomst"
 ],
 "fil": [
  "Hanggang 5 produkto sa loob ng 12 buwan. Walang awtomatikong pag-renew.",
  "Access ng developer"
 ],
 "ta": [
  "12 மாதங்களுக்கு 5 தயாரிப்புகள் வரை. தானாகப் புதுப்பிக்கப்படாது.",
  "டெவலப்பர் அணுகல்"
 ],
 "te": [
  "12 నెలలకు గరిష్ఠంగా 5 ఉత్పత్తులు. ఆటోమేటిక్‌గా పునరుద్ధరించబడదు.",
  "డెవలపర్ యాక్సెస్"
 ],
 "th": [
  "เผยแพร่ได้สูงสุด 5 ผลิตภัณฑ์เป็นเวลา 12 เดือน ไม่มีการต่ออายุอัตโนมัติ",
  "สิทธิ์นักพัฒนา"
 ],
 "tr": [
  "12 ay boyunca en fazla 5 ürün. Otomatik yenileme yoktur.",
  "Geliştirici erişimi"
 ],
 "uk": [
  "До 5 продуктів на 12 місяців. Без автоматичного продовження.",
  "Доступ для розробників"
 ],
 "ur": [
  "12 ماہ کے لیے 5 تک مصنوعات۔ خودکار تجدید نہیں ہوگی۔",
  "ڈویلپر کی رسائی"
 ],
 "vi": [
  "Tối đa 5 sản phẩm trong 12 tháng. Không tự động gia hạn.",
  "Quyền truy cập dành cho nhà phát triển"
 ],
 "he": [
  "עד 5 מוצרים למשך 12 חודשים. ללא חידוש אוטומטי.",
  "גישת מפתחים"
 ],
 "uz": [
  "12 oyga 5 tagacha mahsulot. Avtomatik uzaytirilmaydi.",
  "Dasturchi uchun ruxsat"
 ],
 "az": [
  "12 ay ərzində 5-dək məhsul. Avtomatik yenilənmə yoxdur.",
  "Tərtibatçı girişi"
 ],
 "af": [
  "Tot 5 produkte vir 12 maande. Geen outomatiese hernuwing nie.",
  "Ontwikkelaartoegang"
 ],
 "eu": [
  "Gehienez 5 produktu 12 hilabetez. Ez da automatikoki berritzen.",
  "Garatzaileentzako sarbidea"
 ],
 "gl": [
  "Ata 5 produtos durante 12 meses. Sen renovación automática.",
  "Acceso para desenvolvedores"
 ],
 "km": [
  "រហូតដល់ ៥ ផលិតផលសម្រាប់ ១២ ខែ។ គ្មានការបន្តដោយស្វ័យប្រវត្តិ។",
  "សិទ្ធិអ្នកអភិវឌ្ឍន៍"
 ],
 "lo": [
  "ສູງສຸດ 5 ຜະລິດຕະພັນໃນ 12 ເດືອນ. ບໍ່ຕໍ່ອາຍຸອັດຕະໂນມັດ.",
  "ສິດນັກພັດທະນາ"
 ],
 "ne": [
  "१२ महिनाका लागि ५ वटासम्म उत्पादन। स्वतः नवीकरण हुँदैन।",
  "विकासकर्ता पहुँच"
 ],
 "si": [
  "මාස 12කට නිෂ්පාදන 5ක් දක්වා. ස්වයංක්‍රීයව අලුත් නොවේ.",
  "සංවර්ධක ප්‍රවේශය"
 ]
};
let russian;
el('pay').disabled=el('check').disabled=false;
const modal=el('purchase');
function render(){
 const lang=document.documentElement.lang;
 russian=lang==='ru';
 document.title='Mouse Store — Developer';
 for(const [id,value] of Object.entries(russian?ru:en)) if(id!=='lang')el(id).textContent=value;
 if(plans[lang]){
  el('terms').textContent=plans[lang][0];
  el('heading').textContent=plans[lang][1];
  el('cost').textContent=new Intl.NumberFormat(lang,{style:'currency',currency:'USD',currencyDisplay:'code',maximumFractionDigits:0}).format(300);
 }
 el('open-plan').textContent=el('heading').textContent;
 el('dismiss').ariaLabel=russian?'Закрыть':'Close';
 el('back').textContent=el('check').textContent;
 el('separate').textContent=russian?'Открыть Lava.top отдельно':'Open Lava.top separately';
 document.querySelector('.wordmark').href='/'+lang.toLowerCase()+'/';
 el('msg').textContent='';
}
document.addEventListener('DOMContentLoaded',()=>{
 render();
 new MutationObserver(render).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
});
function resetInvoice(){
 el('invoice').hidden=true;
 document.querySelector('iframe').removeAttribute('src');
 el('separate').removeAttribute('href');
 form.hidden=!available;
}
let available=false,busy=false;
el('open-plan').onclick=async()=>{
 modal.showModal();
 if(available)return;
 el('offline').textContent=russian?'Проверяем доступность оплаты…':'Checking availability…';
 try{
  const res=await fetch('/v1/accounts/developer/available',{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)});
  available=res.ok&&(await res.json()).enabled===true;
 }catch{}
 el('offline').hidden=available;
 el('offline').textContent=russian?ru.offline:en.offline;
 form.hidden=!available;
};
el('dismiss').onclick=()=>modal.close();
modal.onclose=()=>{form.reset();el('msg').textContent='';resetInvoice()};
el('back').onclick=()=>{resetInvoice();el('password').focus()};
const say=(a,b)=>{el('msg').textContent=russian?a:b};
form.onsubmit=async e=>{
 e.preventDefault();
 if(busy)return;busy=true;el('check').disabled=true;
 el('pay').disabled=true;
 const checkOnly=e.submitter===el('check');
 const body=JSON.stringify({checkOnly,accountId:Number(el('owner').value),password:el('password').value,email:el('email').value.trim()});
 el('password').value='';
 say('Проверяем доступ…','Checking access…');
 try{
  const res=await fetch('/v1/accounts/developer/web',{method:'POST',redirect:'error',credentials:'omit',headers:{'Content-Type':'application/json'},body,signal:AbortSignal.timeout(16000)});
  if(res.status===401)return say('Проверьте Mouse ID и пароль.','Check your Mouse ID and password.');
  if(res.status===429)return say('Слишком много попыток. Попробуйте позже.','Too many attempts. Try again later.');
  if(!res.ok)throw Error();
  const data=await res.json();
  if(data.expires>Date.now())return say('Доступ активен до '+new Date(data.expires).toLocaleDateString('ru'),'Access active until '+new Date(data.expires).toLocaleDateString('en'));
  if(checkOnly)return say('Доступ пока не активирован.','Access is not active yet.');
  const url=new URL(data.paymentUrl);
  if(url.protocol!=='https:'||url.username||url.password||url.port||!/(^|\.)lava\.top$/.test(url.hostname))throw Error();
  if(!modal.open)return;
  form.hidden=true;
  el('invoice').hidden=false;
  el('separate').href=url.href;
  document.querySelector('iframe').src=url.href;
 }catch{say('Не удалось проверить доступ. Если вы уже заплатили, не платите повторно.','Unable to verify access. If you already paid, do not pay again.')}
 finally{busy=false;el('check').disabled=false;el('pay').disabled=false}
};
