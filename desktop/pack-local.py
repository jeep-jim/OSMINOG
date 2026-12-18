import zipfile, pathlib, shutil
node=pathlib.Path(shutil.which('node')).resolve()
license_path=next(p for p in [node.parent/'LICENSE',node.parent/'LICENSE.txt'] if p.exists())
with zipfile.ZipFile('Mouse-Local.zip','w',zipfile.ZIP_DEFLATED) as f:
    for name in ('main.cjs','tools.cjs','mcp.json','plugin.json'):
        f.write(pathlib.Path('local-plugin')/name,name)
    f.write(node,'node.exe')
    f.write(license_path,'LICENSE-node.txt')
