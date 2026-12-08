'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),vm=require('node:vm');
const {observeTypingVisibility,observeTypedCharacters,validateVisibility,validateCharacter,matchesTypedValue,mappedTypingReplacement}=require('./mouse-663-input-typing-smoke.cjs').fixtures;

// Execute the real portable native function body against a call ledger. This
// verifies guards/allocation/pairs; only the installed Mac gate proves input.
test('one lowercase native character posts exactly one guarded complete key pair', {skip:process.platform==='win32'},()=>{
 const source=fs.readFileSync(path.join(__dirname,'mouse-native-menu.mm'),'utf8');
 const guard=source.match(/static bool nativeTypingProbeAllowed\(\)\{[\s\S]*?\n\}/)?.[0];
 assert.ok(guard);for(const text of ['nativeInputProbeAllowed()','MOUSE_663_NATIVE_TYPING','std::strcmp(typing,"1")==0','--mouse-662-notebook-smoke','NSThread.isMainThread','mouseWindow.isKeyWindow','NSApp.keyWindow==mouseWindow'])assert.ok(guard.includes(text));
 assert.ok(!guard.includes('--mouse-662-notebook-read'));
 const body=source.match(/static napi_value testCharacter\(napi_env e,napi_callback_info info\)\{[\s\S]*?\n\}/)?.[0];assert.ok(body);
 const model=String.raw`
#include <cassert>
#include <cstring>
#include <string>
#include <stdexcept>
#include <vector>
#include <algorithm>
struct Value {std::string text;bool flag=false;};
using napi_env=void*;using napi_callback_info=void*;using napi_value=Value*;using CGKeyCode=unsigned short;using UniChar=unsigned short;
struct Event {CGKeyCode code;bool down;unsigned long long flags=~0ULL;UniChar character=0;};
using CGEventRef=Event*;constexpr int napi_ok=0,kCGHIDEventTap=0;
Value argument,answer;bool allowed=true,postAccess=true;size_t argc=1;int reads=0,creates=0,releases=0,failCreate=0;std::vector<Event> posts;
bool nativeTypingProbeAllowed(){return allowed;}
bool CGPreflightPostEventAccess(){return postAccess;}
void napi_throw_error(napi_env,void*,const char* message){throw std::runtime_error(message);}
void napi_get_cb_info(napi_env,napi_callback_info,size_t* n,napi_value* args,void*,void*){++reads;*n=argc;args[0]=&argument;}
int napi_get_value_string_utf8(napi_env,napi_value value,char* buffer,size_t maximum,size_t* size){*size=value->text.size();size_t n=std::min(*size,maximum-1);std::memcpy(buffer,value->text.data(),n);buffer[n]=0;return napi_ok;}
void napi_get_boolean(napi_env,bool value,napi_value* out){answer.flag=value;*out=&answer;}
CGEventRef CGEventCreateKeyboardEvent(void* source,CGKeyCode code,bool down){assert(!source);++creates;if(creates==failCreate)return nullptr;return new Event{code,down};}
void CGEventSetFlags(CGEventRef event,unsigned long long flags){event->flags=flags;}
void CGEventKeyboardSetUnicodeString(CGEventRef event,unsigned long length,const UniChar* text){assert(length==1);event->character=*text;}
void CGEventPost(int tap,CGEventRef event){assert(tap==kCGHIDEventTap&&creates==2);posts.push_back(*event);}
void CFRelease(CGEventRef event){++releases;delete event;}
`;
 const checks=String.raw`
void reset(const std::string& text){argument.text=text;allowed=postAccess=true;argc=1;reads=creates=releases=failCreate=0;posts.clear();}
void refuses(){bool failed=false;try{testCharacter(nullptr,nullptr);}catch(const std::runtime_error&){failed=true;}assert(failed&&posts.empty());}
int main(){
 const std::string alphabet="abcdefghijklmnopqrstuvwxyz ";const unsigned short codes[]={0,11,8,2,14,3,5,4,34,38,40,37,46,45,31,35,12,15,1,17,32,9,13,7,16,6,49};
 for(size_t i=0;i<alphabet.size();i++){reset(alphabet.substr(i,1));assert(testCharacter(nullptr,nullptr)->flag);assert(posts.size()==2&&releases==2);for(size_t j=0;j<2;j++){assert(posts[j].code==codes[i]&&posts[j].down==(j==0)&&posts[j].flags==0&&posts[j].character==alphabet[i]);}}
 for(const auto& text:std::vector<std::string>{"","ab","A","PASTE",";","\n","\t","ж",std::string(1,'\0')}){reset(text);refuses();assert(creates==0);}
 reset("g");allowed=false;refuses();assert(reads==0&&creates==0);
 reset("g");postAccess=false;refuses();assert(creates==0);
 reset("g");argc=0;refuses();assert(creates==0);
 for(int failed:{1,2}){reset("g");failCreate=failed;refuses();assert(creates==2&&releases==1);}
}
`;
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'mouse663-native-character-'));
 try{const file=path.join(directory,'test.cc'),binary=path.join(directory,'test');fs.writeFileSync(file,model+body+checks);cp.execFileSync('c++',['-std=c++17','-Wall','-Wextra','-Werror',file,'-o',binary],{stdio:'pipe',timeout:30000});cp.execFileSync(binary,[],{stdio:'pipe',timeout:5000});}finally{fs.rmSync(directory,{recursive:true,force:true});}
});

