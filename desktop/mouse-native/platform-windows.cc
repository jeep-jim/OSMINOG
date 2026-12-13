// Browser native input, pane corners, updater and safe archive reads.
// Archive child names are opened relative to a held directory HANDLE.
// Reparse points (including junctions) and hardlinks remain denied.
#include <node_api.h>
#include <uv.h>
#include <windows.h>
#include <winternl.h>
#include <cstdint>
#include <cstring>
#include <cwchar>
#include <cwctype>
#include <string>
#include <vector>

napi_value mousePaneCorners(napi_env env,napi_callback_info info);
napi_value mousePaneCornersState(napi_env env,napi_callback_info info);
napi_value mouseLaunchUpdateHelper(napi_env env,napi_callback_info info);
napi_value mouseUpdateHelperStatus(napi_env env,napi_callback_info info);
napi_value mouseStopUpdateHelper(napi_env env,napi_callback_info info);
napi_value mouseReleaseUpdateHelper(napi_env env,napi_callback_info info);
napi_value mouseDecodeImage(napi_env env,napi_callback_info info);
napi_value mouseWindowMaterialState(napi_env env,napi_callback_info info);
void installMouseInputLanguage(napi_env env,napi_value exports);
void installMouseColorSampler(napi_env env,napi_value exports);

