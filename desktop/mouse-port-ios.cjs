'use strict';

// iPhone Mirroring owns its connection and input. This adapter can check and
// open the system application; it cannot observe a connected phone or embed it.
const fs = require('node:fs/promises');
const os = require('node:os');
const {execFile: nodeExecFile} = require('node:child_process');

const IPHONE_MIRRORING_APP = '/System/Applications/iPhone Mirroring.app';
const MIN_DARWIN_MAJOR = 24; // macOS Sequoia 15; later Darwin versions also qualify.
const LAUNCH_TIMEOUT_MS = 8_000;

const MESSAGES = Object.freeze({
  'unsupported-platform': 'Видеоповтор iPhone доступен на Mac.',
  'unsupported-macos': 'Для Видеоповтора iPhone требуется macOS 15 или новее.',
  'system-version-unknown': 'Не удалось проверить версию macOS для Видеоповтора iPhone.',
  'application-missing': 'Системное приложение «Видеоповтор iPhone» не найдено.',
  'application-inaccessible': 'Не удалось проверить системное приложение «Видеоповтор iPhone».',
  'launch-not-allowed': 'Откройте Порт в обычном режиме при разблокированном Mac.',
  'launch-failed': 'Не удалось открыть «Видеоповтор iPhone». Откройте его в папке «Программы».',
  'launch-timeout': 'macOS не подтвердила открытие «Видеоповтора iPhone». Проверьте, появилось ли его окно.'
});

function portError(reason) {
  const error = new Error(MESSAGES[reason]);
  error.code = 'MOUSE_PORT_IPHONE_' + reason.toUpperCase().replaceAll('-', '_');
  error.reason = reason;
  return error;
}

class IPhoneMirroring {
  constructor({platform = process.platform, arch = process.arch,
    release = () => os.release(), access = target => fs.access(target),
    openPath, execFile = nodeExecFile, isAllowed = () => true,
    setTimer = setTimeout, clearTimer = clearTimeout} = {}) {
    Object.assign(this, {platform, arch, release, access, openPath, execFile,
      isAllowed, setTimer, clearTimer});
  }

  async preflight() {
    const result = {
      mode: 'apple-iphone-mirroring', available: false, reason: null,
      embedded: false, connectionState: 'managed-by-system',
      minimumMacOS: '15.0', minimumIOS: '18.0',
      hardwareRequirement: 'apple-silicon-or-t2',
      // An x64 process can run on a T2 Mac or under Rosetta. Its architecture
      // alone cannot establish that the physical Mac is incompatible.
      hardware: this.platform === 'darwin' && this.arch === 'arm64'
        ? 'apple-silicon' : 'requires-system-check',
      facts: {platformSupported: this.platform === 'darwin',
        osSupported: null, applicationPresent: null}
    };
    if (!result.facts.platformSupported) {
      result.reason = 'unsupported-platform';
      return result;
    }
    let release;
    try { release = this.release(); } catch { /* Unknown is not supported. */ }
    const match = typeof release === 'string' && /^(\d+)\.\d+(?:\.\d+)?$/.exec(release);
    if (!match || !Number.isSafeInteger(Number(match[1]))) {
      result.reason = 'system-version-unknown';
      return result;
    }
    result.facts.osSupported = Number(match[1]) >= MIN_DARWIN_MAJOR;
    if (!result.facts.osSupported) {
      result.reason = 'unsupported-macos';
      return result;
    }
    try {
      await this.access(IPHONE_MIRRORING_APP);
      result.facts.applicationPresent = true;
    } catch (error) {
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') {
        result.facts.applicationPresent = false;
        result.reason = 'application-missing';
      } else {
        result.reason = 'application-inaccessible';
      }
      return result;
    }
    // Apple checks the phone, account, 2FA, proximity, radios, hardware and
    // region. App availability is not proof that those requirements are met.
    result.available = true;
    return result;
  }

  async open() {
    if (!this.isAllowed()) throw portError('launch-not-allowed');
    const capability = await this.preflight();
    // Recheck after filesystem work: closing/locking Mouse can revoke launch.
    if (!this.isAllowed()) throw portError('launch-not-allowed');
    if (!capability.available) throw portError(capability.reason);
    await this.launch();
    return {...capability, opened: true, launchRequested: true};
  }

  launch() {
    return new Promise((resolve, reject) => {
      let settled = false, child = null, timer;
      const finish = error => {
        if (settled) return;
        settled = true;
        if (timer !== undefined) this.clearTimer(timer);
        if (error) reject(error); else resolve();
      };
      timer = this.setTimer(() => {
        if (settled) return;
        finish(portError('launch-timeout'));
        // Only the owned /usr/bin/open process is stopped, never Apple's app.
        try { child?.kill('SIGTERM'); } catch {}
      }, LAUNCH_TIMEOUT_MS);
      try {
        if (typeof this.openPath === 'function') {
          Promise.resolve(this.openPath(IPHONE_MIRRORING_APP)).then(message => {
            // Electron shell.openPath resolves to an empty string on success.
            finish(message === '' ? null : portError('launch-failed'));
          }, () => finish(portError('launch-failed')));
        } else {
          child = this.execFile('/usr/bin/open', ['-a', IPHONE_MIRRORING_APP], {
            timeout: LAUNCH_TIMEOUT_MS, maxBuffer: 4096, encoding: 'utf8',
            windowsHide: true, killSignal: 'SIGTERM', shell: false
          }, error => finish(error ? portError(error.killed && error.signal === 'SIGTERM'
            ? 'launch-timeout' : 'launch-failed') : null));
        }
      } catch { finish(portError('launch-failed')); }
    });
  }
}

module.exports = {IPhoneMirroring, IPHONE_MIRRORING_APP, MIN_DARWIN_MAJOR, LAUNCH_TIMEOUT_MS};
