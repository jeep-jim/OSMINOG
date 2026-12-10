"""Exercise the real local identity fixture transport; no public account is used."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time
import unittest
import urllib.error
import urllib.request


class OwnerFixtureTransport(unittest.TestCase):
    def test_actual_fixture_header_time_precedes_delayed_finish_bookkeeping(self):
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary); root = base / 'private'; output = base / 'proof'; root.mkdir(mode=0o700); output.mkdir(mode=0o700)
            descriptor = root / 'private.json'; log = output / 'fixture.log'; release = root / 'release-finish'
            preload = root / 'delay-finish.cjs'
            preload.write_text(r'''
const fs=require('node:fs'),http=require('node:http'),once=http.ServerResponse.prototype.once;
http.ServerResponse.prototype.once=function(event,listener){
 if(event!=='finish'||this.req?.headers['x-mouse-fixture-delayed-finish']!=='yes')return Reflect.apply(once,this,[event,listener]);
 return Reflect.apply(once,this,[event,function(...args){
  const response=this,deadline=Date.now()+5000;
  const deliver=()=>{if(fs.existsSync(process.env.MOUSE_FIXTURE_TEST_FINISH_RELEASE))return Reflect.apply(listener,response,args);if(Date.now()>deadline)throw Error('controlled finish release missing');setTimeout(deliver,5);};
  setTimeout(deliver,5);
 }]);
};
''')
            env = {**os.environ, 'CI': 'true', 'RUNNER_TEMP': str(base), 'NODE_OPTIONS': '--require=' + str(preload),
                   'MOUSE_FIXTURE_TEST_FINISH_RELEASE': str(release)}
            with log.open('wb') as stream:
                child = subprocess.Popen(['node', str(Path(__file__).with_name('mouse665-owner-fixture.cjs')), str(root), str(descriptor), str(output)], env=env, stdout=stream, stderr=subprocess.STDOUT)
            try:
                deadline = time.monotonic() + 10
                while not descriptor.exists() and child.poll() is None and time.monotonic() < deadline: time.sleep(.02)
                self.assertTrue(descriptor.is_file(), log.read_text())
                private = json.loads(descriptor.read_text())
                def request(route, delayed=False):
                    started = time.time_ns() // 1000000
                    req = urllib.request.Request(private['origin'] + route, headers={'X-Mouse-Fixture-Delayed-Finish': 'yes'} if delayed else {})
                    try:
                        with urllib.request.urlopen(req, timeout=3) as response: status = response.status; response.read()
                    except urllib.error.HTTPError as error: status = error.code; error.read()
                    return {'route': route, 'status': status, 'startedAt': started, 'completedAt': time.time_ns() // 1000000}
                first = request('/v1/accounts/info', True); second = request('/v1/accounts/me')
                self.assertEqual(first['status'], 200); self.assertEqual(second['status'], 401)
                # The real client has consumed both responses while the first
                # fixture finish listener is held by this test-only adapter.
                time.sleep(.025); release.write_text('release')
                deadline = time.monotonic() + 5; proof = None
                while time.monotonic() < deadline:
                    try: proof = json.loads((output / 'owner-fixture.json').read_text())
                    except json.JSONDecodeError: time.sleep(.01); continue
                    if len(proof['requests']) == 2: break
                    time.sleep(.01)
                self.assertIsNotNone(proof); self.assertEqual(len(proof['requests']), 2)
                for observed in (first, second):
                    row = next(item for item in proof['requests'] if item['pathname'] == observed['route'])
                    self.assertEqual(row['status'], observed['status']); self.assertFalse(row['denied'])
                    self.assertGreaterEqual(row['at'], observed['startedAt'])
                    self.assertLessEqual(row['at'], observed['completedAt'], 'Header timestamp must remain within the actual client request interval despite delayed finish bookkeeping')
                    self.assertEqual(set(row), {'method', 'pathname', 'status', 'at', 'denied'})
                self.assertEqual([row['pathname'] for row in proof['requests']], [first['route'], second['route']], 'Concurrent finish bookkeeping must preserve actual header order')
                self.assertNotIn('x-mouse-fixture-delayed-finish', json.dumps(proof).lower())
            finally:
                release.touch(exist_ok=True)
                if child.poll() is None: child.terminate()
                try: child.wait(timeout=5)
                except subprocess.TimeoutExpired: child.kill(); child.wait(timeout=3)
            self.assertEqual(child.returncode, 0, log.read_text())

    def test_actual_recorder_implicit_headers_abort_throw_and_clock_order(self):
        script = r'''
const assert=require('node:assert/strict'),http=require('node:http');
const {createResponseRecorder}=require(process.argv[1]);
const rows=[],snapshots=[],record=createResponseRecorder(rows,()=>snapshots.push(structuredClone(rows)));
let releaseFirst;
const server=http.createServer((req,res)=>{
 if(req.url==='/first'){
  const once=res.once;res.once=function(event,listener){if(event!=='finish')return Reflect.apply(once,this,[event,listener]);return Reflect.apply(once,this,[event,function(...args){releaseFirst=()=>Reflect.apply(listener,this,args);}]);};
 }
 record(req,res,req.url,false);
 if(req.url==='/aborted'){res.writeHead(200);res.flushHeaders();res.destroy();return;}
 if(req.url==='/throw'){assert.throws(()=>res.writeHead(99));res.destroy();return;}
 if(req.url==='/implicit'){res.statusCode=202;res.end('implicit');res.statusCode=599;return;}
 if(req.url==='/rollback-a'||req.url==='/rollback-b'){
  const now=Date.now;Date.now=()=>req.url==='/rollback-a'?2000:1000;
  try{res.writeHead(203);}finally{Date.now=now;}
  res.end('clock');return;
 }
 res.writeHead(201);res.end('explicit');
});
const request=route=>new Promise((resolve,reject)=>{
 const req=http.get({hostname:'127.0.0.1',port:server.address().port,path:route},res=>{
  res.resume();res.once('end',()=>resolve(res.statusCode));res.once('aborted',()=>resolve('aborted'));res.once('error',reject);
 });req.once('error',error=>{if(['/aborted','/throw'].includes(route)&&error.code==='ECONNRESET')resolve('aborted');else reject(error);});
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  assert.equal(await request('/first'),201);assert.equal(typeof releaseFirst,'function');assert.deepEqual(rows,[],'A held finish callback does not manufacture a completed row');
  assert.equal(await request('/implicit'),202);assert.deepEqual(rows.map(r=>[r.pathname,r.status]),[['/implicit',202]],'Observe committed status, not a later property mutation');
  releaseFirst();assert.deepEqual(rows.map(r=>r.pathname),['/first','/implicit']);
  assert.equal(await request('/aborted'),'aborted');assert.equal(await request('/throw'),'aborted');assert.equal(rows.length,2,'No accepted row for abort or failed writeHead');
  await request('/rollback-a');await request('/rollback-b');assert.deepEqual(rows.slice(-2).map(r=>[r.pathname,r.at]),[['/rollback-a',2000],['/rollback-b',1000]],'Preserve observed header order; a backwards clock stays visible to the unchanged reader');
  for(const row of rows)assert.deepEqual(Object.keys(row).sort(),['at','denied','method','pathname','status']);
  assert.equal(snapshots.length,4);console.log('actual response recorder boundaries PASS');
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
'''
        result = subprocess.run(['node', '-e', script, str(Path(__file__).with_name('mouse665-owner-fixture.cjs'))], capture_output=True, text=True, timeout=10)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('actual response recorder boundaries PASS', result.stdout)

    def test_real_service_denial_restore_pages_and_private_secret_boundary(self):
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary); root = base / 'private'; output = base / 'proof'; root.mkdir(mode=0o700); output.mkdir(mode=0o700)
            descriptor = root / 'private.json'; log = output / 'fixture.log'
            env = {**os.environ, 'CI': 'true', 'RUNNER_TEMP': str(base)}
            with log.open('wb') as stream:
                child = subprocess.Popen(['node', str(Path(__file__).with_name('mouse665-owner-fixture.cjs')), str(root), str(descriptor), str(output)], env=env, stdout=stream, stderr=subprocess.STDOUT)
            try:
                deadline = time.monotonic() + 10
                while not descriptor.exists() and child.poll() is None and time.monotonic() < deadline: time.sleep(.02)
                self.assertTrue(descriptor.is_file(), 'Actual local fixture did not create its private descriptor')
                private = json.loads(descriptor.read_text()); self.assertEqual(descriptor.stat().st_mode & 0o777, 0o600)
                self.assertEqual(private['pid'], child.pid); self.assertEqual(len(private['password']), 15)
                def request(path, data=None, authorization=None):
                    headers = {} if authorization is None else {'Authorization': authorization}
                    if data is not None: headers['Content-Type'] = 'application/json'
                    req = urllib.request.Request(private['origin'] + path, data=None if data is None else json.dumps(data).encode(), headers=headers)
                    try:
                        with urllib.request.urlopen(req, timeout=3) as response:
                            if path == '/favicon.ico': self.assertEqual(response.headers.get('Cache-Control'), 'no-store')
                            return response.status, response.read()
                    except urllib.error.HTTPError as error: return error.code, error.read()
                status, raw = request('/v1/accounts/info'); self.assertEqual(status, 200); self.assertIn('serverPublicKey', json.loads(raw))
                for index in range(4):
                    status, raw = request('/fixture/chat?i=' + str(index)); self.assertEqual(status, 200)
                    self.assertIn(b'window.mouse665ChatFixture=true', raw); self.assertIn(b'id="mouse665-draft"', raw)
                status, raw = request('/fixture/upgrade-login'); self.assertEqual(status, 200)
                self.assertIn(b'id="owned65-password"', raw); self.assertIn(b'event.preventDefault()', raw)
                self.assertEqual(request('/favicon.ico'), (204, b''))
                self.assertEqual(request('/__mouse665/control', {'deny': True}, 'Bearer wrong')[0], 403)
                self.assertEqual(request('/v1/accounts/info')[0], 200)
                authorization = 'Bearer ' + private['controlToken']
                self.assertEqual(request('/__mouse665/control', {'deny': True}, authorization)[0], 200)
                self.assertEqual(request('/v1/accounts/me', authorization='Bearer fixture-header-must-never-be-archived')[0], 503)
                # Restored persistent pages remain reachable during service denial.
                self.assertEqual(request('/fixture/chat?i=0')[0], 200)
                self.assertEqual(request('/favicon.ico'), (204, b''))
                self.assertEqual(request('/__mouse665/control', {'deny': False}, authorization)[0], 200)
                self.assertEqual(request('/v1/accounts/info')[0], 200)
            finally:
                if child.poll() is None: child.terminate()
                try: child.wait(timeout=5)
                except subprocess.TimeoutExpired: child.kill(); child.wait(timeout=3)
            self.assertEqual(child.returncode, 0)
            raw = (output / 'owner-fixture.json').read_text(); proof = json.loads(raw)
            self.assertTrue(proof['completed']); self.assertEqual([row['deny'] for row in proof['controls']], [True, False])
            self.assertEqual([row['status'] for row in proof['requests']], [200, 200, 503, 200])
            self.assertTrue(all(set(row) == {'method', 'pathname', 'status', 'at', 'denied'} for row in proof['requests']))
            self.assertEqual(proof['activeSessions'], 0); self.assertEqual(proof['revokedSessions'], 0)
            for secret in (private['password'], private['controlToken'], private['publicKey'], 'fixture-header-must-never-be-archived'):
                self.assertNotIn(secret, raw + log.read_text())

    def test_favicon_exclusion_does_not_hide_posts_or_other_resource_paths(self):
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary); root = base / 'private'; output = base / 'proof'; root.mkdir(mode=0o700); output.mkdir(mode=0o700)
            descriptor = root / 'private.json'; log = output / 'fixture.log'
            with log.open('wb') as stream:
                child = subprocess.Popen(['node', str(Path(__file__).with_name('mouse665-owner-fixture.cjs')), str(root), str(descriptor), str(output)],
                                         env={**os.environ, 'CI': 'true', 'RUNNER_TEMP': str(base)}, stdout=stream, stderr=subprocess.STDOUT)
            try:
                deadline = time.monotonic() + 10
                while not descriptor.exists() and child.poll() is None and time.monotonic() < deadline: time.sleep(.02)
                self.assertTrue(descriptor.is_file(), 'Actual local fixture did not create its private descriptor')
                private = json.loads(descriptor.read_text())
                def request(path, data=None, authorization=None):
                    headers = {'Content-Type': 'application/json'} if data is not None else {}
                    if authorization is not None: headers['Authorization'] = authorization
                    req = urllib.request.Request(private['origin'] + path, data=None if data is None else json.dumps(data).encode(), headers=headers)
                    try:
                        with urllib.request.urlopen(req, timeout=3) as response: return response.status
                    except urllib.error.HTTPError as error: return error.code
                for denied in (False, True):
                    if denied: self.assertEqual(request('/__mouse665/control', {'deny': True}, 'Bearer ' + private['controlToken']), 200)
                    expected = 503 if denied else 404
                    self.assertEqual(request('/favicon.ico', {}), expected)
                    self.assertEqual(request('/favicon.ico/other'), expected)
            finally:
                if child.poll() is None: child.terminate()
                try: child.wait(timeout=5)
                except subprocess.TimeoutExpired: child.kill(); child.wait(timeout=3)
            self.assertEqual(child.returncode, 0)
            proof = json.loads((output / 'owner-fixture.json').read_text()); self.assertTrue(proof['completed'])
            self.assertEqual([(row['method'], row['pathname'], row['status'], row['denied']) for row in proof['requests']], [
                ('POST', '/favicon.ico', 404, False), ('GET', '/favicon.ico/other', 404, False),
                ('POST', '/favicon.ico', 503, True), ('GET', '/favicon.ico/other', 503, True)])

    def test_fixture_refuses_to_start_outside_its_owned_runner_directory(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary); output = root / 'proof'; output.mkdir()
            child = subprocess.run(['node', str(Path(__file__).with_name('mouse665-owner-fixture.cjs')), str(root), str(root / 'private.json'), str(output)],
                                   env={**os.environ, 'CI': 'true', 'RUNNER_TEMP': str(root / 'different-owned-root')}, capture_output=True, text=True, timeout=5)
            self.assertNotEqual(child.returncode, 0); self.assertFalse((root / 'private.json').exists()); self.assertEqual(list(output.iterdir()), [])


if __name__ == '__main__': unittest.main()
