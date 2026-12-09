import { clamp, lightPos, fitBox, effective, filterPixels } from "./core.js";

const $=id=>document.getElementById(id);
const el=(t,p={},...k)=>{const n=Object.assign(document.createElement(t),p);k.flat().forEach(x=>n.append(x));return n};
const st={hide:false,stream:null,track:null,facing:"environment",ar:3/4,grid:"Thirds",level:true,filter:0,ctl:null,v:{exp:0,iso:400,foc:.5,wb:5500,zoom:1},hw:{},rg:{},scene:null,pi:0,voice:false,shots:[],busy:false};
const store={get(){try{return JSON.parse(localStorage.getItem("aaksha")||"{}")}catch{return{}}},set(v){try{localStorage.setItem("aaksha",JSON.stringify(v))}catch{}}};
const live=$("live");const toast=(t,ms=6000,quiet)=>{const e=$("toast");e.textContent=t;e.hidden=false;live.textContent="";if(!quiet)setTimeout(()=>live.textContent=t,50);clearTimeout(toast.t);toast.t=setTimeout(()=>e.hidden=true,ms)};

/* ----- views ----- */
const openCam=()=>{$("home").hidden=true;$("cam").hidden=false;fit();$("b-start").click()};
const goHome=()=>{stopCamera();$("cam").hidden=true;$("home").hidden=false};
["go","go2","go-nav"].forEach(i=>$(i).onclick=openCam);

/* ----- ratio, grid, level ----- */
const ARS=[["3:4",3/4],["9:16",9/16],["1:1",1],["4:3",4/3],["16:9",16/9],["Full",0]];
function fit(){const s=$("stage"),{w,h}=fitBox(s.clientWidth,s.clientHeight,st.ar),f=$("frame");f.style.width=w+"px";f.style.height=h+"px";drawOv()}
addEventListener("resize",()=>{if(!$("cam").hidden)fit()});
const GR={Off:[],Thirds:[33.33,66.66],"4×4":[25,50,75],Center:[50]};
function paintGrid(){$("grid").style.background=GR[st.grid].map(p=>`linear-gradient(#fff5,#fff5) ${p}% 0/1px 100% no-repeat,linear-gradient(#fff5,#fff5) 0 ${p}%/100% 1px no-repeat`).join(",")||"none";$("lvl").style.display=st.level?"block":"none"}
ARS.forEach(([n,a])=>{const b=el("button",{textContent:n});b.onclick=()=>{st.ar=a;$("b-ratio").textContent=n;[...$("ar-chips").children].forEach(c=>c.classList.toggle("on",c===b));fit()};if(n==="3:4")b.className="on";$("ar-chips").append(b)});
Object.keys(GR).forEach(n=>{const b=el("button",{textContent:n});b.onclick=()=>{st.grid=n;[...$("gr-chips").children].forEach(c=>c.classList.toggle("on",c===b));paintGrid()};if(n===st.grid)b.className="on";$("gr-chips").append(b)});
$("lv-btn").onclick=()=>{st.level=!st.level;$("lv-btn").setAttribute("aria-pressed",st.level);$("lv-btn").textContent=st.level?"Level on":"Level off";paintGrid()};
$("b-ratio").onclick=()=>$("ratio-pop").hidden=!$("ratio-pop").hidden;
let tiltRaf=0,tiltA=0;function onTilt(e){if(e.gamma==null)return;tiltA=Math.round(e.gamma);if(tiltRaf)return;tiltRaf=requestAnimationFrame(()=>{tiltRaf=0;$("lvl").style.transform=`translate(-50%,-50%) rotate(${-tiltA}deg)`;$("lvl").classList.toggle("ok",Math.abs(tiltA)<3)})}

