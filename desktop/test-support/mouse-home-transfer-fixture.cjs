'use strict';

// Test-only ownership/deadlines. Playwright's raw CDP, evaluate and close APIs
// use no timeout; a test timeout alone also does not bound its after hook.
function createFixture({operationMs=30000,cleanupMs=5000,abort=()=>{},emit=()=>{}}={}){
  let server,host,endpoint='',failure,closing=false,closePromise;
  const disposed=new WeakMap(),pending=new Set(),contexts=new Set();
  const mark=(phase,status,details)=>{try{emit({phase,status,...details});}catch{}};
  const remember=(error,phase)=>{
    failure??=error;
    abort();
    mark(phase,'failed');
    return error;
  };
  async function run(phase,work,ms=operationMs,cleanup=false){
    if(!/^[a-z][a-zA-Z0-9-]{0,95}$/.test(phase))throw Error('Invalid transfer fixture phase');
    if(!cleanup&&(failure||closing))throw failure||Error('Transfer fixture is closed');
    const entry={phase};pending.add(entry);mark(phase,'start');let timer;
    try{
      const result=await Promise.race([
        Promise.resolve().then(work),
        new Promise((_,reject)=>{timer=setTimeout(()=>{
          const error=Error('Transfer fixture deadline: '+phase+' ('+ms+'ms)');
          error.code='MOUSE_TRANSFER_FIXTURE_TIMEOUT';error.phase=phase;
          reject(remember(error,phase));
        },ms);})
      ]);
      mark(phase,'done');return result;
    }catch(error){mark(phase,'error');throw error;}
    finally{clearTimeout(timer);pending.delete(entry);}
  }
  const exited=child=>child.exitCode!==null||child.signalCode!==null;
  const waitExit=child=>exited(child)?Promise.resolve():new Promise(resolve=>child.once('exit',resolve));
  function stopContext(value){
    if(!disposed.has(value))disposed.set(value,run('context-close',()=>value.close(),cleanupMs,true));
    return disposed.get(value);
  }
  function stopClient(value){
    if(!disposed.has(value))disposed.set(value,run('client-close',()=>value.close(),cleanupMs,true));
    return disposed.get(value);
  }
  function stopServer(value){
    if(!disposed.has(value))disposed.set(value,(async()=>{
      const child=value.process();
      try{
        await run('browser-close',async()=>{
          await value.close();mark('browser-close-returned','done');await waitExit(child);
        },cleanupMs,true);
      }catch(error){
        mark('browser-close-state','observed',{childExited:exited(child),exitCode:child.exitCode,signalCode:child.signalCode});
        // A failed close remains a failed test. Kill only this owned browser,
        // after the failure is recorded; never retry the scenario or its input.
        remember(error,'browser-close');
        try{
          await run('browser-kill',async()=>{await value.kill();await waitExit(child);},cleanupMs,true);
        }catch(killError){
          remember(killError,'browser-kill');
          if(!exited(child)){
            mark('browser-force-kill','start');child.kill('SIGKILL');mark('browser-force-kill','done');
          }
          await run('browser-force-exit',()=>waitExit(child),cleanupMs,true);
        }
        throw error;
      }
    })());
    return disposed.get(value);
  }
  function cancel(){
    if(closing)return;
    const error=Error('Transfer fixture cancelled; pending: '+[...pending].map(row=>row.phase).join(', '));
    error.code='MOUSE_TRANSFER_FIXTURE_CANCELLED';remember(error,'test-cancelled');
  }
  async function launch(chromium,executablePath){
    await run('browser-launch',async()=>{
      const value=await chromium.launchServer({host:'127.0.0.1',executablePath,headless:true,timeout:operationMs});
      server=value;
      // A late setup result still belongs to this fixture and must be closed.
      if(closing||failure){await stopServer(value);throw failure||Error('Transfer fixture is closed');}
    });
    endpoint=server.wsEndpoint();
    if(new URL(endpoint).hostname!=='127.0.0.1')throw Error('Transfer fixture endpoint must be loopback');
    await run('browser-connect',async()=>{
      let value;
      try{value=await chromium.connect(endpoint,{timeout:operationMs});}
      catch(error){
        // Connect errors can include the endpoint's random authentication path.
        for(const key of ['message','stack'])if(typeof error[key]==='string')error[key]=error[key].split(endpoint).join('[owned loopback endpoint]');
        throw error;
      }
      host=value;
      if(closing||failure){await stopClient(value);throw failure||Error('Transfer fixture is closed');}
      const newContext=value.newContext;
      Object.defineProperty(value,'newContext',{configurable:true,writable:true,value:function(...args){
        return run('context-create',async()=>{
          const context=await Reflect.apply(newContext,this,args);contexts.add(context);
          if(closing||failure){await stopContext(context);throw failure||Error('Transfer fixture is closed');}
          return context;
        });
      }});
    });
    return host;
  }
  function wrap(value,prefix,methods){
    for(const method of methods){
      const original=value[method];
      if(typeof original!=='function')throw Error('Transfer fixture method is unavailable: '+method);
      Object.defineProperty(value,method,{configurable:true,writable:true,value:function(...args){
        return run(prefix+'-'+method,()=>Reflect.apply(original,this,args));
      }});
    }
    return value;
  }
  function close(){
    if(!closePromise){
      closing=true;abort();
      closePromise=(async()=>{
        // Connected Browser.close only disconnects the client. Await disposal
        // of its explicitly created contexts before that disconnect, so remote
        // context cleanup cannot race the server's Browser.close command.
        for(const context of contexts)try{await stopContext(context);}catch(error){remember(error,'context-close');}
        if(host)try{await stopClient(host);}catch(error){remember(error,'client-close');}
        if(server)try{await stopServer(server);}catch(error){remember(error,'browser-close');}
        // An expected-rejection assertion must not accidentally accept a
        // fixture timeout as proof that a production permission guard worked.
        if(failure)throw failure;
      })();
    }
    return closePromise;
  }
  return {run,wrap,launch,close,cancel};
}

module.exports={createFixture};