namespace {
constexpr ULONG kOpen=1,kCreate=2,kSynchronous=0x20,kNonDirectory=0x40,kDeleteOnClose=0x1000,kReparse=0x200000;
constexpr ULONG kCaseInsensitive=0x40,kDontReparse=0x1000;
constexpr DWORD kDirectoryShare=FILE_SHARE_READ|FILE_SHARE_WRITE|FILE_SHARE_DELETE;
constexpr ACCESS_MASK kDirectoryAccess=FILE_LIST_DIRECTORY|FILE_TRAVERSE|FILE_READ_ATTRIBUTES|SYNCHRONIZE;
using NtCreate=NTSTATUS(NTAPI*)(PHANDLE,ACCESS_MASK,POBJECT_ATTRIBUTES,PIO_STATUS_BLOCK,PLARGE_INTEGER,ULONG,ULONG,ULONG,ULONG,PVOID,ULONG);
using NtError=ULONG(NTAPI*)(NTSTATUS);
NtCreate ntCreate=nullptr;NtError ntError=nullptr;

struct Handle {
 HANDLE value=INVALID_HANDLE_VALUE;
 explicit Handle(HANDLE handle=INVALID_HANDLE_VALUE):value(handle){}
 ~Handle(){if(value!=INVALID_HANDLE_VALUE&&value!=nullptr)CloseHandle(value);}
 Handle(const Handle&)=delete;Handle& operator=(const Handle&)=delete;
 HANDLE release(){const HANDLE handle=value;value=INVALID_HANDLE_VALUE;return handle;}
};
napi_value fail(napi_env env,const char* message,DWORD code=0){
 const std::string detail=std::string(message)+(code?" (Windows error "+std::to_string(code)+")":"");
 napi_value msg,error;napi_create_string_utf8(env,detail.c_str(),detail.size(),&msg);napi_create_error(env,nullptr,msg,&error);
 if(code){napi_value value;napi_create_uint32(env,code,&value);napi_set_named_property(env,error,"win32Error",value);}
 napi_throw(env,error);return nullptr;
}
bool string(napi_env env,napi_value value,std::wstring& out){
 napi_valuetype type;if(napi_typeof(env,value,&type)!=napi_ok||type!=napi_string)return false;
 size_t length=0;if(napi_get_value_string_utf16(env,value,nullptr,0,&length)!=napi_ok||length>8192)return false;
 std::vector<char16_t> data(length+1);if(napi_get_value_string_utf16(env,value,data.data(),data.size(),&length)!=napi_ok)return false;
 out.assign(reinterpret_cast<const wchar_t*>(data.data()),length);return out.find(L'\0')==std::wstring::npos;
}
bool name(napi_env env,napi_value value,std::wstring& out){
 if(!string(env,value,out)||out.empty()||out.size()>255||out==L"."||out==L".."||out.back()==L'.'||out.back()==L' ')return false;
 for(wchar_t c:out)if(c<32||c==127||wcschr(L"<>:\"/\\|?*",c))return false;
 std::wstring stem=out.substr(0,out.find(L'.'));for(auto& c:stem)c=static_cast<wchar_t>(towupper(c));
 if(stem==L"CON"||stem==L"PRN"||stem==L"AUX"||stem==L"NUL"||stem==L"CLOCK$")return false;
 if(stem.size()==4&&(stem.compare(0,3,L"COM")==0||stem.compare(0,3,L"LPT")==0)&&((stem[3]>=L'1'&&stem[3]<=L'9')||stem[3]==L'\u00b9'||stem[3]==L'\u00b2'||stem[3]==L'\u00b3'))return false;
 return true;
}
bool descriptor(napi_env env,napi_value value,HANDLE& handle){
 int32_t fd=-1;if(napi_get_value_int32(env,value,&fd)!=napi_ok||fd<0)return false;
 uv_fs_t request{};const int result=uv_fs_fstat(nullptr,&request,fd,nullptr);uv_fs_req_cleanup(&request);if(result<0)return false;
 handle=uv_get_osfhandle(fd);return handle!=INVALID_HANDLE_VALUE&&handle!=nullptr;
}
napi_value number(napi_env env,int value){napi_value result;napi_create_int32(env,value,&result);return result;}
napi_value boolean(napi_env env,bool value){napi_value result;napi_get_boolean(env,value,&result);return result;}
napi_value fdValue(napi_env env,Handle& handle){
 // Use the host's CRT table through libuv. A separately linked addon's CRT
 // descriptors are not necessarily meaningful to Node fs or Electron.
 const int fd=uv_open_osfhandle(handle.value);
 if(fd<0)return fail(env,"Could not create a Node file descriptor",GetLastError());handle.release();return number(env,fd);
}
struct FileStat {FILE_BASIC_INFO basic{};FILE_STANDARD_INFO standard{};FILE_ID_INFO id{};DWORD kind=FILE_TYPE_UNKNOWN;};
bool statHandle(HANDLE handle,FileStat& stat){
 stat.kind=GetFileType(handle);if(stat.kind!=FILE_TYPE_DISK){SetLastError(ERROR_ACCESS_DENIED);return false;}
 return GetFileInformationByHandleEx(handle,FileBasicInfo,&stat.basic,sizeof(stat.basic))&&
  GetFileInformationByHandleEx(handle,FileStandardInfo,&stat.standard,sizeof(stat.standard))&&
  GetFileInformationByHandleEx(handle,FileIdInfo,&stat.id,sizeof(stat.id));
}
bool reparse(const FileStat& stat){return(stat.basic.FileAttributes&FILE_ATTRIBUTE_REPARSE_POINT)!=0;}
bool directory(const FileStat& stat){return stat.standard.Directory&&!reparse(stat);}
bool regular(const FileStat& stat){return!stat.standard.Directory&&!reparse(stat)&&stat.standard.NumberOfLinks==1&&!stat.standard.DeletePending;}
HANDLE openChild(HANDLE parent,const std::wstring& child,ACCESS_MASK access,ULONG disposition,ULONG options,DWORD share=FILE_SHARE_READ|FILE_SHARE_WRITE|FILE_SHARE_DELETE,ULONG attributesFlags=kCaseInsensitive){
 // By default other editors can still rename/create inside the directory.
 // Confinement comes from the held directory object and one-component relative
 // opens, not Windows sharing locks. Never reuse a mutated reparse capability.
 FileStat parentStat;if(!statHandle(parent,parentStat)||!directory(parentStat)){SetLastError(ERROR_ACCESS_DENIED);return INVALID_HANDLE_VALUE;}
 UNICODE_STRING string{};string.Buffer=const_cast<wchar_t*>(child.data());string.Length=static_cast<USHORT>(child.size()*sizeof(wchar_t));string.MaximumLength=string.Length;
 OBJECT_ATTRIBUTES attributes{};attributes.Length=sizeof(attributes);attributes.RootDirectory=parent;attributes.ObjectName=&string;attributes.Attributes=attributesFlags;
 IO_STATUS_BLOCK io{};HANDLE handle=INVALID_HANDLE_VALUE;
 const NTSTATUS status=ntCreate(&handle,access|SYNCHRONIZE,&attributes,&io,nullptr,FILE_ATTRIBUTE_NORMAL,share,disposition,options|kSynchronous,nullptr,0);
 if(status<0){SetLastError(ntError(status));return INVALID_HANDLE_VALUE;}return handle;
}
napi_value openRoot(napi_env env,napi_callback_info info){
 size_t count=3;napi_value args[3];napi_get_cb_info(env,info,&count,args,nullptr,nullptr);std::wstring root;bool lockMutations=false,localOnly=false;
 if(count<1||count>3||!string(env,args[0],root))return fail(env,"Absolute Windows project root required");
 if(count>=2&&napi_get_value_bool(env,args[1],&lockMutations)!=napi_ok)return fail(env,"Windows root mutation lock must be boolean");
 if(count==3){
  if(!lockMutations||napi_get_value_bool(env,args[2],&localOnly)!=napi_ok||!localOnly||
     root.size()<3||!iswalpha(root[0])||root[1]!=L':'||root[2]!=L'\\'||
     GetDriveTypeW(root.substr(0,3).c_str())!=DRIVE_FIXED)return fail(env,"Local application drive required");
 }
 if(root.rfind(L"\\\\?\\UNC\\",0)==0)root=L"\\\\"+root.substr(8);
 else if(root.rfind(L"\\\\?\\",0)==0)root=root.substr(4);
 const bool drive=root.size()>=3&&iswalpha(root[0])&&root[1]==L':'&&(root[2]==L'\\'||root[2]==L'/');
 const bool unc=root.size()>4&&root.rfind(L"\\\\",0)==0&&root[2]!=L'.'&&root[2]!=L'?';
 if(!drive&&!unc)return fail(env,"Absolute Windows project root required");
 if(drive)root=L"\\\\?\\"+root;else root=L"\\\\?\\UNC\\"+root.substr(2);
 // A short-lived profile publication lease prevents rename/delete of this
 // directory. holdDirectory also keeps it nonempty against attribute-only
 // reparse changes. Ordinary archive readers keep full sharing.
 Handle handle(CreateFileW(root.c_str(),kDirectoryAccess,lockMutations?(FILE_SHARE_READ|FILE_SHARE_WRITE):kDirectoryShare,nullptr,OPEN_EXISTING,FILE_FLAG_BACKUP_SEMANTICS|FILE_FLAG_OPEN_REPARSE_POINT,nullptr));
 if(handle.value==INVALID_HANDLE_VALUE)return fail(env,"Project root cannot be opened",GetLastError());
 FileStat stat;if(!statHandle(handle.value,stat)||!directory(stat))return fail(env,"Project root symlink or non-directory denied",GetLastError());
 return fdValue(env,handle);
}
napi_value holdDirectory(napi_env env,napi_callback_info info){
 size_t count=2;napi_value args[2];napi_get_cb_info(env,info,&count,args,nullptr,nullptr);HANDLE parent;std::wstring child;
 constexpr wchar_t prefix[]=L".mouse-key-guard-";constexpr size_t prefixLength=sizeof(prefix)/sizeof(wchar_t)-1;
 if(count!=2||!descriptor(env,args[0],parent)||!name(env,args[1],child)||child.size()!=prefixLength+32||child.compare(0,prefixLength,prefix)!=0)return fail(env,"Invalid Windows protection guard");
 for(size_t i=prefixLength;i<child.size();++i)if(!((child[i]>=L'0'&&child[i]<=L'9')||(child[i]>=L'a'&&child[i]<=L'f')))return fail(env,"Invalid Windows protection guard");
 // Create only relative to the held object, never through an absolute path.
 // The exclusive empty leaf cannot be renamed/deleted while held. Keeping a
 // directory nonempty also forbids FILE_WRITE_ATTRIBUTES reparse conversion.
 Handle guard(openChild(parent,child,FILE_READ_DATA|FILE_READ_ATTRIBUTES|DELETE,kCreate,kNonDirectory|kReparse|kDeleteOnClose,FILE_SHARE_READ|FILE_SHARE_WRITE,kCaseInsensitive|kDontReparse));
 if(guard.value==INVALID_HANDLE_VALUE)return fail(env,"Windows protection guard cannot be created",GetLastError());
 FileStat created,parentStat;
 if(!statHandle(guard.value,created)||created.standard.Directory||reparse(created)||created.standard.NumberOfLinks!=1||created.standard.EndOfFile.QuadPart!=0||!statHandle(parent,parentStat)||!directory(parentStat))return fail(env,"Windows protection guard changed");
 // Reopen the leaf through the same parent and bind its actual file ID. Full
 // sharing here is required because the original guard has DELETE access.
 Handle verified(openChild(parent,child,FILE_READ_ATTRIBUTES,kOpen,kNonDirectory|kReparse,kDirectoryShare,kCaseInsensitive|kDontReparse));
 FileStat current;
 if(verified.value==INVALID_HANDLE_VALUE||!statHandle(verified.value,current)||current.standard.Directory||reparse(current)||current.standard.NumberOfLinks!=1||current.standard.EndOfFile.QuadPart!=0||current.id.VolumeSerialNumber!=created.id.VolumeSerialNumber||std::memcmp(current.id.FileId.Identifier,created.id.FileId.Identifier,sizeof(created.id.FileId.Identifier))!=0||!statHandle(parent,parentStat)||!directory(parentStat))return fail(env,"Windows protection guard is not in its held directory");
 // Do not reject DeletePending: DELETE_ON_CLOSE is intentional. Both failure
 // cleanup and the returned Node fd remove only this created object on close.
 return fdValue(env,guard);
}
napi_value openRead(napi_env env,napi_callback_info info){
 size_t count=3;napi_value args[3];napi_get_cb_info(env,info,&count,args,nullptr,nullptr);HANDLE parent;std::wstring child;bool lockImage=false;
 if((count!=2&&count!=3)||!descriptor(env,args[0],parent)||!name(env,args[1],child))return fail(env,"Invalid project file component");
 if(count==3&&(napi_get_value_bool(env,args[2],&lockImage)!=napi_ok||!lockImage||child.size()<=4||
     _wcsicmp(child.c_str()+child.size()-4,L".exe")!=0))return fail(env,"Application image required");
 // Keep a selected image readable but deny writes, renames and deletes through
 // CreateProcess. Ordinary archive/profile readers keep their existing sharing.
 Handle handle(openChild(parent,child,FILE_READ_DATA|FILE_READ_ATTRIBUTES,kOpen,kReparse|kNonDirectory,
  lockImage?FILE_SHARE_READ:kDirectoryShare,lockImage?(kCaseInsensitive|kDontReparse):kCaseInsensitive));
 if(handle.value==INVALID_HANDLE_VALUE)return fail(env,"Project file cannot be read",GetLastError());
 FileStat stat;if(!statHandle(handle.value,stat)||!regular(stat))return fail(env,"Only ordinary files without symlinks or hardlinks can be read");
 return fdValue(env,handle);
}
napi_value primaryDown(napi_env env,napi_callback_info){return boolean(env,(GetAsyncKeyState(VK_LBUTTON)&0x8000)!=0);}
}

