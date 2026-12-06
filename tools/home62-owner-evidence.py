#!/usr/bin/env python3
"""Independently replay Android62 Home geometry, pager state and archived pixels.

The caller binds the successful native method and its immutable source/archive.
This read-only module validates actual measurements and raw XML/PNG contents; it
never installs, captures, fabricates a run result, or changes an acceptance file.
"""
import hashlib
import json
import math
import re
import xml.etree.ElementTree as ET

FIGMA_SHA = 'a7af805b8359851624eed941281a9d68e4b1ec8dfbc45aea552d1768d7c0a5ad'
PACKAGE = 'black.mouse.home.debug'
UUID = re.compile(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}')
GLYPHS = {'clock': 'com.android.systemui:id/clock', 'status-icons': 'com.android.systemui:id/system_icons',
          'back': 'com.android.launcher3:id/back', 'home': 'com.android.launcher3:id/home',
          'recents': 'com.android.launcher3:id/recent_apps'}


def need(ok, message):
    if not ok:
        raise AssertionError('Android62 owner: ' + message)


def number(value, where, low=0, high=32768):
    need(type(value) in (int, float) and math.isfinite(value) and low <= value <= high, where + ': finite bounded number')
    return value


def integer(value, where, low=0, high=32768):
    need(type(value) is int and low <= value <= high, where + ': bounded integer')
    return value


def box(value, where):
    need(type(value) is list and len(value) == 4, where + ': four coordinates')
    for n in value:
        number(n, where)
    need(value[0] < value[2] and value[1] < value[3], where + ': empty bounds')
    return value


def w(r): return r[2] - r[0]
def h(r): return r[3] - r[1]
def close(a, b, tolerance=2): return all(abs(x-y) <= tolerance for x, y in zip(a, b))
def contains(outer, inner, tolerance=0):
    return outer[0]-tolerance <= inner[0] < inner[2] <= outer[2]+tolerance and outer[1]-tolerance <= inner[1] < inner[3] <= outer[3]+tolerance


def ids(value, where, count=None):
    need(type(value) is list and 1 <= len(value) <= 1000 and (count is None or len(value) == count), where + ': id list')
    need(all(type(v) is str and UUID.fullmatch(v) for v in value) and len(set(value)) == len(value), where + ': unique fixture UUIDs')
    return value


def windows(value, room_ids, where):
    need(type(value) is list and 1 <= len(value) <= 1000 and all(type(v) is str and len(v) <= 4096 for v in value), where + ': bounded snapshot')
    need(value == sorted(value) and len(set(value)) == len(value), where + ': stable sorted snapshot')
    result = {}
    for row in value:
        fields = row.split('\0')
        need(len(fields) == 3 and UUID.fullmatch(fields[0]) and fields[1] in room_ids, where + ': window/room identity')
        wid, room, url = fields
        need(wid not in result and (url == 'mouse://start' or re.fullmatch(r'http://127[.]0[.]0[.]1:[0-9]{1,5}/retained-form[?](window=[1-9][0-9]?|legacy=6)', url)), where + ': owned fixture URL')
        result[wid] = (room, url)
    return result


def caption(row, index, viewport=None):
    need(type(row) is dict and row.get('index') == index and row.get('text') == f'Комната {index+1}', 'localized selected caption')
    need(type(row.get('index')) is int and integer(row.get('lineCount'),'caption lines',1,1) == 1 and row.get('hasVisualOverflow') is False, 'complete one-line caption')
    box(row.get('bounds'), 'caption bounds')
    page, pager = box(row.get('pageBounds'), 'page bounds'), box(row.get('pagerBounds'), 'pager bounds')
    need(close(page, pager), 'selected room must occupy the actual pager viewport')
    if viewport is not None:
        need(close(pager, viewport), 'caption belongs to a different viewport')


