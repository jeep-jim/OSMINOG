# Mac65: complete same-room gesture ledgers

This follow-up is limited to the independent Python reader and its existing
synthetic test file, based on `7d5906f9d4b5fa8790456e718b123cf32ce7a299`.
The installed producer, native input, deadlines, scenarios and pixel checks are
unchanged. No installed Mac or physical-device result is claimed here.

The four calibration/post groups now consume exactly one contiguous input
prefix starting at index zero. The remaining input count retains the previous
15–40 bound; its first row must equal the original `pageGesture.begin`. The
global 128-input bound remains unchanged. Four main-process request ranges
also start at zero and touch without gaps; the existing next-request binding
and actual room-switch result checks remain required.

The default synthetic fixture models the producer's 17 retained inputs: eight
page-gesture inputs, Nora open/close, Nora-wheel open/calibration/input/close,
lock begin/cancel, and privacy open. It retains the following main-request
index and renderer result. Separate 15/40 count-boundary controls exercise only
the ledger predicates, not complete installed scenarios.

## Focused verification

`paired-ledger-replay.py` executes the actual prior `single_view_returns`
function from Git or the current function with the same test fixture. The
prior `inputs` function is checked for exact AST equality before replay.

- Prior input replay: three tests, five expected assertion failures. The prior
  reader accepts a leading input, an inter-case input, suffix counts 14/41,
  and a later `began` substituted for the first suffix input.
- Prior request replay: one test, one expected assertion failure. The prior
  reader accepts an additional main-process request between cases.
- Final current code: four focused regressions and five retained tests pass.
  There are nine distinct successful tests, with no skips. The initial
  three-test success log is preserved as an intermediate result and is not
  added again to that count.

The original peer HOLD, both counterexample scripts, and their original JSON
results are retained byte for byte. The scripts with hardcoded peer output
paths are archival originals; use `paired-ledger-replay.py` for replay.

The executable replay commands are:

```sh
python -B docs/desktop/evidence/mouse665-source19-mac-grid-ledger/paired-ledger-replay.py --reader prior --case input
python -B docs/desktop/evidence/mouse665-source19-mac-grid-ledger/paired-ledger-replay.py --reader prior --case request
python -B docs/desktop/evidence/mouse665-source19-mac-grid-ledger/paired-ledger-replay.py --reader current --case input
python -B docs/desktop/evidence/mouse665-source19-mac-grid-ledger/paired-ledger-replay.py --reader current --case request
python -B docs/desktop/evidence/mouse665-source19-mac-grid-ledger/paired-ledger-replay.py --reader current --case retained
```

The two prior commands intentionally return 1. Their failures demonstrate the
old acceptance gap; they are not failures of an installed build. The full
suite, native app, OS input and screenshots were not executed by this follow-up.