void installMousePrivateStorage(napi_env env,napi_value exports);
void installMouseCapturePriority(napi_env env,napi_value exports);

napi_value init(napi_env env,napi_value exports){
 HMODULE ntdll=GetModuleHandleW(L"ntdll.dll");ntCreate=reinterpret_cast<NtCreate>(GetProcAddress(ntdll,"NtCreateFile"));ntError=reinterpret_cast<NtError>(GetProcAddress(ntdll,"RtlNtStatusToDosError"));
 if(!ntCreate||!ntError)return fail(env,"Required Windows filesystem APIs unavailable");
 napi_property_descriptor properties[]={
  {"openRoot",nullptr,openRoot,nullptr,nullptr,nullptr,napi_default,nullptr},
  {"holdDirectory",nullptr,holdDirectory,nullptr,nullptr,nullptr,napi_default,nullptr},
  {"openRead",nullptr,openRead,nullptr,nullptr,nullptr,napi_default,nullptr},
  {"primaryDown",nullptr,primaryDown,nullptr,nullptr,nullptr,napi_default,nullptr},
  {"decodeImage",nullptr,mouseDecodeImage,nullptr,nullptr,nullptr,napi_default,nullptr},
  {"windowMaterialState",nullptr,mouseWindowMaterialState,nullptr,nullptr,nullptr,napi_default,nullptr},
  {"paneCorners",nullptr,mousePaneCorners,nullptr,nullptr,nullptr,napi_default,nullptr},
  {"paneCornersState",nullptr,mousePaneCornersState,nullptr,nullptr,nullptr,napi_default,nullptr},
  {"launchUpdateHelper",nullptr,mouseLaunchUpdateHelper,nullptr,nullptr,nullptr,napi_default,nullptr},
  {"updateHelperStatus",nullptr,mouseUpdateHelperStatus,nullptr,nullptr,nullptr,napi_default,nullptr},
  {"stopUpdateHelper",nullptr,mouseStopUpdateHelper,nullptr,nullptr,nullptr,napi_default,nullptr},
  {"releaseUpdateHelper",nullptr,mouseReleaseUpdateHelper,nullptr,nullptr,nullptr,napi_default,nullptr}
 };
 napi_define_properties(env,exports,sizeof(properties)/sizeof(properties[0]),properties);installMouseInputLanguage(env,exports);installMousePrivateStorage(env,exports);installMouseColorSampler(env,exports);installMouseCapturePriority(env,exports);return exports;
}
NAPI_MODULE(NODE_GYP_MODULE_NAME,init)
