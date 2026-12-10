# Mouse 6.0.65 macOS — Source46: document-test source paths

Parent: `cb42ea5353c46b002b74cfa02b5dd5baabe4e189` (Source45).

Source45 run `48439050450/1` failed in renderer job `148785521778`, step 4, before the native job. The completed workflow log is preserved as OSMINOG blob `8584922137fd44213be820dafaee98182a6c7b31`. At preparation time, the redirected document test log is still being retrieved; no exact inner error is inferred from the outer job result.

The workflow invokes `node --test desktop/mouse-document-drop.test.cjs ...` from the repository root. The four new foreground regression groups read `mouse-665-documents-smoke.cjs` using a path relative to the process working directory, although the source is in `desktop/`.

This change resolves those four reads through the existing `path.join(__dirname, ...)` import. The test file's own directory now determines the source path for both repository-root and desktop-directory invocations. No assertions, fixtures, product code, document driver, workflow, acceptance thresholds or deadlines change. Source45's foreground implementation remains exact.

Validation: exact four-expression replacement, unchanged pre-Source45 test prefix, and V8 syntax compilation were checked. Node/Python/native suites were not executed in the unavailable local environment. Existing CI will execute the real repository-root command. Source45 remains failed; Source46 and publication are pending.
