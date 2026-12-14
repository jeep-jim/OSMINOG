"""Exercise only a fresh guest in a temporary directory on hosted Windows."""
from pathlib import Path
import ctypes, json, os, subprocess, sys, tempfile

root = Path(__file__).resolve().parents[1]
exe = Path(sys.argv[1]).resolve()
if sys.platform != 'win32' or os.environ.get('GITHUB_ACTIONS') != 'true' or not exe.is_file():
    raise RuntimeError('Windows CI package required')
# Check the shipped vocabulary without opening a microphone. Vosk on Windows
# expects a narrow model path, so use the same relative location as Listen.cs.
runtime = exe.parent / 'resources/mouse-voice'
previous = Path.cwd()
try:
    os.chdir(runtime)
    with os.add_dll_directory(str(runtime)):
        vosk = ctypes.CDLL(str(runtime/'libvosk.dll'))
        vosk.vosk_model_new.argtypes = [ctypes.c_char_p]
        vosk.vosk_model_new.restype = ctypes.c_void_p
        vosk.vosk_model_find_word.argtypes = [ctypes.c_void_p, ctypes.c_char_p]
        vosk.vosk_model_find_word.restype = ctypes.c_int
        vosk.vosk_model_free.argtypes = [ctypes.c_void_p]
        vosk.vosk_model_free.restype = None
        model = vosk.vosk_model_new(b'model')
        if not model:
            raise RuntimeError('Could not load the packaged Russian voice model')
        try:
            for phrase in ('маус сверни это', 'маус в комнате четыре', 'маус в окне два'):
                missing = [w for w in phrase.split() if vosk.vosk_model_find_word(model, w.encode('utf-8')) < 0]
                if missing:
                    raise RuntimeError(f'Missing voice vocabulary: {missing}')
            print('MOUSE_690_WINDOWS_VOCABULARY_OK', flush=True)
        finally:
            vosk.vosk_model_free(model)
finally:
    os.chdir(previous)

with tempfile.TemporaryDirectory(dir=os.environ['RUNNER_TEMP'], ignore_cleanup_errors=True) as base:
    profile = Path(base).resolve()
    env = {k: v for k, v in os.environ.items() if not k.endswith(('_TOKEN','_PASSWORD','_SECRET'))}
    env.update(CI='true', MOUSE_TEST_PROFILE=str(profile),
               MOUSE_WINDOWS_TEST_PYTHON=str(Path(sys.executable).resolve()),
               MOUSE_WINDOWS_TEST_DRIVER=str(root/'tools/mouse665-windows-retained.py'))
    try:
        p = subprocess.Popen([exe, '--mouse-windows-smoke', '--mouse-690-parity-smoke'],env=env)
        if p.wait(timeout=160) != 0:
            raise RuntimeError('Fresh app exited with ' + str(p.returncode))
        report = json.loads((profile/'mouse-690-parity.json').read_bytes())
        if (report['pid'] != p.pid or report['version'] != '6.0.90' or report['activeGrants'] != 0
            or report['physicalMicrophoneVerified'] is not False
            or not all(report[k] is True for k in ('packaged','voiceOff','api','window13Only','window13Opened'))):
            raise RuntimeError('Unexpected app receipt')
        clicks = report.get('nativeInputs', [])
        if (len(clicks) != 1 or clicks[0].get('pid') != p.pid or clicks[0].get('source') != 'User32'
            or clicks[0].get('selector') != '#ai-toggle' or clicks[0].get('posted') is not True
            or not any(e.get('type') == 'click' and e.get('trusted') is True and e.get('matches') is True
                       and e.get('selector') == '#ai-toggle' for e in clicks[0].get('events', []))):
            raise RuntimeError('Opening window 13 needs the trusted native click receipt')
        print('MOUSE_690_WINDOWS_PARITY_OK', json.dumps(report), flush=True)
    except Exception:
        for f in profile.rglob('mouse-startup.log'):
            print(f.read_text(encoding='utf-8', errors='replace')[-4000:])
        raise
