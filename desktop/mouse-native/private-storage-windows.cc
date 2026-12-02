// Local encrypted files use real Windows ACLs, not POSIX mode bits. Checks and
// changes bind to the same ordinary, single-link object as the caller's fd.
// https://learn.microsoft.com/windows/win32/api/aclapi/nf-aclapi-getsecurityinfo
// https://learn.microsoft.com/windows/win32/api/aclapi/nf-aclapi-setsecurityinfo
#include <node_api.h>
#include <uv.h>
#include <windows.h>
#include <aclapi.h>
#include <vector>
#include <string>
#include <cstring>

namespace {
struct Handle { HANDLE value; explicit Handle(HANDLE v):value(v){} ~Handle(){if(value&&value!=INVALID_HANDLE_VALUE)CloseHandle(value);} };
struct Local { void* value=nullptr; ~Local(){if(value)LocalFree(value);} };
napi_value fail(napi_env env,const char* message,DWORD code=ERROR_ACCESS_DENIED){
 napi_value error,text,detail;napi_create_string_utf8(env,message,NAPI_AUTO_LENGTH,&text);napi_create_error(env,nullptr,text,&error);
 napi_create_uint32(env,code,&detail);napi_set_named_property(env,error,"win32Error",detail);
 napi_create_string_utf8(env,"MOUSE_WINDOWS_PRIVATE",NAPI_AUTO_LENGTH,&detail);napi_set_named_property(env,error,"code",detail);napi_throw(env,error);return nullptr;
}
bool text(napi_env env,napi_value value,std::wstring& out){
 napi_valuetype type;if(napi_typeof(env,value,&type)!=napi_ok||type!=napi_string)return false;
 size_t size=0;if(napi_get_value_string_utf16(env,value,nullptr,0,&size)!=napi_ok||size<3||size>8192)return false;
 std::vector<char16_t> data(size+1);if(napi_get_value_string_utf16(env,value,data.data(),data.size(),&size)!=napi_ok)return false;
 out.assign(reinterpret_cast<const wchar_t*>(data.data()),size);
 return out.find(L'\0')==std::wstring::npos&&((out.size()>2&&out[1]==L':'&&(out[2]==L'\\'||out[2]==L'/'))||out.rfind(L"\\\\",0)==0);
}
struct Stat { FILE_BASIC_INFO basic{};FILE_STANDARD_INFO standard{};FILE_ID_INFO id{}; };
bool stat(HANDLE handle,Stat& value,bool directory){
 return GetFileType(handle)==FILE_TYPE_DISK&&GetFileInformationByHandleEx(handle,FileBasicInfo,&value.basic,sizeof(value.basic))&&
  GetFileInformationByHandleEx(handle,FileStandardInfo,&value.standard,sizeof(value.standard))&&GetFileInformationByHandleEx(handle,FileIdInfo,&value.id,sizeof(value.id))&&
  !(value.basic.FileAttributes&FILE_ATTRIBUTE_REPARSE_POINT)&&!value.standard.DeletePending&&bool(value.standard.Directory)==directory&&(directory||value.standard.NumberOfLinks==1);
}
bool same(const Stat& a,const Stat& b){return a.id.VolumeSerialNumber==b.id.VolumeSerialNumber&&std::memcmp(a.id.FileId.Identifier,b.id.FileId.Identifier,sizeof(a.id.FileId.Identifier))==0;}
struct Principals {
 std::vector<unsigned char> user,system,admins;
 PSID owner()const{return reinterpret_cast<const TOKEN_USER*>(user.data())->User.Sid;}
 bool init(){
  HANDLE raw=nullptr;if(!OpenProcessToken(GetCurrentProcess(),TOKEN_QUERY,&raw))return false;Handle token(raw);DWORD size=0;
  GetTokenInformation(token.value,TokenUser,nullptr,0,&size);if(!size||size>65536)return false;user.resize(size);
  if(!GetTokenInformation(token.value,TokenUser,user.data(),size,&size)||!IsValidSid(owner()))return false;
  system.resize(SECURITY_MAX_SID_SIZE);admins.resize(SECURITY_MAX_SID_SIZE);DWORD systemSize=SECURITY_MAX_SID_SIZE,adminSize=SECURITY_MAX_SID_SIZE;
  return CreateWellKnownSid(WinLocalSystemSid,nullptr,system.data(),&systemSize)&&CreateWellKnownSid(WinBuiltinAdministratorsSid,nullptr,admins.data(),&adminSize);
 }
 bool trusted(PSID sid)const{return sid&&IsValidSid(sid)&&(EqualSid(sid,owner())||EqualSid(sid,const_cast<unsigned char*>(system.data()))||EqualSid(sid,const_cast<unsigned char*>(admins.data())));}
};
bool acl(HANDLE handle,const Principals& principals,bool& protectedAcl){
 PSID owner=nullptr;PACL dacl=nullptr;Local security;
 if(GetSecurityInfo(handle,SE_FILE_OBJECT,OWNER_SECURITY_INFORMATION|DACL_SECURITY_INFORMATION,&owner,nullptr,&dacl,nullptr,&security.value)!=ERROR_SUCCESS||!principals.trusted(owner)||!dacl||!IsValidAcl(dacl)||!dacl->AceCount)return false;
 SECURITY_DESCRIPTOR_CONTROL control=0;DWORD revision=0;if(!GetSecurityDescriptorControl(security.value,&control,&revision))return false;
 protectedAcl=(control&SE_DACL_PROTECTED)!=0;bool grants=false;
 for(DWORD i=0;i<dacl->AceCount;i++){
  void* raw=nullptr;if(!GetAce(dacl,i,&raw))return false;auto* header=static_cast<ACE_HEADER*>(raw);
  if(header->AceFlags&INHERIT_ONLY_ACE)continue;
  if(header->AceType==ACCESS_DENIED_ACE_TYPE)continue; // Denials cannot broaden access.
  if(header->AceType!=ACCESS_ALLOWED_ACE_TYPE||header->AceSize<sizeof(ACCESS_ALLOWED_ACE))return false;
  auto* allowed=static_cast<ACCESS_ALLOWED_ACE*>(raw);PSID sid=&allowed->SidStart;
  if(!IsValidSid(sid)||GetLengthSid(sid)>header->AceSize-FIELD_OFFSET(ACCESS_ALLOWED_ACE,SidStart)||!principals.trusted(sid))return false;
  grants=grants||allowed->Mask!=0;
 }
 return grants;
}
napi_value check(napi_env env,napi_callback_info info,bool directory){
 size_t count=3;napi_value args[3];napi_get_cb_info(env,info,&count,args,nullptr,nullptr);std::wstring name;bool protect=false;int32_t fd=-1;
 if(count!=(directory?2u:3u)||!text(env,args[directory?0:1],name)||napi_get_value_bool(env,args[directory?1:2],&protect)!=napi_ok||(!directory&&napi_get_value_int32(env,args[0],&fd)!=napi_ok))return fail(env,"Invalid private file arguments",ERROR_INVALID_PARAMETER);
 HANDLE original=INVALID_HANDLE_VALUE;Stat before{};
 if(!directory){uv_fs_t request{};if(fd<0||uv_fs_fstat(nullptr,&request,fd,nullptr)<0){uv_fs_req_cleanup(&request);return fail(env,"Invalid private file descriptor");}uv_fs_req_cleanup(&request);original=uv_get_osfhandle(fd);if(original==INVALID_HANDLE_VALUE||!stat(original,before,false))return fail(env,"Private file is not a single-link ordinary file");}
 // No delete sharing during the ACL operation: the opened name cannot be
 // exchanged after its file ID has been matched to the caller's descriptor.
 Handle handle(CreateFileW(name.c_str(),FILE_READ_ATTRIBUTES|READ_CONTROL|(protect?WRITE_DAC:0),FILE_SHARE_READ|FILE_SHARE_WRITE,nullptr,OPEN_EXISTING,FILE_FLAG_OPEN_REPARSE_POINT|(directory?FILE_FLAG_BACKUP_SEMANTICS:0),nullptr));
 if(handle.value==INVALID_HANDLE_VALUE)return fail(env,"Private file security is unavailable",GetLastError());Stat opened{};
 if(!stat(handle.value,opened,directory)||(!directory&&!same(before,opened)))return fail(env,"Private path changed or uses a reparse point");
 Principals principals;if(!principals.init())return fail(env,"Current Windows identity is unavailable",GetLastError());
 if(protect){
  PSID owner=nullptr;Local security;if(GetSecurityInfo(handle.value,SE_FILE_OBJECT,OWNER_SECURITY_INFORMATION,&owner,nullptr,nullptr,nullptr,&security.value)!=ERROR_SUCCESS||!principals.trusted(owner))return fail(env,"Private file has a different owner");
  EXPLICIT_ACCESSW entries[3]{};PSID ids[]={principals.owner(),principals.system.data(),principals.admins.data()};
  for(int i=0;i<3;i++){entries[i].grfAccessPermissions=FILE_ALL_ACCESS;entries[i].grfAccessMode=SET_ACCESS;entries[i].grfInheritance=directory?(SUB_CONTAINERS_AND_OBJECTS_INHERIT):NO_INHERITANCE;entries[i].Trustee.TrusteeForm=TRUSTEE_IS_SID;entries[i].Trustee.TrusteeType=TRUSTEE_IS_UNKNOWN;entries[i].Trustee.ptstrName=static_cast<LPWSTR>(ids[i]);}
  PACL fresh=nullptr;DWORD error=SetEntriesInAclW(3,entries,nullptr,&fresh);Local saved;saved.value=fresh;
  if(error!=ERROR_SUCCESS)return fail(env,"Private ACL could not be created",error);
  error=SetSecurityInfo(handle.value,SE_FILE_OBJECT,DACL_SECURITY_INFORMATION|PROTECTED_DACL_SECURITY_INFORMATION,nullptr,nullptr,fresh,nullptr);
  if(error!=ERROR_SUCCESS)return fail(env,"Private ACL could not be applied",error);
 }
 bool protectedAcl=false;if(!acl(handle.value,principals,protectedAcl))return fail(env,"Private ACL grants access outside the Windows account and OS administrators");
 Stat after{};if(!stat(handle.value,after,directory)||!same(opened,after))return fail(env,"Private file changed while checking security");
 napi_value result,value;napi_create_object(env,&result);napi_get_boolean(env,true,&value);napi_set_named_property(env,result,"private",value);napi_set_named_property(env,result,"ownerTrusted",value);
 napi_get_boolean(env,protectedAcl,&value);napi_set_named_property(env,result,"protected",value);napi_create_uint32(env,directory?0:after.standard.NumberOfLinks,&value);napi_set_named_property(env,result,"links",value);return result;
}
napi_value file(napi_env env,napi_callback_info info){return check(env,info,false);}
napi_value directory(napi_env env,napi_callback_info info){return check(env,info,true);}
}
void installMousePrivateStorage(napi_env env,napi_value exports){
 napi_property_descriptor properties[]={{"privateFile",nullptr,file,nullptr,nullptr,nullptr,napi_default,nullptr},{"privateDirectory",nullptr,directory,nullptr,nullptr,nullptr,napi_default,nullptr}};
 napi_define_properties(env,exports,sizeof(properties)/sizeof(properties[0]),properties);
}
