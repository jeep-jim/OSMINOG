'use strict';
// Real Chromium editing and shipped shell UI; no phone/native-Mac claim.
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,chromiumSandbox:true,...(process.env.PLAYWRIGHT_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE}:{})});
 try{
  const page=await browser.newPage();page.setDefaultTimeout(5000);await page.setContent('<!doctype html><meta charset="utf-8"><textarea id="draft"></textarea><button id="input-language-button">EN</button><button id="input-language-more">More</button>');
  await page.addScriptTag({path:path.resolve(__dirname,'../desktop/mouse/input-correction.js')});
  await page.addScriptTag({path:path.resolve(__dirname,'../desktop/mouse/input-language-ui.js')});
  await page.evaluate(()=>{
   window.offers=[];const original=MouseInputCorrection.listen;MouseInputCorrection.listen=options=>original({...options,onSuggestion:value=>{offers.push(value);options.onSuggestion(value);}});
   window.ui=createMouseInputLanguageUI({N:{inputLanguage:async()=>({available:false,currentId:'',layouts:[]})},model:{locale:'ru',privateMode:false},layout(){},status(){}});
  });
  await page.locator('#draft').focus();await page.keyboard.type('ghbdtn');await page.waitForFunction(()=>ui.suggestion?.replacement==='привет');console.log('sticky-step:first');
  const first=await page.evaluate(()=>ui.suggestion.token);await page.keyboard.type(' vbh',{delay:20});await page.waitForFunction(()=>ui.suggestion?.replacement==='привет мир');console.log('sticky-step:typing');
  assert.equal(await page.locator('#input-correction-bubble').isVisible(),true);assert.equal(await page.evaluate(()=>offers.some(value=>value===null)),false);
  assert.notEqual(await page.evaluate(()=>ui.suggestion.token),first);assert.equal(await page.locator('#draft').inputValue(),'ghbdtn vbh');
  await page.locator('[data-input-correction=accept]').click();console.log('sticky-step:accept');assert.equal(await page.locator('#draft').inputValue(),'привет мир');assert.equal(await page.locator('#input-correction-bubble').isVisible(),false);
  await page.locator('#draft').focus();await page.keyboard.press(process.platform==='darwin'?'Meta+z':'Control+z');console.log('sticky-step:undo');assert.equal(await page.locator('#draft').inputValue(),'ghbdtn vbh');
  await page.locator('#draft').fill('');await page.keyboard.type('ghbdtn');await page.waitForFunction(()=>ui.suggestion);await page.locator('[data-input-correction=reject]').click();
  await page.locator('#draft').focus();await page.keyboard.type(' vbh');assert.equal(await page.locator('#input-correction-bubble').isVisible(),false);
  await page.locator('#draft').fill('');await page.keyboard.type('ghbdtn');await page.waitForFunction(()=>ui.suggestion);
  assert.equal(await page.locator('#input-correction-bubble').isVisible(),true);await page.keyboard.press('Escape');assert.equal(await page.locator('#input-correction-bubble').isVisible(),false);
  console.log('MOUSE648_STICKY_INPUT_CHROMIUM_PASS '+JSON.stringify({trustedTyping:true,noIntermediateHide:true,explicitApply:true,nativeUndo:true,explicitClose:true,draftDismissal:true,newDraftOffers:true,escapeClose:true,physicalMacVerified:false}));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
