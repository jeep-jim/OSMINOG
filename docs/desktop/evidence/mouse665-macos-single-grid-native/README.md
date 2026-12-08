# Mac65 installed same-room swipe scenario

Code: `7aa684d12e1cb81a6d7073eac327244441289e87`; tree `40854344e84ff69d366545d036e44b290f22a135`; cumulative base `90ba7f1dd362071d2cc8647139758ff9f63797a0`. The three code commits are `312f6628` (two page directions), `61ce1683` (supported vertical controls), and `7aa684d1` (independent raw shell target binding). The code-only patch contains the exact cumulative four-path change.

## Scope

The existing Mac665 gesture helper now records four actual installed input cases: page-left/page-right, and control-up/control-down over the existing `#desktops-button`. This follows `desktop-wheel.js`: page scope admits horizontal room navigation; control scope also admits vertical wheel navigation. Page vertical scrolling retains its existing policy. Every case awaits production classic/context acknowledgement, reads all live Page/WebContents objects, observes the actual classic native layout, posts ordinary Quartz scroll phases, and checks the same room and saved four-page grid after the return.

The held phase continues through a 2400ms pause, three additional changed posts, native ended, four spaced momentum posts, and momentum-ended. The raw AppKit serial/gesture/window/held/releasedAt observations establish the native phase transition. A zero-delta DOM WheelEvent is optional and does not replace the native phase acknowledgement. Every nonzero post requires its actual trusted DOM event and current native target bounds. The next original grid scenario must produce a distinct native gesture and an ordinary adjacent-room request.

Both actual page-horizontal and control-vertical paths are covered in the existing Node host fixture using the shipped main/renderer controllers and shipped returnToGrid handler. Those portable checks do not post native input. The existing independent Python reader refuses incomplete/mismatched process, page, geometry, native-phase, trusted-event, request and completion records. Existing guest-page identities, original map entries, three OS captures, Nora, release timing, lock and privacy contracts remain in the original helper/reader.

## Original checks

Final Node: `node --test --test-reporter=spec desktop/mouse-665-native-input.test.cjs`, 9/9 pass, original `node-four-directions-initial.log`. The two Node files are byte-identical at that run and final code. Final reader: `python3 tools/test_mouse665_gestures_evidence.py`, 17/17 pass, original `reader-control-binding-final.log`. Syntax and diff checks passed. No broad suites, CI dispatch, active ref or publisher change was performed.

Earlier passing two-direction logs are retained. `reader-four-directions-initial.log` preserves two rejected synthetic control cases whose packet.surface was still page; the fixture was corrected to the actual control route. `control-binding-reproduction.json` retains the independent initial BLOCK: three mutations to a raw control WebContents/selector were accepted while its separate DOM acknowledgement remained valid. `before-control-binding.log` reproduces the missing rejection in the existing test before the final guard. The correction independently binds raw calibration and every post to the exact owner WebContents and expected selector, with both-stage negative controls in the same test.

## Acceptance boundary

Installed Mac execution and independent native evidence acceptance are pending canonical Source19 integration. Portable test results do not certify actual hardware. Quartz injection on a CI Mac does not verify the user's physical trackpad. No actual installed PASS, publication, remote activation, new input policy, or physical-user-device verification is claimed by this evidence package.

Independent peer approves implementation with no remaining blockers: `independent-review.json` (8245B, SHA256 `36bcbca18a775b5761dad0d59d7235ab889b3331119cb4f7e934dcc2fd07c2f3`). The same three original raw-target mutations are now rejected. Actual source lists on this base contain492owned paths and226packaged paths; all four changed paths are owned, and the helper is the one changed packaged runtime path. No metadata replacement is required. Preserve canonical Source19's newer combined metadata when adopting this delta.
