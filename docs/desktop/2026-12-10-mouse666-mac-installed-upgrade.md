# Installed Mac65 to Mac66 acceptance

The [first Mac66 candidate run](https://github.com/jeep-jim/OSMINOG/actions/runs/48529042240)
built commit `e004c2a14d622d94356f748e7fd6093ba123f386`. It had one build job.
This successor keeps the room, tab, input, screenshot editor, Chromium, arm64, mounted
DMG, signature and installed resource checks. It adds a separate public services
job, installed migration checks and independent replay of the saved originals.

## Release boundary

The only upgrade baseline is the [published Mac65 DMG](https://github.com/jeep-jim/OSMINOG-Releases/releases/download/quadro-macos-v6.0.65-arm64/Mouse-Browser-6.0.65-mac-arm64.dmg)
from source `765d3559bb87c34a2361830540ea8ae70b2fb8f1`. Its length is
135,941,254 bytes and its SHA-256 is `794c79a5598dd57498999b792a2a481df50eef53640aaf52e27831d25abb3366`.
The signed-profile fixture and both installer routes reject other predecessors.
The previous Mac65 build, workflow and readers remain unchanged.

* The replacement probe checks the original and new app processes, preferences,
  bookmark, cookie, web storage and the saved room, pane and tab before navigation.
* The Settings route checks the published updater module against its Git blob
  `91ab363f926774825caf8055b2d3d81bf0d51264`. For an unpublished candidate the
  existing CI inspector adapter maps only the channel and package URLs to an
  owned loopback server. The real updater selects, downloads, hashes and installs
  the supplied package. The fixture requires native button events, UI captures,
  persisted profile data, relaunch, startup acknowledgement and normal exits.
  Public download and website checks remain separate publication requirements.
* On the published Mac65 app the signed-in fixture opens four guest chats, registers
  with the owned identity service and confirms recovery. It checks that the original
  process, tabs, documents, drafts and storage survive registration. The v5 selector
  must bind that owner to the original base profile. The fixture then requests
  ordinary quit and restart before creating a real encrypted login through Save.
* Before cold Mac66 startup the identity fixture denies network authentication.
  The reader checks the original signed-in account, preserved rooms and pages,
  unchanged closed vault, locked save, explicit unlock and protected reveals.
  The generated Keychain is private to the fixture. Its normal lifecycle, consent,
  process exit and cleanup requirements remain mandatory.
* The sole main-process change pairs each version with its own signed-upgrade
  flag. The existing presentation probe still requires Darwin CI, a test profile,
  a trusted shell frame, the selected authenticated account and the exact loopback
  login page. It can prepare that native page's focus once. Its return value
  contains no credentials. No production installer or profile location changes.

## Evidence and review

The source push binds the exact DMG and ZIP, checks both against installed code,
and retains the packages, `SHA256SUMS` and `mouse-build.json`. The verification
archive keeps `upgrades/mac65/` and `upgrades/account65/`. The marker
`MOUSE66_CANDIDATE_FILES` states the exact size and SHA-256 of each release file.
The source checkout must be the direct successor of the candidate named above.
The original source reader checks all raw migration results. A separate publisher
checkout can repeat the actual installed checks against the pinned bytes and
verify the resulting receipts with its own execution identity.

Portable checks in preparation used Node 24.22.3 and Python 3.12.16.

```sh
node --test tools/mouse666-account-upgrade.test.cjs tools/mouse666-update-button.test.cjs
python3 -B -m unittest discover -s tools -p 'test_mouse666_*.py'
python3 -B -m unittest discover -s infra/mouse-services -p 'test_public_probe65.py'
```

The focused results were 73/73 Node, 84/84 Python and 11/11 public policy tests.
They do not establish a native build, successful Mac migration, live service status,
physical device acceptance, notarization or publication. Those outcomes require
their own evidence.
