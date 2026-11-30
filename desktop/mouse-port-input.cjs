'use strict';

// The phone remains the input authority. These validators bound the desktop
// request before the encrypted channel and bind gestures to the drawn frame.
const INPUT_KEYS = Object.freeze(['back','home','recents','enter','backspace','delete','left','right','up','down','select-all']);
const INPUT_REASONS = Object.freeze(['ok','invalid-input','not-ready','consent-required','accessibility-unavailable','locked','secure-field','unsupported','screen-changed','busy','cancelled','stale-session']);
const SCREEN_STATES = Object.freeze(['streaming','locked','paused','permission-required','stopped']);
const DISPLAY_STATES = Object.freeze(['unknown','off','on','doze','doze-suspend','vr','on-suspend']);
const CONTROL_FIELDS = Object.freeze(['available','consent','enabled','locked','screenReady','needsScreenPermission','keepAwake']);
const need = (v, message = 'Недопустимая команда управления телефоном.') => { if (!v) throw Error(message); };
const shape = (v, keys) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v,k));
const size = v => Number.isInteger(v) && v > 0 && v <= 4096;

function controlState(value) {
  need(shape(value, ['type',...CONTROL_FIELDS]) && value.type === 'control-state' && CONTROL_FIELDS.every(k => typeof value[k] === 'boolean'));
  need(!value.enabled || value.available && value.consent && !value.locked && value.screenReady && !value.needsScreenPermission);
  return {...value};
}
function screenState(value) {
  need(shape(value,['type','state','needsPermission']) && value.type === 'screen-state' && SCREEN_STATES.includes(value.state) && typeof value.needsPermission === 'boolean');
  need(value.state !== 'streaming' || !value.needsPermission);
  return {...value};
}
function displayState(value) {
  const flags = ['supported','requested','active','interactive','keyguardLocked'];
  need(shape(value,['type','state',...flags]) && value.type === 'display-state' && DISPLAY_STATES.includes(value.state) && flags.every(k => typeof value[k] === 'boolean'));
  // A held proximity wake lock is not evidence that the physical panel is off.
  // Preserve the actual Display state separately; no display report grants input.
  need(!value.active || value.supported && value.requested);
  return {...value};
}
function inputResult(value) {
  need(shape(value,['type','id','ok','reason']) && value.type === 'input-result' && /^[a-f0-9]{32}$/.test(value.id) && typeof value.ok === 'boolean' && INPUT_REASONS.includes(value.reason));
  need(value.ok === (value.reason === 'ok'));
  return {...value};
}
function inputCommand(value, {normalized = false} = {}) {
  need(value && typeof value === 'object' && !Array.isArray(value));
  if (value.kind === 'touch') {
    need(shape(value,['kind','action','x','y','width','height']) && ['down','move','up','cancel'].includes(value.action) && size(value.width) && size(value.height));
    for (const c of [value.x,value.y]) need(normalized ? Number.isFinite(c) && c >= 0 && c <= 1 : Number.isInteger(c) && c >= 0 && c <= 10000);
    return {kind:'touch',action:value.action,x:normalized ? Math.round(value.x*10000) : value.x,y:normalized ? Math.round(value.y*10000) : value.y,width:value.width,height:value.height};
  }
  if (value.kind === 'gesture') {
    need(shape(value,['kind','points','durationMs','width','height']) && size(value.width) && size(value.height));
    need(Number.isInteger(value.durationMs) && value.durationMs >= 40 && value.durationMs <= 3000);
    need(Array.isArray(value.points) && value.points.length >= 1 && value.points.length <= 64);
    const points = value.points.map(p => {
      need(shape(p,['x','y']));
      for (const c of [p.x,p.y]) need(normalized ? Number.isFinite(c) && c >= 0 && c <= 1 : Number.isInteger(c) && c >= 0 && c <= 10000);
      return {x:normalized ? Math.round(p.x*10000) : p.x,y:normalized ? Math.round(p.y*10000) : p.y};
    });
    return {kind:'gesture',points,durationMs:value.durationMs,width:value.width,height:value.height};
  }
  if (value.kind === 'text') {
    need(shape(value,['kind','text']) && typeof value.text === 'string' && value.text.length > 0 && Buffer.byteLength(value.text,'utf8') <= 4096);
    need(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value.text) && !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(value.text));
    return {kind:'text',text:value.text};
  }
  need(value.kind === 'key' && shape(value,['kind','key']) && INPUT_KEYS.includes(value.key));
  return {kind:'key',key:value.key};
}
function inputError(reason) {
  const copy = {
    'invalid-input':'Телефон отклонил команду ввода.', 'not-ready':'Дождитесь изображения телефона.',
    'consent-required':'Включите управление в Port на телефоне.', 'accessibility-unavailable':'Разрешите управление Port в специальных возможностях Android.',
    locked:'Разблокируйте телефон, чтобы продолжить управление.', 'secure-field':'Это защищённое поле. Введите данные на телефоне.',
    unsupported:'Это действие недоступно в текущем приложении телефона.', 'screen-changed':'Экран телефона изменился. Повторите действие.',
    busy:'Телефон завершает предыдущее действие. Повторите через секунду.', cancelled:'Действие на телефоне отменено.',
    'stale-session':'Подключение телефона уже изменилось.'
  };
  return copy[reason] || 'Телефон не подтвердил выполнение действия.';
}
module.exports = {INPUT_KEYS,INPUT_REASONS,SCREEN_STATES,DISPLAY_STATES,CONTROL_FIELDS,controlState,screenState,displayState,inputResult,inputCommand,inputError};