def geometry(g):
    need(type(g) is dict and g.get('tolerancePx') == 2 and g.get('twelveSlotsAboveBar') is True, 'geometry scope')
    width = number(g.get('homeWidthPx'), 'home width', 200, 8192)
    capsule, grid, view, address, left, right = [box(g.get(k), k) for k in
        ('capsuleBounds', 'gridBounds', 'viewportBounds', 'addressBounds', 'leftControlBounds', 'rightControlBounds')]
    need(abs(grid[0]) <= 1 and abs(grid[2]-width) <= 1 and abs(address[2]-width) <= 1, 'full-width Home viewport')
    need(abs(capsule[0] - width*53/1080) <= 2 and abs(width-capsule[2]-width*51/1080) <= 2, 'authored capsule edges')
    slots = g.get('slots'); need(type(slots) is list and len(slots) == 12, 'twelve grid slots')
    slots = [box(r, 'slot') for r in slots]
    expected = width*48/1080
    measured = slots[0][1]-capsule[3]
    need(abs(measured-expected) <= 2 and abs(number(g.get('topGapPx'), 'top gap')-measured) <= .01 and
         abs(number(g.get('expectedTopGapPx'), 'expected top gap')-expected) <= .01, '48-unit capsule-to-grid gap')
    left_error = max(abs(capsule[0]-slots[0][0]), abs(capsule[0]-left[0]))
    right_error = max(abs(capsule[2]-slots[2][2]), abs(capsule[2]-right[2]))
    need(max(left_error, right_error) <= 2 and abs(g.get('leftAlignmentErrorPx', -1)-left_error) <= .01 and
         abs(g.get('rightAlignmentErrorPx', -1)-right_error) <= .01, 'capsule/grid/side-control alignment')
    need(grid[3] <= address[1] and contains(address, left) and contains(address, right), 'bottom controls outside the grid')
    for i, tile in enumerate(slots):
        row, col = divmod(i, 3)
        need(contains(view, tile, 1) and h(tile) > w(tile) and abs(tile[1]-slots[row*3][1]) <= 2 and
             abs(tile[0]-slots[col][0]) <= 2, 'portrait grid slot placement')
        if col: need(slots[i-1][2] < tile[0], 'horizontal tile overlap')
        if row: need(slots[i-3][3] < tile[1], 'vertical tile overlap')
    for name, actual in [('horizontalGapPx', slots[1][0]-slots[0][2]), ('verticalGapPx', slots[3][1]-slots[0][3])]:
        need(abs(number(g.get(name), name)-actual) <= .01 and abs(actual-width*38/1080) <= 2, '38-unit intertile gap')
    title, icon, line = [box(g.get(k), k) for k in ('homeTitleBounds', 'homeIconBounds', 'gradientLineBounds')]
    need(title[3] <= icon[1] and abs(w(icon)/h(icon)-90/65) < .02 and abs(icon[3]-line[1]) <= 1.1 and
         abs(line[3]-capsule[1]) <= 1.1 and close([line[0],line[2]], [capsule[0],capsule[2]], 1), 'burrow/gradient/capsule connection')
    arrows = g.get('decorativeArrows')
    need(type(arrows) is list and len(arrows) == 2 and {r.get('tag') for r in arrows} == {'home_room_previous','home_room_next'}, 'two decorative arrows')
    for row in arrows:
        box(row.get('bounds'), 'arrow bounds')
        need(row.get('hasClickAction') is False and 'role' in row and row['role'] is None, 'arrows must not be controls')
    return g


def hierarchy(raw):
    need(type(raw) is bytes and 1 <= len(raw) <= 512*1024 and b'<!DOCTYPE' not in raw and b'<!ENTITY' not in raw, 'bounded raw hierarchy')
    try: root = ET.fromstring(raw)
    except ET.ParseError as error: raise AssertionError('Android62 owner: malformed hierarchy') from error
    return list(root.iter('node'))


def xml_rect(nodes, name, package=None):
    rows = [n for n in nodes if n.get('resource-id') == name and (package is None or n.get('package') == package)]
    need(len(rows) == 1, 'raw hierarchy missing/ambiguous ' + name)
    match = re.fullmatch(r'\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\]', rows[0].get('bounds',''))
    need(match is not None, 'raw hierarchy bounds ' + name)
    return box([int(n) for n in match.groups()], name), rows[0]


