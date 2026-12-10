# Mouse macOS 65 — signed profile form input readiness

Source46 `fd99a2ea1555281d8a14da04c6e559c000841617`, run `48439707977/1`, remains a failed source run. Native job `148793490865` failed notebook step14 and signed-profile step21. Documents16, owner18 and ordinary upgrade20 passed. This change addresses only the signed-profile fixture.

## Original evidence

The signed65 report stopped at `read:save-while-locked` with `real page save candidate and actual visible dialog (not ready)`. The final observation recorded no candidate and no open save dialog; the shell was visible and ready. The original driver collected trusted guest input events only after a candidate appeared, so the failed run does not establish which guest input or readiness precondition was missing.

The OS keychain consent completed with an allowed receipt and normal helper exit. Cleanup restored the original keychain selection but retained its owned keychain because the scenario had failed and successful native exits were not verified. Its `owned-process-exit-unverified` refusal remains unchanged. No cleanup, signer, profile, password-manager or product visibility rule is relaxed.

Original signed65 report: blob `ccd35ee2361de87360d0c20e88d3a7715a9043fb`, 12,539 bytes, SHA256 `63558778be39cedd62ea55896d2a522d506c689326ed0f311563d93872c6405f`. Complete source evidence receipt: `8a373c493a6453289a18a63f67f58245154907c7`; exact collected originals: `3749dc263af828d5d65dc0dd1e691b288964b349`.

## Scoped correction

The actual open-page path returns after scheduling layout. A new native tab starts hidden. The password manager independently rejects focus and submission while that tab is not visible; the isolated page also waits for its main-owned policy and nonce. Document load completion alone does not establish those conditions.

The fixture now waits for its selected owned tab, unchanged committed document, visible guest and hit-tested controls before the username click. It then waits for real document focus and the ordinary password-manager form context before typing credentials. That context is produced through the unchanged preload and main-process visibility/nonce checks; it is not a new native visibility API. Password field focus and boolean value matches are checked before one real submit. The original candidate and visible-dialog checks remain mandatory.

Input readiness and the candidate/prompt wait share one 20-second deadline starting before form input. No second candidate deadline, generated save event or repeated submit is introduced. Trusted input evidence is saved before waiting for the candidate, including on that later refusal. Credential values are not written to receipts.

## Verification

The controlled V8 replay executed nine focused save-flow groups: all passed. The exact Source46 driver body rejected both controlled delayed-native-visibility and delayed-policy scenarios; the corrected body waits through those states. The tests exercise the actual driver, unchanged password page, unchanged password manager and existing renderer offer path with controlled DOM/CDP boundaries. Hidden, unfocused, unavailable policy, wrong nonce and covered controls refuse before credential input. Missing candidates retain the original trusted-input witness and fail at the same deadline.

Replay receipt: `b0e764c90176da0efa8ca171aa0a70882e32c923`. This is not Node, Electron or native macOS acceptance. The existing source workflow runs `tools/mouse665-account-upgrade.test.cjs`; a new complete source run and the existing publication gates are still required. No cause is retroactively assigned to the unrecorded guest preconditions in Source46.
