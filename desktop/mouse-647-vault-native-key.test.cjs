'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');

// Run the actual portable testKey body against an event-call ledger. This
// checks native allocation/post/release behavior, not actual AppKit delivery.
test('Mac fixture command keys post one guarded pair and release flags, without altering legacy keys',
  {skip: process.platform === 'win32'}, () => {
  const source = fs.readFileSync(path.join(__dirname, 'mouse-native-menu.mm'), 'utf8');
  const body = source.match(/static napi_value testKey\(napi_env e,napi_callback_info info\)\{[\s\S]*?\n\}/)?.[0];
  assert.ok(body);assert.match(body, /^static[^\n]+\n if\(!nativeInputProbeAllowed\(\)\)/);
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mouse647-native-key-'));
  const file = path.join(directory, 'test.cc'), binary = path.join(directory, 'test');
  const model = String.raw`
#include <cassert>
#include <cstring>
#include <string>
#include <stdexcept>
#include <vector>
#include <utility>
#include <algorithm>
struct Value {std::string text; bool flag=false;};
using napi_env=void*;using napi_callback_info=void*;using napi_value=Value*;
using CGKeyCode=unsigned short;using CGEventFlags=unsigned long long;
struct Event {CGKeyCode code;bool down;CGEventFlags flags=~0ULL;};
using CGEventRef=Event*;constexpr int napi_ok=0,kCGHIDEventTap=0;
constexpr CGEventFlags kCGEventFlagMaskCommand=1ULL<<20,kCGEventFlagMaskControl=1ULL<<18;
Value argument,answer;bool allowed=true,postAccess=true;size_t argc=1;
int argumentReads=0,creates=0,releases=0,failCreate=0,observations=0;std::vector<Event> posts;
bool nativeInputProbeAllowed(){return allowed;}
void napi_throw_error(napi_env,void*,const char* message){throw std::runtime_error(message);}
void napi_get_cb_info(napi_env,napi_callback_info,size_t* n,napi_value* args,void*,void*){++argumentReads;*n=argc;args[0]=&argument;}
int napi_get_value_string_utf8(napi_env,napi_value value,char* buffer,size_t maximum,size_t* size){*size=value->text.size();size_t copy=std::min(*size,maximum-1);std::memcpy(buffer,value->text.data(),copy);buffer[copy]=0;return napi_ok;}
void napi_get_boolean(napi_env,bool value,napi_value* out){answer.flag=value;*out=&answer;}
CGEventRef CGEventCreateKeyboardEvent(void* source,CGKeyCode code,bool down){assert(!source);++creates;if(creates==failCreate)return nullptr;return new Event{code,down};}
void CGEventSetFlags(CGEventRef event,CGEventFlags flags){event->flags=flags;}
void markMouseEscapePost(CGEventRef event){assert(event);++observations;}
void CGEventPost(int tap,CGEventRef event){assert(tap==kCGHIDEventTap&&creates==2);posts.push_back(*event);}
void CFRelease(CGEventRef event){assert(event);++releases;delete event;}
bool CGPreflightPostEventAccess(){return postAccess;}
`;
  const checks = String.raw`
void reset(const std::string& key){argument.text=key;allowed=postAccess=true;argc=1;argumentReads=creates=releases=failCreate=observations=0;posts.clear();}
void rejects(const char* expected){bool failed=false;try{testKey(nullptr,nullptr);}catch(const std::runtime_error& error){failed=std::string(error.what()).find(expected)!=std::string::npos;}assert(failed);}
int main(){
 reset("CAPTURE");assert(testKey(nullptr,nullptr)->flag);assert(posts.size()==2&&releases==2&&posts[0].code==0&&posts[0].down&&posts[0].flags==kCGEventFlagMaskControl&&!posts[1].down&&posts[1].flags==0);
 for(const auto& entry:std::vector<std::pair<std::string,CGKeyCode>>{{"SELECT_ALL",0},{"PASTE",9},{"SAVE",1},{"FIND",3},{"NEW_TAB",17}}){
  reset(entry.first);assert(testKey(nullptr,nullptr)->flag);assert(posts.size()==2&&releases==2&&observations==2);
  assert(posts[0].code==entry.second&&posts[0].down&&posts[0].flags==kCGEventFlagMaskCommand);
  assert(posts[1].code==entry.second&&!posts[1].down&&posts[1].flags==0);
 }
 for(const auto& entry:std::vector<std::pair<std::string,CGKeyCode>>{{"HOME",115},{"END",119},{"LEFT",123},{"RIGHT",124},{"DOWN",125},{"UP",126},{"ENTER",36},{"ESC",53}}){
  reset(entry.first);assert(testKey(nullptr,nullptr)->flag);assert(posts.size()==2&&releases==2);
  assert(posts[0].code==entry.second&&posts[0].down&&posts[0].flags==0);
  assert(posts[1].code==entry.second&&!posts[1].down&&posts[1].flags==0);
 }
 for(const auto& key:std::vector<std::string>{"BACKSPACE","A","CTRL+A","SELECT_ALL;","select_all","PASTE;","paste","SAVE=1","find"}){reset(key);rejects("Unsupported native menu key");assert(creates==0&&posts.empty());}
 for(const auto& key:std::vector<std::string>{"",std::string(40,'A')}){reset(key);rejects("Invalid native menu key");assert(creates==0&&posts.empty());}
 reset("SELECT_ALL");argc=0;rejects("Invalid native menu key");assert(creates==0&&posts.empty());
 reset("SELECT_ALL");allowed=false;rejects("CI smoke-only");assert(argumentReads==0&&creates==0&&posts.empty());
 for(int failed: {1,2}){reset("SELECT_ALL");failCreate=failed;rejects("Native key event unavailable");assert(creates==2&&releases==1&&posts.empty());}
 reset("SELECT_ALL");postAccess=false;assert(!testKey(nullptr,nullptr)->flag);assert(posts.size()==2&&releases==2&&posts.back().flags==0);
}
`;
  try {
    fs.writeFileSync(file, model + body + checks);
    cp.execFileSync('c++', ['-std=c++17', '-Wall', '-Wextra', '-Werror', file, '-o', binary], {stdio: 'pipe', timeout: 30000});
    cp.execFileSync(binary, [], {stdio: 'pipe', timeout: 5000});
  } finally {fs.rmSync(directory, {recursive: true, force: true});}
});