/* ----- filters ----- */
const FILTERS=[{name:"Original"},{name:"Golden hour",b:1.05,c:1.05,s:1.25,sp:.15,tint:"#ffb25a",blend:"soft-light",ta:.35,v:.25},{name:"Film",c:1.1,s:.85,sp:.2,n:.06,tint:"#6a8f7a",blend:"soft-light",ta:.25,v:.35},{name:"Pastel",b:1.1,c:.9,s:.9,tint:"#ffc2d6",blend:"soft-light",ta:.45},{name:"Fade",b:1.08,c:.82,s:.75,tint:"#cdbbff",blend:"soft-light",ta:.35},{name:"Vivid",c:1.15,s:1.55},{name:"Mono",g:1,c:1.2},{name:"Noir",g:1,c:1.5,b:.92,n:.05,v:.55},{name:"Moody",b:.9,c:1.2,s:.8,tint:"#3b4fa8",blend:"soft-light",ta:.4,v:.45}];
const cssOf=f=>`brightness(${f.b||1}) contrast(${f.c||1}) saturate(${f.s||1}) grayscale(${f.g||0}) sepia(${f.sp||0})`;
FILTERS.forEach((f,i)=>{const sw=el("span",{className:"sw"},el("i"));sw.style.filter=cssOf(f);if(f.tint)Object.assign(sw.firstChild.style,{background:f.tint,mixBlendMode:f.blend,opacity:f.ta});
 const b=el("button",{className:"fb"},sw,el("span",{textContent:f.name}));b.setAttribute("aria-pressed",i===0);b.onclick=()=>{st.filter=i;[...$("filters").children].forEach((c,j)=>c.setAttribute("aria-pressed",j===i));paint()};$("filters").append(b)});
$("b-fx").onclick=()=>{$("filters").hidden=!$("filters").hidden;$("b-fx").classList.toggle("on",!$("filters").hidden)};

/* ----- pro controls: hardware when the camera supports it, software otherwise ----- */
const CT=[{k:"exp",n:"EXP",min:-3,max:3,step:.1,def:0,cap:"exposureCompensation",fmt:v=>(v>0?"+":"")+(+v).toFixed(1)+" EV"},
 {k:"iso",n:"ISO",min:100,max:3200,step:100,def:400,cap:"iso",fmt:v=>Math.round(v)},
 {k:"foc",n:"FOCUS",min:0,max:1,step:.01,def:.5,cap:"focusDistance",hwOnly:1,fmt:v=>(+v).toFixed(2)},
 {k:"wb",n:"WB",min:2500,max:8500,step:100,def:5500,cap:"colorTemperature",fmt:v=>Math.round(v)+"K"},
 {k:"zoom",n:"ZOOM",min:1,max:5,step:.1,def:1,cap:"zoom",fmt:v=>(+v).toFixed(1)+"×"}];
const MODE={iso:{exposureMode:"manual"},foc:{focusMode:"manual"},wb:{whiteBalanceMode:"manual"}},AUTO={iso:{exposureMode:"continuous"},foc:{focusMode:"continuous"},wb:{whiteBalanceMode:"continuous"}};
function setupCtl(){const caps=st.track?.getCapabilities?.()||{},set=st.track?.getSettings?.()||{};
 CT.forEach(c=>{const r=caps[c.cap],ok=r&&typeof r.min==="number";st.hw[c.k]=!!ok;st.rg[c.k]=ok?{min:r.min,max:r.max,step:r.step||c.step}:{min:c.min,max:c.max,step:c.step};
  st.v[c.k]=ok&&set[c.cap]!=null?set[c.cap]:ok?(r.min+r.max)/2:c.def;if(c.k==="zoom"&&ok)st.v.zoom=Math.max(r.min,set.zoom||r.min)});
 $("pro").replaceChildren(...CT.map(c=>{const b=el("button",{className:"pc glass",id:"pc-"+c.k},c.n,el("small",{textContent:c.hwOnly&&!st.hw[c.k]?"n/a":c.fmt(st.v[c.k])}));b.disabled=c.hwOnly&&!st.hw[c.k];b.onclick=()=>openCtl(c.k);return b}))}
