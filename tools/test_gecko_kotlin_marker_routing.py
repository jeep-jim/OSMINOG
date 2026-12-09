#!/usr/bin/env python3
"""Real Gradle 9.8.1, synthetic local plugin; never production acceptance."""
import argparse
import hashlib
import http.server
import io
import json
import os
from pathlib import Path
import signal
import subprocess
import threading
import time
import zipfile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--gradle-root', required=True, type=Path, help='Verified extracted Gradle 9.8.1 distribution; no automatic download')
parser.add_argument('--init-script', required=True, type=Path, help='Exact reviewed production routing init script')
parser.add_argument('--output-dir', required=True, type=Path, help='New directory for synthetic fixtures, logs and HTTP request originals')
args = parser.parse_args()
DIST = args.gradle_root.resolve(strict=True)
INIT = args.init_script.resolve(strict=True)
ROOT = args.output_dir.absolute()
INIT_SHA = 'effc441b19f8a45ab712755ca62f958a504c44cb9f74e11ca7f093d45533d273'
assert (DIST / 'bin/gradle').is_file() and (DIST / 'lib/gradle-launcher-9.8.1.jar').is_file()
assert hashlib.sha256(INIT.read_bytes()).hexdigest() == INIT_SHA
assert not ROOT.exists() and not ROOT.is_symlink()
ROOT.mkdir(mode=0o700)
requests = []
payloads = {'portal': {}, 'central': {}, 'google': {}}
current_case = None
NEW_MARKERS = (
    ('serialization', 'org.jetbrains.kotlin.plugin.serialization', '2.4.10', '2.4.11'),
    ('dependency-analysis', 'com.autonomousapps.dependency-analysis', '3.20.0', '3.20.1'),
    ('spotless', 'com.diffplug.spotless', '8.10.3', '8.10.4'),
    ('compose', 'org.jetbrains.kotlin.plugin.compose', '2.4.21', '2.4.22'),
    ('ksp', 'com.google.devtools.ksp', '2.3.12', '2.3.13'),
)


def pom(group, name, version, dependency=None):
    dep = '' if dependency is None else ('<dependencies><dependency><groupId>%s</groupId>'
        '<artifactId>%s</artifactId><version>%s</version></dependency></dependencies>') % dependency
    package = 'pom' if dependency else 'jar'
    return ('<project xmlns="http://maven.apache.org/POM/4.0.0"><modelVersion>4.0.0</modelVersion>'
        f'<groupId>{group}</groupId><artifactId>{name}</artifactId><version>{version}</version>'
        f'<packaging>{package}</packaging>{dep}</project>').encode()


def module(group, name, version, jar=None, dependency=None, repository='portal'):
    stem = group.replace('.', '/') + '/' + name + '/' + version + '/' + name + '-' + version
    entries = {stem + '.pom': pom(group, name, version, dependency)}
    if jar is not None:
        entries[stem + '.jar'] = jar
    for path, data in entries.items():
        payloads[repository][path] = data
        payloads[repository][path + '.sha1'] = hashlib.sha1(data).hexdigest().encode()
        payloads[repository][path + '.sha256'] = hashlib.sha256(data).hexdigest().encode()


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        self.reply(False)

    def do_HEAD(self):
        self.reply(True)

    def reply(self, head):
        parts = self.path.lstrip('/').split('/', 1)
        repository, path = parts if len(parts) == 2 else ('invalid', '')
        status = 429 if repository == 'central' else 404
        data = b''
        if path in payloads.get(repository, {}):
            status, data = 200, payloads[repository][path]
        assert len(requests) < 4096
        requests.append({'case': current_case, 'method': self.command, 'repository': repository,
                         'path': path, 'status': status, 'monotonicNanos': time.monotonic_ns()})
        self.send_response(status)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Content-Type', 'application/octet-stream')
        self.end_headers()
        if not head:
            self.wfile.write(data)


def settings(port, name, included=False):
    # URL reassignment is TEST ONLY and occurs after the exact init callback.
    text = '''pluginManagement {
    repositories {
        maven { name = 'mozilla'; url = uri('https://maven.mozilla.org/maven2/'); content { includeGroupAndSubgroups('org.mozilla'); includeGroupAndSubgroups('com.github.mozsearch') } }
        maven { name = 'google'; url = uri('https://maven.google.com/') }
        maven { name = 'central'; url = uri('https://repo.maven.apache.org/maven2/') }
        maven { name = 'portal'; url = uri('https://plugins.gradle.org/m2/') }
    }
    repositories.each { repository ->
        repository.url = uri('http://127.0.0.1:PORT/' + repository.name + '/')
        repository.allowInsecureProtocol = true
    }
}
rootProject.name = 'NAME'
'''.replace('PORT', str(port)).replace('NAME', name)
    return text + ("includeBuild('included')\n" if included else '')


