"""Synthetic parser fixtures only; these tests do not claim an Android run."""
import copy
import functools
import importlib.util
import math
from pathlib import Path
import struct
import unittest
import zlib


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(path))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    return module


reader = load('home62_owner', 'home62-owner-evidence.py')
legacy_png = load('home61_png', 'mouse661-android-native.py')
decode = functools.lru_cache(maxsize=16)(legacy_png.decode_compositor_png)


def uuid(index): return f'00000000-0000-0000-0000-{index:012x}'
def snap(wid, room, url='mouse://start'): return '\0'.join((wid,room,url))
def rounded(r): return [int(math.floor(v+.5)) for v in r]


def caption(index):
    return {'index':index,'text':f'Комната {index+1}','bounds':[30,150,90,166],'lineCount':1,'hasVisualOverflow':False,
            'pageBounds':[0,195,540,1060],'pagerBounds':[0,195,540,1060]}


def geometry():
    slots = [[26.5+c*169,219+r*194,176.5+c*169,394+r*194] for r in range(4) for c in range(3)]
    return {'homeWidthPx':540,'capsuleBounds':[26.5,135,514.5,195],'gridBounds':[0,195,540,1060],
            'viewportBounds':[26.5,219,514.5,1060],'slots':slots,'addressBounds':[0,1100,540,1164],
            'leftControlBounds':[26.5,1108,74.5,1156],'rightControlBounds':[466.5,1108,514.5,1156],
            'topGapPx':24,'expectedTopGapPx':24,'leftAlignmentErrorPx':0,'rightAlignmentErrorPx':0,'tolerancePx':2,
            'horizontalGapPx':19,'verticalGapPx':19,'homeTitleBounds':[257,80,283,96],
            'homeIconBounds':[247.5,102,292.5,134.5],'gradientLineBounds':[26.5,134.5,514.5,135],
            'decorativeArrows':[{'tag':'home_room_previous','bounds':[0,580,24,628],'hasClickAction':False,'role':None},
                                {'tag':'home_room_next','bounds':[516,580,540,628],'hasClickAction':False,'role':None}],
            'twelveSlotsAboveBar':True}


def png(width, height, data):
    def chunk(kind, raw): return struct.pack('>I',len(raw))+kind+raw+struct.pack('>I',zlib.crc32(kind+raw))
    rows = b''.join(b'\0'+data[y*width*4:(y+1)*width*4] for y in range(height))
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',width,height,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(rows))+chunk(b'IEND',b'')


def xml_node(name, r, package=reader.PACKAGE, clickable=False):
    a,b,c,d=rounded(r)
    return f'<node resource-id="{name}" package="{package}" bounds="[{a},{b}][{c},{d}]" visible-to-user="true" clickable="{str(clickable).lower()}" long-clickable="false"/>'