function openCtl(k){if(st.ctl===k&&!$("sl").hidden){$("sl").hidden=true;$("sl-h").hidden=true;st.ctl=null;[...$("pro").children].forEach(b=>b.classList.remove("on"));return}
 st.ctl=k;const c=CT.find(x=>x.k===k),r=st.rg[k];$("sl").hidden=false;$("sl-h").hidden=false;$("sl-h").textContent=HINT[k];$("sl-n").textContent=c.n;Object.assign($("sl-r"),{min:r.min,max:r.max,step:r.step,value:st.v[k]});$("sl-v").textContent=c.fmt(st.v[k]);
 [...$("pro").children].forEach(b=>b.classList.toggle("on",b.id==="pc-"+k))}
function setCtl(k,v){const c=CT.find(x=>x.k===k);st.v[k]=+v;if(st.hw[k])st.track.applyConstraints({advanced:[{...MODE[k],[c.cap]:+v}]}).catch(()=>{});$("sl-v").textContent=c.fmt(v);$("pc-"+k).lastChild.textContent=c.fmt(v);paint()}
$("sl-r").oninput=e=>setCtl(st.ctl,e.target.value);
$("sl-a").onclick=()=>{const k=st.ctl,c=CT.find(x=>x.k===k);if(st.hw[k]){const r=st.rg[k];st.v[k]=k==="exp"?0:k==="zoom"?r.min:st.v[k];st.track.applyConstraints({advanced:[AUTO[k]||{[c.cap]:st.v[k]}]}).catch(()=>{})}else st.v[k]=c.def;paint();openCtl(k);openCtl(k);$("pc-"+k).lastChild.textContent=c.fmt(st.v[k])};
const eff=()=>effective(FILTERS[st.filter],st.v,st.hw);
function paint(){const{f,wb,z}=eff(),vd=$("video");vd.style.filter=cssOf(f);vd.style.transform=`scale(${z})`;
 Object.assign($("tint").style,{background:f.tint||"none",mixBlendMode:f.blend||"normal",opacity:f.ta||0});
 Object.assign($("wbl").style,{background:wb.ta?wb.tint:"none",mixBlendMode:"soft-light",opacity:wb.ta});
 $("vig").style.background=f.v?`radial-gradient(ellipse at center,transparent 50%,rgba(0,0,0,${f.v}) 100%)`:"none";$("grain").style.opacity=f.n?Math.min(1,f.n*6):0}

/* ----- capture (filter + software controls baked in, never uploaded) ----- */
function applyFilter(c,f){const x=c.getContext("2d"),w=c.width,h=c.height;
 if(f.b||f.c||f.s||f.g||f.sp||f.n){const im=x.getImageData(0,0,w,h);filterPixels(im.data,f);x.putImageData(im,0,0)}
 if(f.tint){x.globalCompositeOperation=f.blend;x.globalAlpha=f.ta;x.fillStyle=f.tint;x.fillRect(0,0,w,h);x.globalCompositeOperation="source-over";x.globalAlpha=1}
 if(f.v){const g=x.createRadialGradient(w/2,h/2,Math.min(w,h)*.35,w/2,h/2,Math.hypot(w,h)/2);g.addColorStop(0,"rgba(0,0,0,0)");g.addColorStop(1,`rgba(0,0,0,${f.v})`);x.fillStyle=g;x.fillRect(0,0,w,h)}}
