"""Recompute real CI PNGs; these tests do not claim a new native Mac run."""
import binascii
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import struct
import subprocess
import unittest
import zlib


spec = importlib.util.spec_from_file_location('avatar_pixels', Path(__file__).with_name('mouse660-avatar-pixels.py'))
pixels = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pixels)
ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / 'desktop/testfixtures/mouse659-avatar-paint'


def rewrite_chunks(raw, change):
    """Only malformed in-memory negative inputs; retained PNG files stay exact."""
    result, at = bytearray(raw[:8]), 8
    while at < len(raw):
        size = struct.unpack('>I', raw[at:at + 4])[0]
        kind, data = raw[at + 4:at + 8], raw[at + 8:at + 8 + size]
        data = change(kind, data)
        result.extend(struct.pack('>I', len(data)) + kind + data + struct.pack('>I', binascii.crc32(kind + data) & 0xffffffff))
        at += size + 12
    return bytes(result)


class ActualAvatarPaint(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cases = json.loads((FIXTURES / 'manifest.json').read_text())['cases']
        cls.manifest = json.loads((ROOT / 'shared/mouse-avatars/manifest.json').read_text())
        cls.assets = {}
        for item in cls.manifest['items']:
            raw = (ROOT / 'desktop/mouse/avatars' / item['path']).read_bytes()
            assert hashlib.sha256(raw).hexdigest() == item['sha256']
            cls.assets[item['presetId']] = {'item': item, 'raw': raw, 'image': pixels.decode_png(raw)}
        cls.captures = {}
        for case in cls.cases:
            raw = (FIXTURES / case['file']).read_bytes()
            assert hashlib.sha256(raw).hexdigest() == case['sha256']
            cls.captures[case['file']] = {'case': case, 'raw': raw, 'image': pixels.decode_png(raw)}

    def painted(self, file, preset=None):
        capture = self.captures[file]
        case = capture['case']
        asset = self.assets[preset or case['expectedPresetId']]
        return pixels.receipt(capture['image'], asset['image'], asset['item']['presetId'], asset['item']['sha256'],
                              case['rect'], case['viewport'])

    def test_real_erik_kira_and_stale_finn_frames_each_reject_every_other_catalogue_image(self):
        # Both a successful native capture and the exact previous false-positive
        # screenshot must be classified from pixels, not their rendered receipt.
        self.assertEqual(len(self.assets), 30)
        for case in self.cases:
            accepted = []
            for preset in self.assets:
                with self.subTest(file=case['file'], preset=preset):
                    proof = self.painted(case['file'], preset)
                    self.assertGreaterEqual(proof['sampleCount'], 512)
                    if proof['accepted']:
                        accepted.append(preset)
            self.assertEqual(accepted, [case['actualPresetId']])
        stale = self.painted('source9-finn-stale.png')
        self.assertFalse(stale['accepted'])
        self.assertEqual((stale['sampleCount'], stale['absoluteRgbErrorSum'], stale['p95MaxChannelError']), (1535, 219276, 148))

    def test_host_refuses_dom_and_boolean_claims_when_saved_pixels_are_stale_or_proof_is_changed(self):
        selected = self.assets['mouse-f15-kira']
        valid = self.painted('source8-kira-dark.png')
        case = self.captures['source8-kira-dark.png']['case']
        rendered = {'previewRect': case['rect'], 'viewport': case['viewport']}
        good_raw, stale_raw = self.captures['source8-kira-dark.png']['raw'], self.captures['source9-finn-stale.png']['raw']
        verify = lambda raw, proof: pixels.verify_paint(raw, selected['raw'], 'mouse-f15-kira', selected['item']['sha256'], proof, rendered)
        self.assertEqual(verify(good_raw, valid), valid)
        for raw, proof in [(stale_raw, valid), (stale_raw, {**self.painted('source9-finn-stale.png'), 'accepted': True}),
                           (good_raw, {**valid, 'absoluteRgbErrorSum': 0}), (good_raw, {**valid, 'canonicalSha256': '0' * 64}),
                           (good_raw, {**valid, 'presetId': 'mouse-m05-finn'}), (good_raw, {**valid, 'schema': True}),
                           (good_raw, {**valid, 'rect': {**valid['rect'], 'x': valid['rect']['x'] + 1}})]:
            with self.subTest(proof=proof), self.assertRaises(ValueError):
                verify(raw, proof)
        with self.assertRaises(ValueError):
            pixels.verify_paint(good_raw, selected['raw'], 'mouse-f15-kira', '0' * 64, valid, rendered)
        with self.assertRaises(ValueError):
            pixels.verify_paint(good_raw, selected['raw'], 'mouse-f15-kira', selected['item']['sha256'], valid, {})

    def test_geometry_is_bound_and_consistent_scale_preserves_physical_sample_positions(self):
        capture = self.captures['source8-kira-dark.png']
        canonical = self.assets['mouse-f15-kira']['image']
        rect, viewport = capture['case']['rect'], capture['case']['viewport']
        original = pixels.measure(capture['image'], canonical, rect, viewport)
        # The same physical pixels in a doubled-scale coordinate system. This
        # tests the mapping equation, not a claim about a new Retina capture.
        scaled = pixels.measure(capture['image'], canonical, {k: v / 2 for k, v in rect.items()},
                                {k: v / 2 for k, v in viewport.items()})
        self.assertEqual(scaled, original)
        for invalid in [None, {**rect, 'x': -1}, {**rect, 'x': 1000}, {**rect, 'width': 1, 'height': 1},
                        {**rect, 'width': 167}, {**rect, 'y': float('nan')}, {**rect, 'x': True}, {**rect, 'extra': 1}]:
            with self.subTest(rect=invalid), self.assertRaises(ValueError):
                pixels.measure(capture['image'], canonical, invalid, viewport)
        with self.assertRaises(ValueError):
            pixels.measure(capture['image'], canonical, rect, {**viewport, 'height': 600})

    def test_candidate_alpha_is_never_used_to_hide_nonmatching_sample_points(self):
        capture = self.captures['source8-kira-dark.png']
        changed = bytearray(capture['image']['data'])
        changed[3::4] = bytes([254]) * (len(changed) // 4)
        proof = pixels.measure({**capture['image'], 'data': bytes(changed)}, self.assets['mouse-f15-kira']['image'],
                               capture['case']['rect'], capture['case']['viewport'])
        original = self.painted('source8-kira-dark.png')
        self.assertEqual(proof['sampleCount'], original['sampleCount'])
        self.assertEqual(proof['absoluteRgbErrorSum'], original['absoluteRgbErrorSum'])
        self.assertEqual(proof['nonOpaqueSamples'], proof['sampleCount'])
        self.assertFalse(proof['accepted'])

    def test_javascript_and_python_agree_on_all_real_captures_templates_and_fractional_scale(self):
        script = r"""
const fs=require('node:fs'),path=require('node:path'),p=require('./desktop/mouse-660-avatar-pixels.cjs');
const base='desktop/testfixtures/mouse659-avatar-paint',cases=JSON.parse(fs.readFileSync(path.join(base,'manifest.json'))).cases;
const items=JSON.parse(fs.readFileSync('shared/mouse-avatars/manifest.json')).items;
const assets=items.map(item=>({item,decoded:p.decodePNG(fs.readFileSync(path.join('desktop/mouse/avatars',item.path)))}));
const rows=[];
for(const c of cases){const capture=p.decodePNG(fs.readFileSync(path.join(base,c.file)));
 for(const {item,decoded:canonical} of assets)rows.push({file:c.file,presetId:item.presetId,scale:1,proof:{...p.matchAvatarPixels({canonical,capture,rect:c.rect,viewport:c.viewport}),presetId:item.presetId,canonicalSha256:item.sha256}});
 const {item,decoded:canonical}=assets.find(x=>x.item.presetId===c.expectedPresetId),half=value=>Object.fromEntries(Object.entries(value).map(([key,n])=>[key,n/2]));
 rows.push({file:c.file,presetId:item.presetId,scale:2,proof:{...p.matchAvatarPixels({canonical,capture,rect:half(c.rect),viewport:half(c.viewport)}),presetId:item.presetId,canonicalSha256:item.sha256}});
}
console.log(JSON.stringify(rows));
"""
        rows = json.loads(subprocess.check_output(['node', '-e', script], cwd=ROOT, text=True, timeout=60))
        self.assertEqual(len(rows), len(self.cases) * 31)
        for row in rows:
            captured, asset = self.captures[row['file']], self.assets[row['presetId']]
            case, scale = captured['case'], row['scale']
            proof = pixels.receipt(captured['image'], asset['image'], row['presetId'], asset['item']['sha256'],
                                   {k: v / scale for k, v in case['rect'].items()},
                                   {k: v / scale for k, v in case['viewport'].items()})
            with self.subTest(file=row['file'], preset=row['presetId'], scale=scale):
                self.assertEqual(row['proof'], proof)

    def test_raw_png_reader_refuses_crc_trailing_data_unsupported_header_and_deflate_overrun(self):
        raw = self.assets['mouse-f15-kira']['raw']
        bad_crc = bytearray(raw)
        bad_crc[20] ^= 1
        changed_header = rewrite_chunks(raw, lambda kind, data: struct.pack('>I', 9000) + data[4:] if kind == b'IHDR' else data)
        # Valid CRC cannot make trailing bytes inside the deflate stream valid.
        trailing_deflate = rewrite_chunks(raw, lambda kind, data: data + b'ignored' if kind == b'IDAT' else data)
        huge_deflate = rewrite_chunks(raw, lambda kind, data: zlib.compress(b'\0' * (256 * (256 * 4 + 1) + 1)) if kind == b'IDAT' else data)
        for malformed in (bytes(bad_crc), raw[:-1], raw + b'ignored', changed_header, trailing_deflate, huge_deflate):
            with self.subTest(size=len(malformed)), self.assertRaises(ValueError):
                pixels.decode_png(malformed)

    def test_original_deadline_and_final_saved_frame_cannot_be_replaced_by_readiness_claims(self):
        good, bad = self.painted('source8-kira-dark.png'), self.painted('source9-finn-stale.png')
        observation = lambda sequence, before, after, proof: {'sequence': sequence, 'captureStartedAt': before,
            'captureEndedAt': after, 'stable': True, **{key: proof[key] for key in pixels.METRICS}}
        value = {'schema': 1, 'clock': 'Date.now milliseconds', 'startedAt': 100, 'deadlineAt': 15100, 'budgetMs': 15000, 'completedAt': 1900,
                 'attempts': 2, 'dropped': 0, 'observations': [observation(1, 200, 500, bad), observation(2, 900, 1500, good)]}
        pixels.verify_readiness(value, good)
        unstable = copy.deepcopy(value)
        unstable['observations'][0] = {**observation(1, 200, 500, good), 'stable': False, 'accepted': False}
        pixels.verify_readiness(unstable, good)
        changes = []
        for key, new in [('completedAt', 15100), ('completedAt', 15101), ('deadlineAt', 15101), ('attempts', 3), ('dropped', 1)]:
            changes.append({**value, key: new})
        for index, key, new in [(0, 'accepted', True), (1, 'sequence', 1), (1, 'captureStartedAt', 400),
                                (1, 'absoluteRgbErrorSum', good['absoluteRgbErrorSum'] + 1), (1, 'accepted', False)]:
            changed = copy.deepcopy(value)
            changed['observations'][index][key] = new
            changes.append(changed)
        for changed in changes:
            with self.subTest(value=changed), self.assertRaises(ValueError):
                pixels.verify_readiness(changed, good)


if __name__ == '__main__':
    unittest.main()

