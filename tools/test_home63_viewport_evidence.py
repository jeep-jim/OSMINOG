"""Synthetic reader refusal cases; no Android execution or physical acceptance."""
import copy
from functools import lru_cache
import hashlib
import importlib.util
import json
import math
from pathlib import Path
import struct
import unittest
import zlib


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(file))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    return module


R = load('home63_viewport', 'home63-viewport-evidence.py')
decoder_file = 'mouse663-android-native.py' if Path(__file__).with_name('mouse663-android-native.py').exists() else 'mouse663-android-glass.py'
D = load('home63_png', decoder_file)
decode = lru_cache(maxsize=16)(D.decode_compositor_png)


def raw_json(value):
    return (json.dumps(value, sort_keys=True) + '\n').encode()


def png(w, h, header, footer, kind):
    colors = [(23, 198, 201) if kind == 'fixed' else (255, 181, 27), (174, 57, 221)]
    rows = bytearray()
    for y in range(h):
        color = (65, 90, 120)
        for box, candidate in zip((header, footer), colors):
            if box[1] <= y < box[3]: color = candidate
        rows += b'\x00' + bytes(color + (255,)) * w
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b''))


def fixture(density=1):
    proof = dict(schema=R.SCHEMA, fixture=True, physicalPhoneVerified=False, passed=True, cases=[])
    files = {}
    for orientation in ('portrait', 'landscape'):
        w, h = (400, 800) if orientation == 'portrait' else (800, 400)
        extent = min(max(h * 70 / 1280, 24 * 1.4), h / 3)
        top = math.ceil(extent); bottom = math.ceil(min(max(h * 70 / 1280, 24 * 1.4), h / 3))
        control_bottom = h-bottom-48-math.floor(10*density+.5)
        control_top = control_bottom-math.floor(48*density+.5)
        padding = math.floor(8*density+.5)
        native = dict(rootBounds=[0, 0, w, h], hostBounds=[0, 0, w, h], surfaceBounds=[0, 0, w, h],
            holderFrame=[0, 0, w, h], documentBounds=[0, top, w, h-bottom],
            addressBounds=[8, control_top-padding, w-8, control_bottom+padding],
            addressControlBounds=[80, control_top, w-80, control_bottom],
            siteControlBounds=[16, control_top, 64, control_bottom],
            windowsControlBounds=[w-64, control_top, w-16, control_bottom],
            systemTop=24, systemBottom=24, safeLeft=0, safeRight=0, topProtection=top, bottomProtection=bottom,
            endScrollGapPx=math.floor(32*density+.5), fadeExtentPx=extent, density=density,
            imeVisible=False, imeBottom=0, surfaceValid=True, sessionBound=True)
        for kind in ('fixed', 'sticky'):
            ident = orientation + '-' + kind
            row = dict(id=ident, orientation=orientation, kind=kind, swipes=1, passed=True)
            proof['cases'].append(row)
            elements = dict(header=[0, top, w, top+48], footer=[0, h-bottom-48, w, h-bottom],
                bottomNav=[0, h-bottom-48, w, h-bottom],
                viewportLayer=[0, 0, w, h-bottom], nestedSticky=[20, 100, w-20, 120], localFixed=[20, 180, 120, 200])
            styles = {key: dict(position=value, top=0) for key, value in
                      dict(header=kind, nestedSticky='sticky', localFixed='fixed', viewportLayer='fixed').items()}
            styles['bottomNav'] = dict(position=kind, bottom=0)
            image = png(w, h, elements['header'], elements['footer'], kind)
            for phase in ('initial', 'scrolled'):
                stem = 'home63-viewport-' + ident + '-' + phase
                seq = 1 if phase == 'initial' else 7
                events = []
                if phase == 'scrolled':
                    for index, key in enumerate(('header', 'footer')):
                        box = elements[key]
                        events.append(dict(sequence=index+1, target=key, isTrusted=True,
                                           clientX=(box[0]+box[2])/2, clientY=(box[1]+box[3])/2))
                before = dict(id=ident, sequence=seq, observedAtMs=seq*200, devicePixelRatio=1,
                    visualWidth=w, visualHeight=h-bottom, innerHeight=h-bottom, clientHeight=h-bottom,
                    scrollY=0 if phase == 'initial' else 120, rootPaddingTop=top,
                    rootPaddingBottom=h-control_top+native['endScrollGapPx'],
                    elements=copy.deepcopy(elements), styles=copy.deepcopy(styles),
                    clicks=dict(header=0 if phase == 'initial' else 1, footer=0 if phase == 'initial' else 1), events=events)
                after = copy.deepcopy(before); after.update(sequence=seq+1, observedAtMs=(seq+1)*200)
                value = dict(schema=R.RAW_SCHEMA, id=ident, phase=phase, native=copy.deepcopy(native),
                    domBefore=before, domAfter=after, screenshot=stem+'.png', screenshotSha256=R.digest(image))
                raw = raw_json(value); files[stem+'.json'] = raw; files[stem+'.png'] = image
                row[phase] = dict(raw=stem+'.json', rawSha256=R.digest(raw), png=stem+'.png', pngSha256=R.digest(image))
    return proof, files