def rgb(argb):
    integer(argb, 'ARGB', -(2**31), 2**31-1)
    need((argb >> 24) & 255 == 255, 'opaque captured pixel')
    return (argb >> 16 & 255, argb >> 8 & 255, argb & 255)


def pixel(image, x, y):
    integer(x, 'pixel x', 0, image['width']-1); integer(y, 'pixel y', 0, image['height']-1)
    at = (y*image['width']+x)*4
    r,g,b,a = image['data'][at:at+4]
    need(a == 255, 'opaque compositor image')
    return (r,g,b)


def argb(color): return ((255 << 24) | (color[0] << 16) | (color[1] << 8) | color[2]) - 2**32

def distance(a,b): return max(abs(x-y) for x,y in zip(a,b))

def luminance(color):
    linear = [v/255/12.92 if v/255 <= .04045 else ((v/255+.055)/1.055)**2.4 for v in color]
    return sum(a*b for a,b in zip((.2126,.7152,.0722), linear))


def verify_frame(row, g, pages, read_file, decode_png):
    theme = row.get('theme'); need(theme in ('light','dark'), 'exact frame theme')
    stem = 'home62-owner-grid-' + theme
    need(row.get('screenshot') == stem+'.png' and row.get('hierarchy') == stem+'.xml', 'exact frame names')
    # Spell the reference pigments independently; no reported expected color can
    # redefine the comparison against the actual archived screenshot.
    expected = ((0xFF525151-2**32, -1, 0xFFBFC9D9-2**32) if theme == 'light'
                else (0xFFF0F0F4-2**32, 0xFF25262C-2**32, 0xFF25262C-2**32))
    need(tuple(row.get(k) for k in ('expectedTextArgb','expectedTopArgb','expectedBottomArgb')) == expected and
         row.get('backgroundTolerance') == 16 and row.get('titleInkTolerance') == 18, 'fixed theme pigment/tolerance')
    need(row.get('headerFigmaRevision') == 'Mouse3(1).fig' and row.get('headerFigmaExportSha256') == FIGMA_SHA, 'Figma provenance')
    need(all(row.get(k) is True for k in ('passed','frameCommitted','currentGlassMaterialsReady')) and
         row.get('matchingFrames') == 2 and row.get('expectedReadyGlassMaterials') == row.get('readyGlassMaterials') == 21, 'two committed current-material frames')
    tags = ['home_rooms_capsule','home_glass_backdrop','home_private_toggle','home_settings'] + ['home_room_material_'+str(i) for i in range(5)] + ['home_grid_window_'+i for i in pages]
    need(row.get('materialTags') == tags and row.get('lastObservedReadyGlassMaterials') == 21, 'exact active21 material tags')
    attempts = row.get('attempts'); need(type(attempts) is list and 2 <= len(attempts) <= 16, 'bounded actual frame attempts')
    for n, last in enumerate(attempts[-2:],1):
        need(last.get('matches') is True and last.get('stateStable') is True and last.get('consecutiveMatchingFrames') == n, 'consecutive matching frames')
        integer(last.get('finishedElapsedMs'), 'frame elapsed', 1, 2**63-1)
    first, last = attempts[-2:]
    for key in ('width','height','uiMode','densityDpi','titleBounds','gridBounds','statusBounds','navigationBounds','titleArgb','statusDarkIcons','navigationDarkIcons','readyGlassMaterials'):
        need(first.get(key) == last.get(key), 'frame state changed: '+key)
    need(first['finishedElapsedMs'] <= last['finishedElapsedMs'], 'frame chronology')
    raw = read_file(stem+'.png'); need(type(raw) is bytes and 8 < len(raw) <= 16*1024**2, 'bounded original PNG')
    image = decode_png(raw)
    need(type(image) is dict and image.get('width') == last.get('width') and image.get('height') == last.get('height') and
         type(image.get('data')) is bytes and len(image['data']) == image['width']*image['height']*4, 'full decoded PNG dimensions')
    need(image['width'] == g['homeWidthPx'], 'frame/Home width binding')
    root = [0,0,image['width'],image['height']]
    nodes = hierarchy(read_file(stem+'.xml'))
    for tag, bounds in [('home_grid',g['gridBounds']),('home_address_bar',g['addressBounds']),('home_private_toggle',g['leftControlBounds']),('home_settings',g['rightControlBounds'])] + [('home_grid_slot_'+str(i),r) for i,r in enumerate(g['slots'])]:
        actual, node = xml_rect(nodes,tag,PACKAGE)
        need(close(actual,bounds) and node.get('visible-to-user') == 'true', 'raw UI geometry differs: '+tag)
    for i, wid in enumerate(pages):
        actual, _ = xml_rect(nodes,'home_grid_window_'+wid,PACKAGE)
        need(close(actual,g['slots'][i]), 'raw occupied tile differs')
    for arrow in g['decorativeArrows']:
        matching = [n for n in nodes if n.get('resource-id') == arrow['tag'] and n.get('package') == PACKAGE]
        # Decorative nodes may be omitted by Android accessibility. If exposed,
        # they must remain non-clickable; Compose independently records no role.
        need(len(matching) <= 1 and all(n.get('clickable') == 'false' and n.get('long-clickable') == 'false' for n in matching), 'raw arrow has click action')
    title = box(last.get('titleBounds'),'title'); need(contains(root,title) and close(title,g['homeTitleBounds']) and last.get('titleArgb') == expected[0], 'title frame binding')
    for value in title: integer(value,'title pixel bounds')
    title_ink = sum(distance(pixel(image,x,y),rgb(expected[0])) <= 18 for y in range(title[1],title[3]) for x in range(title[0],title[2]))
    need(title_ink >= 8 and title_ink == last.get('titleInkPixels'), 'raw title ink differs')
    for prefix, wanted in [('top',expected[1]),('bottom',expected[2])]:
        region = box(last.get('statusBounds' if prefix == 'top' else 'navigationBounds'),prefix)
        need(contains(root,region) and region[0] == 0 and region[2] == image['width'] and
             (region[1] == 0 if prefix == 'top' else region[3] == image['height']), 'physical system bar bounds')
        points = last.get(prefix+'Samples'); need(type(points) is list and len(points) == 8, 'eight system-edge samples')
        for i, sample in enumerate(points):
            x,y = image['width']-4, region[1]+h(region)*(2*i+1)//16
            actual = pixel(image,x,y)
            need(sample == {'x':x,'y':y,'argb':argb(actual)} and distance(actual,rgb(wanted)) <= 16, 'raw edge pigment/sample differs')
    need(last.get('statusDarkIcons') is (theme == 'light') and last.get('navigationDarkIcons') is (theme == 'light') and last.get('readyGlassMaterials') == 21, 'theme/SystemUI state')
    glyphs = last.get('glyphs'); need(type(glyphs) is list and len(glyphs) == 5 and {a.get('role') for a in glyphs} == set(GLYPHS), 'five real system glyphs')
    for glyph in glyphs:
        name = GLYPHS[glyph['role']]
        actual,node = xml_rect(nodes,name)
        region = last['statusBounds'] if glyph['role'] in ('clock','status-icons') else last['navigationBounds']
        need(glyph.get('resourceId') == name and glyph.get('bounds') == actual and contains(region,actual) and node.get('visible-to-user') == 'true', 'raw system glyph bounds')
        ink = sum(luminance(pixel(image,x,y)) > .6 if theme == 'dark' else luminance(pixel(image,x,y)) < .16
                  for y in range(actual[1],actual[3]) for x in range(actual[0],actual[2]))
        need(ink >= 8 and ink == glyph.get('inkPixels'), 'actual system glyph ink differs')
    return {'name':stem+'.png','width':image['width'],'height':image['height'],'size':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}


