import os,subprocess,sys,tempfile,time
from pathlib import Path
with tempfile.TemporaryDirectory() as root:
    profile=Path(root)/'profile'
    profile.mkdir()
    for attempt in range(2):
        log=profile/'mouse-startup.log'
        if log.exists(): log.unlink()
        p=subprocess.Popen([sys.argv[1]],env=dict(os.environ,MOUSE_TEST_PROFILE=str(profile),CI='true'))
        try:
            for _ in range(120):
                if p.poll()!=None: raise RuntimeError('Mouse exited before readiness')
                data=log.read_text(errors='replace') if log.exists() else ''
                if any(x in data for x in ('STARTUP_FAILED','PRELOAD_ERROR','Uncaught Exception')):
                    raise RuntimeError('Startup error: '+data[-1600:])
                if 'MOUSE_READY 6.0.95' in data:
                    time.sleep(4)
                    if p.poll()!=None: raise RuntimeError('Mouse exited')
                    print('startup pass',attempt)
                    break
                time.sleep(1)
            else: raise RuntimeError('No Mouse readiness: '+data[-1300:])
        finally:
            if p.poll()==None:
                p.terminate()
                try: p.wait(timeout=10)
                except subprocess.TimeoutExpired: p.kill();p.wait()
