#!/usr/bin/env python3
"""Synthetic refusal fixtures for the Windows65 reader, never native acceptance."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import struct
import subprocess
import tempfile
import unittest
import zlib

spec = importlib.util.spec_from_file_location('windows_colors_reader', Path(__file__).with_name('mouse665-windows-colors-evidence.py'))
R = importlib.util.module_from_spec(spec)
spec.loader.exec_module(R)
SOURCE = {'sha':'a'*40,'runId':'123456','attempt':'1'}
PACKAGE = {'name':'Mouse-Browser-6.0.65-Windows-x64.exe','size':123456789,'sha256':'b'*64}
OWNER = {'x':0,'y':0,'width':1008,'height':760}
EXTERNAL = {'x':1024,'y':32,'width':256,'height':256}
POINT = {'x':1056,'y':64}
LOUPE = {'x':1080,'y':88,'width':146,'height':170}
SCREEN = {'x':0,'y':0,'width':1280,'height':900}


def idle():
    return {'schema':1,'source':'Win32/GDI','coordinateSpace':'physical-screen-pixels','pid':12,'threadId':34,'owner':'100','ownerBounds':copy.deepcopy(OWNER),
            'foreground':'100','captureWindow':'0','active':False,'ready':False,'requestSerial':0,'completedSerial':0,'popup':'0','popupExists':False,'popupVisible':False,
            'popupBounds':{'x':0,'y':0,'width':0,'height':0},'loupeBounds':{'x':0,'y':0,'width':0,'height':0},
            'disposition':'idle','reason':'','completedAt':0,'settledAt':0,'snapshotBounds':{'x':0,'y':0,'width':0,'height':0},'snapshotBytes':0,
            'snapshotAt':0,'presentedAt':0,'mouseDowns':0,'mouseUps':0,'escapeKeys':0,'paints':0,'at':1,'pointer':{'x':11,'y':11},'samplePoint':{'x':0,'y':0},'sampleHex':'#000000'}


def active(base, at):
    value = copy.deepcopy(base)
    value.update(active=True,ready=True,popupExists=True,popupVisible=True,requestSerial=base['requestSerial']+1,
                 popup=str(300+base['requestSerial']),snapshotBounds=copy.deepcopy(SCREEN),popupBounds=copy.deepcopy(SCREEN),
                 loupeBounds=copy.deepcopy(LOUPE),snapshotBytes=1280*900*4,snapshotAt=at-5,presentedAt=at-4,paints=2,
                 mouseDowns=0,mouseUps=0,escapeKeys=0,at=at,pointer=copy.deepcopy(POINT),samplePoint=copy.deepcopy(POINT),sampleHex='#397AC5')
    value['foreground']=value['captureWindow']=value['popup']
    return value


def finished(before, at, disposition):
    value=copy.deepcopy(before)
    value.update(active=False,ready=False,popupExists=False,popupVisible=False,captureWindow='0',foreground='100',completedSerial=value['requestSerial'],
                 disposition=disposition,reason='left-button-up' if disposition=='selected' else 'escape',completedAt=at-5,settledAt=at-3,at=at,
                 mouseDowns=1 if disposition=='selected' else 0,mouseUps=1 if disposition=='selected' else 0,escapeKeys=0 if disposition=='selected' else 1,
                 popupBounds={'x':0,'y':0,'width':0,'height':0},loupeBounds={'x':0,'y':0,'width':0,'height':0})
    return value


def pages():
    values=[]
    for index in range(2):
        box={'x':index*507,'y':50,'width':501,'height':670};url='http://127.0.0.1:1234/'+str(index)
        values.append({'id':'page'+str(index),'webContentsId':index+2,'url':url,'bounds':box,'parentBounds':None,'cachedBounds':copy.deepcopy(box),
                       'visible':True,'parentVisible':True,'attached':True,'zoom':1,
                       'page':{'url':url,'timeOrigin':1000+index,'width':501,'height':670,'scrollX':0,'scrollY':17}})
    return {'model':{'tree':{'axis':'x','a':{'id':'p1'},'b':{'id':'p2'},'ratio':.5},'slots':{'p1':'page0','p2':'page1'},'active':'p1','classic':''},
            'ids':['page0','page1'],'order':['page0','page1'],'pages':values}


def settings(theme):
    return {'open':True,'theme':theme,'appearance':{'surfaces':{theme:{'top':{'mode':'solid','color':'#102030','endColor':'#000000','angle':0,'opacity':100}}}},
            'page':'surfaces','scrollTop':220,'scrollHeight':1100,'clientHeight':650,'rect':{'x':200,'y':50,'width':700,'height':650},
            'pickerHint':{'text':'','height':0,'gap':7},'pickerDisabled':False,
            'picking':False,'visibility':'visible','dimDisplay':'block','fields':[{'id':'surface-top-color-value','value':'#102030'}],'pickerFocused':False}


def observation(native, ui):
    return {'native':copy.deepcopy(native),'settings':copy.deepcopy(ui),'grid':pages(),'at':native['at']+1}


def make_png(width,height,color,loupe=None):
    row=bytes(color)*width;rows=[bytearray(row) for _ in range(height)]
    if loupe:
        for y in range(loupe['y'],loupe['y']+loupe['height']):
            for x in range(loupe['x'],loupe['x']+loupe['width']):
                rows[y][x*4:x*4+4]=bytes([24,28,36,255])
    def chunk(name,data):
        return struct.pack('>I',len(data))+name+data+struct.pack('>I',zlib.crc32(name+data)&0xffffffff)
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',width,height,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(b''.join(b'\0'+row for row in rows)))+chunk(b'IEND',b'')


def full_fixture(directory):
    inspected={name:'c'*64 for name in R.FILES if name!='mouse-platform.node'}
    installed={'pid':12,'profile':'C:\\owned\\profile','appPath':'C:\\owned\\app\\resources\\app.asar','executable':'C:\\owned\\app\\Mouse Browser.exe',
               'sourceFileHashes':inspected,'nativeAddon':{'name':'mouse-platform.node','size':1000,'sha256':'d'*64}}
    report={'schema':1,'version':'6.0.65','platform':'win32','arch':'x64','pid':12,'actualInstalled':True,'fixtureOnly':True,'physicalUserDeviceVerified':False,'passed':True,
            'source':SOURCE,'execution':SOURCE,'package':PACKAGE,'profile':installed['profile'],'installed':{key:installed[key] for key in ('appPath','executable')},
            'files':{name:{'size':1000,'sha256':'d'*64 if name=='mouse-platform.node' else 'c'*64} for name in R.FILES},
            'initial':{'bounds':OWNER,'model':{'theme':'light','appearance':{}}},'restored':{'bounds':OWNER,'model':{'theme':'light','appearance':{}}},
            'releaseControl':{'id':'mouse664-color-restore','type':'button','formAssociated':False},
            'fixture':{'pid':12,'webContentsId':8,'windowHandle':'200','bounds':EXTERNAL,'physicalBounds':EXTERNAL,'point':POINT,'dipPoint':POINT,'color':'#397AC5','url':'data:text/html;charset=utf-8,owned','sandbox':True},
            'themes':[],'captures':[],'inputs':[]}
    def input_row(selector,at):
        row={'source':'User32','selector':selector,'point':{'x':100,'y':100},'at':at,'posted':True,'events':[{'trusted':True,'at':at+1,'target':True}]}
        report['inputs'].append(row);return row
    def image(theme,stage,box,at,loupe=False):
        name='mouse-665-windows-colors-'+theme+'-'+stage+'.png'
        ink={**LOUPE,'x':LOUPE['x']-EXTERNAL['x'],'y':LOUPE['y']-EXTERNAL['y']} if loupe else None
        data=make_png(box['width'],box['height'],[57,122,197,255],ink);(directory/name).write_bytes(data)
        row={'name':name,'size':len(data),'sha256':hashlib.sha256(data).hexdigest(),'source':'Windows desktopCapturer screen crop','backend':'desktopCapturer','pid':12,'at':at,
             'bounds':copy.deepcopy(box),'physicalBounds':copy.deepcopy(box),'display':{'id':1,'bounds':SCREEN,'physicalBounds':SCREEN,'scaleFactor':1},
             'sourcePixelSize':{'width':1280,'height':900},'sourceSha256':'f'*64,'cropPixels':copy.deepcopy(box),'width':box['width'],'height':box['height']}
        report['captures'].append(row);return row
    previous=idle()
    for index,theme in enumerate(('dark','light')):
        at=100+index*200;base=copy.deepcopy(previous);base['at']=at;ui=settings(theme)
        row={'theme':theme,'passed':True,'baseline':observation(base,ui),'expectedHex':'#397AC5','externalBaseline':image(theme,'external-baseline',EXTERNAL,at+1)}
        for selector in ('#settings-button','[data-settings-page="surfaces"]','[data-surface="top"][data-surface-mode="solid"]'):input_row(selector,at-10)
        for offset,disposition,stage in ((10,'selected','select'),(60,'cancelled','cancel')):
            baseline=copy.deepcopy(base);baseline['at']=at+offset;shown=active(baseline,at+offset+10);before=copy.deepcopy(shown);before['at']+=10
            pending={**copy.deepcopy(ui),'picking':True,'visibility':'hidden','dimDisplay':'none','pickerFocused':False,'pickerDisabled':True}
            pending.update(scrollHeight=1100,pickerHint={'text':'','height':0,'gap':7})
            after=finished(before,at+offset+40,disposition);after_ui=copy.deepcopy(ui);after_ui['pickerFocused']=True
            after_ui.update(scrollHeight=1100,pickerHint={'text':'','height':0,'gap':7})
            if disposition=='selected':
                after_ui.update(scrollHeight=1121,pickerHint={'text':'Цвет выбран','height':14,'gap':7})
                after_ui['appearance']['surfaces'][theme]['top']['color']='#397AC5';after_ui['fields'][0]['value']='#397AC5'
            row[disposition]={'baseline':observation(baseline,ui),'open':input_row('[data-surface="top"][data-surface-pick="color"]',baseline['at']+1),
                              'shown':shown,'pointer':{'source':'User32','point':POINT,'dipPoint':POINT,'at':shown['at']+1,'result':{'warpResult':0,'postAccess':True}},
                              'before':observation(before,pending),'image':image(theme,stage,EXTERNAL,before['at']-1,True),
                              'input':{'source':'User32','kind':'click' if disposition=='selected' else 'ESC','point':POINT if disposition=='selected' else None,'at':before['at']+1,'posted':True},
                              'after':observation(after,after_ui),'externalClicks':[],'passed':True}
            base,ui=after,after_ui
        row['restoredImage']=image(theme,'restored',OWNER,at+110);input_row('#settings-dialog .settings-close',at+111)
        before=copy.deepcopy(base);before['at']=at+120;after=copy.deepcopy(before);after['at']=at+130;after['pointer']={'x':114,'y':94}
        closed={**copy.deepcopy(ui),'open':False}
        row['release']={'before':observation(before,closed),'after':observation(after,closed),'pageId':'page0',
                        'input':{'source':'User32','coordinateSpace':'electron-screen-dip','point':{'x':114,'y':94},'physicalPoint':{'x':114,'y':94},'at':at+125,'posted':True},
                        'events':[{'trusted':True,'at':at+126}]}
        report['themes'].append(row);previous=after
    (directory/'mouse-665-windows-colors.json').write_text(json.dumps(report))
    return report,installed


class WindowsColorEvidenceTests(unittest.TestCase):
    def test_picker_status_row_and_disabled_control_are_bound_without_moving_the_view(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            report, _ = full_fixture(root)
            case = report['themes'][0]
            script = '''const assert=require('node:assert/strict');
const F=require('./mouse-665-windows-color-smoke.cjs').fixtures;
const sample=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
for(const name of ['selected','cancelled']){
 const row=sample[name],base=row.baseline.settings,active=row.before.settings,after=row.after.settings,selecting=name==='selected';
 F.pendingSettings(base,active,selecting);
 assert.throws(()=>F.pendingSettings(base,{...active,pickerFocused:true},selecting));
 assert.throws(()=>F.pendingSettings(base,{...active,pickerDisabled:false},selecting));
 const restore=s=>F.restoredSettings(base,s,'dark',selecting?'#397AC5':null);
 restore(after);
 for(const delta of [{scrollTop:1},{scrollHeight:after.scrollHeight+1},{pickerFocused:false},{pickerDisabled:true},{pickerHint:base.pickerHint}])
  assert.throws(()=>restore({...after,...delta}));
}'''
            subprocess.run(['node', '-e', script], cwd=Path(__file__).resolve().parents[1]/'desktop',
                           input=json.dumps(case).encode(), check=True)
            for name in ('selected', 'cancelled'):
                row = case[name]
                before, after = row['baseline']['settings'], row['after']['settings']
                color = '#397AC5' if name == 'selected' else None
                R.settings(before, after, 'dark', color)
                for change in ({'scrollTop':0}, {'scrollHeight':after['scrollHeight']+1}, {'pickerHint':before['pickerHint']},
                               {'pickerFocused':False}, {'pickerDisabled':True}, {'theme':'light'}):
                    with self.assertRaises(ValueError):
                        R.settings(before, {**after, **change}, 'dark', color)

    def test_installed_color_probe_fingerprints_the_actual_packaged_settings(self):
        tree = Path(__file__).resolve().parents[1]
        desktop = tree / 'desktop'
        probe = json.loads(subprocess.check_output(
            ['node', '-e', "console.log(JSON.stringify(require('./mouse-665-windows-color-smoke.cjs').fixtures.FILES))"],
            cwd=desktop))
        self.assertCountEqual(probe, R.FILES)
        sources = {'desktop/' + name for name in probe if name != 'mouse-platform.node'}
        self.assertFalse(sources - set(R.C.packaged_source_files(tree)))
        html = (desktop / 'mouse/index.html').read_text(encoding='utf-8')
        for name in ('settings-panel.js', 'settings-glass.css', 'settings-overlay.js', 'settings-overlay.css'):
            self.assertIn('mouse/' + name, probe)
            self.assertIn(('src=' if name.endswith('.js') else 'href=') + '"' + name + '"', html)

    def test_complete_synthetic_evidence_recomputes_raw_pixels_and_exact_native_sequence(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory=Path(temporary);report,installed=full_fixture(directory)
            result=R.verify(directory,SOURCE,SOURCE,PACKAGE,installed)
            self.assertEqual(result['rawPNGs'],8)
            self.assertEqual([row['theme'] for row in result['themes']],['dark','light'])
            self.assertTrue(all(all(n>0 for n in row['visibleLoupeChangedPixels']) for row in result['themes']))
            wrong=copy.deepcopy(installed);wrong['nativeAddon']['sha256']='e'*64
            with self.assertRaises(ValueError):R.verify(directory,SOURCE,SOURCE,PACKAGE,wrong)
            report['source']={**SOURCE,'sha':'f'*40};(directory/'mouse-665-windows-colors.json').write_text(json.dumps(report))
            with self.assertRaises(ValueError):R.verify(directory,SOURCE,SOURCE,PACKAGE,installed)

    def test_active_picker_refuses_early_input_missing_capture_foreign_owner_or_wrong_physical_point(self):
        base=idle();base['at']=10;value=active(base,20);R.active(value,base,POINT)
        changes=[lambda v:v.update(active=False),lambda v:v.update(popupVisible=False),lambda v:v.update(captureWindow='0'),lambda v:v.update(foreground='200'),
                 lambda v:v.update(pid=99),lambda v:v.update(threadId=99),lambda v:v.update(requestSerial=2),lambda v:v.update(mouseDowns=1),
                 lambda v:v.update(snapshotAt=5),lambda v:v['samplePoint'].update(x=0),lambda v:v['snapshotBounds'].update(width=1)]
        for index,change in enumerate(changes):
            other=copy.deepcopy(value);change(other)
            with self.subTest(index=index),self.assertRaises(ValueError):R.active(other,base,POINT)

    def test_finish_requires_actual_current_disposition_complete_click_and_destroyed_popup(self):
        base=idle();base['at']=10;before=active(base,20)
        for disposition in ('selected','cancelled'):
            value=finished(before,40,disposition);R.finished(value,before,disposition,25)
            changes=[lambda v:v.update(popupExists=True),lambda v:v.update(captureWindow=before['popup']),lambda v:v.update(completedSerial=0),
                     lambda v:v.update(settledAt=0),lambda v:v.update(completedAt=24),lambda v:v.update(sampleHex='#000000'),
                     lambda v:v.update(mouseDowns=2),lambda v:v.update(escapeKeys=2),lambda v:v.update(disposition='selected' if disposition=='cancelled' else 'cancelled')]
            for index,change in enumerate(changes):
                other=copy.deepcopy(value);change(other)
                with self.subTest(disposition=disposition,index=index),self.assertRaises(ValueError):R.finished(other,before,disposition,25)

    def test_grid_accepts_only_full_identity_clip_and_keeps_all_page_lifecycle_fields(self):
        original=pages();wrapped=copy.deepcopy(original)
        for page in wrapped['pages']:
            page['parentBounds']=copy.deepcopy(page['bounds']);page['bounds'].update(x=0,y=0)
        self.assertEqual(R.grid(original),R.grid(wrapped))
        for change in (lambda p:p['parentBounds'].update(height=623),lambda p:p['bounds'].update(x=1),lambda p:p.update(visible=False),
                       lambda p:p.update(attached=False),lambda p:p['page'].update(width=500)):
            other=copy.deepcopy(wrapped);change(other['pages'][0])
            with self.assertRaises(ValueError):R.grid(other)
        changed=copy.deepcopy(wrapped);changed['pages'][0]['page']['timeOrigin']+=1
        self.assertNotEqual(R.grid(original),R.grid(changed))

    def test_raw_image_hash_crc_mapping_and_loupe_ink_cannot_be_replaced_by_passed_flag(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory=Path(temporary);report,_=full_fixture(directory);row=report['captures'][0]
            image=R.capture(directory,row,12)
            with self.assertRaises(ValueError):R.visible_loupe(image,image,EXTERNAL,LOUPE)
            mapped=copy.deepcopy(row);mapped['physicalBounds']['x']+=1
            with self.assertRaises(ValueError):R.capture(directory,mapped,12)
            file=directory/row['name'];raw=bytearray(file.read_bytes());raw[-1]^=1;file.write_bytes(raw)
            with self.assertRaises(ValueError):R.capture(directory,row,12)
            rehashed={**row,'sha256':hashlib.sha256(raw).hexdigest()}
            with self.assertRaises(ValueError):R.capture(directory,rehashed,12)


if __name__=='__main__':
    unittest.main()
