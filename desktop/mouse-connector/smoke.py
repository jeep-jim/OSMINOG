"""Run the exact packaged executable with no authorized connection; no page data."""
import os
import pathlib
import subprocess
import sys
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from mouse_connector import MouseConnector

exe = os.path.abspath(sys.argv[1])
version = subprocess.check_output([exe, '--version'], text=True, timeout=15)
assert version.strip() == 'Mouse Connector 0.1.0', version
with MouseConnector(exe, timeout=15) as client:
    assert [tool['name'] for tool in client.tools()] == ['connect_mouse', 'visual_context', 'list_windows', 'read_window', 'search_windows', 'window_controls', 'act_on_window']
    assert client.call('visual_context')['isError'] is True
    assert client.call('list_windows')['isError'] is True
print('MOUSE_CONNECTOR_PACKAGED_STDIO_PYTHON_OK')
