'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const store={get(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}}};
const API='https://api.open-meteo.com/v1/forecast';
const el=(tag,text,attrs={})=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;for(const k in attrs)e.setAttribute(k,attrs[k]);return e};
const asDate=t=>new Date(t+(t.length>10?':00Z':'T00:00:00Z'));
const fmt=(t,o)=>new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',...o}).format(asDate(t));
const dayTime=t=>fmt(t,{weekday:'long',day:'numeric',month:'short'})+', '+t.slice(11,16);
const compass=d=>['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'][Math.round(d/22.5)%16];
const n=(v,dp=0)=>v==null?'–':v.toFixed(dp);
const same=(a,b)=>a&&b&&Math.abs(a.lat-b.lat)<.001&&Math.abs(a.lon-b.lon)<.001;
const calm=matchMedia('(prefers-reduced-motion: reduce)').matches;

let favs=store.get('favs',[]), def=store.get('default',null), place=def||store.get('last',null);
let data=null, idx=0, nowIdx=0, request=0;

function show(view){
  $$('.view').forEach(v=>v.hidden=v.id!==view);
  $$('.tabs button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===view));
  scrollTo(0,0);
  if(view==='maps') loadMap();
  if(view==='forecast'&&data) {sizeSky();drawRibbon()}
  $('#stepbar').hidden=view!=='forecast'; closeMenu();
}
$$('.tabs button').forEach(b=>b.onclick=()=>{show(b.dataset.view);if(b.dataset.view==='forecast'&&!place)openMenu()});

/* ---------- place menu ---------- */
function openMenu(){$('#placePanel').hidden=false;$('#placeBtn').setAttribute('aria-expanded','true');drawSaved()}
function closeMenu(){$('#placePanel').hidden=true;$('#placeBtn').setAttribute('aria-expanded','false')}
$('#placeBtn').onclick=()=>{$('#placePanel').hidden?openMenu():closeMenu()};
document.addEventListener('pointerdown',e=>{if(!$('#placePanel').hidden&&!e.target.closest('.place-bar'))closeMenu()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#placePanel').hidden){closeMenu();$('#placeBtn').focus()}});

/* ---------- forecast ---------- */
const HOURLY='cloud_cover,temperature_2m,apparent_temperature,dew_point_2m,precipitation,snowfall,precipitation_probability,weather_code,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl,relative_humidity_2m';
async function openPlace(p){
  place=p; store.set('last',p); const mine=++request;
  show('forecast'); drawHeader();
  const key='fc:'+p.lat.toFixed(3)+','+p.lon.toFixed(3), cached=store.get(key,null);
  data=null; clearForecast();
  if(cached) useData(cached.d);
  $('#status').textContent=cached?'Updating…':'Getting the forecast…';
  try{
    const r=await fetch(`${API}?latitude=${p.lat}&longitude=${p.lon}&models=ecmwf_ifs&hourly=${HOURLY}&daily=sunrise,sunset,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_gusts_10m_max&forecast_days=10&timezone=auto&wind_speed_unit=mph`);
    if(!r.ok) throw new Error(r.status);
    const d=await r.json(); if(mine!==request) return;
    store.set(key,{at:Date.now(),d}); useData(d); $('#status').textContent='';
  }catch(e){
    if(mine!==request) return;
    $('#status').textContent=cached?'Could not update. Showing the forecast saved '+new Date(cached.at).toLocaleString('en-GB')+'.':'Could not get the forecast. Check your connection, then tap the place again.';
  }
}
function clearForecast(){['#temp','#summary','#when','#kTemp','#kRain','#kWind','#kPress'].forEach(s=>$(s).textContent='');$('#readings').replaceChildren();$('#days').replaceChildren();for(const c of ['#skyCanvas','#ribbon']){const x=$(c);x.getContext('2d').clearRect(0,0,x.width,x.height)}}
function useData(d){
  data=d; const local=Date.now()+d.utc_offset_seconds*1000;
  nowIdx=Math.max(0,d.hourly.time.findLastIndex(t=>asDate(t).getTime()<=local));
  idx=nowIdx; sizeSky(); drawDays(); drawRibbon(); select(idx);
}
function drawHeader(){
  $('#place').textContent=place.name;
  const f=favs.some(x=>same(x,place));
  $('#fav').textContent=f?'Saved':'Save'; $('#fav').setAttribute('aria-pressed',f);
  const d=same(def,place);
  $('#def').textContent=d?'Default':'Make default'; $('#def').setAttribute('aria-pressed',d);
  drawSaved();
}
function saveFavs(){if(!store.set('favs',favs))$('#status').textContent='This browser is not letting the app save places.';}
$('#fav').onclick=()=>{favs=favs.some(x=>same(x,place))?favs.filter(x=>!same(x,place)):[...favs,place];saveFavs();drawHeader()};
$('#def').onclick=()=>{def=same(def,place)?null:place;store.set('default',def);drawHeader()};

function words(h,i){
  const c=h.weather_code[i];
  const map={0:'Clear',1:'Mostly clear',2:'Partly cloudy',3:'Overcast',45:'Fog',48:'Freezing fog',51:'Light drizzle',53:'Drizzle',55:'Heavy drizzle',56:'Freezing drizzle',57:'Freezing drizzle',61:'Light rain',63:'Rain',65:'Heavy rain',66:'Freezing rain',67:'Freezing rain',71:'Light snow',73:'Snow',75:'Heavy snow',77:'Snow grains',80:'Light showers',81:'Showers',82:'Heavy showers',85:'Snow showers',86:'Heavy snow showers',95:'Thunderstorm',96:'Thunder and hail',99:'Thunder and hail'};
  return map[c]??'Mixed';
}
function select(i){
  if(!data) return; const h=data.hourly;
  idx=Math.max(0,Math.min(h.time.length-1,i)); const k=idx;
  $('#when').textContent=(k===nowIdx?'Forecast for now, ':'')+dayTime(h.time[k])+', cloud '+n(h.cloud_cover?h.cloud_cover[k]:Math.max(h.cloud_cover_low[k],h.cloud_cover_mid[k],h.cloud_cover_high[k]))+'%';
  $('#temp').textContent=n(h.temperature_2m[k])+'°';
  $('#summary').textContent=`${words(h,k)}. Feels like ${n(h.apparent_temperature[k])}°.`;
  $('#kTemp').textContent=n(h.temperature_2m[k])+'°';
  $('#kRain').textContent=n(h.precipitation[k],1)+' mm/h';
  $('#kWind').textContent=n(h.wind_speed_10m[k])+' mph';
  $('#kWindDir').textContent=compass(h.wind_direction_10m[k]);
  $('#kPress').textContent=n(h.pressure_msl[k])+' hPa';
  $$('[data-step]').forEach(b=>{b.disabled=+b.dataset.step<0?k===0:k===h.time.length-1});
  const rows=[
    ['Rain and snow',n(h.precipitation[k],1)+' mm',`${n(h.precipitation_probability[k])}% chance, in the hour`],
    ['Wind',n(h.wind_speed_10m[k])+' mph',`from ${compass(h.wind_direction_10m[k])}`],
    ['Gusts',n(h.wind_gusts_10m[k])+' mph'],
    ['Pressure',n(h.pressure_msl[k])+' hPa',k>=3?trend(h.pressure_msl[k]-h.pressure_msl[k-3]):''],
    ['Humidity',n(h.relative_humidity_2m[k])+'%',`dew point ${n(h.dew_point_2m[k])}°`],
    ['Cloud, low',n(h.cloud_cover_low[k])+'%',`mid ${n(h.cloud_cover_mid[k])}%, high ${n(h.cloud_cover_high[k])}%`]];
  const di=data.daily.time.indexOf(h.time[k].slice(0,10));
  rows.push(['High that day',n(data.daily.temperature_2m_max[di])+'°','low '+n(data.daily.temperature_2m_min[di])+'°']);
  rows.push(['Sunrise',data.daily.sunrise[di].slice(11),'sunset '+data.daily.sunset[di].slice(11)]);
  $('#readings').replaceChildren(...rows.map(([a,b,c])=>{const d=el('div'),dd=el('dd',b);if(c)dd.append(el('small',c));d.append(el('dt',a),dd);return d}));
  const w=$('#ribbonWrap');w.setAttribute('aria-valuemin',0);w.setAttribute('aria-valuemax',h.time.length-1);w.setAttribute('aria-valuenow',k);w.setAttribute('aria-valuetext',dayTime(h.time[k]));
  drawRibbon(); setScene(); 
}
const trend=d=>d>1?'rising':d<-1?'falling':'steady';
function drawDays(){
  const d=data.daily;
  $('#days').replaceChildren(...d.time.map((t,i)=>{
    const li=el('li'),b=el('button',null,{type:'button'});
    b.append(el('span',fmt(t,{weekday:'short',day:'numeric',month:'short'})),el('span',n(d.precipitation_sum[i],1)+' mm',{class:'rainsum'}),el('span',`${n(d.temperature_2m_max[i])}° / ${n(d.temperature_2m_min[i])}°`));
    b.onclick=()=>{select(data.hourly.time.indexOf(t+'T12:00'));$('.skyline').scrollIntoView({behavior:calm?'auto':'smooth'})};
    li.append(b);return li}));
}

function fit(c){const r=c.getBoundingClientRect(),s=Math.min(devicePixelRatio||1,2);c.width=Math.max(1,r.width*s);c.height=Math.max(1,r.height*s);const g=c.getContext('2d');g.setTransform(s,0,0,s,0,0);return [g,r.width,r.height]}
const RIB={l:36,r:40};
const TEMP_STOPS=[[-10,[10,31,110]],[0,[42,99,209]],[10,[47,166,160]],[20,[232,184,48]],[30,[224,102,42]],[40,[138,15,31]]];
const tempRGB=v=>colour(TEMP_STOPS,Math.max(-10,Math.min(40,v))).map(Math.round).join(',');
const hm=t=>+t.slice(11,13)*60+ +t.slice(14,16);
const PRESS_STOPS=dark=>dark?[[970,[150,104,240]],[1016,[228,132,176]],[1040,[255,160,52]]]:[[970,[104,62,196]],[1016,[196,92,140]],[1040,[230,114,12]]];
const windClass=mph=>mph<3?0:mph<13?1:mph<25?2:3; // none, low, medium, high
function drawRibbon(){
  if(!data||$('#forecast').hidden) return;
  const [g,W,H]=fit($('#ribbon')), h=data.hourly, d=data.daily, N=h.time.length;
  const cs=getComputedStyle(document.documentElement), ink=getComputedStyle(document.body).color;
  const rainC=cs.getPropertyValue('--rain').trim(), cardC=cs.getPropertyValue('--card').trim();
  const narrow=W<520, L=8, R=8, laneH=narrow?38:46, footH=20;
  RIB.l=L;RIB.r=R;
  const pw=W-L-R, top=laneH+6, bot=H-footH, ph=Math.max(10,bot-top), step=pw/(N-1), bw=Math.max(1.2,step+.4), x=i=>L+i*step;
  const dark=matchMedia('(prefers-color-scheme: dark)').matches, pStops=PRESS_STOPS(true);
  const pressRGB=v=>colour(pStops,Math.max(970,Math.min(1040,v))).map(Math.round).join(',');
  // both scales fit the data being shown
  const tmin=Math.min(...h.temperature_2m), tmax=Math.max(...h.temperature_2m);
  let lo=Math.floor(tmin-1), hi=Math.ceil(tmax+1); if(hi-lo<8){const m=(hi+lo)/2;lo=Math.floor(m-4);hi=lo+8}
  const pmin=Math.min(...h.pressure_msl), pmax=Math.max(...h.pressure_msl);
  let plo=Math.floor((pmin-1)/2)*2, phi=Math.ceil((pmax+1)/2)*2; if(phi-plo<16){const m=(phi+plo)/2;plo=Math.floor(m-8);phi=plo+16}
  const ty=v=>bot-(v-lo)/(hi-lo)*ph, py=v=>bot-(v-plo)/(phi-plo)*ph;
  g.clearRect(0,0,W,H); g.textBaseline='middle';
  g.font='11px "Atkinson Hyperlegible",system-ui,sans-serif';
  // sky background: dark blue at night to light blue by day, following sunrise and sunset; cloud cover washes grey over it
  const lite='#fff', NIGHT=[20,38,80], DAY=[124,178,226];
  const daylight=i=>{const t=h.time[i],di=d.time.indexOf(t.slice(0,10));if(di<0)return .5;const m=hm(t);const x=Math.max(0,Math.min(1,Math.min(m-hm(d.sunrise[di]),hm(d.sunset[di])-m)/300+.5));return x*x*(3-2*x)}; // ~5 hour smooth fade either side of sunrise and sunset
  const cc=i=>h.cloud_cover?h.cloud_cover[i]:Math.max(h.cloud_cover_low[i],h.cloud_cover_mid[i],h.cloud_cover_high[i]);
  g.save();g.beginPath();g.roundRect(L,0,pw,bot,10);g.clip();
  const skyG=g.createLinearGradient(L,0,L+pw,0), cloudG=g.createLinearGradient(L,0,L+pw,0);
  for(let i=0;i<N;i++){const l=(daylight(Math.max(0,i-2))+daylight(Math.max(0,i-1))+daylight(i)+daylight(Math.min(N-1,i+1))+daylight(Math.min(N-1,i+2)))/5;skyG.addColorStop(i/(N-1),`rgb(${NIGHT.map((v,k)=>Math.round(v+(DAY[k]-v)*l))})`);cloudG.addColorStop(i/(N-1),`rgba(176,184,198,${(.55*cc(i)/100).toFixed(3)})`)}
  g.globalAlpha=1;g.fillStyle=skyG;g.fillRect(L,0,pw,bot);g.fillStyle=cloudG;g.fillRect(L,0,pw,bot);
  g.restore();
  // temperature gridlines and labels
  g.textAlign='right'; const gs=[1,2,5,10,20].find(q=>(hi-lo)/q<=6);
  for(let v=Math.ceil(lo/gs)*gs;v<=hi;v+=gs){const y=ty(v);g.fillStyle=lite;g.globalAlpha=.16;g.fillRect(L,y,pw,1);}
  // day dividers and labels
  g.textAlign='center';
  h.time.forEach((t,i)=>{if(!t.endsWith('T00:00'))return;
    g.fillStyle=lite;g.globalAlpha=.2;g.fillRect(x(i),0,1,bot);g.fillStyle=ink;g.globalAlpha=.75;
    g.fillText(fmt(t,step*24>=58?{weekday:'short',day:'numeric'}:step*24>=36?{weekday:'short'}:{weekday:'narrow'}),x((i+Math.min(i+23,N-1))/2),bot+11)});
  // wind lane
  g.globalAlpha=.25;g.fillStyle=lite;g.fillRect(L,laneH+2,pw,1);
    let sh=1; for(const c of [1,2,3,6,12,24]){sh=c;if(step*c>=(narrow?22:30))break}
  const sizes=[0,5.5,9,13.5].map(v=>v*(narrow?1:1.15));
  for(let i=Math.floor(sh/2);i<N;i+=sh){
    const cls=windClass(h.wind_speed_10m[i]);
    g.save();g.translate(x(i),laneH/2+1);g.globalAlpha=.92;g.fillStyle=lite;
    if(!cls){g.beginPath();g.arc(0,0,1.8,0,7);g.fill()}
    else{const s=sizes[cls];g.rotate((h.wind_direction_10m[i]+180)*Math.PI/180);g.beginPath();g.moveTo(0,-s);g.lineTo(s*.62,s*.7);g.lineTo(0,s*.3);g.lineTo(-s*.62,s*.7);g.closePath();g.fill()}
    g.restore();
  }
  // temperature silhouette, rain bars
  const fillG=g.createLinearGradient(L,0,L+pw,0);
  h.temperature_2m.forEach((v,i)=>fillG.addColorStop(i/(N-1),`rgba(${tempRGB(v)},.17)`));
  g.globalAlpha=1;g.fillStyle=fillG;g.beginPath();g.moveTo(x(0),bot);
  h.temperature_2m.forEach((v,i)=>g.lineTo(x(i),ty(v)));g.lineTo(x(N-1),bot);g.closePath();g.fill();
  g.fillStyle=rainC;g.globalAlpha=.85;
  h.precipitation.forEach((p,i)=>{if(p>0){const bh=Math.min(1,Math.sqrt(p/6))*ph*.3;g.fillRect(x(i)-bw/2,bot-bh,bw,bh)}});
  // pressure: dashed, purple (low) through rose at 1016 to orange (high)
  g.setLineDash([7,5]);g.lineWidth=2.4;g.globalAlpha=.97;g.lineCap='butt';g.lineJoin='round';
  let along=0;
  for(let i=1;i<N;i++){
    const x0=x(i-1),y0=py(h.pressure_msl[i-1]),x1=x(i),y1=py(h.pressure_msl[i]);
    g.strokeStyle=`rgb(${pressRGB((h.pressure_msl[i-1]+h.pressure_msl[i])/2)})`;g.lineDashOffset=-along;
    g.beginPath();g.moveTo(x0,y0);g.lineTo(x1,y1);g.stroke();along+=Math.hypot(x1-x0,y1-y0);
  }
  g.setLineDash([]);g.lineDashOffset=0;
  // temperature line, coloured by value
  g.lineCap='round';g.lineJoin='round';g.globalAlpha=.9;g.strokeStyle=cardC;g.lineWidth=6;g.beginPath();
  h.temperature_2m.forEach((v,i)=>i?g.lineTo(x(i),ty(v)):g.moveTo(x(i),ty(v)));g.stroke();
  g.globalAlpha=1;g.lineWidth=3.5;
  for(let i=1;i<N;i++){g.strokeStyle=`rgb(${tempRGB((h.temperature_2m[i-1]+h.temperature_2m[i])/2)})`;g.beginPath();g.moveTo(x(i-1),ty(h.temperature_2m[i-1]));g.lineTo(x(i),ty(h.temperature_2m[i]));g.stroke()}
  // now marker and selected time
  const sx=x(idx), nx=x(nowIdx);
  if(Math.abs(sx-nx)>2){g.fillStyle=lite;g.globalAlpha=.5;g.fillRect(nx,laneH+4,1,bot-laneH-4);if(Math.abs(sx-nx)>30){g.globalAlpha=.85;g.textAlign='left';g.fillText('now',nx+4,top+8)}}
  g.globalAlpha=1;g.fillStyle='#f2b134';g.fillRect(sx-1.25,0,2.5,bot+4);
  g.lineWidth=2.5;g.strokeStyle=cardC;
  g.fillStyle=`rgb(${tempRGB(h.temperature_2m[idx])})`;g.beginPath();g.arc(sx,ty(h.temperature_2m[idx]),6,0,7);g.fill();g.stroke();
  g.fillStyle=`rgb(${pressRGB(h.pressure_msl[idx])})`;g.beginPath();g.arc(sx,py(h.pressure_msl[idx]),5,0,7);g.fill();g.stroke();
}
const rw=$('#ribbonWrap');
const scrubTo=e=>{if(!data)return;const r=rw.getBoundingClientRect(),N=data.hourly.time.length,f=(e.clientX-r.left-RIB.l)/(r.width-RIB.l-RIB.r);select(Math.round(Math.max(0,Math.min(1,f))*(N-1)))};
rw.onpointerdown=e=>{rw.setPointerCapture(e.pointerId);scrubTo(e)};
rw.onpointermove=e=>{if(rw.hasPointerCapture(e.pointerId))scrubTo(e)};
rw.onkeydown=e=>{const st={ArrowLeft:-1,ArrowRight:1,ArrowDown:-24,ArrowUp:24,PageDown:-24,PageUp:24,Home:-1e4,End:1e4}[e.key];if(st){e.preventDefault();select(idx+st)}};
$$('[data-step]').forEach(b=>{
  const st=+b.dataset.step; let wait,rep;
  const stop=()=>{clearTimeout(wait);clearInterval(rep)};
  b.addEventListener('pointerdown',e=>{if(!data||e.button>0||b.disabled)return;stop();select(idx+st);
    if(Math.abs(st)===1)wait=setTimeout(()=>{rep=setInterval(()=>{if(b.disabled){stop();return}select(idx+st)},90)},450)});
  ['pointerup','pointerleave','pointercancel'].forEach(t=>b.addEventListener(t,stop));
  document.addEventListener('pointerup',stop);
  b.addEventListener('click',e=>{if(e.detail===0&&data)select(idx+st)}); // keyboard and screen readers
});
$('#nowBtn').onclick=()=>select(nowIdx);

/* ---------- living sky ---------- */
let sky, SW=0, SH=0, scene=null, drops=[], puffs=[], last=0;
function sizeSky(){if($('#forecast').hidden)return;[sky,SW,SH]=fit($('#skyCanvas'));setScene()}
function rnd(i){const v=Math.sin(i*127.1+311.7)*43758.5453;return v-Math.floor(v)}
function setScene(){
  if(!data||!sky) return; const h=data.hourly,k=idx,t=h.time[k],di=data.daily.time.indexOf(t.slice(0,10));
  const mins=s=>+s.slice(11,13)*60+ +s.slice(14,16), m=mins(t), up=mins(data.daily.sunrise[di]), down=mins(data.daily.sunset[di]);
  const light=Math.max(0,Math.min(1,Math.min(m-up,down-m)/90+.5));
  const wind=h.wind_speed_10m[k], vx=-Math.sin(h.wind_direction_10m[k]*Math.PI/180)*wind;
  const snow=h.snowfall[k]>0, p=h.precipitation[k];
  scene={light,m,up,down,vx,snow,low:h.cloud_cover_low[k]/100,mid:h.cloud_cover_mid[k]/100,high:h.cloud_cover_high[k]/100,fog:[45,48].includes(h.weather_code[k])};
  const count=p>0?Math.min(420,Math.round(40+Math.sqrt(p)*130)):0;
  drops=Array.from({length:count},(_,i)=>({x:rnd(i)*SW,y:rnd(i+999)*SH,s:.7+rnd(i+55)*.6}));
  puffs=[];
  [['high',.2,.35,1],['mid',.38,.6,2],['low',.55,.85,3]].forEach(([layer,at,alpha,depth],li)=>{
    const c=scene[layer], num=Math.round(c*16);
    for(let i=0;i<num;i++){const s=i+li*100;puffs.push({layer,depth,x:(i+rnd(s))/num*(SW+200)-100,y:SH*at+(rnd(s+7)-.5)*SH*.09,r:30+rnd(s+3)*45+c*25,a:alpha*(.5+c*.5)})}
  });
  paint(0);
}
const mix=(a,b,t)=>`rgb(${a.map((v,i)=>Math.round(v+(b[i]-v)*t))})`;
function paint(dt){
  const g=sky,s=scene; if(!s) return;
  const grey=Math.max(s.low,s.mid*.8);
  const top=[[12,22,48],[48,112,178]], bot=[[36,48,82],[160,201,226]];
  const blend=(set)=>set[0].map((v,i)=>v+(set[1][i]-v)*s.light);
  const gr=g.createLinearGradient(0,0,0,SH);
  gr.addColorStop(0,mix(blend(top),[70,82,98],grey*.7*(.35+s.light*.65)));
  gr.addColorStop(1,mix(blend(bot),[132,144,156],grey*.7*(.3+s.light*.7)));
  g.fillStyle=gr;g.fillRect(0,0,SW,SH);
  const dusk=Math.max(0,1-Math.min(Math.abs(s.m-s.up),Math.abs(s.m-s.down))/80)*(1-grey);
  if(dusk>0){const d=g.createLinearGradient(0,SH*.4,0,SH);d.addColorStop(0,'rgba(240,140,90,0)');d.addColorStop(1,`rgba(240,150,80,${dusk*.8})`);g.fillStyle=d;g.fillRect(0,0,SW,SH)}
  if(s.m>s.up&&s.m<s.down){const f=(s.m-s.up)/(s.down-s.up),x=SW*(.1+.8*f),y=SH*(.62-Math.sin(f*Math.PI)*.38);
    const halo=g.createRadialGradient(x,y,4,x,y,80);halo.addColorStop(0,'rgba(255,226,150,.9)');halo.addColorStop(1,'rgba(255,226,150,0)');g.fillStyle=halo;g.fillRect(x-80,y-80,160,160);
    g.fillStyle='#ffe29a';g.beginPath();g.arc(x,y,20,0,7);g.fill();
  }else{g.fillStyle='#fff';for(let i=0;i<90;i++){g.globalAlpha=(1-grey)*(.3+rnd(i)*.6);g.fillRect(rnd(i+1)*SW,rnd(i+2)*SH*.7,1.6,1.6)}g.globalAlpha=1}
  for(const c of puffs){
    c.x+=s.vx*c.depth*dt*.4; if(c.x>SW+130)c.x=-130; if(c.x<-130)c.x=SW+130;
    const shade=c.layer==='high'?[236,242,250]:c.layer==='mid'?[205,213,224]:[150,160,174];
    const k=.4+s.light*.6, rgb=shade.map(v=>Math.round(v*k)).join(',');
    const sx=c.layer==='high'?2.8:1.6, sy=c.layer==='high'?.22:.55;
    g.save();g.translate(c.x,c.y);g.scale(sx,sy);
    const rg=g.createRadialGradient(0,0,0,0,0,c.r);rg.addColorStop(0,`rgba(${rgb},${c.a})`);rg.addColorStop(.6,`rgba(${rgb},${c.a*.7})`);rg.addColorStop(1,`rgba(${rgb},0)`);
    g.fillStyle=rg;g.beginPath();g.arc(0,0,c.r,0,7);g.fill();g.restore();
  }
  if(s.fog) paintFog(g,s,dt);
  g.strokeStyle='rgba(210,232,255,.65)';g.fillStyle='rgba(255,255,255,.9)';g.lineWidth=1.3;
  const slant=Math.max(-1,Math.min(1,s.vx/35));
  for(const d of drops){
    const fall=(s.snow?55:520)*d.s; d.y+=fall*dt; d.x+=slant*fall*dt;
    if(d.y>SH){d.y-=SH} if(d.x>SW)d.x-=SW; if(d.x<0)d.x+=SW;
    if(s.snow){g.beginPath();g.arc(d.x,d.y,2*d.s,0,7);g.fill()}
    else{g.beginPath();g.moveTo(d.x,d.y);g.lineTo(d.x-slant*13*d.s,d.y-13*d.s);g.stroke()}
  }
}
// Fog: a haze that thickens gradually towards the ground, with soft banks drifting through it. No hard edges.
function paintFog(g,s,dt){
  const k=.45+s.light*.55, rgb=[188,197,206].map(v=>Math.round(v*k)).join(',');
  const haze=g.createLinearGradient(0,0,0,SH);
  [[0,.04],[.2,.1],[.4,.24],[.6,.42],[.8,.55],[1,.62]].forEach(([at,a])=>haze.addColorStop(at,`rgba(${rgb},${a})`));
  g.fillStyle=haze;g.fillRect(0,0,SW,SH);
  s.drift=(s.drift||0)+dt*(6+Math.min(Math.abs(s.vx),20))*(s.vx<0?-1:1);
  for(let i=0;i<14;i++){
    const rx=SW*(.45+rnd(i+11)*.45), ry=SH*(.05+rnd(i+23)*.08), span=SW+rx*2;
    const x=(((rnd(i+5)*span+s.drift*(.4+rnd(i+31)))%span)+span)%span-rx, y=SH*(.32+rnd(i+41)*.66);
    g.save();g.translate(x,y);g.scale(rx/100,ry/100);
    const bank=g.createRadialGradient(0,0,0,0,0,100);
    bank.addColorStop(0,`rgba(${rgb},.28)`);bank.addColorStop(.5,`rgba(${rgb},.16)`);bank.addColorStop(1,`rgba(${rgb},0)`);
    g.fillStyle=bank;g.beginPath();g.arc(0,0,100,0,7);g.fill();g.restore();
  }
}
function frame(t){const dt=Math.min(.05,(t-last)/1000||0);last=t;if(!$('#forecast').hidden&&!document.hidden&&data)paint(dt);requestAnimationFrame(frame)}
if(!calm) requestAnimationFrame(frame);

/* ---------- places ---------- */
const label=r=>[r.name,r.admin2!==r.name?r.admin2:null,r.admin1,r.country].filter(Boolean).join(', ');
const toPlace=r=>({name:r.name,detail:label(r),lat:r.latitude,lon:r.longitude});
$('#searchForm').onsubmit=async e=>{
  e.preventDefault(); const q=$('#q').value.trim(); if(q.length<2){$('#searchStatus').textContent='Type at least two letters.';return}
  $('#searchStatus').textContent='Searching…'; $('#results').replaceChildren();
  const get=async extra=>{const r=await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=en${extra}`);if(!r.ok)throw 0;return (await r.json()).results||[]};
  try{
    const [gb,all]=await Promise.all([get('&countryCode=GB'),get('')]);
    const list=[...new Map([...gb,...all].map(r=>[r.id,r])).values()];
    $('#searchStatus').textContent=list.length?'':'No places found. Try the nearest town, without a postcode.';
    $('#results').replaceChildren(...list.map(r=>{const li=el('li'),b=el('button',label(r),{type:'button'});b.onclick=()=>openPlace(toPlace(r));li.append(b);return li}));
  }catch{$('#searchStatus').textContent='Search did not work. Check your connection and try again.'}
};
$('#locate').onclick=()=>{
  if(!navigator.geolocation){$('#searchStatus').textContent='This device cannot share its location.';return}
  $('#searchStatus').textContent='Finding you…';
  navigator.geolocation.getCurrentPosition(p=>{$('#searchStatus').textContent='';openPlace({name:'My location',lat:+p.coords.latitude.toFixed(3),lon:+p.coords.longitude.toFixed(3)})},
    ()=>$('#searchStatus').textContent='Location was not shared. Search for a place instead.',{timeout:15000});
};
function drawSaved(){
  $('#saved').replaceChildren(...(favs.length?favs.map(p=>{const li=el('li'),a=el('button',(p.detail||p.name)+(same(p,def)?' (default)':''),{type:'button'}),x=el('button','Remove',{type:'button'});
    a.onclick=()=>openPlace(p);x.onclick=()=>{favs=favs.filter(f=>f!==p);if(same(p,def)){def=null;store.set('default',null)}saveFavs();drawSaved();if(place)drawHeader()};li.append(a,x);return li}):[el('li','Nothing saved yet. Open a place and tap Save.')]));
}

/* ---------- maps ---------- */
const REGIONS={uk:{w:-12,e:4,s:48.5,n:61.5,nx:18,ny:20,iso:2},europe:{w:-62,e:42,s:30,n:72,nx:30,ny:16,iso:4}};
let region='uk', layer='rain', grid=null, step=0, timer=null;
const cache={};
async function loadMap(){
  const name=region, R=REGIONS[name], hit=cache[name]||store.get('map:'+name,null);
  if(hit&&Date.now()-hit.at<3*3600e3){cache[name]=hit;return setGrid(hit)}
  grid=null; drawMap(); $('#mapStatus').textContent='Getting map data…';
  const lat=[],lon=[];
  for(let j=0;j<R.ny;j++)for(let i=0;i<R.nx;i++){lat.push((R.n-(R.n-R.s)*j/(R.ny-1)).toFixed(2));lon.push((R.w+(R.e-R.w)*i/(R.nx-1)).toFixed(2))}
  try{
    const r=await fetch(`${API}?latitude=${lat}&longitude=${lon}&models=ecmwf_ifs&hourly=precipitation,snowfall,pressure_msl,temperature_2m,wind_speed_10m,wind_direction_10m,cloud_cover&forecast_days=4&temporal_resolution=hourly_3&wind_speed_unit=mph&timezone=GMT`);
    if(!r.ok) throw r.status;
    const d=await r.json(), time=d[0].hourly.time, f={};
    for(const k of ['precipitation','snowfall','pressure_msl','temperature_2m','wind_speed_10m','wind_direction_10m','cloud_cover']) f[k]=time.map((_,t)=>d.map(p=>p.hourly[k][t]));
    const out={at:Date.now(),time,f}; cache[name]=out; store.set('map:'+name,out);
    if(region===name) setGrid(out);
  }catch(e){
    if(region!==name) return;
    if(hit){setGrid(hit);$('#mapStatus').textContent='Could not update. Showing an older map.'}
    else $('#mapStatus').textContent=e===429?'The free data limit was reached. Try again in a few minutes, or tomorrow if it persists.':'Could not get map data. Check your connection, then tap Maps again.';
  }
}
function setGrid(g){
  grid=g; $('#mapStatus').textContent='';
  const now=Date.now(), first=Math.max(0,g.time.findLastIndex(t=>asDate(t).getTime()<=now));
  const s=$('#mapTime'); s.min=first; s.max=Math.min(g.time.length-1,first+24); step=first; s.value=first; drawMap();
}
const SCALES={
  rain:{stops:[[.2,[98,186,120]],[1,[38,148,72]],[3,[232,212,60]],[7,[240,140,40]],[15,[214,50,50]]],unit:' mm in 3 hours'},
  temp:{stops:[[-10,[110,80,170]],[0,[70,130,210]],[6,[100,190,190]],[12,[150,195,100]],[18,[240,200,70]],[24,[232,125,50]],[32,[180,40,50]]],unit:'°C'},
  wind:{stops:[[0,[226,236,240]],[10,[160,205,215]],[20,[100,170,190]],[30,[225,190,80]],[45,[220,110,60]],[60,[160,40,90]]],unit:' mph'},
  cloud:{stops:[[0,[92,150,205]],[50,[160,180,198]],[100,[232,234,236]]],unit:'%'}};
function colour(stops,v){
  let i=stops.findIndex(s=>v<s[0]); if(i===0)return stops[0][1]; if(i<0)return stops.at(-1)[1];
  const [a,ca]=stops[i-1],[b,cb]=stops[i],t=(v-a)/(b-a); return ca.map((c,k)=>c+(cb[k]-c)*t);
}
function sample(a,R,fx,fy){ // fx, fy are 0..1 across the region
  const x=fx*(R.nx-1),y=fy*(R.ny-1),i=Math.min(R.nx-2,x|0),j=Math.min(R.ny-2,y|0),u=x-i,v=y-j,p=j*R.nx+i;
  return a[p]*(1-u)*(1-v)+a[p+1]*u*(1-v)+a[p+R.nx]*(1-u)*v+a[p+R.nx+1]*u*v;
}
function drawMap(){
  if($('#maps').hidden) return;
  const R=REGIONS[region], c=$('#mapCanvas');
  const aspect=(R.e-R.w)*Math.cos((R.s+R.n)/2*Math.PI/180)/(R.n-R.s);
  const availW=$('.mapbox').clientWidth, maxH=Math.max(320,innerHeight*.68), W=Math.min(availW,maxH*aspect), H=W/aspect;
  c.style.width=W+'px';c.style.height=H+'px';
  const [g]=fit(c), X=l=>(l-R.w)/(R.e-R.w)*W, Y=l=>(R.n-l)/(R.n-R.s)*H;
  g.fillStyle='#dfe7ec';g.fillRect(0,0,W,H);
  if(grid){
    const f=grid.f, sc=SCALES[layer];
    const field={rain:f.precipitation,temp:f.temperature_2m,wind:f.wind_speed_10m,cloud:f.cloud_cover}[layer][step];
    const ow=220, oh=Math.round(ow/aspect), off=document.createElement('canvas');off.width=ow;off.height=oh;
    const og=off.getContext('2d'), img=og.createImageData(ow,oh);
    for(let y=0;y<oh;y++)for(let x=0;x<ow;x++){
      const fx=x/(ow-1),fy=y/(oh-1),v=sample(field,R,fx,fy); let col=colour(sc.stops,v),a=235;
      if(layer==='rain'){ if(v<.1){col=[223,231,236]} else if(sample(f.snowfall[step],R,fx,fy)>.07) col=[100,120,225] }
      img.data.set([col[0],col[1],col[2],a],(y*ow+x)*4);
    }
    og.putImageData(img,0,0); g.drawImage(off,0,0,W,H);
  }
  g.strokeStyle='rgba(15,30,50,.75)';g.lineWidth=.9;
  for(const line of COAST[region]){g.beginPath();line.forEach(([x,y],i)=>i?g.lineTo(X(x),Y(y)):g.moveTo(X(x),Y(y)));g.stroke()}
  if(!grid) return;
  const px=i=>i/(R.nx-1)*W, py=j=>j/(R.ny-1)*H;
  if(layer==='rain') isobars(g,grid.f.pressure_msl[step],R,px,py);
  if(layer==='wind'||layer==='temp'){
    const every=Math.max(1,Math.ceil(46/(W/(R.nx-1))));
    g.font='bold 12px "Atkinson Hyperlegible",sans-serif';g.textAlign='center';
    for(let j=1;j<R.ny-1;j+=every)for(let i=1;i<R.nx-1;i+=every){
      const p=j*R.nx+i;
      if(layer==='temp') halo(g,Math.round(grid.f.temperature_2m[step][p])+'°',px(i),py(j));
      else{g.save();g.translate(px(i),py(j));g.rotate((grid.f.wind_direction_10m[step][p]+180)*Math.PI/180);g.strokeStyle='#10203a';g.lineWidth=2;g.beginPath();g.moveTo(0,9);g.lineTo(0,-9);g.moveTo(-4,-3);g.lineTo(0,-9);g.lineTo(4,-3);g.stroke();g.restore()}
    }
    g.textAlign='left';
  }
  $('#mapWhen').textContent=fmt(grid.time[step],{weekday:'short',day:'numeric',month:'short'})+', '+grid.time[step].slice(11)+' GMT';
  const sc=SCALES[layer];
  const items=sc.stops.map(([v,col])=>{const s=el('span'),i=el('i');i.style.background=`rgb(${col})`;s.append(i,v+sc.unit);return s});
  if(layer==='rain'){const s=el('span'),i=el('i');i.style.background='rgb(100,120,225)';s.append(i,'snow');items.push(s,el('span','Lines show pressure in hPa'))}
  if(layer==='wind')items.push(el('span','Arrows point the way the wind is blowing'));
  $('#legend').replaceChildren(...items);
}
function halo(g,t,x,y){g.lineWidth=3;g.strokeStyle='rgba(255,255,255,.85)';g.strokeText(t,x,y);g.fillStyle='#10203a';g.fillText(t,x,y)}
function isobars(g,a,R,px,py){
  const lo=Math.ceil(Math.min(...a)/R.iso)*R.iso, hi=Math.max(...a);
  g.font='11px "Atkinson Hyperlegible",sans-serif';g.textAlign='center';
  for(let L=lo;L<=hi;L+=R.iso){
    g.strokeStyle='rgba(35,45,65,.65)';g.lineWidth=1.1;g.beginPath();let labels=[],count=0;
    for(let j=0;j<R.ny-1;j++)for(let i=0;i<R.nx-1;i++){
      const p=j*R.nx+i,v=[a[p],a[p+1],a[p+R.nx+1],a[p+R.nx]],c=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]],hit=[];
      for(let k=0;k<4;k++){const m=(k+1)%4;if((v[k]<L)!==(v[m]<L)){const t=(L-v[k])/(v[m]-v[k]);hit.push([px(c[k][0]+(c[m][0]-c[k][0])*t),py(c[k][1]+(c[m][1]-c[k][1])*t)])}}
      for(let k=0;k+1<hit.length;k+=2){g.moveTo(...hit[k]);g.lineTo(...hit[k+1]);if(count++%14===5)labels.push(hit[k])}
    }
    g.stroke(); labels.forEach(([x,y])=>halo(g,L,x,y));
  }
  // highs and lows
  g.font='bold 17px "Bricolage Grotesque",sans-serif';
  for(let j=2;j<R.ny-2;j++)for(let i=2;i<R.nx-2;i++){
    const v=a[j*R.nx+i];let max=true,min=true;
    for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++){if(!x&&!y)continue;const o=a[(j+y)*R.nx+i+x];if(o>=v)max=false;if(o<=v)min=false}
    if(max||min){halo(g,max?'H':'L',px(i),py(j));halo(g,Math.round(v),px(i),py(j)+16)}
  }
  g.textAlign='left';
}
function seg(id,get,set){const bs=$$(id+' button'),mark=()=>bs.forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===get()));bs.forEach(b=>b.onclick=()=>{stop();set(b.dataset.v);mark()});mark()}
seg('#region',()=>region,v=>{region=v;loadMap()});
seg('#layer',()=>layer,v=>{layer=v;drawMap()});
function stop(){clearInterval(timer);timer=null;$('#play').textContent='Play'}
$('#play').onclick=()=>{if(timer)return stop();if(!grid)return;$('#play').textContent='Pause';timer=setInterval(()=>{const s=$('#mapTime');step=step>=+s.max?+s.min:step+1;s.value=step;drawMap()},700)};
$('#mapTime').oninput=e=>{stop();step=+e.target.value;drawMap()};
$$('.tabs button').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.view!=='maps')stop()}));

let resizeT;addEventListener('resize',()=>{clearTimeout(resizeT);resizeT=setTimeout(()=>{sizeSky();drawRibbon();drawMap()},150)});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&place&&data&&!$('#forecast').hidden){const c=store.get('fc:'+place.lat.toFixed(3)+','+place.lon.toFixed(3),null);if(!c||Date.now()-c.at>3600e3)openPlace(place)}});
if('serviceWorker' in navigator&&location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(()=>{});
if(place) openPlace(place); else {show('forecast');$('#place').textContent='Choose a place';openMenu()}
