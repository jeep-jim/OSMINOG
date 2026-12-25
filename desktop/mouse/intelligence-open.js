'use strict';
(()=>{const button=document.getElementById('mouse-intelligence-button');if(!button||!window.MouseNative?.openIntelligence)return;button.hidden=false;button.addEventListener('click',()=>{void window.MouseNative.openIntelligence().catch(()=>{});});})();
