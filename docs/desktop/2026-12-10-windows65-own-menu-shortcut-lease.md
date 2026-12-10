# Windows 6.0.65: an own-menu route for Control+Alt+S

## Observed failure and the limit of the diagnosis

The original isolated run [48494258416/1](https://github.com/jeep-jim/OSMINOG/actions/runs/48494258416), source `a17a52985796748493ac6a5531e3ca377e16e8b2`, executed runtime `eb667eb9dddbbe811f2b76fbc46bd25528238459` and failed with `Owned native key phase timed out: actual dequeued S true`. Its completed button row passed the existing clock and preserved-menu checks. The following shortcut did acquire one production frame and open an editor, but the fresh native `GetKeyState('S')` sample remained false.

Original artifact `16377125789` is 10,312,450 bytes, SHA-256 `800142049980ac6b86e4dfbab2fcfe35c4431e725928d21441a7fa17eae368de`. Its `native-menu-capture65.json` records a new native serial 2, delivery 2 and completion 2, with requests 8→9 and captures 16→17. During both acquisition samples the own main HWND was still foreground, one source menu remained open, CTRL/ALT were true, and S was false. The failure recorder's later timeout samples also retained S=false. The existing acquisition image was saved; the failed shortcut's editor bitmap was not separately exported.

That evidence establishes a native queued/TSFN capture route. It does not identify the original `MSG.message`: `lastInputBoundary` records `WH_GETMESSAGE`, not whether this event was `WM_HOTKEY` or `WM_KEYDOWN`. This change therefore implements a source-supported route design; it does not assert a uniquely proved WM_HOTKEY root cause or a completed native fix.

## Why the registration boundary is the narrow change

Microsoft documents [GetKeyState](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-getkeystate) as the state associated with messages removed from the calling thread's queue, and [WM_HOTKEY](https://learn.microsoft.com/en-us/windows/win32/inputdev/wm-hotkey) as a message placed at the top of the receiving queue. The unchanged Mouse native mapper can recognize the hotkey from its `lParam`; that message itself is not proof that the S keyboard message has updated `GetKeyState`. The reviewed documentation does not guarantee that a registered hotkey suppresses every ordinary S-down, nor guarantee a later S-down suitable for a delayed acknowledgement.

The pinned [Electron 44.5.0 global shortcut implementation](https://github.com/electron/electron/blob/v44.5.0/shell/browser/api/electron_api_global_shortcut.cc) delegates per-accelerator unregister to Chromium. In Chromium commit `2c592105bbcd9490a9894df48d0fe59b2c512651`, [the Windows listener](https://github.com/chromium/chromium/blob/2c592105bbcd9490a9894df48d0fe59b2c512651/ui/base/accelerators/global_accelerator_listener/global_accelerator_listener_win.cc) erases the exact hotkey observer; [its destructor](https://github.com/chromium/chromium/blob/2c592105bbcd9490a9894df48d0fe59b2c512651/ui/gfx/win/singleton_hwnd_hot_key_observer.cc) calls `UnregisterHotKey` synchronously. Only Mouse's `Control+Alt+S` registration is released. The broad accelerator suspension API is not used.

Electron's public unregister returns no status. Its `isRegistered` reports Electron's callback map; the underlying Win32 BOOL is only DCHECKed in Chromium. Accordingly, `registered` in this implementation describes the actual Electron API lease state. It is not an additional independent OS success witness. The unchanged native test remains necessary to verify real S state and successful input handling.

## Two runtime modules

`desktop/mouse-windows-capture-priority.cjs` adds a bounded synchronous menu-scope notification to the existing adapter. An explicit own-window Views popup establishes the scope before calling the original `Menu.popup`. Existing record identity and installation generation continue to control closure, replacement and stale callbacks. Replacing the same Menu record does not transiently restore the global registration. Failed or stale capture completion leaves the actual menu and its suspended lease in place.

For the native system menu, the adapter owns four previously unused BrowserWindow message slots: `WM_INITMENU`, `WM_INITMENUPOPUP`, `WM_EXITMENULOOP` and `WM_ACTIVATEAPP`. It refuses installation if a slot is already occupied, removes only those slots on disposal, and does not call live-window unhook methods after BrowserWindow destruction. Focus/blur listeners bound ownership loss to the same window.

The unchanged native `ownerProc` validates the current exact `GetSystemMenu` HMENU before calling `DefSubclassProc`. The pinned [Electron native-window message path](https://github.com/electron/electron/blob/v44.5.0/shell/browser/native_window_views_win.cc) invokes the registered [BaseWindow message callback](https://github.com/electron/electron/blob/v44.5.0/shell/browser/api/electron_api_base_window.cc) synchronously before ordinary handling of that message. The bridge can therefore release the registration at system-menu initialization, before the menu receives the user's screenshot chord. It verifies the installed native PID, main HWND and current UI thread, and requires current native ownership or `BrowserWindow.isFocused()`. At this early boundary it accepts the already verified `systemMenu` flag; it does not wait for `systemMenuLive` or require native `owned` by itself.

The callback's V8 invocation permits microtask reentrancy. The adapter updates scope state before notification, checks current generation/record identity before dispatching the original popup, and detaches stale listeners. The public message-hook API has one slot per message and no callback token/getter. The implementation can refuse existing collisions; it cannot identify an arbitrary third party replacing that slot later. No other hookWindowMessage user was present in the inspected runtime.

`desktop/mouse-global-capture.cjs` owns the exact Windows registration transition. A previously available registration becomes `registered=false, shortcutSuspended=true` only after per-chord unregister and the Electron-map readback. While enabled and suspended, the existing local native route remains enabled. No registration result, input state or capture counter is synthesized.

| State or transition | Behavior |
| --- | --- |
| Enter own menu with a registered chord | Release only that lease; keep the available native route enabled. |
| Enter own menu after a registration failure | Remain unavailable. A scope notification cannot invent availability. |
| Explicitly enable/retry inside own menu | First acquire a real Electron lease; suspend it only if acquisition succeeds and the current scope still applies. |
| Exit the last own menu or lose ownership | Reacquire once; report a real collision as unregistered and unavailable. |
| Disable while unregister fails | Keep the observed registration state and error truthful; native shortcut input is disabled because the preference is false. |
| Disable an already unavailable chord | Clear only its registration error, preserving a distinct capture error. |
| Dispose during a synchronous transition | Do not restore or reattach an adapter. Any registration acquired during that transition is released. |
| Stale global callback | Reject by current generation, disposal, enabled preference and menu-scope checks. |

Synchronous notifications are reconciled against the current enabled preference and scope. Registration changes do not erase unrelated acquisition errors. Mac registration remains owned by its existing native adapter, and the prior non-Windows configure expression remains unchanged. The existing settings view already understands `registered || shortcutSuspended`; it needs no modification.

## Validation and unchanged contract

The existing `desktop/mouse-global-capture.test.cjs` now runs the actual service and adapter together against declared Electron/N-API boundaries. The cases cover pre-dispatch lease release, exact early system-menu ownership, normal and stale closure, unavailable/disabled/re-enabled states, failed restoration, retained menu after acquisition failure, old callbacks, synchronous close/disposal, occupied message slots and destroyed-window cleanup. These are lifecycle tests, not a simulation of the Windows keyboard queue.

Command: `node --test --test-reporter=tap desktop/mouse-global-capture.test.cjs desktop/mouse-windows-capture-priority.test.cjs`.

| Source under test | Pass | Fail | Skip |
| --- | ---: | ---: | ---: |
| Exact eb667 runtime with the new tests | 16 | 10 | 1 |
| This candidate | 26 | 0 | 1 |

The old-runtime behavioral failure occurs inside the original popup invocation: the exact chord remains registered when the new test requires its release before menu dispatch (`true !== false`). Another old-runtime failure demonstrates the stale global callback invoking an extra request during menu scope. The Windows-addon runtime check is skipped on this non-Windows host. The unchanged test that compiles the actual production C++ message switch and policy passes in both runs. Four review findings were also preserved in an intermediate 16-pass/4-fail service run before their corrections: disabled native input, stale registration-error clearing, foreground ownership and installation/disposal identity.

The native C++ addon, policy, fresh GetKeyState fields, serial/delivery/completion rules, original Python observer, input driver, failure recorder, clock producers, capture readers, ownership predicates, 6-second key phase and bounded diagnostic workflow remain unchanged. Existing title prevention, footer placement and Mac ancestry remain in the base. No acceptance assertion or timeout is relaxed.

Native acceptance, full source acceptance and publication remain false. One existing bounded diagnostic on the actual issued successor must still prove real held S, the native capture serial, preserved menu pixels and completion with the original readers. Full final source gates remain separately required.