function cover(x,v,dw,dh,z){const sw=v.videoWidth,sh=v.videoHeight,s=Math.max(dw/sw,dh/sh)*z,cw=dw/s,ch=dh/s;x.drawImage(v,(sw-cw)/2,(sh-ch)/2,cw,ch,0,0,dw,dh)}
function render(long){const fr=$("frame"),a=fr.clientWidth/fr.clientHeight,w=Math.round(a>=1?long:long*a),h=Math.round(a>=1?long/a:long),c=document.createElement("canvas");c.width=w;c.height=h;cover(c.getContext("2d"),$("video"),w,h,eff().z);return c}
const capture=()=>{if(!$("video").videoWidth)return;navigator.vibrate?.(20);const{f,wb}=eff(),c=render(1920);applyFilter(c,f);if(wb.ta)applyFilter(c,wb);
 const fl=$("flash");fl.classList.remove("go");void fl.offsetWidth;fl.classList.add("go");
 c.toBlob(b=>{st.shots.unshift({url:URL.createObjectURL(b),blob:b,name:`aaksha-${Date.now()}.jpg`});shots();toast("Saved to Image preview",2000)},"image/jpeg",.92)};
let timerSec=0,counting=0;
function shoot(){const c=$("count");if(counting){clearInterval(counting);counting=0;c.hidden=true;toast("Timer cancelled",1500);return}
 if(!timerSec)return capture();let n=timerSec;c.hidden=false;c.textContent=n;toast(`Timer started: ${n} seconds. Get into position.`,2500);
 counting=setInterval(()=>{n--;if(n<=0){clearInterval(counting);counting=0;c.hidden=true;capture()}else{c.textContent=n;if(n<=3)navigator.vibrate?.(30)}},1000)}
$("b-shut").onclick=shoot;
function shots(){const g=$("shots");g.replaceChildren();$("g-empty").hidden=!!st.shots.length;$("b-thumb").style.backgroundImage=st.shots[0]?`url(${st.shots[0].url})`:"none";
 st.shots.forEach((s,i)=>{const sv=el("button",{textContent:"Save"});sv.onclick=async()=>{const f=new File([s.blob],s.name,{type:"image/jpeg"});if(navigator.canShare?.({files:[f]})){try{await navigator.share({files:[f]});return}catch(e){if(e.name==="AbortError")return}}el("a",{href:s.url,download:s.name}).click()};
  const rm=el("button",{textContent:"Delete"});rm.onclick=()=>{URL.revokeObjectURL(s.url);st.shots.splice(i,1);shots()};g.append(el("div",{className:"shot"},el("img",{src:s.url,alt:"Shot "+(i+1)}),el("div",{},sv,rm)))})}
const gal=o=>{$("gal").hidden=!o;$("menu").hidden=true};$("b-thumb").onclick=()=>gal(1);$("m-gal").onclick=()=>gal(1);$("g-x").onclick=()=>gal(0);

/* ----- AI: environment scan and pose outlines ----- */
async function api(body,ms=25000){const c=new AbortController(),t=setTimeout(()=>c.abort(),ms);
 try{const r=await fetch("/api/analyze",{method:"POST",signal:c.signal,headers:{"Content-Type":"application/json"},body:JSON.stringify({goal:$("goal").value,skill:$("skill").value,notes:$("notes").value,...body})});
  const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||"Request failed");return j}
 catch(e){throw new Error(e.name==="AbortError"?"The assistant took too long. Try again.":e.message)}finally{clearTimeout(t)}}
async function scan(){if(st.busy||!$("video").videoWidth)return;st.busy=true;$("b-env").setAttribute("aria-busy","true");$("scan").className="go";const msgs=["Looking at the light…","Checking the surroundings…","Drafting pose ideas…"];let mi=0;toast("Scanning your scene. "+msgs[0],25000);const mt=setInterval(()=>toast(msgs[++mi%3],25000,true),2500);
 try{const res=await api({mode:"scene",images:[render(768).toDataURL("image/jpeg",.8).split(",")[1]]});
  st.scene=res;st.pi=0;st.hide=false;drawOv();$("b-rec").hidden=false;renderRec();toast(res.summary+" Open Tips for suggested settings.",9000);say(`${res.summary} Pose: ${res.poses?.[0]?.name||"none"}. ${res.poses?.[0]?.tip||""}`)}
 catch(e){toast(e.message+" Tap Environment to try again.",7000)}finally{clearInterval(mt);st.busy=false;$("b-env").removeAttribute("aria-busy");$("scan").className=""}}
