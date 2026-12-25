'use strict';
// Public, static schemas. No access grant, credentials or network dependencies.
const windowId={type:'string',pattern:'^w[1-9][0-9]{0,12}$'};
const object=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false});
const tool=(name,description,inputSchema,readOnlyHint)=>({name,description,inputSchema,annotations:{readOnlyHint}});
const tools=[
 tool('connect_mouse','Request a code for the current local Mouse connection. Confirm it in the trusted Mouse window.',object({}),true),
 tool('visual_context','First choice for visual questions by voice or text. Inspect every image block before answering. Get a fresh image of visible shared windows in the active room, layout, focus, timestamp and OCR. No prior listing needed. Only for explicit visual tasks.',object({window:windowId}),true),
 tool('list_windows','List windows explicitly shared with this connection.',object({}),true),
 tool('read_window','Text only. Use visual_context first for visuals. Read one shared window using its current handle.',object({window:windowId},['window']),true),
 tool('search_windows','Search text in shared windows.',object({query:{type:'string',minLength:1,maxLength:100}},['query']),true),
 tool('window_controls','List available controls for an authorized shared window.',object({window:windowId},['window']),true),
 tool('act_on_window','Perform one authorized action. For a long chat draft use a verified composer only. For over 20000 UTF-16 units start empty, split at natural boundaries, prefix every part with [[MouseDraft 1/2]] then a newline (update index/total, max 20 parts, 19000 units each). Get fresh window_controls and check expected part number and cumulative length each time. Do not send fragments. Send once only after final verification and authorization, check history, never repeat an uncertain send. For coordinates use the matching visual_context window, action type, target its single-use v token, value a JSON string with kind and whole-image percentages x,y. Refresh after 15s, relocate and verify. Use window_controls for native panels and documents. Inspect results and never retry uncertain sends. Mouse enforces the native scope, approval and expiry.',object({
  window:windowId,action:{type:'string',enum:['click','type','scroll','navigate','back','forward','reload']},
  target:{type:'string',maxLength:20},value:{type:'string',maxLength:20000}
 },['window','action']),false)
];
module.exports={listLocalTools:()=>structuredClone(tools)};
