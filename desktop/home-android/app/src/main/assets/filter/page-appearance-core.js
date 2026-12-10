/* Color math only. There is no browsing state, storage or network access here. */
(function(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MousePageAppearanceCore = api;
})(globalThis, function() {
  'use strict';
  const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));
  function parseColor(value) {
    if (typeof value !== 'string' || value.length > 160) return null;
    const text = value.trim().toLowerCase();
    const named = {transparent: [0,0,0,0], black: [0,0,0,1], white: [255,255,255,1]};
    if (Object.hasOwn(named, text)) return named[text].slice();
    const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(text);
    if (hex) {
      const raw = hex[1].length < 5 ? [...hex[1]].map(v => v + v).join('') : hex[1];
      return [parseInt(raw.slice(0,2),16), parseInt(raw.slice(2,4),16), parseInt(raw.slice(4,6),16),
        raw.length === 8 ? parseInt(raw.slice(6,8),16) / 255 : 1];
    }
    const rgb = /^rgba?\(\s*([^()]+)\s*\)$/.exec(text);
    if (rgb) {
      const parts = rgb[1].split(/[\s,\/]+/).filter(Boolean);
      if (parts.length !== 3 && parts.length !== 4) return null;
      if (parts.some(v => !/^[+-]?(?:\d+\.?\d*|\.\d+)%?$/.test(v))) return null;
      const values = parts.map((v,i) => v.endsWith('%') ? Number.parseFloat(v)/100*(i < 3 ? 255 : 1) : Number.parseFloat(v));
      if (values.some(v => !Number.isFinite(v))) return null;
      return [clamp(values[0],0,255),clamp(values[1],0,255),clamp(values[2],0,255),clamp(values[3] ?? 1)];
    }
    const srgb = /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)$/.exec(text);
    if (!srgb || srgb.slice(1).some(v => v !== undefined && !Number.isFinite(+v))) return null;
    return [clamp(+srgb[1])*255,clamp(+srgb[2])*255,clamp(+srgb[3])*255,clamp(srgb[4] === undefined ? 1 : +srgb[4])];
  }
  function composite(front, back) {
    const a = clamp(front[3]), b = clamp(back[3]);
    const alpha = a + b * (1 - a);
    if (!alpha) return [0,0,0,0];
    return [0,1,2].map(i => (front[i]*a+back[i]*b*(1-a))/alpha).concat(alpha);
  }
  function hex(color) {
    return '#' + color.slice(0,3).map(v => Math.round(clamp(v,0,255)).toString(16).padStart(2,'0')).join('');
  }
  function css(color) { return `rgba(${color.slice(0,3).map(Math.round).join(',')},${Math.round(color[3]*1000)/1000})`; }
  function luminance(color) {
    const rgb = color.slice(0,3).map(v => { v = clamp(v/255); return v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4; });
    return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
  }
  function hsl(color) {
    const [r,g,b] = color.slice(0,3).map(v => v/255), max = Math.max(r,g,b), min = Math.min(r,g,b), d = max-min, l=(max+min)/2;
    if (d === 0) return [0,0,l];
    const s = d/(1-Math.abs(2*l-1));
    let h = max === r ? ((g-b)/d)%6 : max === g ? (b-r)/d+2 : (r-g)/d+4;
    return [(h/6+1)%1,s,l];
  }
  function rgb(h,s,l,a) {
    const f = n => { const k=(n+h*12)%12; return l-s*Math.min(l,1-l)*Math.max(-1,Math.min(k-3,9-k,1)); };
    return [f(0)*255,f(8)*255,f(4)*255,a];
  }
  /** Recolor CSS surfaces/text only; media and CSS images are never filtered. */
  function adapt(color, role, dark) {
    if (!color || color[3] === 0) return color;
    let [h,s,l] = hsl(color);
    const lum = luminance(color);
    if (role === 'background') {
      if (dark && lum > .25) l = Math.min(l, .09 + (1-l)*.28);
      else if (!dark && lum < .2) l = Math.max(l, .97-l*.30);
    } else if (role === 'text') {
      if (dark && lum < .35) l = Math.max(l, s > .25 ? .70 : .88-l*.25);
      else if (!dark && lum > .35) l = Math.min(l, s > .25 ? .32 : .12+(1-l)*.25);
    } else {
      if (dark && lum > .2) l = Math.min(l,.28);
      else if (!dark && lum < .25) l = Math.max(l,.74);
    }
    return rgb(h,s,l,color[3]);
  }
  function mostCommon(colors) {
    if (!colors.length) return null;
    const counts = new Map();
    for (const color of colors) counts.set(color,(counts.get(color)||0)+1);
    // Prefer the middle of the edge when several unrelated tiles tie.
    const center = colors[Math.floor(colors.length/2)];
    return [...counts.keys()].sort((a,b) => counts.get(b)-counts.get(a) || (a===center?-1:b===center?1:0))[0];
  }
  return {parseColor, composite, hex, css, luminance, adapt, mostCommon};
});
