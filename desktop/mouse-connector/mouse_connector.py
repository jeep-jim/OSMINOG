"""Mouse Connector SDK for Python 3.8+ (including Blender's Python).
One explicit session, one operation at a time. No model API or HTTP.
Do not expose the local MCP subprocess to untrusted page scripts.
"""
import json
import os
import select
import subprocess
import threading
import time


class MouseConnector:
    def __init__(self, executable=None, timeout=40):
        executable = executable or os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mouse-connector')
        self._p = subprocess.Popen([executable, '--auto'], stdin=subprocess.PIPE,
                                   stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, bufsize=0)
        self._lock = threading.Lock()
        self._pending = bytearray()
        self._id = 0
        self._timeout = timeout
        try:
            result = self._request('initialize', {'protocolVersion': '2025-11-25', 'capabilities': {},
                                                  'clientInfo': {'name': 'Mouse Python SDK', 'version': '0.1.0'}})
            if result.get('protocolVersion') != '2025-11-25':
                raise RuntimeError('Unsupported Mouse Connector protocol')
            self._send({'jsonrpc': '2.0', 'method': 'notifications/initialized'})
        except BaseException:
            self.close()
            raise

    def _send(self, message):
        data = (json.dumps(message, ensure_ascii=False, allow_nan=False) + '\n').encode('utf-8')
        if len(data) > 96000:
            raise ValueError('Mouse request too large')
        while data:
            written = os.write(self._p.stdin.fileno(), data)
            if written <= 0:
                raise RuntimeError("Mouse Connector input closed")
            data = data[written:]

    def _receive(self):
        deadline = time.monotonic() + self._timeout
        while b'\n' not in self._pending:
            left = deadline - time.monotonic()
            if left <= 0 or not select.select([self._p.stdout], [], [], left)[0]:
                raise TimeoutError('Mouse response timed out; command was not retried')
            chunk = os.read(self._p.stdout.fileno(), 8192)
            if not chunk:
                raise RuntimeError('Mouse Connector closed')
            self._pending.extend(chunk)
            if len(self._pending) > 400000:
                raise RuntimeError('Mouse response exceeds limit')
        raw, _, tail = self._pending.partition(b'\n')
        self._pending = bytearray(tail)
        return json.loads(raw)

    def _request(self, method, params=None):
        with self._lock:
            self._id += 1
            try:
                self._send({'jsonrpc': '2.0', 'id': self._id, 'method': method, 'params': params or {}})
                reply = self._receive()
                if reply.get('jsonrpc') != '2.0' or reply.get('id') != self._id:
                    raise RuntimeError('Unexpected Mouse Connector response')
                if 'error' in reply:
                    raise RuntimeError('Mouse Connector rejected request')
                return reply['result']
            except BaseException:
                self.close()
                raise

    def tools(self):
        return self._request('tools/list')['tools']

    def call(self, name, **arguments):
        """Return the MCP result, including isError and content; never retry writes."""
        return self._request('tools/call', {'name': name, 'arguments': arguments})

    def close(self):
        if self._p.poll() is None:
            self._p.terminate()
            try:
                self._p.wait(timeout=2)
            except subprocess.TimeoutExpired:
                self._p.kill()
                self._p.wait()
        for stream in (self._p.stdin, self._p.stdout):
            stream.close()

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()