def edit_raw(proof, files, mutate, case=0, phase='scrolled'):
    binding = proof['cases'][case][phase]
    value = json.loads(files[binding['raw']])
    mutate(value)
    raw = raw_json(value); files[binding['raw']] = raw; binding['rawSha256'] = R.digest(raw)


class ViewportEvidence(unittest.TestCase):
    def refuse(self, mutate):
        proof, files = fixture(); mutate(proof, files)
        with self.assertRaises((ValueError, KeyError)):
            R.verify_viewport(proof, files.__getitem__, decode)

    def test_complete_original_geometry_clicks_and_pixels_pass(self):
        proof, files = fixture(); before = copy.deepcopy(proof)
        result = R.verify_viewport(proof, files.__getitem__, decode)
        self.assertTrue(result['passed']); self.assertEqual(result['caseCount'], 4)
        self.assertEqual(len(result['captures']), 16); self.assertEqual(len(result['observations']), 8)
        self.assertEqual({row['file'] for row in result['captures']}, set(files))
        self.assertEqual(proof, before)

    def test_old_layout_schema_and_nonmatching_bottom_navigation_are_refused(self):
        self.refuse(lambda p,f:p.update(schema='mouse-home63-viewport-v1'))
        self.refuse(lambda p,f:edit_raw(p,f,lambda v:v.update(schema='mouse-home63-viewport-capture-v1')))
        self.refuse(lambda p,f:edit_raw(p,f,lambda v:v['domAfter']['styles']['bottomNav'].update(position='fixed'), case=1))
        self.refuse(lambda p,f:edit_raw(p,f,lambda v:v['domAfter']['elements']['bottomNav'].__setitem__(1,0)))

    def test_ten_dp_clearance_uses_density_and_all_actual_native_controls(self):
        proof, files = fixture(density=2)
        self.assertTrue(R.verify_viewport(proof, files.__getitem__, decode)['passed'])
        def ten_physical_instead_of_ten_dp(value):
            for key in ('addressBounds', 'addressControlBounds', 'siteControlBounds', 'windowsControlBounds'):
                value['native'][key][1] += 10; value['native'][key][3] += 10
            for key in ('domBefore', 'domAfter'):
                value[key]['rootPaddingBottom'] -= 10
        edit_raw(proof, files, ten_physical_instead_of_ten_dp)
        with self.assertRaisesRegex(ValueError, 'ten-dp'):
            R.verify_viewport(proof, files.__getitem__, decode)
        for key in ('siteControlBounds', 'windowsControlBounds'):
            self.refuse(lambda p,f,key=key:edit_raw(p,f,lambda v:v['native'][key].__setitem__(3,v['native'][key][3]+8)))

    def test_missing_duplicate_foreign_or_physical_scope_refused(self):
        for mutate in (lambda p,f:p['cases'].pop(), lambda p,f:p['cases'].__setitem__(1, copy.deepcopy(p['cases'][0])),
                       lambda p,f:p.update(physicalPhoneVerified=True), lambda p,f:p.update(passed=1),
                       lambda p,f:p['cases'][0].update(kind='fixed-and-sticky'), lambda p,f:p['cases'][0].update(swipes=0)):
            with self.subTest(mutate=mutate): self.refuse(mutate)

    def test_raw_and_png_hashes_names_and_original_bytes_are_required(self):
        for mutate in (lambda p,f:p['cases'][0]['initial'].update(rawSha256='0'*64),
                       lambda p,f:p['cases'][0]['initial'].update(pngSha256='0'*64),
                       lambda p,f:p['cases'][0]['initial'].update(raw='../foreign.json'),
                       lambda p,f:f.pop(p['cases'][0]['initial']['png']),
                       lambda p,f:f.__setitem__(p['cases'][0]['initial']['png'], b'not an original PNG')):
            with self.subTest(mutate=mutate): self.refuse(mutate)

    def test_old_native_edges_cropped_surface_or_missing_scroll_reserve_refused(self):
        edits = (lambda v:v['native'].update(topProtection=v['native']['systemTop']),
                 lambda v:v['native'].update(endScrollGapPx=0),
                 lambda v:v['native']['documentBounds'].__setitem__(3, v['native']['addressBounds'][1]-32),
                 lambda v:v['native']['surfaceBounds'].__setitem__(1, 24),
                 lambda v:v['native'].update(holderFrame=[0, 0, 399, 800]),
                 lambda v:v['native'].update(imeVisible=True),
                 lambda v:v['native'].update(surfaceValid=False))
        for edit in edits:
            with self.subTest(edit=edit): self.refuse(lambda p,f:edit_raw(p,f,edit))

    def test_boolean_and_nonfinite_measured_values_refused(self):
        for bad in (True, float('nan'), float('inf'), 10**1000, '1'):
            self.refuse(lambda p,f,bad=bad:edit_raw(p,f,lambda v:v['native'].update(density=bad)))
        self.refuse(lambda p,f:edit_raw(p,f,lambda v:v['native']['rootBounds'].__setitem__(0,False)))

    def test_offscreen_endpoints_and_repositioned_author_containers_refused(self):
        edits = (lambda v:v['domAfter']['elements']['header'].__setitem__(1,0),
                 lambda v:v['domAfter']['elements']['footer'].__setitem__(3,790),
                 lambda v:v['domAfter']['styles']['nestedSticky'].update(top=44),
                 lambda v:v['domAfter']['styles']['localFixed'].update(top=44),
                 lambda v:v['domAfter']['styles']['viewportLayer'].update(top=44),
                 lambda v:v['domAfter']['elements']['viewportLayer'].__setitem__(3,800),
                 lambda v:v['domAfter'].update(rootPaddingBottom=100))
        for edit in edits:
            with self.subTest(edit=edit): self.refuse(lambda p,f:edit_raw(p,f,edit))

    def test_synthetic_missing_duplicate_or_off_target_taps_refused(self):
        edits = (lambda v:v['domAfter']['events'][0].update(isTrusted=False),
                 lambda v:v['domAfter']['events'][0].update(target='footer'),
                 lambda v:v['domAfter']['events'][0].update(clientY=0),
                 lambda v:v['domAfter']['events'].pop(),
                 lambda v:v['domAfter']['clicks'].update(header=0),
                 lambda v:v['domAfter']['clicks'].update(header=True))
        for edit in edits:
            with self.subTest(edit=edit): self.refuse(lambda p,f:edit_raw(p,f,edit))

    def test_stale_or_unscrolled_capture_refused(self):
        edits = (lambda v:v['domAfter'].update(sequence=v['domBefore']['sequence']),
                 lambda v:v['domAfter'].update(observedAtMs=v['domBefore']['observedAtMs']+3001),
                 lambda v:v['domAfter'].update(scrollY=0))
        for edit in edits:
            with self.subTest(edit=edit): self.refuse(lambda p,f:edit_raw(p,f,edit))

    def test_consistently_rehashed_wrong_original_pixels_are_refused(self):
        def mutate(proof, files):
            binding=proof['cases'][0]['initial']; name=binding['png']
            data=png(400,800,[0,0,400,1],[0,1,400,2],'fixed')
            files[name]=data; binding['pngSha256']=R.digest(data)
            edit_raw(proof,files,lambda v:v.update(screenshotSha256=R.digest(data)),phase='initial')
        self.refuse(mutate)


if __name__ == '__main__':
    unittest.main()
