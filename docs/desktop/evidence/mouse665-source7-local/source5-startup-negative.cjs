'use strict';
const Module=require('node:module'),cp=require('node:child_process'),path=require('node:path');
const root=path.resolve(process.env.MOUSE_SOURCE_CHECKOUT||process.cwd());
const filename=path.join(root,'desktop/mouse-config-sync.cjs');
const source=cp.execFileSync('git',['show','8155100b59d1d48a002143a54ad10d1f9b5d4de8:desktop/mouse-config-sync.cjs'],{cwd:root,encoding:'utf8'});
const previous=new Module(filename,module);previous.filename=filename;previous.paths=Module._nodeModulePaths(path.dirname(filename));previous._compile(source,filename);
// Exact Source5 startup algorithm from mouse-main.cjs, adapted only to the
// new pure helper return shape so the same pre/post invariants run against it.
previous.exports.restoreWorkspaceAtStartup=(data,base,cloud)=>({data:previous.exports.importWorkspace(data,previous.exports.mergeWorkspace(base,previous.exports.exportWorkspace(data),cloud)),baseline:cloud});
const original=Module._load;
Module._load=function(request,parent,isMain){if(request==='./mouse-config-sync.cjs'&&parent?.filename===path.join(root,'desktop/mouse-config-sync.test.cjs'))return previous.exports;return original.apply(this,arguments);};
