# Windows 6.0.65: honor the disabled screenshot shortcut in window input

## Original result

The original [diagnostic run 48501851300/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48501851300), source `ceb7b537c0796048fb3811132b4bfd5957b0cda0`, ran the issued runtime `e3eabc72b89779fa4460e79640b28e424b9c2405`. The workflow and native-menu proof remain failed. Evidence artifact `16382755199` is 12,612,130 bytes, SHA-256 `294a423543e01c0037f62248502b3b1419e126b3793cb73916bbd9053107aa11`; its 108 original files were collected once and checked against the artifact digest and ZIP CRCs.

The writer completed four positive rows (`button`, `shortcut`, `alt-ctrl-s`, `alt-repeat-ctrl-s`) and two negative rows (`alt-only`, `ctrl-alt-no-s`). All three positive keyboard acquisitions now have fresh native CTRL/ALT/S=true before and after acquiring the OS frame; completed serials are 1, 2, 3 and 4. Independent evidence review decoded the four PNG sets with Pillow: reference1, reference2, production screen and frozen editor RGBA agree in each row, with 79,294 stable menu pixels and zero missing pixels. The 24 ownership samples contain no foreign overlap.

The next negative row, `disabled-ctrl-alt-s`, failed because requests changed from 11 to 12 while captures remained 25. Ordinary Alt closed the menu at `1796890460363`; the following S-down was acknowledged with CTRL/ALT/S=true. Native `shortcutEnabled` remained false and serial/delivered/completed remained 4 throughout all six acknowledged phases. The raw evidence does not record the JS request caller or establish whether an asynchronous acquisition was still pending. No additional frame or unique dynamic caller is claimed from these samples.

## Confirmed source gap and correction

In [the exact e3 shell source](https://github.com/jeep-jim/OSMINOG/blob/e3eabc72b89779fa4460e79640b28e424b9c2405/desktop/mouse-shell.cjs), the `before-input-event` handler recognizes Control+Alt+S and invokes `captureScreen()` for a nonrepeat press without reading the enabled preference. The handler is installed on the shell, existing tabs/providers and newly created pages. [The exact main startup](https://github.com/jeep-jim/OSMINOG/blob/e3eabc72b89779fa4460e79640b28e424b9c2405/desktop/mouse-main.cjs) binds that keyboard-only callback to an unconditional `globalCapture.request()`.

This is a concrete missing preference check at an existing production caller. It can issue the request after ordinary Alt dismisses a disabled native menu, regardless of the correctly disabled native route. The evidence is consistent with that source path; it does not contain a dynamic caller trace.

The one-line runtime change adds a live Windows-only enabled check to the main `captureScreen` callback, before invoking `globalCapture.request`. The shell's shortcut matching, event prevention and autorepeat handling remain unchanged. The existing Electron lease and native routes remain unchanged.

The general `request()` method and its request counter are not moved or gated: explicit settings/File `request` and `choose` actions intentionally remain usable while the shortcut preference is disabled. The separate browser screenshot button uses its existing capture IPC. Mac and Linux retain the previous callback behavior.

## Directed local verification

One regression was added to the existing `mouse-global-capture.test.cjs`. It executes the actual main installation line, the actual shell input handlers and the actual `GlobalCapture` request/admin methods against declared Electron boundaries. It covers shell/current tab/provider/new page, changes the live preference after installation, checks the request wrapper before any counter manipulation, preserves manual request/choose while disabled, and checks re-enable, autorepeat and unchanged Mac/Linux behavior.

Command: `node --test --test-reporter=tap desktop/mouse-global-capture.test.cjs`.

| Runtime with the same test | Pass | Fail | Skip |
| --- | ---: | ---: | ---: |
| Exact e3 before the guard | 20 | 1 | 0 |
| Guard candidate | 21 | 0 | 0 |

The original behavioral failure is `4 !== 0`: four disabled window/page input handlers invoked the actual request wrapper. The candidate returns before those calls. These local tests do not exercise a real Windows keyboard queue.

The candidate's sole parent is the issued e3 runtime. Native input code, GetKeyState, registration lifecycle, source/clock producers, positive and negative reader predicates, failure recorder, input driver, all deadlines, title/placement fixes and Mac ancestry are unchanged. No original receipt is edited, and no acceptance counter is relaxed. Native/source/public acceptance remains false pending the next bounded run and the separately required final source gates.
