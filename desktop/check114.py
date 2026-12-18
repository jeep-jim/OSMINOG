import json,tempfile,subprocess,os
from pathlib import Path
from playwright.sync_api import sync_playwright
from docx import Document
from openpyxl import load_workbook
from pptx import Presentation
def node(code,data=None):
 return json.loads(subprocess.run(['node','-e',"""const fs=require('fs'),{DocumentService}=require('./mouse-documents.cjs');
const {kind,parts,file}=JSON.parse(fs.readFileSync(0,'utf8'));
const d=new DocumentService({platform:'win32',readOnly:'office-edit',dialog:{showSaveDialog:async()=>({filePath:file}),showOpenDialog:async()=>({filePaths:[file]})}});
(async()=>{let r=await d.handle('open',{create:kind});if(r.readOnly)throw Error('Read only');
"""+code+"""})().catch(e=>{console.error(e);process.exitCode=1});"""],input=json.dumps(data),capture_output=False,stdout=subprocess.PIPE,text=True,check=True).stdout)
with sync_playwright() as pw,tempfile.TemporaryDirectory() as tmp:
 b=pw.chromium.launch();p=b.new_page();p.set_default_timeout(5000)
 p.on('pageerror',lambda e:print('OfficeError',e))
 p.context.grant_permissions(['clipboard-read','clipboard-write'])
 p.route('https://mouse.test/',lambda route:route.fulfill(content_type='text/html',body='<html></html>'))
 p.goto('https://mouse.test/')
 p.set_content('<div class="document-pane"><div class="document-editor-host"></div></div>')
 for f in ['documents.css','document-word.css','document-sheet.css']:p.add_style_tag(path='mouse/'+f)
 for f in ['document-word','document-formulas','document-sheet','documents']:p.add_script_tag(path='mouse/'+f+'.js')
 def mount(d):
  p.evaluate("""async doc=>{window.ed?.dispose();window.calls=0;window.MouseNative={documents:async(action,data)=>{if(action!=='translate-region')throw Error(action);window.calls++;return 'Перевод '+data.source}};window.ed=await createMouseOffice({host:document.querySelector('.document-editor-host'),document:doc,onChange:()=>ed.getDraft(),status:console.log})}""",d)
 for kind in ['docx','xlsx','pptx']:
  file=str(Path(tmp)/('test.'+kind))
  mount(node('console.log(JSON.stringify(d.read(r.id)))',dict(kind=kind)))
  if kind=='docx':
   t=p.locator('[data-word-text]').first;t.fill('Слово');t.press('End');t.press('Enter');p.keyboard.insert_text('Второй абзац')
   a=p.locator('[data-word-text]').first.bounding_box();z=p.locator('[data-word-text]').last.bounding_box()
   p.mouse.move(a['x']+1,a['y']+a['height']/2);p.mouse.down();p.mouse.move(z['x']+z['width']-1,z['y']+z['height']/2,steps=14);p.mouse.up()
   value=p.evaluate('window.getSelection().toString()')
   assert 'Слово' in value and 'Второй абзац' in value,repr(value)
   p.keyboard.press('Control+c');assert 'Второй абзац' in p.evaluate('navigator.clipboard.readText()')
   p.locator('[data-word-text]').first.click()
   p.locator('.wordToggle').click();p.locator('.word-font').click();p.locator('.wordFontPanel select').select_option('Arial');p.locator('.wordFontPanel input').fill('16');p.locator('.wordFontPanel button').last.click()
  if kind=='xlsx':
   f=p.locator('.mouse-sheet-formula')
   for ref,value in [('A1','12'),('B1','=SUM(A1,3)'),('A2','Текст')]:
    p.locator('[data-cell="'+ref+'"] button').click();f.fill(value);f.press('Enter')
   assert '15' in p.locator('[data-cell="B1"]').inner_text()
  if kind=='pptx':
   p.locator('[title="Текст"]').click();p.locator('.slidePage .slideText').first.dblclick();p.keyboard.insert_text('Мой слайд')
   p.locator('[title="Эллипс"]').click();p.keyboard.press('ArrowRight')
   p.locator('[title="Добавить слайд"]').click();p.locator('[title="Ромб"]').click()
  assert p.evaluate('window.calls')==0
  p.locator('[title="Перевести документ"]').click()
  p.locator('.officeTranslation [title="Перевести"]').click()
  p.wait_for_function("document.querySelector('.officeTranslation textarea:last-of-type') && document.querySelectorAll('.officeTranslation textarea')[1].value.includes('Перевод')")
  p.wait_for_timeout(400)
  p.locator('.officeTranslation [title="Применить перевод"]').click()
  assert 'Перевод' in str(p.evaluate('async()=>await ed.exportChanges()'))
  awaitable=p.evaluate('async()=>await ed.navigateHistory(false)')
  assert 'Перевод' not in str(p.evaluate('async()=>await ed.exportChanges()'))
  target={'docx':'[data-word-text]','xlsx':'[data-cell="A1"] button','pptx':'.slidePage .slideObj'}[kind]
  p.locator('[title="Цвет фона"]').click()
  p.locator('.mouseFillMenu [title="#d4f6df"]').click()
  p.locator(target).first.click()
  if kind!='pptx':
   p.locator(target).first.click()
   if kind=='docx':
    p.keyboard.press('Home');p.keyboard.press('ArrowRight')
   p.evaluate("""async ()=>{
    const c=document.createElement('canvas');c.width=50;c.height=35;c.getContext('2d').fillRect(0,0,50,35);
    await navigator.clipboard.write([new ClipboardItem({'image/png':await new Promise(r=>c.toBlob(r))})])
   }""")
   p.keyboard.press('Control+v')
   p.locator('.officeWork img').first.wait_for(state='attached')
   assert p.locator('.officeWork img').count()==1
   p.evaluate("async()=>await ed.navigateHistory(false)")
   assert p.locator('.officeWork img').count()==0
   p.evaluate("async()=>await ed.navigateHistory(true)")
   assert p.locator('.officeWork img').count()==1
  out=p.evaluate('async()=>await ed.exportChanges()')
  result=node("""d.draft(r.id,{parts},0);await d.save({id:r.id,expectedRevision:0,parts});d.clear();const reopened=await d.open();console.log(JSON.stringify(d.read(reopened.id)))""",dict(kind=kind,file=file,parts=out['parts']))
  mount(result)
  if kind!="pptx":assert p.locator(".officeWork img").count()==1
  if kind=='docx':
   doc=Document(file);assert doc.paragraphs[0].runs[0].text=="С" and len(doc.inline_shapes)==1 and "d4f6df" in doc._element.xml.lower();assert [x.text for x in doc.paragraphs][:2]==['Слово','Второй абзац'],[x.text for x in doc.paragraphs]
   assert 'Arial' in doc._element.xml and 'w:val="32"' in doc._element.xml
   image=p.locator('.word-inline-image').first
   p.evaluate('window.MouseNative=undefined')
   image.click();p.keyboard.press('Control+c');p.wait_for_timeout(250)
   image.drag_to(p.locator('.word-paragraph').nth(1))
   assert p.locator('.word-paragraph').nth(1).locator('img').count()==1
   image.click();p.keyboard.press('Delete');assert p.locator('.word-inline-image').count()==0
   p.locator('[data-word-text]').first.click();p.keyboard.press('Control+v');image.wait_for(state='attached')
   assert p.locator('.word-inline-image').count()==1
   split=node('console.log(JSON.stringify(d.read(r.id)))',dict(kind=kind))
   split['parts']['word/document.xml']='<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Обычный </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>жирный</w:t></w:r></w:p></w:body></w:document>'
   mount(split)
   a=p.locator('[data-word-text]').first.bounding_box();z=p.locator('[data-word-text]').last.bounding_box()
   p.mouse.move(a['x']+1,a['y']+a['height']/2);p.mouse.down();p.mouse.move(z['x']+z['width']-1,z['y']+z['height']/2,steps=12);p.mouse.up()
   assert p.evaluate("getSelection().toString()")=='Обычный жирный'
   p.keyboard.press('Control+a');p.keyboard.press('x');assert p.locator('.word-paragraph').inner_text().strip()=='x'
   assert '>x<' in p.evaluate("ed.getDraft().parts['word/document.xml']")
  if kind=='xlsx':
   ws=load_workbook(file).active;assert len(ws._images)==1 and ws["A1"].fill.fgColor.rgb=="FFD4F6DF";assert ws['A1'].value==12 and ws['B1'].value=='=SUM(A1,3)' and ws['A2'].value=='Текст'
  if kind=='pptx':
   prs=Presentation(file);assert "d4f6df" in prs.slides[1]._element.xml.lower();print('slide check',len(prs.slides),[[getattr(shape,'text','-') for shape in slide.shapes] for slide in prs.slides]);assert len(prs.slides)==2 and prs.slides[0].shapes[0].text=='Мой слайд' and len(prs.slides[1].shapes)==1
  print('Office roundtrip verified',kind)
 b.close()
