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
 b=pw.chromium.launch(executable_path=os.getenv('PLAYWRIGHT_EXECUTABLE'));p=b.new_page();p.set_default_timeout(5000)
 p.on('pageerror',lambda e:print('OfficeError',e))
 p.context.grant_permissions(['clipboard-read','clipboard-write'])
 p.route('https://mouse.test/',lambda route:route.fulfill(content_type='text/html',body='<html></html>'))
 p.goto('https://mouse.test/')
 p.set_content('<div class="document-pane"><div class="document-editor-host"></div></div>')
 for f in ['documents.css','document-word.css','document-sheet.css']:p.add_style_tag(path='mouse/'+f)
 for f in ['document-word','document-formulas','document-sheet','documents']:p.add_script_tag(path='mouse/'+f+'.js')
 def mount(d):
  p.evaluate("""async doc=>{window.ed?.dispose();window.calls=0;window.MouseNative={documents:async(action,data)=>{if(action!=='translate-region')throw Error(action);window.calls++;return 'Перевод '+data.source}};window.ed=await createMouseOffice({host:document.querySelector('.document-editor-host'),document:doc,onChange:()=>ed.getDraft(),status:console.log})}""",d)
 def task(q):return p.evaluate('q=>ed.home(q,async()=>true)',q)
 for kind in ['docx','xlsx']:
  mount(node('console.log(JSON.stringify(d.read(r.id)))',dict(kind=kind)))
  if kind=='docx':
   old=task({})['runs'][0]['text']
   assert task(dict(op='replace',index=0,before=old,text='Заметка'))['text']=='Заметка'
   assert task({})['runs'][0]['text']=='Заметка'
   assert task(dict(op='undo'))['runs'][0]['text']==old
  else:
   sheet=task({})['sheet']
   for cell,value in [('A1','12'),('B1','=SUM(A1,3)')]:
    result=task(dict(op='cell',sheet=sheet,cell=cell,before='',text=value))
    assert result['matched'],result
   assert task(dict(cell='B1'))['display']=='15'
  print(kind,'OK')
 b.close()
