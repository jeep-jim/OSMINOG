from pathlib import Path
import subprocess, sys, ctypes, time, runpy, json
from ctypes import wintypes as W
D=runpy.run_path('tools/mouse665-windows-retained.py')
u=D['user32']()
u.GetDlgCtrlID.argtypes=[W.HWND]
u.GetDlgCtrlID.restype=ctypes.c_int
u.SendMessageTimeoutW.argtypes=[W.HWND,W.UINT,W.WPARAM,W.LPARAM,W.UINT,W.UINT,ctypes.POINTER(ctypes.c_size_t)]
u.SendMessageTimeoutW.restype=ctypes.c_ssize_t
u.GetWindowLongW.argtypes=[W.HWND,ctypes.c_int]
u.GetWindowLongW.restype=ctypes.c_long
import os
root=Path(os.environ['RUNNER_TEMP'])
(root/'probe.cpp').write_text(r'''#define _WIN32_WINNT 0x0601
#include <windows.h>
#include <commctrl.h>
#include <cstdio>
int main() {
    ACTCTXW ac={}; ac.cbSize=sizeof(ac); ac.lpSource=L"probe.manifest";
    ULONG_PTR cookie=0;
    HANDLE h=CreateActCtxW(&ac);
    if (h==INVALID_HANDLE_VALUE || !ActivateActCtx(h,&cookie)) {printf("activation %lu",GetLastError());return 2;}
    auto controls=LoadLibraryW(L"comctl32.dll");
    auto show=(decltype(&TaskDialogIndirect))GetProcAddress(controls,"TaskDialogIndirect");
    if (!show) {printf("no api"); return 3;}
    HWND parent=CreateWindowExW(0,L"STATIC",L"Mouse Dialog Probe",WS_OVERLAPPEDWINDOW|WS_VISIBLE,60,50,900,610,NULL,NULL,GetModuleHandleW(NULL),NULL);
    TASKDIALOG_BUTTON buttons[]={{100,L"Отмена"},{101,L"Восстановить и перезапустить"}};
    TASKDIALOGCONFIG t={};
    t.cbSize=sizeof(t); t.hwndParent=parent; t.hInstance=GetModuleHandleW(NULL);
    t.dwFlags=TDF_SIZE_TO_CONTENT|TDF_ALLOW_DIALOG_CANCELLATION|TDF_POSITION_RELATIVE_TO_WINDOW;
    t.nDefaultButton=100; t.pszWindowTitle=L"Mouse"; t.pszMainIcon=TD_WARNING_ICON;
    t.pszMainInstruction=L"Открыть прежнюю рабочую область этого Mouse ID?";
    t.pszContent=L"Текущие окна закроются, и Mouse перезапустится. Сначала сохраните незавершённый ввод на сайтах: неотправленные черновики могут быть потеряны. Текущая и прежняя области, входы на сайты и файлы сохранённых паролей останутся в своих каталогах.";
    t.cButtons=2; t.pButtons=buttons;
    int button=-1; HRESULT status=show(&t,&button,nullptr,nullptr);
    printf("TaskDialog %ld %d",status,button);
}''',encoding='utf-8')
(root/'probe.manifest').write_text('''<?xml version="1.0" encoding="UTF-8" standalone="yes"?><assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0"><assemblyIdentity name="Mouse.ButtonDiagnostic" version="1.0.0.0" type="win32" processorArchitecture="*"/><dependency><dependentAssembly><assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0" processorArchitecture="*" publicKeyToken="6595b64144ccf1df" language="*"/></dependentAssembly></dependency></assembly>''',encoding='utf-8')
subprocess.run(['g++','-std=c++17','-static','-o','probe.exe','probe.cpp','-luser32'],cwd=root,check=True)
p=subprocess.Popen([str(root/'probe.exe')],cwd=root)
try:
    start=time.monotonic()
    count=0
    last=None
    while p.poll() is None and time.monotonic()<22:
        buttons=D['native_dialog_buttons'](u,p.pid)
        if buttons:
            fact=[]
            for b in buttons:
                r=ctypes.c_size_t()
                ok=u.SendMessageTimeoutW(b['window'],0x400,0,0,3,1000,ctypes.byref(r))
                h=b['handle']
                ctypes.set_last_error(0)
                i=u.GetDlgCtrlID(h)
                err=ctypes.get_last_error()
                fact.append(dict(title=b['title'],ctrl=i,error=err,gwlId=u.GetWindowLongW(h,-12),style=u.GetWindowLongW(h,-16)&0xffff,dm=hex(r.value),ok=ok,box=b['bounds']))
            if last!=fact:print("MOUSE_DIAGNOSTIC_BUTTONS",json.dumps(fact),flush=True)
            last=fact
            count+=1
            if count>=6:break
        time.sleep(.12)
    assert count==6
finally:
    if p.poll() is None:p.terminate()
    p.wait(timeout=8)