def frame(theme, g, pages):
    width,height=540,1200
    text,top,bottom = ((0xFF525151-2**32,-1,0xFFBFC9D9-2**32) if theme=='light' else
                       (0xFFF0F0F4-2**32,0xFF25262C-2**32,0xFF25262C-2**32))
    raw=bytearray(bytes((*reader.rgb(bottom),255))*(width*height))
    def set_pixel(x,y,color): raw[(y*width+x)*4:(y*width+x)*4+4]=bytes((*reader.rgb(color),255))
    for y in range(24):
        for x in range(width): set_pixel(x,y,top)
    title=g['homeTitleBounds']
    for y in range(title[1],title[3]):
        for x in range(title[0],title[2]): set_pixel(x,y,text)
    glyph_rects={'clock':[8,4,48,20],'status-icons':[440,4,520,20],'back':[130,1180,146,1196],
                 'home':[262,1180,278,1196],'recents':[396,1180,412,1196]}
    glyphs=[]; nodes=[]
    for role,r in glyph_rects.items():
        ink=-1 if theme=='dark' else -16777216
        for x in range(r[0],r[0]+16): set_pixel(x,r[1],ink)
        glyphs.append({'role':role,'resourceId':reader.GLYPHS[role],'bounds':r,'inkPixels':16})
        nodes.append(xml_node(reader.GLYPHS[role],r,reader.GLYPHS[role].split(':')[0]))
    nodes += [xml_node(tag,g[key]) for tag,key in [('home_grid','gridBounds'),('home_address_bar','addressBounds'),
              ('home_private_toggle','leftControlBounds'),('home_settings','rightControlBounds')]]
    nodes += [xml_node('home_grid_slot_'+str(i),r) for i,r in enumerate(g['slots'])]
    nodes += [xml_node('home_grid_window_'+wid,g['slots'][i]) for i,wid in enumerate(pages)]
    nodes += [xml_node(a['tag'],a['bounds']) for a in g['decorativeArrows']]
    last={'matches':True,'titleBounds':title,'titleArgb':text,'titleInkPixels':416,'gridBounds':g['gridBounds'],
          'width':width,'height':height,'uiMode':32 if theme=='dark' else 16,'densityDpi':160,'readyGlassMaterials':21,
          'statusBounds':[0,0,width,24],'navigationBounds':[0,1176,width,1200],
          'statusDarkIcons':theme=='light','navigationDarkIcons':theme=='light','glyphs':glyphs,
          'stateStable':True,'consecutiveMatchingFrames':2,'finishedElapsedMs':101}
    for prefix,area,color in [('top',last['statusBounds'],top),('bottom',last['navigationBounds'],bottom)]:
        last[prefix+'Samples']=[{'x':width-4,'y':area[1]+(area[3]-area[1])*(i*2+1)//16,'argb':color} for i in range(8)]
    first=copy.deepcopy(last); first.update(consecutiveMatchingFrames=1,finishedElapsedMs=100)
    stem='home62-owner-grid-'+theme
    tags=['home_rooms_capsule','home_glass_backdrop','home_private_toggle','home_settings']+['home_room_material_'+str(i) for i in range(5)]+['home_grid_window_'+i for i in pages]
    row={'theme':theme,'screenshot':stem+'.png','hierarchy':stem+'.xml','headerFigmaRevision':'Mouse3(1).fig',
         'headerFigmaExportSha256':reader.FIGMA_SHA,'expectedTextArgb':text,'expectedTopArgb':top,'expectedBottomArgb':bottom,
         'backgroundTolerance':16,'titleInkTolerance':18,'expectedReadyGlassMaterials':21,'attempts':[first,last],
         'lastObservedReadyGlassMaterials':21,'materialTags':tags,'passed':True,'frameCommitted':True,'matchingFrames':2,
         'readyGlassMaterials':21,'currentGlassMaterialsReady':True}
    return row,{stem+'.png':png(width,height,raw),stem+'.xml':('<hierarchy>'+''.join(nodes)+'</hierarchy>').encode()}


@functools.lru_cache(maxsize=1)
def base_fixture():
    room_ids=[uuid(100+i) for i in range(6)]
    pages=[uuid(i+1) for i in range(15)]
    base='http://127.0.0.1:12345/retained-form'
    stored=sorted([snap(uuid(30),room_ids[0])]+[snap(wid,room_ids[0],base+'?window='+str(i+1)) for i,wid in enumerate(pages)])
    transitions=[]; owned=room_ids[:1]
    sequence=[(i,i+1) for i in range(4)]+[(i,i+1) for i in range(5)]+[(i,i-1) for i in range(5,0,-1)]
    for n,(start,end) in enumerate(sequence):
        if n==4:
            owned.append(room_ids[5]); stored=sorted(stored+[snap(uuid(40),room_ids[5],base+'?legacy=6')])
        before_rooms=owned[:]; before_windows=stored[:]
        created=n<4
        if created:
            owned.append(room_ids[end]); stored=sorted(stored+[snap(uuid(30+end),room_ids[end])])
        forward=end>start
        transitions.append({'fromIndex':start,'toIndex':end,'gesture':{'start':[432 if forward else 108,627],
            'end':[108 if forward else 432,627],'steps':35,'viewport':[0,195,540,1060]},
            'beforeRoomId':before_rooms[start],'afterRoomId':owned[end], 'beforeRooms':before_rooms,'afterRooms':owned[:],
            'beforeWindows':before_windows,'afterWindows':stored[:],'createdRooms':int(created),'caption':caption(end),
            'elapsedMs':1000,'dataPreserved':True})
    g=geometry()
    proof={'schema':'mouse-home62-owner-design/v1','fixture':True,'actualNativeUi':True,'physicalPhoneVerified':False,
           'headerFigmaExportSha256':reader.FIGMA_SHA,'outerCapsuleRadiusFigmaUnits':40,'innerRoomRadiusFigmaUnits':30,
           'passed':True,'prefetchRoomCount':1,'prefetchWindowCount':1,'geometry':g,'darkGeometry':copy.deepcopy(g),
           'initialCaption':caption(0),'roomSwipes':transitions,'roomTaps':[{'index':i,'roomId':room_ids[i],'caption':caption(i)} for i in (0,4,0)],
           'legacyRoomId':room_ids[5],'legacyRoomCount':6,'legacyWindowsPreserved':True,
           'privateBoundary':{'roomIdBefore':room_ids[0],'roomIdAfter':room_ids[0],'normalWindowsBefore':stored[:],
               'normalWindowsAfter':stored[:],'pagerAbsentInPrivate':True,'privateSwipeStayedPrivate':True},
           'overflowWindowStateBefore':stored[:],'overflowWindowStateAfter':stored[:],
           'gridWindowIds':pages[:12],'overflowWindowIds':pages[12:],'selectedOverflowWindowId':pages[12],
           'overflowRows':[[24,600+i*70,516,660+i*70] for i in range(3)],
           'allWindowsPreserved':True,'bottomSettingsOpened':True,'lightAndDarkCaptured':True}
    observations=[]; files={}
    for theme in ('light','dark'):
        row,raw=frame(theme,g,pages[:12]); observations.append(row); files.update(raw)
    files['home62-owner-overflow-light.png']=files['home62-owner-grid-light.png']
    files['home62-owner-overflow-light.xml']=('<hierarchy>'+''.join(xml_node('home_overflow_window_'+wid,r) for wid,r in zip(pages[12:],proof['overflowRows']))+'</hierarchy>').encode()
    return proof,{'schema':'mouse-home62-owner-theme-frames/v1','fixture':True,'physicalPhoneVerified':False,'observations':observations,'passed':True},files


def fixture(): return copy.deepcopy(base_fixture())


class OwnerEvidence(unittest.TestCase):
    def verify(self, value):
        proof,frames,files=value
        return reader.verify_owner(proof,frames,files.__getitem__,decode)

    def refuse(self, change):
        value=fixture(); change(*value)
        with self.assertRaises((AssertionError,ValueError)): self.verify(value)

    def test_complete_raw_geometry_state_and_pixels_pass_without_mutation(self):
        value=fixture(); before=copy.deepcopy(value)
        review=self.verify(value)
        self.assertEqual(value,before)
        self.assertTrue(review['passed']); self.assertFalse(review['physicalPhoneVerified'])
        self.assertEqual((review['swipeCount'],review['roomTapCount'],review['themeCount']),(14,3,2))
        self.assertEqual(len(review['screenshots']),3)

    def test_bad_gap_alignment_and_actionable_arrows_are_refused(self):
        for mutate in (lambda g:g.update(topGapPx=1), lambda g:g['slots'][0].__setitem__(0,40),
                       lambda g:g['leftControlBounds'].__setitem__(0,2),
                       lambda g:g['decorativeArrows'][0].update(hasClickAction=True,role='Button')):
            self.refuse(lambda p,f,a:mutate(p['geometry']))

    def test_skipped_swipe_prefetch_or_changed_window_cannot_pass(self):
        self.refuse(lambda p,f,a:p['roomSwipes'].pop())
        self.refuse(lambda p,f,a:p.update(prefetchRoomCount=5))
        self.refuse(lambda p,f,a:p['roomSwipes'][3].update(createdRooms=0))
        self.refuse(lambda p,f,a:p['roomSwipes'][2]['afterWindows'].pop())
        self.refuse(lambda p,f,a:p['roomSwipes'][5]['gesture'].update(start=[432,627],end=[432,627]))

    def test_private_legacy_and_overflow_retention_use_snapshots(self):
        self.refuse(lambda p,f,a:p['privateBoundary'].update(privateSwipeStayedPrivate=False))
        self.refuse(lambda p,f,a:p['privateBoundary']['normalWindowsAfter'].pop())
        self.refuse(lambda p,f,a:p.update(legacyRoomId=uuid(999)))
        self.refuse(lambda p,f,a:p['overflowWindowStateAfter'].pop())

    def test_localized_caption_and_actual_settled_page_are_required(self):
        self.refuse(lambda p,f,a:p['roomTaps'][1]['caption'].update(text='5'))
        self.refuse(lambda p,f,a:p['roomSwipes'][0]['caption'].update(hasVisualOverflow=True))
        self.refuse(lambda p,f,a:p['roomSwipes'][0]['caption'].update(pageBounds=[10,195,550,1060]))

    def test_raw_xml_cannot_be_replaced_by_success_flags(self):
        name='home62-owner-grid-light.xml'
        self.refuse(lambda p,f,a:a.__setitem__(name,a[name].replace(b'home_grid_slot_0',b'unknown_grid_slot')))
        self.refuse(lambda p,f,a:a.__setitem__(name,a[name].replace(b'com.android.systemui:id/clock',b'unknown_clock')))
        self.refuse(lambda p,f,a:a.__setitem__(name,a[name].replace(b'clickable="false"',b'clickable="true"')))

    def test_actual_png_and_exact_current_materials_are_required(self):
        self.refuse(lambda p,f,a:f['observations'][0].update(materialTags=f['observations'][0]['materialTags'][:6]))
        self.refuse(lambda p,f,a:f['observations'][0]['attempts'][-1]['topSamples'][0].update(argb=-2))
        self.refuse(lambda p,f,a:a.__setitem__('home62-owner-grid-dark.png',a['home62-owner-grid-light.png']))
        self.refuse(lambda p,f,a:a.__setitem__('home62-owner-grid-light.png',a['home62-owner-grid-light.png'][:-1]))
        self.refuse(lambda p,f,a:f['observations'][0]['attempts'][-1].update(consecutiveMatchingFrames=1))

    def test_booleans_are_not_numeric_measurements(self):
        self.refuse(lambda p,f,a:p.update(prefetchRoomCount=True,prefetchWindowCount=True))
        self.refuse(lambda p,f,a:p['geometry'].update(homeWidthPx=True))
        self.refuse(lambda p,f,a:p['roomSwipes'][0].update(fromIndex=False))


if __name__ == '__main__': unittest.main()
