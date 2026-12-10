# Mouse65 Source47: release cancelled sampler cache ownership

Preparation status: implementation reviewed; Source47 native outcome is pending.

## Original failure and exact evidence

Source46 `fd99a2ea1555281d8a14da04c6e559c000841617`, run `48439707977/1`, native job `148793490865`, failed notebook step 14 with `Tools64 timeout: native Escape cancels sampler and releases its visible helper`. The light cancellation callback completed request 4 as cancelled. The active request reference was cleared, Settings was restored and the neutral pointer was observed, while the exact AppKit helper window remained on screen.

The original pre-cleanup PNG is 12,756 bytes, SHA256 `6d50e16ec6ff8c1d71e0af151281f448db4a6144d63d47ef90d6925a1a9104e8`, 216 by 256 pixels. Its visible blue circular loupe corroborates the failure. It has no independent capture timestamp; the existing driver orders capture after observation `1796863473996` and before trace end `1796863474168.399`. Immutable PNG envelope: OSMINOG blob `789ed357b1d05ae3d5eaba7a13e6063da30de7a2`; review receipt `52a0c8d5ee7363ee9114176bf8ce0d9a1cdd8943`.

The raw lifetime record identifies the remaining application-owned reference as the per-window cache. It does not prove why AppKit left its helper visible. The passing dark cancellation also had split key delivery, so the evidence does not justify another Escape or changing input routing.

## Bounded ownership change

In `desktop/mouse-native/color-sampler-napi.h`, the existing next-main-queue completion turn now clears the cache only for cancelled or failed results, and only when the cached pointer is the completing request's sampler. It does so before the existing active-reference and request-reference release and before JS delivery.

Successful selections retain their existing reuse behavior. The weak window binding, replacement/close handling, single-flight refusal, completion sequencing and public AppKit call remain intact. A cancelled interaction's next request receives a fresh instance. An old completion cannot evict a replacement instance.

This is application-owned reference cleanup, not a documented AppKit dismissal API or a claim that native teardown is already fixed. The current single real Escape, actual helper disappearance, unchanged deadline and all native input/ownership gates must still pass. Production UI, functional readers and workflows are unchanged.

## Regression coverage and validation limits

The existing actual-body C++ cache model in `desktop/mouse-color-picker.test.cjs` covers successful reuse, deferred cancellation/error cleanup, fresh instance allocation, duplicate completion, and preservation of a replacement cache. Two prior retention scenarios now explicitly supply successful selections instead of default-cancelled samples. The replacement scenario restores the window object deliberately reset by the earlier weak-owner control.

V8 parsed the updated JavaScript and executed the exact cleanup statements with the existing cache helper: six controlled cases accepted; the exact parent retained cancelled/error caches and failed those two expectations; removing the pointer identity guard failed the replacement control. Receipt: OSMINOG blob `807896bece088f14df6196d5f3db27fc9a9a42ad`.

The local executor is unavailable. No Node test suite, C++ compilation or AppKit/native run is claimed here. Existing CI runs `node --test desktop/mouse-color-picker.test.cjs` as part of its established batch. Source46 remains failed; Source47 requires its full original CI proof.

API reference: https://developer.apple.com/documentation/appkit/nscolorsampler