$("b-env").onclick=scan;
$("b-pose").onclick=()=>{const p=st.scene?.poses;if(!p?.length)return scan();st.pi=(st.pi+1)%p.length;st.hide=false;drawOv();toast(`${p[st.pi].name}: ${p[st.pi].tip}`,6000);say(`${p[st.pi].name}. ${p[st.pi].tip}`)};
$("frame").onclick=()=>{if(st.scene){st.hide=!st.hide;drawOv()}};
const NS="http://www.w3.org/2000/svg",BONES=[["head","neck"],["neck","ls"],["neck","rs"],["ls","le"],["le","lw"],["rs","re"],["re","rw"],["ls","lh"],["rs","rh"],["lh","rh"],["lh","lk"],["lk","la"],["rh","rk"],["rk","ra"]];
function drawOv(){const sv=$("ov"),lb=$("lbls");sv.replaceChildren();lb.replaceChildren();const sc=st.hide?null:st.scene;if(!sc)return;
 const fr=$("frame"),asp=fr.clientWidth/fr.clientHeight,add=(t,a,c)=>{const e=document.createElementNS(NS,t);for(const k in a)e.setAttribute(k,a[k]);e.setAttribute("class",c);sv.append(e)};
 const label=(x,y,t,col)=>lb.append(el("span",{className:"lbl",textContent:t,style:`left:${Math.min(88,Math.max(12,x))}%;top:${y}%;color:${col}`}));
 const L=sc.light;if(L){const{x:lx,y:ly}=lightPos(L.angle),rx=4.5,ry=rx*asp;
  add("ellipse",{cx:lx,cy:ly,rx:rx*.55,ry:ry*.55},"lt");for(let i=0;i<8;i++){const t=i*Math.PI/4;add("line",{x1:lx+Math.cos(t)*rx*.9,y1:ly+Math.sin(t)*ry*.9,x2:lx+Math.cos(t)*rx*1.5,y2:ly+Math.sin(t)*ry*1.5},"lt")}
  const dx=50-lx,dy=50-ly,n=Math.hypot(dx,dy)||1,ux=dx/n,uy=dy/n;[-5,0,5].forEach(o=>add("line",{x1:lx+ux*12-uy*o,y1:ly+uy*12+ux*o,x2:lx+ux*(12+n*.38)-uy*o,y2:ly+uy*(12+n*.38)+ux*o},"lt d"));
  label(lx,Math.min(ly+8,92),`Light ${L.type||""}`.trim(),"var(--sun)")}
 const p=sc.poses?.[st.pi];if(p){const q=k=>[p[k].x*100,p[k].y*100];BONES.forEach(([a,b])=>{const A=q(a),B=q(b);add("line",{x1:A[0],y1:A[1],x2:B[0],y2:B[1]},"ps")});
  const H=q("head"),N=q("neck"),ry=Math.max(3.5,Math.abs(N[1]-H[1])*.9);add("ellipse",{cx:H[0],cy:H[1],rx:ry/asp,ry},"ps");label(q("la")[0]/2+q("ra")[0]/2,Math.min(94,Math.max(q("la")[1],q("ra")[1])+2),`${p.name} (${st.pi+1}/${sc.poses.length})`,"var(--rose)")}}

/* ----- voice assist (optional, off by default; speech output only) ----- */
function say(t){if(!st.voice||!("speechSynthesis" in window))return;speechSynthesis.cancel();speechSynthesis.speak(new SpeechSynthesisUtterance(t))}
$("m-voice").onclick=()=>{st.voice=!st.voice;$("m-voice").setAttribute("aria-pressed",st.voice);$("m-voice-s").textContent=st.voice?"On":"Off";if(!st.voice)speechSynthesis.cancel();else say("Voice assist on")};

