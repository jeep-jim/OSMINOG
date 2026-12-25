const {post}=require('./mouse-home-transport.cjs'),assert=require('node:assert/strict');
const request=(value,action='type',op='poll')=>post({fetch:async()=>Response.json({job:{name:'act_on_window',args:{window:'w3',target:'c7',action,value}}})},'https://fixture.invalid',op,new AbortController().signal);
require('node:test')('167: poll preserves a full 20k draft only on type',async()=>{
 const value='Я\n\t😀'.repeat(4000);
 assert.equal((await request(value)).job.args.value,value);
 await assert.rejects(request(value+'x'));
 await assert.rejects(request(value,'click'));
 await assert.rejects(request(value,'type','check'));
});