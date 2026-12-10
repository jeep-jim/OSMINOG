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
trace=Path(os.environ["RUNNER_TEMP"])/"dialog-timeline.txt"
dist=Path('desktop/node_modules/electron/dist').resolve()
root=dist/'resources'/'app'
root.mkdir()
(root/'package.json').write_text(json.dumps(dict(name="dialog-diagnostic",main="main.cjs",version="1.0.0")))
(root/'main.cjs').write_bytes(Path('desktop/dialog-inspect.cjs').read_bytes())
p=subprocess.Popen([str(dist/'electron.exe'),'--enable-logging=stderr','--user-data-dir='+str(trace.parent/'ProbeData')],env={**os.environ,'TRACE_FILE':str(trace),'ELECTRON_ENABLE_LOGGING':'1'},stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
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
    data=p.communicate(timeout=8)[0]
    print('PROBE',p.returncode,trace.read_text() if trace.exists() else 'no trace',repr(data[-600:]))