/* ----- camera lifecycle ----- */
async function startCamera(){try{stopCamera(1);
 st.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:st.facing,width:{ideal:1920}},audio:false});st.track=st.stream.getVideoTracks()[0];
 const v=$("video");v.srcObject=st.stream;await v.play();$("cstart").hidden=true;$("b-shut").disabled=false;setupCtl();paint();paintGrid();fit();
 if(window.DeviceOrientationEvent){const go=()=>addEventListener("deviceorientation",onTilt);typeof DeviceOrientationEvent.requestPermission==="function"?DeviceOrientationEvent.requestPermission().then(r=>r==="granted"&&go()).catch(()=>{}):go()}
 }catch(e){$("cstart").hidden=false;$("cmsg").textContent=e.name==="NotAllowedError"?"Camera access is blocked. Tap the lock icon in your browser's address bar, set Camera to Allow, then press Start camera.":"Could not open the camera: "+(e.message||e.name)}}
function stopCamera(keep){st.stream?.getTracks().forEach(t=>t.stop());st.stream=st.track=null;$("video").srcObject=null;removeEventListener("deviceorientation",onTilt);$("b-shut").disabled=true;if(!keep){$("cstart").hidden=false;$("cmsg").textContent="Camera stopped. Nothing was uploaded."}}
$("b-start").onclick=startCamera;
$("m-flip").onclick=()=>{st.facing=st.facing==="environment"?"user":"environment";$("menu").hidden=true;startCamera()};
$("m-home").onclick=()=>{$("menu").hidden=true;goHome()};
document.addEventListener("visibilitychange",()=>{if(document.hidden&&st.stream)stopCamera()});addEventListener("pagehide",()=>stopCamera(1));

/* ----- menu, privacy, prefs, PWA ----- */
$("b-menu").onclick=()=>{$("menu").hidden=!$("menu").hidden;$("ratio-pop").hidden=true};$("m-x").onclick=()=>$("menu").hidden=true;
$("m-priv").onclick=()=>$("dlg").showModal();$("d-x").onclick=()=>$("dlg").close();
(()=>{const p=store.get();["goal","skill","notes"].forEach(k=>{if(p[k])$(k).value=p[k];$(k).onchange=()=>store.set({...store.get(),[k]:$(k).value})})})();
if("serviceWorker" in navigator)navigator.serviceWorker.register("sw.js").catch(()=>{});

/* ----- Gemini recommendations + assistant ----- */
const REC_KEYS={exp:"exposure_ev",iso:"iso",wb:"white_balance_k",zoom:"zoom"};
function renderRec(){const s=st.scene,b=$("rec-body");b.replaceChildren();
 if(!s){b.append(el("p",{textContent:"Tap Environment first so Gemini can look at your scene."}));$("rec-apply").hidden=true;return}
 $("rec-apply").hidden=false;const dl=el("dl"),row=(t,v)=>v&&dl.append(el("dt",{textContent:t}),el("dd",{textContent:v})),R=s.recommendations,S=R.settings;
 row("Scene",s.scene);row("Lighting",[s.light.type,s.light.quality,s.light.tip].filter(Boolean).join(". "));row("Composition",R.composition.join(" • "));row("Camera tip",R.camera_tip);
 row("Suggested settings",`Exposure ${S.exposure_ev>0?"+":""}${S.exposure_ev} EV · ISO ${S.iso} · White balance ${S.white_balance_k}K · Zoom ${S.zoom}× · Filter ${S.filter}`);b.append(dl)}
const openRec=()=>{$("menu").hidden=true;renderRec();$("rec").showModal()};
$("b-rec").onclick=openRec;$("m-rec").onclick=openRec;$("rec-x").onclick=()=>$("rec").close();
$("rec-apply").onclick=()=>{const S=st.scene?.recommendations.settings;if(!S)return;
 for(const[k,f]of Object.entries(REC_KEYS)){const r=st.rg[k];if(r)setCtl(k,clamp(S[f],r.min,r.max))}
 $("filters").children[FILTERS.findIndex(f=>f.name===S.filter)]?.click();$("rec").close();toast("Recommended settings applied. Fine-tune any slider.")};
