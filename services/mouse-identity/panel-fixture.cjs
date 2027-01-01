const {setup}=require('./test/helpers.cjs'),{provision}=require('./test/control-helpers.cjs'),{createIdentityServer}=require('./http.cjs');
(async()=>{
 const f=setup({after(){}}),data=await provision(f),server=createIdentityServer({service:f.service,allowInsecureLoopback:true,allowedOrigins:['http://127.0.0.1:9331']});
 server.listen(9331,'127.0.0.1',()=>console.log(JSON.stringify([data.password,data.privateKey.export({format:'jwk'}).d])));
})();