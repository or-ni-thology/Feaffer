/* ============================================================================
   painter.js — FEAFFER IN OILS: the painter, shared

   One painter for both instruments. Feaffer (index.html) uses it for its
   Painted view, so a feather fettled there with the sliders is painted
   stroke for stroke the way Feaffer in Oils (oils.html) will paint it on the
   bird. Two copies would drift; one cannot.

   Everything lives inside `Oil`, so none of its little helpers (mix, cl255…)
   can collide with the same-named ones in the page that loads it. The page
   needs nothing else: hexToRgb and mulberry are carried privately below.
   ============================================================================ */
const Oil = (() => {

function hexToRgb(h){ const n=parseInt(h.slice(1),16); return {r:n>>16&255,g:n>>8&255,b:n&255}; }
function mulberry(seed){ let a=seed; return ()=>{ a|=0; a=a+0x6D2B79F5|0;
  let t=Math.imul(a^a>>>15,1|a); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }

/* ============================================================================
   THE PAINTER
   ============================================================================ */
const PI = Math.PI;
const clamp = (v,a,b) => v<a ? a : v>b ? b : v;
const lerp  = (a,b,t) => a + (b-a)*t;
const sstep = (a,b,x) => { const t = clamp((x-a)/(b-a),0,1); return t*t*(3-2*t); };
const smin  = (a,b,k) => { const h = Math.max(0, 1-Math.abs(a-b)/k); return Math.min(a,b) - h*h*k*0.25; };
const cl255 = v => v < 0 ? 0 : v > 255 ? 255 : v|0;
const hx    = c => '#' + ((1<<24)|(cl255(c.r)<<16)|(cl255(c.g)<<8)|cl255(c.b)).toString(16).slice(1);
const mul   = (c,k) => ({r:c.r*k, g:c.g*k, b:c.b*k});
const mix   = (a,b,t) => ({r:a.r+(b.r-a.r)*t, g:a.g+(b.g-a.g)*t, b:a.b+(b.b-a.b)*t});
const luma  = c => 0.299*c.r + 0.587*c.g + 0.114*c.b;
const LEAD  = {r:246, g:236, b:214};          // lead white, warmed by the oil
const UMBER = {r:28,  g:20,  b:12};           // the shadow every colour falls into
const lift  = (c,k) => mix(c, LEAD, k);
const sink  = (c,k) => mix(c, UMBER, k);
const grey  = c => { const l = luma(c); return {r:l,g:l,b:l}; };

/* Integer coordinates, welded where the grammar allows. A painted feather is
   drawn in Feaffer's own 400×640 units and then scaled onto the bird, so a
   whole unit is never more than a pixel and usually a tiny fraction of one. */
const I = Math.round;
/* The grain a feather is written at. A head feather a few pixels long does not
   need its coordinates to a single unit of a 600-unit feather, so the painter
   can be told to write in coarser units — every number a digit shorter — and
   the transform that places it scales back up by the same. */
let GRAIN = 1;
function pt(x,y){ const a=I(x/GRAIN), b=I(y/GRAIN); return a + (b<0 ? '' : ' ') + b; }
function cat(a,b){ return b[0]==='-' ? a+b : a+' '+b; }

/* A loaded brush: fat a third of the way in, dragging thin to its end. Two
   quadratic flanks about a spine — the cheapest closed shape that reads as a
   stroke rather than a blob. */
function dab(cx,cy,dx,dy,len,th,rnd){
  const h = len/2, nx = -dy, ny = dx;
  const x0 = cx-dx*h, y0 = cy-dy*h, x1 = cx+dx*h, y1 = cy+dy*h;
  const bx = cx+dx*h*0.12, by = cy+dy*h*0.12;
  const w1 = th*(0.8+rnd()*0.5)*2, w2 = th*(0.8+rnd()*0.5)*2;
  const a = pt(x0,y0);
  return 'M'+a+'Q'+cat(pt(bx+nx*w1, by+ny*w1), pt(x1,y1))+'Q'+cat(pt(bx-nx*w2, by-ny*w2), a)+'Z';
}
function blob(cx,cy,dx,dy,rl,rw){        // a round touch of the brush tip
  const nx=-dy, ny=dx;
  const p0=pt(cx-dx*rl, cy-dy*rl), p1=pt(cx+dx*rl, cy+dy*rl);
  return 'M'+p0+'Q'+cat(pt(cx-dx*rl*0.1+nx*rw*2, cy-dy*rl*0.1+ny*rw*2), p1)
           +'Q'+cat(pt(cx+dx*rl*0.1-nx*rw*2, cy+dy*rl*0.1-ny*rw*2), p0)+'Z';
}

/* The palette on the painter's board: every stroke is filed under its layer
   and colour, and each pile goes down as ONE path. Fifty strokes of four
   colours are four elements, not fifty. */
function Board(){
  const piles = new Map();
  return {
    fill(layer, col, d, op){ const k = layer+'|f|'+hx(col)+'|'+(op||1);
      (piles.get(k) || piles.set(k, []).get(k)).push(d); },
    line(layer, col, d, w, op){ w = Math.max(0.5, I(w/GRAIN*2)/2); const k = layer+'|s|'+hx(col)+'|'+(op||1)+'|'+w;
      (piles.get(k) || piles.set(k, []).get(k)).push(d); },
    out(){
      return [...piles.entries()].sort((a,b)=> parseFloat(a[0]) - parseFloat(b[0])).map(([k,ds]) => {
        const [, kind, col, op, w] = k.split('|');
        const o = op !== '1' ? ` opacity="${op.replace(/^0\./, '.')}"` : '';
        return kind === 'f'
          ? `<path fill="${col}"${o} d="${ds.join('')}"/>`
          : `<path fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round"${o} d="${ds.join('')}"/>`;
      }).join('');
    }
  };
}

/* paintFeather — the same genes as Feaffer, in the same frame (base at the
   origin, tip up at y = −len), returned as SVG to be dropped into a <g> and
   moved wherever a bird wants it.
     o.detail  0..1  how many strokes it earns (a head feather earns three)
     o.from    0..1  where along the shaft the visible part begins: a body
                     feather's root is under its neighbour, so nobody paints it
     o.light   {x,y} toward the light, in the feather's own frame
     o.shadow  {x,y} the cast shadow's offset, in the feather's own frame
     o.tone    a multiplier for where it sits in the bird's own light       */
function paintFeather(g, o = {}){
  GRAIN = o.grain || 1;
  try { return paintFeatherInk(g, o); } finally { GRAIN = 1; }
}
function paintFeatherInk(g, o){
  const rnd = mulberry(((o.seed ?? g.drawSeed ?? 1) ^ 0x5bd1e995) >>> 0);
  const det  = clamp(o.detail ?? 1, 0.02, 1);
  const from = o.from || 0;
  const tone = o.tone || 1;
  const Lv   = o.light || {x:-0.6, y:-0.8};

  const L = +g.len, vW = +g.width, curv = +g.curve || 0;
  const ang = (+g.angle || 45) * PI/180, latK = Math.cos(ang);
  const asym = (+g.asym || 0)/100, camber = (+g.camber || 0)/100;
  const aType = g.apexType || 0, aDeg = (+g.apex || 50)/100;
  const downFrac = (+g.down || 0)/100;

  // ---- the vane's envelope: Feaffer's widthAt, the three apex families ----
  const peak  = aType===1 ? 0.63 - aDeg*0.24 : 0.63;
  const pBase = (1-peak)*L/(vW*latK);
  const pApex = aType===2 ? Math.max(2.5, pBase*1.15) : Math.max(1.4 + aDeg*0.6, pBase*(0.6 + aDeg*1.2));
  const kFine = 0.9 + aDeg*1.3;
  const SH = 0.17;
  const tEnd = aType===2 ? 0.94 : 0.995;
  const cutK = (0.02 + aDeg*0.22)*L;
  function wAt(t){
    if(t >= 1) return 0;
    let w;
    if(t < peak){ const u = t/peak; w = SH + (1-SH)*Math.pow(Math.sin(u*PI/2), 0.85); }
    else { const u = (t-peak)/(1-peak);
      w = aType===1 ? Math.pow(1-u, kFine) : Math.sqrt(Math.max(0, 1 - Math.pow(u, pApex))); }
    w = Math.max(0, w)*vW;
    if(aType===2) w = Math.max(0, smin(w, Math.max(0, tEnd - t)*L*1.4, cutK));   // the shear
    return w;
  }
  const hw = (t, side) => wAt(t) * (side>0 ? 1 - asym*0.62 : 1 + asym*0.42) * latK;

  // ---- the rachis: Feaffer's quadratic, whose y is simply −tL ----
  const shift = asym*vW*0.22;
  function fr(t){
    let tx = 2*curv*(1-2*t), ty = -L; const m = Math.hypot(tx,ty); tx/=m; ty/=m;
    const nx = -ty, ny = tx;
    return { x: 2*t*(1-t)*curv + nx*shift, y: -t*L + ny*shift, tx, ty, nx, ny };
  }
  const at = (f, side, s, w) => ({ x: f.x + f.nx*side*s*w, y: f.y + f.ny*side*s*w });
  const barbAng = t => ang + (PI/2 - ang)*0.55*sstep(0.72, 1, t);   // the comb sweeps forward over the tip
  function barbDir(f, side, t){
    const a = barbAng(t), c = Math.cos(a), s = Math.sin(a);
    return { x: f.nx*side*c + f.tx*s, y: f.ny*side*c + f.ty*s, c };
  }
  // how far a stroke can run from p along d before it leaves the vane: over the
  // crown the barbs point nearly up the shaft and the dome is right above them,
  // so the room is measured along the stroke and not guessed across the vane
  function reach(p, d, most){
    const step = Math.max(1, most/10);
    for(let r = step; r <= most; r += step){
      const qx = p.x + d.x*r, qy = p.y + d.y*r, t = -qy/L;
      if(t >= tEnd) return r - step;
      const f = fr(clamp(t, 0, 1)), across = (qx - f.x)*f.nx + (qy - f.y)*f.ny;
      if(Math.abs(across) > hw(t, across < 0 ? -1 : 1)*1.04) return r - step;
    }
    return most;
  }
  const litSide = (f, side) => f.nx*side*Lv.x + f.ny*side*Lv.y;      // −1 turned away .. 1 facing it

  // ---- the pigments ----
  /* Feaffer's other dials. A bird's feathers never set them, so each one
     defaults to exactly what the painter did before it listened: turned in
     Feaffer's Painted view they bite, and on the bird nothing moves. */
  const satK = (c, k) => { if(k === 1) return c; const l = luma(c); return {r:l+(c.r-l)*k, g:l+(c.g-l)*k, b:l+(c.b-l)*k}; };
  const groundInt = (g.groundint ?? 100)/100, markInt = (g.markint ?? 100)/100;   // colour density, as in Feaffer
  const shadeK = (g.shading ?? 30)/30;                       // how hard the light models the cup of the vane
  const shadeDepth = (g.shadedepth ?? 15)/100;               // how much of the shade tone goes into the under-mass
  const densK = g.density == null ? 1 : clamp(+g.density/110, 0.35, 1.6);   // barb density: how many strokes
  const knit = g.knit == null ? null : +g.knit/100;          // a loose vane: thinner strokes, ends let fly
  const thK = knit == null ? 1 : lerp(0.62, 1.08, knit);
  const looseK = knit == null ? 0 : (1 - knit)*0.35;
  const pig1 = mul(satK(hexToRgb(g.pig1 || '#8a7a60'), groundInt), tone);
  const pig2 = mul(satK(hexToRgb(g.pig2 || '#3a3020'), markInt), tone);
  const brt  = mul(hexToRgb(g.bright || '#3a3a3a'), tone);
  const cover = (+g.brightcover || 0)/100;
  const nBars = +g.bars || 0, barBias = (+g.barside || 0)/100, barEdge = (+g.baredge || 0)/100;
  const tipBand = (+g.tipband || 0)/100, margin = (+g.margin || 0)/100, marble = (+g.marble || 0)/100;
  const speck = (+g.speck || 0)/100, speckSize = (+g.specksize || 0)/100;
  const eyeSize = (+g.eye || 0)/100, eyeT = (+g.eyepos || 70)/100, eyeSide = (+g.eyeside || 0)/100;
  const iridOn = !!g.irid, iridPos = (+g.iridpos || 60)/100, iridSpread = (+g.iridspread || 50)/100, iridStr = (+g.iridstr || 40)/100;
  const icol1 = iridOn ? mul(hexToRgb(g.iridcol), tone) : null, icol2 = iridOn ? mul(hexToRgb(g.iridcol2), tone) : null;
  const ecol1 = mul(hexToRgb(g.eyecol || '#1d3f8f'), tone), ecol2 = mul(hexToRgb(g.eyecol2 || '#8a6a2f'), tone);
  const barWeb = rnd() < 0.5 ? 1 : -1, ph = rnd()*10, ph2 = rnd()*10;
  // wear: the vane unzipped in a few places, each split running in from the margin
  const wear = (+g.wear || 0)/100, splits = [];
  if(wear > 0) for(let i = 0, n = 1 + I(wear*5); i < n; i++)
    splits.push({ t: lerp(0.25, 0.92, rnd()), side: rnd() < 0.5 ? -1 : 1, w: 0.008 + wear*0.03, s: rnd()*0.6*(1 - wear) });
  const split = (t, side, s) => splits.some(q => q.side === side && Math.abs(t - q.t) < q.w && s > q.s);
  const paleEdge = lift(mix(pig1, grey(pig1), 0.3), 0.55);

  // the eye, in Feaffer's golden proportions: rings at 1/φ² and 1/φ, axes in φ
  const PHI = 1.6180339887;
  const eyeR = eyeSize * vW * latK;
  function eyeAt(t, side, s){
    if(eyeR <= 0) return -1;
    const f = fr(eyeT), w = hw(eyeT, side);
    const across = side*s*w - eyeSide*vW*latK*0.9;
    const along = (t - eyeT)*L;
    return Math.hypot(across/eyeR, along/(eyeR*PHI));
  }

  /* The colour a stroke picks up where it lands: a field in the rachis frame,
     exactly as Feaffer has it — bars level across the vane however the comb
     leans, the bright riding INSIDE a mark (its core, the dark at its rim). */
  function colourAt(t, side, s){
    let c = pig1, layer = 0, depth = 0, kind = 0;
    const take = (d, k) => { if(d > depth){ depth = d; kind = k; } };
    if(nBars > 0){
      const t0 = Math.max(downFrac*0.8, 0.08);
      if(t > t0 && t < 0.97){
        const strength = barBias > 0 && side !== barWeb ? 1 - barBias : 1;
        let u = (t - t0)/(1 - t0)*nBars + 0.25*s;
        u += marble*(0.5*Math.sin(s*5.3 + t*17 + ph) + 0.3*Math.sin(s*11 - t*29 + ph2));
        u += barEdge*0.22*(rnd() - 0.5);
        const f = u - Math.floor(u), duty = 0.44*strength;
        if(f < duty) take(1 - Math.abs(f/duty*2 - 1), 1);
      }
    }
    if(tipBand > 0){
      const tb0 = 1 - tipBand*0.95;
      if(t > tb0) take(clamp((t - tb0)/(tipBand*0.4), 0, 1), 1);
    }
    if(margin !== 0){
      const m = Math.abs(margin)*0.5;
      if(s > 1 - m || t > 1 - m*0.35) take(clamp(Math.max((s - (1-m))/m, (t-(1-m*0.35))/(m*0.35)), 0, 1)*0.9 + 0.1, margin < 0 ? 3 : 1);
    }
    if(kind === 1){ c = cover > 0 && depth > 1 - cover ? brt : pig2; layer = 1; }
    else if(kind === 3){ c = paleEdge; layer = 1; }
    const e = eyeAt(t, side, s);
    if(e >= 0 && e < 1.15){
      const ring = e < 1/(PHI*PHI) ? ecol1 : e < 1/PHI ? ecol2 : e < 1 ? (icol1 || mix(ecol1, pig1, 0.4)) : mix(pig2, pig1, 0.5);
      c = ring; layer = 1;
    }
    if(iridOn){
      const wI = iridStr*Math.exp(-Math.pow((t - iridPos)/(0.12 + iridSpread*0.4), 2));
      if(wI > 0.02) c = mix(c, mix(icol1, icol2, s), clamp(wI*1.5, 0, 0.85));
    }
    return { c, layer };
  }

  const B = Board();
  const tv0 = Math.max(from, downFrac*0.85, 0.02);

  // ---- the envelope, as one closed mass (the under-painting) ----
  function outline(inset, t0){
    const N = 3 + I(13*det), pts = [];
    for(let i=0;i<=N;i++){ const t = lerp(t0, tEnd, i/N), f = fr(t), p = at(f, 1, inset, hw(t,1)); pts.push(p); }
    for(let i=N;i>=0;i--){ const t = lerp(t0, tEnd, i/N), f = fr(t), p = at(f, -1, inset, hw(t,-1)); pts.push(p); }
    // smoothed through the midpoints, so the edge is a curve and not a polygon
    let d = 'M' + pt((pts[0].x+pts[1].x)/2, (pts[0].y+pts[1].y)/2);
    for(let i=1;i<pts.length;i++){ const a = pts[i], b = pts[(i+1)%pts.length];
      d += 'Q' + cat(pt(a.x,a.y), pt((a.x+b.x)/2, (a.y+b.y)/2)); }
    return d + 'Z';
  }
  let out = '';
  if(o.shadow){
    out += `<path fill="#140d06" opacity=".26" transform="translate(${I(o.shadow.x/GRAIN)} ${I(o.shadow.y/GRAIN)})" d="${outline(1.02, tv0)}"/>`;
  }

  // ---- the down: soft dry-brush wisps, behind the vane ----
  if(from < downFrac && det > 0.15){
    const dcol = lift(mix(pig1, grey(pig1), 0.45), 0.18);
    // first a breath of colour, blurred, for the cloud the wisps stand in
    if(det > 0.5){
      const f0 = fr(downFrac*0.45), r0 = vW*0.75;
      out += `<path fill="${hx(dcol)}" opacity=".22" filter="url(#haze)" d="${blob(f0.x, f0.y, f0.tx, f0.ty, L*downFrac*0.5, r0*0.5)}"/>`;
    }
    const n = I((14 + 90*det) * Math.min(1, downFrac*2.2));
    const sw = Math.max(1.1, L*0.0042);
    for(let i=0;i<n;i++){
      const t = lerp(from, downFrac, Math.sqrt(rnd()));
      const side = rnd() < 0.5 ? -1 : 1, f = fr(t);
      const reach = vW*0.82*Math.pow(Math.sin(PI*clamp(t/downFrac,0,1)), 0.45)*(0.5 + 0.65*rnd()) + vW*0.12;
      const a = ang*0.75 + (rnd()-0.5)*1.0, c = Math.cos(a), s = Math.sin(a);
      const dx = f.nx*side*c + f.tx*s, dy = f.ny*side*c + f.ty*s;
      const curl = (rnd()-0.5)*reach*0.9;
      const ex = f.x + dx*reach, ey = f.y + dy*reach;
      const mx = f.x + dx*reach*0.5 - dy*curl, my = f.y + dy*reach*0.5 + dx*curl;
      const col = rnd() < 0.4 ? lift(dcol, 0.3) : rnd() < 0.5 ? dcol : mul(dcol, 0.8);
      B.line(0, col, 'M'+pt(f.x,f.y)+'Q'+cat(pt(mx,my), pt(ex,ey)), I(sw*(0.8+rnd()*1.4)*2)/2, 0.38);
    }
    // the afterfeather: a second, smaller cloud off the underside of the base
    if((+g.after || 0) > 0 && from === 0){
      const n2 = I(n*0.6*(+g.after)/100);
      for(let i=0;i<n2;i++){
        const a = -PI/2 + (rnd()-0.5)*1.4, r = L*downFrac*(0.3 + 0.6*rnd())*(+g.after)/100;
        const ex = Math.cos(a)*r*0.6 + (rnd()-0.5)*vW*0.6, ey = Math.sin(a)*r;
        B.line(0, dcol, 'M0 0Q'+cat(pt(ex*0.4 + (rnd()-0.5)*20, ey*0.5), pt(ex,ey)), I(sw*10)/10, 0.5);
      }
    }
  }
  const downInk = B.out();
  if(downInk) out += det > 0.3 ? `<g filter="url(#fuzz)">${downInk}</g>` : downInk;
  const V = Board();

  // the under-mass, dark: what shows between the strokes is shadow between barbs
  V.fill(0, sink(mix(pig1, pig2, shadeDepth*0.8), det < 0.4 ? 0.12 : 0.2), outline(0.9, tv0));

  // ---- the strokes, dragged along the barbs ----
  // Long and thin, each one the length of a good part of its barb, so the
  // vane is read as barbs and not as tiles; laid two to a barb on a big
  // feather, one on a small, and the outer one overshooting the margin a
  // little, which is where a real vane's edge is soft.
  // rows are spent on the part that SHOWS: a body feather's hidden root earns none
  const R = Math.max(3, I(((5 + 44*det*det)*(tEnd - tv0) + 1)*densK));
  const C = det > 0.55 ? (nBars > 3 || marble > 0 || eyeR > 0 ? 3 : 2) : det > 0.25 && nBars > 3 ? 2 : 1;
  const span = tEnd - tv0;
  const dt = span / R;
  for(let i=0;i<R;i++){
    for(const side of [-1, 1]){
      for(let j=0;j<C;j++){
        const t = clamp(tv0 + (i + 0.5 + (rnd()-0.5)*0.8)*dt, tv0, tEnd - 0.004);
        const f = fr(t), w = hw(t, side);
        if(w < 0.5) continue;
        const d = barbDir(f, side, t);
        const s0 = j/C - (j ? 0.06 : 0), s1 = (j+1)/C + (j === C-1 ? (det < 0.4 ? -0.04 : 0) : 0.08);
        const sm = (s0 + s1)/2 + (rnd()-0.5)*0.08;
        const p = at(f, side, sm, w);
        let len = Math.max((s1 - s0)*w/Math.max(0.3, d.c)*(1.05 + rnd()*0.3), L*0.012);
        // over the crown the barbs swing tipward and a stroke laid along one runs
        // straight out through the dome: the outermost is stopped at the edge
        if(splits.length && split(t, side, sm)) continue;
        len = Math.min(len, Math.max(L*0.01, 2*reach(p, d, len/2)*((t > 0.7 ? 1 : 1.12) + looseK)));
        const th = Math.max(dt*L*d.c*0.95*thK, L*0.004);
        const { c, layer } = colourAt(t + (sm*w*Math.tan(barbAng(t)))/L*0.5, side, sm);
        const light = 1 + camber*0.3*shadeK*litSide(f, side)*Math.sin(PI*clamp(sm*0.95, 0, 1))
                        - 0.1*Math.pow(1 - sm, 3)
                        + (rnd() - 0.5)*(0.04 + 0.08*det);
        const q = det < 0.12 ? 5 : det < 0.4 ? 12 : 30, k = Math.round(light*q)/q;
        V.fill(1 + layer, k >= 1 ? lift(c, (k-1)*1.4) : mul(c, k), dab(p.x, p.y, d.x, d.y, len, th, rnd), layer || det < 0.2 ? 1 : 0.94);
      }
    }
  }
  // the very tip, closed by a last stroke along the shaft
  if(det > 0.15){ const f = fr(tEnd - 0.03), c = colourAt(tEnd - 0.03, 1, 0.2).c;
    V.fill(2, c, dab(f.x, f.y, f.tx, f.ty, L*0.035, Math.max(hw(tEnd-0.04,1), 2)*0.25, rnd)); }
  // the margin, drawn round once with a loaded brush so the vane closes
  if(det > 0.3) for(const side of [-1, 1]){
    const N = 6 + I(12*det), pts = [];
    for(let i=0;i<=N;i++){ const t = lerp(tv0 + 0.02, tEnd - 0.01, i/N), f = fr(t); pts.push(at(f, side, 0.96, hw(t, side))); }
    let d = 'M' + pt(pts[0].x, pts[0].y);
    for(let i=1;i<pts.length-1;i++){ const a = pts[i], b = pts[i+1]; d += 'Q' + cat(pt(a.x,a.y), pt((a.x+b.x)/2, (a.y+b.y)/2)); }
    const { c } = colourAt(0.6, side, 0.97), lit = litSide(fr(0.6), side);
    V.line(4, lit > 0 ? lift(c, 0.12) : mul(c, 0.86), d, I(Math.max(1.5, L*0.011)*2)/2, 0.7);
  }

  // ---- sgraffito: the barbs scratched into the wet paint with the brush's other end ----
  if(det > 0.35){
    const n = I(det*R*1.4);
    for(let i=0;i<n;i++){
      const t = lerp(tv0, tEnd - 0.14, rnd()), side = rnd() < 0.5 ? -1 : 1;
      const f = fr(t), w = hw(t, side), d = barbDir(f, side, t);
      const s0 = rnd()*0.4, run = Math.min(w*1.05, w/Math.max(0.3, d.c)*(0.5 + rnd()*0.4));
      const p = at(f, side, s0, w);
      const lit = litSide(f, side) > 0;
      const { c } = colourAt(t, side, 0.6);
      V.line(5, lit ? lift(c, 0.28) : sink(c, 0.4), 'M'+pt(p.x,p.y)+'l'+pt(d.x*run, d.y*run), I(Math.max(0.8, L*0.0028)*10)/10, 0.5);
    }
  }

  // ---- the specks: touches of the brush tip ----
  if(speck > 0){
    const n = I(speck*(6 + 46*det));
    for(let i=0;i<n;i++){
      const t = lerp(Math.max(tv0, 0.15), 0.94, rnd()), side = rnd()<0.5 ? -1 : 1, s = 0.12 + rnd()*0.8;
      const f = fr(t), w = hw(t, side); if(w < 1) continue;
      const p = at(f, side, s, w), d = barbDir(f, side, t);
      const r = vW*(0.025 + 0.085*speckSize)*(0.7 + rnd()*0.6);
      V.fill(6, cover > rnd() ? brt : pig2, blob(p.x, p.y, d.x, d.y, r*1.3, r*0.8));
    }
  }

  // ---- the ocellus, gone over once more so its heart sits crisp ----
  if(eyeR > 0 && det > 0.2){
    const f = fr(eyeT);
    const cx = f.x - f.nx*eyeSide*vW*latK*0.9, cy = f.y - f.ny*eyeSide*vW*latK*0.9;
    const ell = (k) => blob(cx, cy, f.tx, f.ty, eyeR*PHI*k, eyeR*k*0.5);
    V.fill(7, ecol2, ell(1/PHI*0.98), 0.85);
    V.fill(7, ecol1, ell(1/(PHI*PHI)));
    V.fill(8, lift(ecol1, 0.5), blob(cx - f.nx*eyeR*0.12, cy - f.ty*eyeR*0.25, f.tx, f.ty, eyeR*0.16, eyeR*0.05), 0.7);
  }

  // ---- the quill (too fine to see on the smallest, so not drawn there) ----
  if(det > 0.12 || from === 0){ const N = det < 0.2 ? 3 : 8, t1 = tEnd*0.92;
    const rcol = luma(pig1) > 150 ? sink(mix(pig1, pig2, 0.25), 0.15) : lift(pig1, 0.38);
    const rw = t => vW*(0.034*(1 - t) + 0.006);
    const L1 = [], R1 = [];
    for(let i=0;i<=N;i++){ const t = lerp(Math.max(0, from), t1, i/N), f = fr(t), w = rw(t);
      L1.push(pt(f.x - f.nx*w, f.y - f.ny*w)); R1.unshift(pt(f.x + f.nx*w, f.y + f.ny*w)); }
    V.fill(9, rcol, 'M' + L1.join('L') + 'L' + R1.join('L') + 'Z');
    if(det > 0.3){
      const hl = []; const sgn = litSide(fr(0.5), 1) > 0 ? 1 : -1;
      for(let i=0;i<=N;i++){ const t = lerp(Math.max(0, from), t1*0.85, i/N), f = fr(t), w = rw(t)*0.5*sgn;
        hl.push(pt(f.x + f.nx*w, f.y + f.ny*w)); }
      V.line(10, lift(rcol, 0.55), 'M' + hl.join('L'), I(Math.max(0.8, vW*0.012)*10)/10, 0.7);
    }
    if(from === 0){
      // the calamus: horn, translucent, the umbilicus a dark point at its foot
      const cw = rw(0)*1.15, cl = L*0.075;
      V.fill(9, mix({r:214,g:200,b:168}, pig1, 0.15), `M${pt(-cw,0)}Q${cat(pt(-cw*1.2, cl*0.6), pt(0,cl))}Q${cat(pt(cw*1.2, cl*0.6), pt(cw,0))}Z`, 0.88);
      V.line(10, LEAD, `M${pt(-cw*0.35, cl*0.1)}L${pt(-cw*0.3, cl*0.75)}`, I(Math.max(0.8, cw*0.35)*10)/10, 0.55);
    }
  }

  // ---- the catch of light: a few loaded touches along the lit margin ----
  if(det > 0.12){
    const n = 1 + I(det*7);
    for(let i=0;i<n;i++){
      const t = lerp(Math.max(tv0, 0.3), Math.min(0.78, tEnd - 0.1), rnd());
      const f = fr(t), side = litSide(f, 1) > 0 ? 1 : -1, w = hw(t, side);
      if(w < 2) continue;
      const d = barbDir(f, side, t), p = at(f, side, 0.82 + rnd()*0.12, w);
      const { c } = colourAt(t, side, 0.9);
      V.fill(11, lift(c, 0.42), dab(p.x, p.y, d.x, d.y, w*0.38, Math.max(L*0.004, dt*L*0.25), rnd), 0.8);
    }
    if(iridOn){
      const f = fr(iridPos), side = litSide(f, 1) > 0 ? 1 : -1, w = hw(iridPos, side), d = barbDir(f, side, iridPos);
      const p = at(f, side, 0.5, w);
      V.fill(11, lift(icol1, 0.5), dab(p.x, p.y, d.x, d.y, w*0.7, Math.max(2, w*0.06), rnd), 0.6);
    }
  }
  return out + V.out();
}

/* ============================================================================
   THE OIL — one filter over the whole picture
   ----------------------------------------------------------------------------
   A painted surface is a height field: lights are laid on thick and darks
   thin, and every stroke leaves the ridges of its bristles. So the picture's
   own brightness is read as the thickness of the paint, a fine streaked noise
   is added for the bristles, and that relief is lit from the upper left —
   the same window the painting is lit from. A small warp first, so no edge is
   ever quite the edge a computer drew. All of it lives in <defs> once; the
   feathers carry none of it.
   ============================================================================ */
function oilDefs(W, H){
  const reg = `x="0" y="0" width="${W}" height="${H}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"`;
  return `
<filter id="oil" ${reg}>
  <feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="2" seed="7" result="warpN"/>
  <feDisplacementMap in="SourceGraphic" in2="warpN" scale="3" xChannelSelector="R" yChannelSelector="G" result="warped"/>
  <feGaussianBlur in="warped" stdDeviation=".45" result="paint"/>
  <feGaussianBlur in="warped" stdDeviation="1.6" result="body"/>
  <feTurbulence type="fractalNoise" baseFrequency="0.85 0.3" numOctaves="1" seed="3" result="bristle"/>
  <feColorMatrix in="body" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  .3 .55 .15 0 0" result="thick"/>
  <feComposite in="bristle" in2="thick" operator="arithmetic" k1="0" k2=".2" k3=".8" k4="0" result="height"/>
  <feDiffuseLighting in="height" surfaceScale="2.2" diffuseConstant="1.2" lighting-color="#fff6e6" result="lit">
    <feDistantLight azimuth="225" elevation="55"/>
  </feDiffuseLighting>
  <feComposite in="paint" in2="lit" operator="arithmetic" k1="1" k2="0" k3="0" k4="0" result="shaded"/>
  <feSpecularLighting in="height" surfaceScale="2.2" specularConstant=".45" specularExponent="20" lighting-color="#fff4dc" result="gloss">
    <feDistantLight azimuth="225" elevation="55"/>
  </feSpecularLighting>
  <feComposite in="gloss" in2="paint" operator="in" result="gloss2"/>
  <feComposite in="shaded" in2="gloss2" operator="arithmetic" k1="0" k2="1" k3=".3" k4="0"/>
</filter>
<filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="9"/></filter>
<filter id="fuzz" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation=".9"/></filter>
<filter id="haze" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="2.2"/></filter>
<pattern id="weave" width="3" height="3" patternUnits="userSpaceOnUse">
  <path d="M0 .5H3M.5 0V3" stroke="#000" stroke-width=".6" opacity=".5"/>
</pattern>
<radialGradient id="vignette" cx="50%" cy="46%" r="72%">
  <stop offset=".55" stop-color="#000" stop-opacity="0"/>
  <stop offset="1" stop-color="#0b0702" stop-opacity=".72"/>
</radialGradient>`;
}
function varnish(W, H){
  return `<rect width="${W}" height="${H}" fill="#8a5a1a" opacity=".1" style="mix-blend-mode:multiply"/>`
       + `<rect width="${W}" height="${H}" fill="url(#vignette)"/>`
       + `<rect width="${W}" height="${H}" fill="url(#weave)" opacity=".07"/>`;
}

return { PI, clamp, lerp, sstep, smin, cl255, hx, mul, mix, luma, LEAD, UMBER, lift, sink, grey, I, pt, cat, dab, blob, Board, paintFeather, oilDefs, varnish };
})();