$("ask-f").onsubmit=async e=>{e.preventDefault();const q=$("ask-q").value.trim(),a=$("ask-a");if(q.length<2)return;a.textContent="Thinking…";
 try{const s=st.scene,ctx=s?`${s.scene}. ${s.light.type}. ${s.summary}`:"No scan yet.";a.textContent=(await api({mode:"ask",question:q,context:ctx})).answer;say(a.textContent)}catch(err){a.textContent=err.message}};

/* ----- accessibility: expanded state, focus, keyboard ----- */
const watch=(panel,btn,focus)=>{btn.setAttribute("aria-expanded","false");new MutationObserver(()=>{btn.setAttribute("aria-expanded",String(!panel.hidden));if(focus&&!panel.hidden)panel.querySelector("button,select,input")?.focus()}).observe(panel,{attributes:true,attributeFilter:["hidden"]})};
watch($("menu"),$("b-menu"),1);watch($("ratio-pop"),$("b-ratio"),0);watch($("filters"),$("b-fx"),0);
$("sl-r").addEventListener("input",()=>$("sl-r").setAttribute("aria-valuetext",$("sl-v").textContent));
addEventListener("keydown",e=>{if($("cam").hidden||e.ctrlKey||e.metaKey||e.altKey)return;
 if(e.key==="Escape"){for(const[p,b]of[["menu","b-menu"],["ratio-pop","b-ratio"],["gal","b-thumb"]])if(!$(p).hidden){$(p).hidden=true;$(b).focus();break}return}
 if(e.target.matches("input,select,textarea,dialog *"))return;
 if(e.key===" "&&!e.target.matches("button")){e.preventDefault();$("b-shut").click()}else if(e.key==="e")$("b-env").click();else if(e.key==="p")$("b-pose").click()});

/* ----- friendliness: hints, timer, help, remembered settings ----- */
const HINT={exp:"Exposure: slide right for a brighter photo, left for darker.",iso:"ISO: higher is brighter in dim light but a little grainier.",foc:"Focus: slide to sharpen near or far things.",wb:"White balance: lower looks cooler and bluer, higher looks warmer.",zoom:"Zoom: get closer without moving."};
[["Off",0],["3 s",3],["10 s",10]].forEach(([n,s])=>{const b=el("button",{textContent:n});b.setAttribute("aria-pressed",s===0);b.onclick=()=>{timerSec=s;[...$("tm-chips").children].forEach(c=>c.setAttribute("aria-pressed",c===b));store.set({...store.get(),timer:s})};$("tm-chips").append(b)});
const openHelp=()=>{$("menu").hidden=true;$("help").showModal()};$("m-help").onclick=openHelp;$("help-x").onclick=()=>{$("help").close();store.set({...store.get(),seen:1})};
const _start=startCamera;$("b-start").onclick=async()=>{await _start();if(st.stream&&!store.get().seen)openHelp()};
(()=>{const p=store.get(),pick=(box,t)=>[...$(box).children].find(c=>c.textContent===t)?.click();
 if(p.ar)pick("ar-chips",p.ar);if(p.grid)pick("gr-chips",p.grid);if(p.level===false)$("lv-btn").click();if(p.timer)pick("tm-chips",p.timer+" s");
 if(p.filter)$("filters").children[p.filter]?.click();
 $("ar-chips").addEventListener("click",e=>{if(e.target.matches("button"))store.set({...store.get(),ar:e.target.textContent})});
 $("gr-chips").addEventListener("click",e=>{if(e.target.matches("button"))store.set({...store.get(),grid:e.target.textContent})});
 $("lv-btn").addEventListener("click",()=>store.set({...store.get(),level:st.level}));
 $("filters").addEventListener("click",()=>store.set({...store.get(),filter:st.filter}))})();
