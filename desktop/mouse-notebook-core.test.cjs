'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{markdown,format,safeURL}=require('./mouse/notebook-core.js');
test('note Markdown renders headings, emphasis, lists, tasks, quotes, code and tables',()=>{
 const result=markdown('# План\n\n**Жирный** и *курсив*, ~~удалённый~~ и `const x = 1`\n\n- один\n- [x] готово\n\n1. пункт\n\n> цитата\n\n```js\n<script>literal</script>\n```\n\nA | B\n--- | ---\n1 | 2\n\n[Mouse](https://mouse.black/)');
 for(const value of ['<h1>План</h1>','<strong>Жирный</strong>','<em>курсив</em>','<del>удалённый</del>','<code>const x = 1</code>','<ul>','<ol>','type="checkbox" disabled checked','<blockquote>','<pre><code>&lt;script&gt;literal&lt;/script&gt;','<th>A</th>','<td>2</td>','href="https://mouse.black/"'])assert.ok(result.html.includes(value),value);
 assert.equal(result.truncated,false);
});
test('untrusted note text cannot create HTML, load images or inject executable link attributes',()=>{
 const input='<script>window.pwned=1</script>\n\n<img src=https://evil.test/ onerror=alert(1)>\n\n[x](javascript:alert) [x](data:text/html,run) ![tracking](https://evil.test/image) [safe](https://mouse.black/?x="onmouseover=evil)\n\n`<iframe src=https://evil.test/>`';
 const html=markdown(input).html;
 assert.doesNotMatch(html,/<(?:script|img|iframe|object|embed|style)\b|href="(?:javascript|data):/i);
 assert.match(html,/&lt;script&gt;/);assert.match(html,/&lt;img/);assert.doesNotMatch(html,/href="https:\/\/evil\.test\/image/);
 assert.equal(safeURL('https://mouse.black/\nfoo'),'');assert.equal(safeURL('https://user:password@mouse.black'),'');assert.equal(safeURL('file:///private/note'),'');assert.equal(safeURL('https://mouse.black/'),'https://mouse.black/');
});
test('format commands preserve all unrelated text and select the edited text',()=>{
 const bold=format('one two three',4,7,'bold');assert.deepEqual(bold,{start:4,end:7,replacement:'**two**',selectionStart:6,selectionEnd:9});
 const task=format('first\nsecond\nthird',6,12,'task');assert.equal(task.replacement,'- [ ] second');assert.equal(task.start,6);assert.equal(task.end,12);
 const list=format('first\nsecond',0,12,'list');assert.equal(list.replacement,'- first\n- second');assert.equal(format('a',0,1,'unknown'),null);
});
test('large preview is bounded while source and code content remain exact',()=>{
 const source='x'.repeat(200010),result=markdown(source);assert.equal(result.truncated,true);assert.equal(source.length,200010);assert.equal(result.html,'<p>'+'x'.repeat(200000)+'</p>');
 assert.equal(markdown('```\n**plain** & <b>\n```').html,'<pre><code>**plain** &amp; &lt;b&gt;</code></pre>');
});
