'use strict';
// Public, static schemas. No access grant, credentials or network dependencies.
const windowId={type:'string',pattern:'^w[1-9][0-9]{0,12}$'};
const object=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false});
const tool=(name,description,inputSchema,readOnlyHint)=>({name,description,inputSchema,annotations:{readOnlyHint}});
const tools=[
 tool('connect_mouse','Request a code for the current local Mouse connection. Confirm it in the trusted Mouse window.',object({}),true),
 tool('visual_context','First choice for visual questions. Get a fresh image of visible shared windows in the active room, layout, focus, timestamp and OCR. No prior listing needed. Only for explicit visual tasks.',object({window:windowId}),true),
 tool('list_windows','List windows explicitly shared with this connection.',object({}),true),
 tool('read_window','Text only. Use visual_context first for visuals. Read one shared window using its current handle.',object({window:windowId},['window']),true),
 tool('search_windows','Search text in shared windows.',object({query:{type:'string',minLength:1,maxLength:100}},['query']),true),
 tool('window_controls','List available controls for an authorized shared window.',object({window:windowId},['window']),true),
 tool('act_on_window','Perform one authorized action. Use visual_context input token for precise gestures. Inspect results and never retry uncertain sends. Mouse enforces the native scope, approval and expiry.',object({
  window:windowId,action:{type:'string',enum:['click','type','scroll','navigate','back','forward','reload']},
  target:{type:'string',maxLength:20},value:{type:'string',maxLength:20000}
 },['window','action']),false)
];
module.exports={listLocalTools:()=>structuredClone(tools)};