def build(plugin, version, included=False):
    return f'''plugins {{ id '{plugin}' version '{version}' }}
tasks.register('verifyFixture') {{
    {'dependsOn(gradle.includedBuild("included").task(":verifyFixture"))' if included else ''}
    doLast {{
        assert project.extensions.extraProperties.get('mouseSyntheticMarkerApplied') == true
        println('MOUSE_SYNTHETIC_PLUGIN_APPLIED ' + rootProject.name)
    }}
}}
'''


def run_case(name, plugin, version, include, port):
    global current_case
    current_case = name
    directory = ROOT / name
    directory.mkdir()
    (directory / 'settings.gradle').write_text(settings(port, name, include))
    (directory / 'build.gradle').write_text(build(plugin, version, include))
    if include:
        child = directory / 'included'
        child.mkdir()
        (child / 'settings.gradle').write_text(settings(port, 'included'))
        (child / 'build.gradle').write_text(build(plugin, version))
    env = {key: os.environ[key] for key in ('PATH', 'JAVA_HOME', 'LANG', 'LC_ALL', 'TMPDIR') if key in os.environ}
    env.update(CI='true', GITHUB_ACTIONS='true', GITHUB_REPOSITORY='jeep-jim/OSMINOG',
               GITHUB_REF='refs/heads/mouse/android63-gecko-production', MOUSE_GECKO_SOURCE=str(directory))
    args = [str(DIST / 'bin/gradle'), '--no-daemon', '--no-configuration-cache', '--console=plain',
            '--max-workers=2', '-Dorg.gradle.jvmargs=-Xmx512m', '--gradle-user-home', str(directory / 'gradle-home'),
            '--init-script', str(INIT), '--info', 'verifyFixture']
    started = time.monotonic()
    log = ROOT / (name + '.log')
    with log.open('xb') as stream:
        process = subprocess.Popen(args, cwd=directory, env=env, stdin=subprocess.DEVNULL,
                                   stdout=stream, stderr=subprocess.STDOUT, start_new_session=True)
        try:
            code = process.wait(timeout=150)
        except subprocess.TimeoutExpired:
            os.killpg(process.pid, signal.SIGKILL)
            process.wait(timeout=10)
            raise
    data = log.read_bytes()
    assert len(data) <= 4 * 1024 * 1024
    result = {'case': name, 'exitCode': code, 'elapsedSeconds': time.monotonic() - started,
              'log': log.name, 'logBytes': len(data), 'logSha256': hashlib.sha256(data).hexdigest(),
              'requests': [r for r in requests if r['case'] == name]}
    print(json.dumps({k: v for k, v in result.items() if k != 'requests'}), flush=True)
    return result, data.decode('utf-8')


java = ROOT / 'plugin-source' / 'mouse' / 'fixture' / 'MarkerPlugin.groovy'
java.parent.mkdir(parents=True, exist_ok=True)
java.write_text('''package mouse.fixture
final class MarkerPlugin implements org.gradle.api.Plugin<org.gradle.api.Project> {
    void apply(org.gradle.api.Project project) {
        project.getExtensions().getExtraProperties().set("mouseSyntheticMarkerApplied", Boolean.TRUE)
    }
}
''')
classes = ROOT / 'plugin-classes'
subprocess.run(['java', '-cp', str(DIST / 'lib' / '*'), 'org.codehaus.groovy.tools.FileSystemCompiler',
                '-d', str(classes), str(java)], check=True, timeout=30)
jar = io.BytesIO()
with zipfile.ZipFile(jar, 'w') as archive:
    archive.writestr('mouse/fixture/MarkerPlugin.class', (classes / 'mouse/fixture/MarkerPlugin.class').read_bytes())
    for plugin in ('org.gradle.kotlin.kotlin-dsl', 'fixture.other', 'com.android.lint',
                   *(row[1] for row in NEW_MARKERS)):
        archive.writestr('META-INF/gradle-plugins/' + plugin + '.properties', 'implementation-class=mouse.fixture.MarkerPlugin\n')
for version in ('6.7.6', '6.7.7'):
    implementation = ('org.gradle.kotlin', 'gradle-kotlin-dsl-plugins', version)
    module(*implementation, jar=jar.getvalue())
    module('org.gradle.kotlin.kotlin-dsl', 'org.gradle.kotlin.kotlin-dsl.gradle.plugin', version, dependency=implementation)
module('fixture.implementation', 'other-plugin', '1.0', jar=jar.getvalue())
module('fixture.other', 'fixture.other.gradle.plugin', '1.0', dependency=('fixture.implementation', 'other-plugin', '1.0'))
for name, plugin, version, changed_version in NEW_MARKERS:
    implementation = ('fixture.implementation', name + '-plugin', '1.0')
    module(*implementation, jar=jar.getvalue(), repository='central')
    for candidate_version in (version, changed_version):
        module(plugin, plugin + '.gradle.plugin', candidate_version, dependency=implementation)