function visibility(){
 let at=1000,callback,frameId=0;const frames=new Map(),attributes=new Map();
 const bubble={isConnected:true,get hidden(){return attributes.has('hidden');},getAttribute:name=>attributes.get(name)??null,getBoundingClientRect:()=>({width:300,height:100})};
 const body={classList:{contains:()=>true},getAttribute:()=> 'quick-overlay-open'};
 const context={document:{querySelector:()=>bubble,body},getComputedStyle:()=>({display:'block',visibility:'visible',opacity:'1'}),
  MouseTest:{inputLanguageUI:{suggestion:{token:'token',original:'ghbdtn',replacement:'привет'}}},Date:{now:()=>at},
  MutationObserver:class{constructor(fn){callback=fn;}observe(){}takeRecords(){return [];}disconnect(){}},
  requestAnimationFrame:fn=>{frames.set(++frameId,fn);return frameId;},cancelAnimationFrame:id=>frames.delete(id)};
 vm.runInNewContext('('+observeTypingVisibility.toString()+')(1024)',context);
 const tick=time=>{at=time;const list=[...frames.values()];frames.clear();for(const fn of list)fn();};
 return{bubble,body,attributes,context,mutate:records=>callback(records),tick,stop:()=>{at=1400;return JSON.parse(JSON.stringify(context.__mouse663Visibility.stop()));}};
}

test('serialized visibility observer observes complete frames and intermediate hide/show within one microtask',()=>{
 const healthy=visibility();healthy.tick(1160);healthy.tick(1320);validateVisibility(healthy.stop());
 const flicker=visibility();flicker.tick(1160);flicker.mutate([{target:flicker.bubble,attributeName:'hidden',oldValue:null},{target:flicker.bubble,attributeName:'hidden',oldValue:''}]);flicker.tick(1320);
 const proof=flicker.stop();assert.equal(proof.samples.some(row=>row.hidden===true),true);assert.throws(()=>validateVisibility(proof),/flickered/);
});

test('visibility trace rejects transient native-overlay lowering and frame overflow',()=>{
 const lowering=visibility();lowering.tick(1160);lowering.mutate([{target:lowering.body,attributeName:'class',oldValue:'quick-overlay-open'},{target:lowering.body,attributeName:'class',oldValue:''}]);lowering.tick(1320);assert.throws(()=>validateVisibility(lowering.stop()),/flickered/);
 const overflow=visibility();for(let i=0;i<1030;i++)overflow.tick(1000+i);assert.throws(()=>validateVisibility(overflow.stop()));
});

test('guest typing observer serializes without lexical closures and validator rejects paste, duplicate or untrusted inputs',()=>{
 const listeners=new Map(),target={value:'',isContentEditable:false,contains:()=>false,addEventListener:(type,fn)=>listeners.set(type,fn),removeEventListener:type=>listeners.delete(type)},context={document:{querySelector:()=>target,activeElement:target},Date};
 vm.runInNewContext('('+observeTypedCharacters.toString()+')("#typing-control")',context);
 for(const type of ['keydown','beforeinput','input','keyup']){if(type==='input')target.value='g';listeners.get(type)({type,target,isTrusted:true,data:type.endsWith('input')?'g':null,key:type==='keydown'||type==='keyup'?'g':null,code:'KeyG',inputType:'insertText'});}
 const read=JSON.parse(JSON.stringify(context.__mouse663Typed.read())),step={index:0,posted:true,focused:true,character:'g',expected:'g',before:{value:'',focused:true},after:{value:'g',focused:true},events:read.events};validateCharacter(step);
 for(const change of [value=>{value.events[2].trusted=false;},value=>{value.events[2].inputType='insertFromPaste';},value=>{value.events.push({...value.events[3]});},value=>{value.events[0].key='h';}]){const copy=structuredClone(step);change(copy);assert.throws(()=>validateCharacter(copy));}
 context.__mouse663Typed.dispose();assert.equal(listeners.size,0);assert.equal(context.__mouse663Typed,undefined);
});

test('native editable evidence preserves one raw NBSP separator and its actual next-key rebalance, without normalizing textarea or other characters',()=>{
 const step=(index,before,after)=>{const character='ghbdtn vbh'[index];return{index,character,expected:'ghbdtn vbh'.slice(0,index+1),posted:true,focused:true,before:{value:before,focused:true},after:{value:after,focused:true},events:['keydown','beforeinput','input','keyup'].map((type,i)=>({type,trusted:true,matches:true,focused:true,isComposing:false,meta:false,control:false,alt:false,shift:false,key:i===0||i===3?character:null,code:character===' '?'Space':'Key'+character.toUpperCase(),data:i===1||i===2?character:null,inputType:'insertText',value:i<2?before:after}))};};
 const space=step(6,'ghbdtn','ghbdtn\u00a0'),next=step(7,'ghbdtn\u00a0','ghbdtn v');
 validateCharacter(space,'contenteditable','ghbdtn');validateCharacter(next,'contenteditable','ghbdtn\u00a0');
 assert.equal(space.events[2].data,' ');assert.equal(space.events[2].value,'ghbdtn\u00a0');
 assert.equal(mappedTypingReplacement('contenteditable',6,space.after.value),'привет\u00a0');
 assert.equal(mappedTypingReplacement('contenteditable',7,next.after.value),'привет м');
 assert.throws(()=>validateCharacter(space,'textarea','ghbdtn'));
 for(const raw of ['ghbdtn\t','ghbdtn\u202f','ghbdt\u00a0 ','ghbdtn  ','ghbdtn\n'])assert.equal(matchesTypedValue('contenteditable',6,raw),false);
 const reverse=step(7,'ghbdtn ','ghbdtn\u00a0v');assert.throws(()=>validateCharacter(reverse,'contenteditable','ghbdtn '));
 const fakeBefore=structuredClone(next);fakeBefore.events[1].value='ghbdtn ';assert.throws(()=>validateCharacter(fakeBefore,'contenteditable','ghbdtn\u00a0'));
});
