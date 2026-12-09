"""Exact old/new predicate replay; synthetic only, never installed acceptance."""
import argparse
import ast
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import unittest


parser = argparse.ArgumentParser()
parser.add_argument('--reader', choices=('prior', 'current'), required=True)
parser.add_argument('--case', choices=('input', 'request', 'retained'), default='input')
args = parser.parse_args()
root = Path(__file__).resolve().parents[4]
test_path = root / 'tools/test_mouse665_gestures_evidence.py'
spec = importlib.util.spec_from_file_location('ledger_tests', test_path)
module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
reader_path = 'tools/mouse665-gestures-evidence.py'
prior = '7d5906f9d4b5fa8790456e718b123cf32ce7a299'
raw = subprocess.check_output(['git', 'show', prior + ':' + reader_path], cwd=root) if args.reader == 'prior' else (root / reader_path).read_bytes()
if args.reader == 'prior':
    old = ast.parse(raw)
    function = next(node for node in old.body if isinstance(node, ast.FunctionDef) and node.name == 'single_view_returns')
    exec(compile(ast.Module(body=[function], type_ignores=[]), prior + ':' + reader_path, 'exec'), module.G.__dict__)
    current = ast.parse((root / reader_path).read_bytes())
    previous_inputs = next(node for node in old.body if isinstance(node, ast.FunctionDef) and node.name == 'inputs')
    current_inputs = next(node for node in current.body if isinstance(node, ast.FunctionDef) and node.name == 'inputs')
    assert ast.dump(previous_inputs) == ast.dump(current_inputs)
print(json.dumps({'scope': 'synthetic paired reader regression; no installed/native/PNG proof', 'reader': args.reader, 'case': args.case,
                  'priorCommit': prior, 'readerSHA256': hashlib.sha256(raw).hexdigest(),
                  'sameFixtureSHA256': hashlib.sha256(test_path.read_bytes()).hexdigest()}, sort_keys=True), flush=True)
names = ('test_native_input_prefix_must_begin_at_zero_and_have_no_gaps',
         'test_retained_native_input_suffix_preserves_15_to_40_boundary',
         'test_first_suffix_input_and_next_request_bind_the_original_grid_begin')
if args.case == 'request': names = ('test_main_request_prefix_has_no_unclaimed_dispatch_between_cases',)
if args.case == 'retained':
    names = ('test_actual_four_direction_phase_ledger_requires_classic_and_following_grid_counterexample',
             'test_scope_context_ownership_and_completion_refusals',
             'test_all_native_pages_geometry_and_trusted_event_refusals',
             'test_same_held_phase_native_release_and_inertia_cannot_be_quiet_or_another_gesture',
             'test_zero_delta_dom_delivery_is_optional_but_cannot_replace_native_release')
suite = unittest.TestSuite(module.SingleGridGestureContracts(name) for name in names)
result = unittest.TextTestRunner(verbosity=2).run(suite)
raise SystemExit(0 if result.wasSuccessful() else 1)
