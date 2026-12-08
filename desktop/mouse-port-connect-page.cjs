'use strict';

const COPY = {
  ru: {
    title: 'Mouse', tagline: 'Телефон в твоём пространстве Mouse.', network: 'Телефон и Mac должны быть в одной сети Wi-Fi.',
    install: 'Скачай «Mouse»', installText: 'Установи приложение на Android. Если оно уже есть, этот шаг можно пропустить.', download: 'Скачать для Android', downloadHint: 'APK · Android 8 и новее', back: 'После установки вернись на эту страницу.',
    installHelp: 'Android спрашивает разрешение на установку?', installHelpText: 'Разреши установку из этого источника для браузера, в котором открыта эта страница. После установки это разрешение можно выключить.',
    connect: 'Подключи телефон', connectText: 'Открой приложение и подтверди одинаковый код на телефоне и в Mouse.', open: 'Открыть Mouse', openHelp: 'Приложение не открылось?', openLink: 'Открыть системной ссылкой', openHelpText: 'Вернись в приложение «Mouse» и отсканируй QR в Mouse его сканером.',
    permissions: 'Разреши экран и управление', permissionsText: '«Mouse» покажет, как разрешить экран и включить управление в специальных возможностях Android.', permissionsNote: 'Кабель и режим разработчика не нужны. Все разрешения включаешь ты на телефоне.',
    screenNote: 'Во время работы экран телефона должен быть включён и разблокирован. После блокировки Android может попросить снова разрешить показ.',
  },
  en: {
    title: 'Mouse', tagline: 'Your phone in your Mouse workspace.', network: 'Keep your phone and Mac on the same Wi-Fi network.',
    install: 'Download Mouse', installText: 'Install the app on Android. If it is already installed, skip this step.', download: 'Download for Android', downloadHint: 'APK · Android 8 or later', back: 'Return to this page after installing.',
    installHelp: 'Android asks for installation permission?', installHelpText: 'Allow installation from this source for the browser showing this page. You can turn that permission off after installing.',
    connect: 'Connect your phone', connectText: 'Open the app and confirm the matching code on your phone and in Mouse.', open: 'Open Mouse', openHelp: 'The app did not open?', openLink: 'Open with a system link', openHelpText: 'Open Mouse and use its scanner to scan the QR in Mouse.',
    permissions: 'Allow screen and control', permissionsText: 'Mouse will guide you through screen sharing and enabling control in Android Accessibility settings.', permissionsNote: 'No cable or Developer options needed. You approve every permission on your phone.',
    screenNote: 'Keep the phone display on and unlocked while connected. After locking, Android may ask for screen sharing permission again.',
  },
};
const html = value => String(value || '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
function pageLanguage(value) {
  const languages = String(value || '').slice(0,512).split(',').map((entry,index) => {
    const [tag,...parameters] = entry.trim().toLowerCase().split(';');
    const quality = parameters.find(item=>item.trim().startsWith('q='));
    const weight = quality ? Number(quality.trim().slice(2)) : 1;
    return {tag,weight:Number.isFinite(weight)&&weight>=0&&weight<=1?weight:0,index};
  }).filter(item=>item.weight>0).sort((a,b)=>b.weight-a.weight||a.index-b.index);
  for (const {tag} of languages) { if (/^ru(?:-|$)/.test(tag)) return 'ru'; if (/^en(?:-|$)/.test(tag)) return 'en'; }
  return languages.length ? 'en' : 'ru';
}

function connectionPage({prefix,link,intent,homeApp = false,acceptLanguage}) {
  const language = pageLanguage(acceptLanguage), c = COPY[language];
  const download = homeApp ? `https://mouse.black/${language}/#downloads` : `${prefix}/Port.apk`;
  return `<!doctype html><html lang="${language}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${c.title} · Mouse</title>
<style>
:root{color-scheme:light dark;--bg:#121620;--card:#1c2331;--fg:#eff4ff;--muted:#b5c1d5;--line:#354158;--accent:#91dfbf;--ink:#102d22}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:17px/1.55 system-ui,-apple-system,sans-serif;padding:28px 20px 40px}main{max-width:480px;margin:auto}.brand{font-size:14px;letter-spacing:.1em;color:var(--muted)}.brand b{color:var(--accent);font-size:18px}.eyebrow{display:inline-block;padding:3px 8px;border:1px solid var(--line);border-radius:7px;margin-top:18px;color:var(--muted);font-size:12px}.button small{color:inherit;font-size:11px;font-weight:400;margin:3px 0 0}h1{font-size:34px;line-height:1.12;letter-spacing:-.035em;margin:24px 0 14px}p{color:var(--muted);margin:12px 0}.hero{display:flex;gap:22px;align-items:center}.phone{flex:0 0 82px;height:148px;border:3px solid var(--line);padding:8px;border-radius:19px;background:var(--card);box-shadow:0 12px 35px #0002}.screen{height:100%;border-radius:12px;background:linear-gradient(155deg,#a6dce1,#628e94 45%,#2c5a66);position:relative}.island{position:absolute;top:5px;left:18px;right:18px;height:6px;border-radius:8px;background:#193a43}.time{position:absolute;top:26px;inset-inline:0;text-align:center;font-size:21px;color:white}.apps{position:absolute;bottom:12px;left:7px;right:7px;display:flex;gap:4px}.apps i{width:13px;height:13px;border-radius:4px;background:#e3f6eea8}.steps{margin:28px 0 0;display:grid;gap:20px}.step{border:1px solid var(--line);border-radius:20px;padding:20px;background:var(--card)}h2{font-size:19px;margin:0 0 8px;font-weight:650}h2 span{display:inline-grid;place-items:center;width:25px;height:25px;border-radius:50%;background:var(--line);font-size:14px;margin-right:7px}.button{display:block;padding:15px 18px;text-align:center;border-radius:13px;text-decoration:none;font-weight:650;background:var(--accent);color:var(--ink);margin-top:16px}.secondary{background:transparent;border:1px solid var(--line);color:var(--fg)}a:focus-visible,summary:focus-visible{outline:3px solid var(--accent);outline-offset:4px}details{margin-top:14px;color:var(--muted);font-size:14px}details a{color:var(--accent);display:block;padding:12px 0}small{display:block;color:var(--muted);font-size:13px;line-height:1.5;margin-top:22px}.note{font-size:15px}
@media(prefers-color-scheme:light){:root{--bg:#f5f7fb;--card:#fff;--fg:#1b273a;--muted:#566379;--line:#dbe2ed;--accent:#28745b;--ink:#fff}}
</style>
<main><div class="brand"><b>Mouse</b> / PORT</div><span class="eyebrow">Android</span><div class="hero"><div><h1>${c.title}</h1><p>${c.tagline}</p></div><div class="phone" aria-hidden="true"><div class="screen"><i class="island"></i><span class="time">9:41</span><div class="apps"><i></i><i></i><i></i></div></div></div></div><p class="note">${c.network}</p>
<div class="steps"><section class="step"><h2><span>1</span> ${c.install}</h2><p>${c.installText}</p><a class="button secondary" href="${html(download)}" ${homeApp ? 'target="_blank" rel="noopener noreferrer"' : ''}>${c.download}<small>${c.downloadHint}</small></a><p class="note">${c.back}</p><details><summary>${c.installHelp}</summary><p>${c.installHelpText}</p></details></section>
<section class="step"><h2><span>2</span> ${c.connect}</h2><p>${c.connectText}</p><a class="button" href="${html(intent)}">${c.open}</a><details><summary>${c.openHelp}</summary><a href="${html(link)}">${c.openLink}</a><p>${c.openHelpText}</p></details></section>
<section class="step"><h2><span>3</span> ${c.permissions}</h2><p>${c.permissionsText}</p><p class="note">${c.permissionsNote}</p></section></div>
<small>${c.screenNote}</small></main></html>`;
}
module.exports = {connectionPage};
