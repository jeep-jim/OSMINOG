# Mouse AI — Apple system model, 6.0.168

The opt-in panel uses only Apple SystemLanguageModel (macOS 26+ and ready Apple Intelligence) for general planning. No HTTP inference, model weights, model downloader, separate installer or Mouse infrastructure. The system's Apple resources must already be ready; Mouse never enables them or requests downloads. Trusted Home grant remains the only action authority with explicit task and mutation approval, revocation, private pages excluded, and checked post-action state.

Russian dictation uses the already bundled, hash-pinned Vosk model in the existing Mouse app's voice runtime, without an additional install. The new recorded-input mode does not change the wake-word listener. English can use Apple Speech only when on-device recognition is supported and required. Speech output uses only installed system voices. Russian model prompts use a supported Russian locale or existing local Translation resources; absent both, only a limited set of explicit Russian commands is normalized to English; general Russian conversation is not guaranteed.

The minimum system-model bridge speaks text, DOM and OCR, not image pixels. Coordinate actions are disabled without a real image-aware model. The UI reports these limitations. If system readiness is absent, start is disabled. No silent cloud fallback.

Release uses existing macOS 6.0.167 upgrade checks, native code signature, packaged-probe test, bundled Russian synthetic voice round-trip, and Home permission/regression tests. Actual model action fixture is run when available on the CI Mac; the unavailable branch must refuse startup. A passed unavailable check is not evidence of real model inference. User-device validation is required before calling Mouse AI generally ready.
