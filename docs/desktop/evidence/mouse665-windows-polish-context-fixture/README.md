# Windows Appearance/CSS observer: bind the live view controller dependency

Base `73ecf5d1a6d61be4b9db24b8ee6463084bc28de2`; one changed test file.

Original whole attempt2 remains failed. Its 364 Python test methods generated 221 failure events including subtests, across five methods. Every failure block contains `ReferenceError: desktopUI is not defined`. Full originals are preserved by docs-only commit `0c04279460df576de7192bba8cce77c478216708`; the exact first traceback, summary and failure index are copied here.

The production dependency entered with `67c1d7229fc3e9bc124e56b3e51646ae898d38c0`: actual `syncView()` updates the view mode/button and then calls `desktopUI.gesture.sync()`. Production declares the lexical controller, assigns `createMouseDesktopUI`, and returns its gesture. The CSS observer fixture extracted the new function without that binding. The original production diff is retained.

The fixture now supplies a recording gesture dependency. Actual `syncView()` must call it exactly once after the model, body/root view modes and return-button visibility are consistent. The real function, Appearance application, CSS declarations and exported chrome observer still run. No native gesture is simulated or accepted. Missing notification and notification moved before the DOM update are explicit in-memory-source negative controls.

All previous method bodies and assertions remain byte-identical, including all 53 mutations across four theme/mode pairs (212 cases), six scope controls, hover checks and retained historical counterexamples. Runtime, reader, workflow, input/deadline and paint criteria are unchanged. The existing test file is already in the 2202-source fingerprint; the other 2201 hashes remain exact.

Focused verification is deliberately reported as two original logs: the first command passed all five previously failing methods, but its sixth selection failed to load because the new test had been appended to a neighbouring class. That failed log remains unchanged. Only the new method was moved into the intended class, then its two negative controls passed in a one-method run. The five original methods were not repeated. These are six verified methods across the two runs, not a fabricated single six-method passing log. No complete preflight or installed Windows verification was repeated.
