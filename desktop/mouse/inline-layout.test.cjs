const assert=require('node:assert/strict');
const {nearCaret}=require('./input-correction.js');
for(const [before,wrong,correct,after] of [
 ['до ','ghbdtn','привет',' после'],
 ['текст '.repeat(800),'yf yt ghfdbkmyj ds,hfyyjq hfcrkflrt b nj;t cfvjt lkz vfhjr b vjltktq','на не правильно выбранной раскладке и тоже самое для марок и моделей',' дальше'],
 ['before ','руддщ цщкдв','hello world',' after'],
 ['','ghbdtn','привет',' после']
]){
 const text=before+wrong+after;
 const {start,end,proposal}=nearCaret(text,before.length+wrong.length);
 assert.equal(text.slice(0,start)+proposal.replacement+text.slice(end),before+correct+after);
}
assert.ok(!nearCaret('сайт https://example.com/ghbdtn',31));