google_implementation = ('fixture.implementation', 'android-lint-plugin', '1.0')
module(*google_implementation, jar=jar.getvalue(), repository='google')
module('com.android.lint', 'com.android.lint.gradle.plugin', '9.4.1',
       dependency=google_implementation, repository='google')
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Handler)
server.daemon_threads = True
thread = threading.Thread(target=server.serve_forever, daemon=True)
thread.start()
results = []
try:
    positive, output = run_case('target-root-and-included', 'org.gradle.kotlin.kotlin-dsl', '6.7.6', True, server.server_port)
    results.append(positive)
    assert positive['exitCode'] == 0
    assert 'Welcome to Gradle 9.8.1!' in output
    assert 'MOUSE_SYNTHETIC_PLUGIN_APPLIED target-root-and-included' in output
    assert 'MOUSE_SYNTHETIC_PLUGIN_APPLIED included' in output
    assert '"settingsRoot":"included"' in output
    assert not any(r['repository'] in ('google', 'central') for r in positive['requests'])
    assert any(r['repository'] == 'portal' and r['path'].endswith('.pom') and r['status'] == 200 for r in positive['requests'])
    assert any(r['repository'] == 'portal' and r['path'].endswith('.jar') and r['status'] == 200 for r in positive['requests'])
    for name, plugin, version, changed_version in NEW_MARKERS:
        result, output = run_case(name + '-root-and-included', plugin, version, True, server.server_port)
        results.append(result)
        assert result['exitCode'] == 0
        assert 'MOUSE_SYNTHETIC_PLUGIN_APPLIED ' + name + '-root-and-included' in output
        assert 'MOUSE_SYNTHETIC_PLUGIN_APPLIED included' in output
        assert '"settingsRoot":"included"' in output
        marker_prefix = plugin.replace('.', '/') + '/' + plugin + '.gradle.plugin/'
        marker_requests = [r for r in result['requests'] if r['path'].startswith(marker_prefix)]
        assert marker_requests and all(r['repository'] == 'portal' for r in marker_requests)
        implementation_prefix = 'fixture/implementation/' + name + '-plugin/'
        implementation_requests = [r for r in result['requests'] if r['path'].startswith(implementation_prefix)]
        assert any(r['repository'] == 'central' and r['status'] == 200 and r['path'].endswith('.jar')
                   for r in implementation_requests)
        assert not any(r['repository'] == 'portal' for r in implementation_requests)
        negative, output = run_case(name + '-different-version', plugin, changed_version, False, server.server_port)
        results.append(negative)
        assert negative['exitCode'] != 0
        assert any(r['repository'] == 'central' and r['status'] == 429 for r in negative['requests'])
        assert not any(r['repository'] == 'portal' for r in negative['requests'])
    google, output = run_case('google-android-lint-unchanged', 'com.android.lint', '9.4.1', True, server.server_port)
    results.append(google)
    assert google['exitCode'] == 0
    assert any(r['repository'] == 'google' and r['status'] == 200 for r in google['requests'])
    assert not any(r['repository'] in ('central', 'portal') for r in google['requests'])
    for name, plugin, version in [('different-version', 'org.gradle.kotlin.kotlin-dsl', '6.7.7'), ('different-module', 'fixture.other', '1.0')]:
        result, output = run_case(name, plugin, version, False, server.server_port)
        results.append(result)
        assert result['exitCode'] != 0
        assert any(r['repository'] == 'central' and r['status'] == 429 for r in result['requests'])
        assert not any(r['repository'] == 'portal' for r in result['requests'])
    assert hashlib.sha256(INIT.read_bytes()).hexdigest() == INIT_SHA
    receipt = {'schema': 'mouse-real-gradle-marker-routing-fixture/v1', 'fixturePassed': True,
               'gradleVersion': '9.8.1', 'syntheticPlugin': True, 'loopbackRepositories': True,
               'productionInitSha256': INIT_SHA, 'productionInitModified': False,
               'fixtureSourceSha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
               'realPluginRuntimeVerified': False, 'nativeCompiled': False, 'fullAcceptance': False, 'results': results}
    (ROOT / 'fixture-receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')
    print('FIXTURE VERIFIED: six exact markers use Portal; ordinary implementations retain Central; Android retains Google; other markers/versions retain 429 failure.', flush=True)
finally:
    (ROOT / 'requests.json').write_text(json.dumps(requests, indent=2) + '\n')
    (ROOT / 'partial-results.json').write_text(json.dumps(results, indent=2) + '\n')
    server.shutdown()
    server.server_close()
    thread.join(timeout=2)