def verify_owner(proof, theme_frames, read_file, decode_png):
    need(type(proof) is dict and len(json.dumps(proof).encode()) <= 1024*1024, 'bounded owner proof')
    need(proof.get('schema') == 'mouse-home62-owner-design/v1' and proof.get('fixture') is True and proof.get('actualNativeUi') is True and
         proof.get('physicalPhoneVerified') is False and proof.get('passed') is True, 'exact successful fixture scope')
    need(proof.get('headerFigmaExportSha256') == FIGMA_SHA and proof.get('outerCapsuleRadiusFigmaUnits') == 40 and
         proof.get('innerRoomRadiusFigmaUnits') == 30, 'retained Figma/radius metadata')
    light, dark = geometry(proof.get('geometry')), geometry(proof.get('darkGeometry'))
    need(light == dark, 'theme switch changed owner geometry')
    pages = ids(proof.get('gridWindowIds'),'grid windows',12); overflow = ids(proof.get('overflowWindowIds'),'overflow windows',3)
    need(len(set(pages+overflow)) == 15 and proof.get('selectedOverflowWindowId') == overflow[0], 'exact12+3 window identity')
    need(integer(proof.get('prefetchRoomCount'),'prefetch rooms',1,1) == integer(proof.get('prefetchWindowCount'),'prefetch windows',1,1), 'prefetch must not create stored data')
    caption(proof.get('initialCaption'),0,light['gridBounds'])
    transitions = proof.get('roomSwipes')
    expected = [(i,i+1) for i in range(4)] + [(i,i+1) for i in range(5)] + [(i,i-1) for i in range(5,0,-1)]
    need(type(transitions) is list and len(transitions) == len(expected), 'fourteen actual pager transitions')
    previous_rooms = previous_windows = None
    for n,(row,(start,end)) in enumerate(zip(transitions,expected)):
        need(type(row) is dict and row.get('fromIndex') == start and row.get('toIndex') == end and row.get('dataPreserved') is True, 'swipe order/scope')
        before = ids(row.get('beforeRooms'),'before rooms'); after = ids(row.get('afterRooms'),'after rooms')
        old = windows(row.get('beforeWindows'),before,'before windows'); new = windows(row.get('afterWindows'),after,'after windows')
        created = 1 if n < 4 else 0
        need(row.get('createdRooms') == created and len(after) == len(before)+created and after[:len(before)] == before and
             len(new) == len(old)+created and all(new.get(k) == v for k,v in old.items()), 'swipe changed stored data or prefetched an extra room')
        need(row.get('beforeRoomId') == before[start] and row.get('afterRoomId') == after[end], 'actual room IDs disagree with swipe')
        if created:
            added = set(new)-set(old)
            need(len(added) == 1 and new[next(iter(added))] == (after[end],'mouse://start'), 'new room must add exactly one empty window')
        if previous_rooms is not None and n != 4:
            need(before == previous_rooms and old == previous_windows, 'discontinuous pager snapshots')
        if n == 0:
            need(len(before) == 1 and len(old) == 16 and all(wid in old and old[wid][0] == before[0] and old[wid][1].endswith('?window='+str(i+1)) for i,wid in enumerate(pages+overflow)), 'seeded15-page room')
        if n == 4:
            need(len(before) == 6 and before[:5] == previous_rooms and before[5] == proof.get('legacyRoomId') and
                 len(old) == len(previous_windows)+1 and all(old.get(k) == v for k,v in previous_windows.items()), 'existing sixth-room fixture boundary')
            added = set(old)-set(previous_windows)
            need(len(added) == 1 and old[next(iter(added))][0] == before[5] and old[next(iter(added))][1].endswith('?legacy=6'), 'legacy sixth window identity')
        gesture = row.get('gesture'); need(type(gesture) is dict and gesture.get('steps') == 35, 'real gesture metadata')
        viewport = box(gesture.get('viewport'),'swipe viewport'); need(close(viewport,light['gridBounds']), 'swipe outside grid')
        forward = end > start
        x1 = viewport[0]+w(viewport)*(4 if forward else 1)//5
        x2 = viewport[0]+w(viewport)*(1 if forward else 4)//5
        y = (viewport[1]+viewport[3])//2
        need(gesture.get('start') == [x1,y] and gesture.get('end') == [x2,y], 'gesture direction/coordinates')
        integer(row.get('fromIndex'),'swipe from',0,5); integer(row.get('toIndex'),'swipe to',0,5)
        integer(row.get('createdRooms'),'created rooms',0,1)
        integer(row.get('elapsedMs'),'swipe elapsed',1,2**63-1)
        caption(row.get('caption'),end,light['gridBounds'])
        previous_rooms, previous_windows = after, new
    taps = proof.get('roomTaps'); need(type(taps) is list and len(taps) == 3, 'three room taps')
    for row,index in zip(taps,(0,4,0)):
        need(row.get('index') == index and row.get('roomId') == previous_rooms[index], 'tap room identity')
        caption(row.get('caption'),index,light['gridBounds'])
    need(proof.get('legacyRoomCount') == 6 and proof.get('legacyWindowsPreserved') is True, 'legacy room retention')
    private = proof.get('privateBoundary'); need(type(private) is dict and private.get('pagerAbsentInPrivate') is True and private.get('privateSwipeStayedPrivate') is True and
        private.get('roomIdBefore') == private.get('roomIdAfter') == previous_rooms[0], 'private room boundary')
    for key in ('normalWindowsBefore','normalWindowsAfter'):
        need(windows(private.get(key),previous_rooms,key) == previous_windows, 'private gesture altered normal windows')
    for key in ('overflowWindowStateBefore','overflowWindowStateAfter'):
        need(windows(proof.get(key),previous_rooms,key) == previous_windows, 'overflow selection altered stored windows')
    need(all(proof.get(k) is True for k in ('allWindowsPreserved','bottomSettingsOpened','lightAndDarkCaptured')), 'retained native controls')
    need(type(theme_frames) is dict and theme_frames.get('schema') == 'mouse-home62-owner-theme-frames/v1' and theme_frames.get('fixture') is True and
         theme_frames.get('physicalPhoneVerified') is False and theme_frames.get('passed') is True, 'owner frame scope')
    observations = theme_frames.get('observations'); need(type(observations) is list and [r.get('theme') for r in observations] == ['light','dark'], 'both exact owner themes')
    shots = [verify_frame(row,light if row['theme'] == 'light' else dark,pages,read_file,decode_png) for row in observations]
    need(shots[0]['sha256'] != shots[1]['sha256'], 'two theme labels cannot reuse one PNG')
    overflow_name = 'home62-owner-overflow-light'
    image_raw = read_file(overflow_name+'.png'); image = decode_png(image_raw)
    need((image['width'],image['height']) == (shots[0]['width'],shots[0]['height']), 'overflow screen size')
    nodes = hierarchy(read_file(overflow_name+'.xml'))
    rows = proof.get('overflowRows'); need(type(rows) is list and len(rows) == 3, 'three overflow rows')
    for i,(wid,bounds) in enumerate(zip(overflow,rows)):
        bounds = box(bounds,'overflow row'); actual,node = xml_rect(nodes,'home_overflow_window_'+wid,PACKAGE)
        need(actual == bounds and node.get('visible-to-user') == 'true' and w(bounds)>2*h(bounds), 'actual compact overflow row')
        if i: need(rows[i-1][3] <= bounds[1], 'overflow row overlap')
    need({n.get('resource-id') for n in nodes if n.get('resource-id','').startswith('home_overflow_window_')} == {'home_overflow_window_'+i for i in overflow}, 'overflow includes a first12 page')
    shots.append({'name':overflow_name+'.png','width':image['width'],'height':image['height'],'size':len(image_raw),'sha256':hashlib.sha256(image_raw).hexdigest()})
    return {'schema':'mouse-home62-owner-review/v1','passed':True,'physicalPhoneVerified':False,
            'swipeCount':14,'roomTapCount':3,'gridWindowCount':12,'overflowWindowCount':3,'themeCount':2,
            'geometryVerified':True,'decorativeArrowsVerified':True,'pagerStatePreserved':True,'privateBoundaryVerified':True,
            'currentMaterialFramesVerified':True,'rawSystemGlyphsVerified':True,'screenshots':shots}
