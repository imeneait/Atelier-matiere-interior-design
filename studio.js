const $=id=>document.getElementById(id), edit=$('edit'), compare=$('compare');
const context=edit.getContext('2d',{willReadFrequently:true}), cc=compare.getContext('2d');
let original, mask, reference, result, mode='auto', lastManual='add', finishMode='style', history=[], demo=true, drawing=false, stamp=0;
const loadImage=url=>new Promise((resolve,reject)=>{const im=new Image();if(url.startsWith("https:"))im.crossOrigin="anonymous";im.onload=()=>resolve(im);im.onerror=()=>reject(Error('Image illisible. Essayez un JPEG ou un PNG.'));im.src=url;});
function message(s){$('status').textContent=s;}
function invalidate(){stamp++;result=null;$('download').removeAttribute('href');show();}
function show(){
 if(!original)return;
 const overlay=new ImageData(new Uint8ClampedArray(original.data),edit.width,edit.height);
 for(let i=0;i<mask.length;i++)if(mask[i]){overlay.data[4*i]=.5*overlay.data[4*i]+110;overlay.data[4*i+1]*=.72;overlay.data[4*i+2]*=.84;}
 context.putImageData(overlay,0,0);cc.putImageData(original,0,0);
 const v=Number($('split').value),x=Math.round(edit.width*v/100);
 if(result){if(x<edit.width)cc.putImageData(result,0,0,x,0,edit.width-x,edit.height);if(x>0&&x<edit.width){cc.fillStyle='#fff';cc.fillRect(x-1,0,2,edit.height);}}
 const n=mask.reduce((a,b)=>a+b,0);
 $('selection').textContent=n?'Zone sélectionnée : '+Math.max(1,Math.round(100*n/mask.length))+' % de l’image':'Aucune zone sélectionnée';
 const has=!!result;
 $('save').disabled=$('regen').disabled=$('reset').disabled=$('split').disabled=!has;
 document.querySelectorAll('[data-view]').forEach(b=>{b.disabled=!has;b.setAttribute('aria-pressed',String(has&&((b.dataset.view==='before'&&v>=100)||(b.dataset.view==='after'&&v<=0)||(b.dataset.view==='split'&&v>0&&v<100))));});
 $('empty').hidden=has;
 $('tagBefore').hidden=!has||v<=0;$('tagAfter').hidden=!has||v>=100;
 $('nav1').className=n?'done':'active';$('nav2').className=!n?'':has?'done':'active';$('nav3').className=has?'active':'';
}
async function openScene(url,isDemo){
 const version=++stamp,im=await loadImage(url);if(version!==stamp)return;
 const f=Math.min(1,800/im.width,650/im.height);
 edit.width=compare.width=Math.max(1,Math.round(im.width*f));edit.height=compare.height=Math.max(1,Math.round(im.height*f));
 context.drawImage(im,0,0,edit.width,edit.height);original=context.getImageData(0,0,edit.width,edit.height);
 demo=isDemo;reference=null;mask=new Uint8Array(edit.width*edit.height);history=[];result=null;$('download').removeAttribute('href');
 if(isDemo){const ref=await loadImage(maskURL);if(version!==stamp)return;context.drawImage(ref,0,0);const data=context.getImageData(0,0,edit.width,edit.height).data;reference=mask.map((_,i)=>Number(data[4*i]>127));}
 show();message('Touchez une surface puis ajustez la sélection.');
}
function snapshot(){history.push(mask.slice());if(history.length>8)history.shift();}
function touch(e){
 const r=edit.getBoundingClientRect(),w=edit.width,h=edit.height;
 const x=Math.max(0,Math.min(w-1,Math.floor((e.clientX-r.left)*w/r.width))),y=Math.max(0,Math.min(h-1,Math.floor((e.clientY-r.top)*h/r.height)));
 if(mode==='sam'){segmentSAM(x,y);return;}
 if(mode==='auto'){const part=selectRegion(original.data,w,h,y*w+x,Number($('tol').value));let n=0;for(let i=0;i<part.length;i++)n+=part[i];
  if(n>.35*mask.length){history.pop();message('Tolérance trop haute : '+Math.round(100*n/mask.length)+' % de l’image sélectionnée. Baissez la tolérance et recommencez.');return;}
  for(let i=0;i<mask.length;i++)mask[i]|=part[i];}
 else {const rad=Number($('radius').value);for(let j=Math.max(0,y-rad);j<=Math.min(h-1,y+rad);j++)for(let i=Math.max(0,x-rad);i<=Math.min(w-1,x+rad);i++)if((i-x)**2+(j-y)**2<=rad**2)mask[j*w+i]=Number(mode==='add');}
 invalidate();
}
edit.onpointerdown=e=>{if(!original)return;edit.setPointerCapture(e.pointerId);snapshot();drawing=true;try{touch(e);}catch(err){drawing=false;message(err.message);}};
edit.onpointermove=e=>{if(drawing&&['add','remove'].includes(mode))touch(e);};edit.onpointerup=edit.onpointercancel=()=>drawing=false;
const hints={auto:'Touchez une fois le meuble : toute la zone de couleur proche est sélectionnée.',add:'Peignez sur le meuble pour ajouter des zones à la sélection.',remove:'Peignez pour retirer des zones (le coussin, les pieds…).',sam:'Touchez le meuble : l’IA trouve ses contours. Nécessite le serveur IA.'};
function setMode(m){mode=m;if(m==='add'||m==='remove')lastManual=m;
 edit.classList.toggle('painting',m==='add'||m==='remove');
 const tab=(m==='add'||m==='remove')?'manual':m;
 document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===tab)));
 document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===m)));
 ['auto','manual','sam'].forEach(t=>$('opts-'+t).hidden=t!==tab);
 $('hint').textContent=hints[m];
 if(m==='sam'&&!/^https:\/\//.test($('server').value.trim()))message('L’IA (SAM) a besoin du serveur Colab. Sans lui, utilisez la méthode Assistée.');}
$('tol').oninput=()=>$('tolv').textContent=$('tol').value;$('radius').oninput=()=>$('radv').textContent=$('radius').value;
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>setMode(b.dataset.tab==='manual'?lastManual:b.dataset.tab));
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>setMode(b.dataset.mode));setMode('auto');
$('openAdv').onclick=()=>{const d=$('advanced');d.open=true;d.scrollIntoView({behavior:'smooth',block:'center'});$('server').focus({preventScroll:true});};
$('clear').onclick=()=>{snapshot();mask.fill(0);invalidate();};$('undo').onclick=()=>{if(history.length){mask=history.pop();invalidate();}};
$('score').onclick=()=>{try{$('iou').textContent=reference?'IoU par rapport au canapé annoté : '+overlap(mask,reference).toFixed(3):'La photo importée ne possède pas de masque de référence.';}catch(e){message(e.message);}};
const hexRGB=hex=>hex.match(/\w\w/g).map(v=>parseInt(v,16));
function noiseField(w,h,m,seedValue){
 let seed=(Number(seedValue)||1)>>>0;
 function random(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;}
 const field=new Float32Array(w*h);
 for(let i=0;i<field.length;i++){let v=(random()+random()+random()+random()-2)*Math.sqrt(3)*m.noise;
  for(let j=0;j<m.weights.length;j++){const [dy,dx]=m.offsets[j];if(i%w>=dx&&Math.floor(i/w)>=dy)v+=m.weights[j]*field[i-dy*w-dx];}
  field[i]=Math.max(-45,Math.min(45,v));}
 return field;}
function synthesize(){
 const rgb=hexRGB($('color').value),m=textures[$('texture').value],w=edit.width,h=edit.height;
 const field=noiseField(w,h,m,$('seed').value),dst=new Uint8ClampedArray(original.data);
 for(let i=0;i<field.length;i++)if(mask[i]){const k=4*i,lum=(.2126*dst[k]+.7152*dst[k+1]+.0722*dst[k+2])/128;for(let c=0;c<3;c++)dst[k+c]=rgb[c]*(.35+.65*lum)+field[i];}
 return dst;}
function finish(raw){
 result=new ImageData(composite(original.data,raw,mask),edit.width,edit.height);
 const c=document.createElement('canvas');c.width=edit.width;c.height=edit.height;c.getContext('2d').putImageData(result,0,0);$('download').href=c.toDataURL('image/png');show();
}
function busy(b,on,label){if(on){b.dataset.label=b.textContent;b.textContent=label;b.disabled=true;b.classList.add('busy');}else{if(b.classList.contains('busy')){b.textContent=b.dataset.label;b.classList.remove('busy');}b.disabled=false;}}
function goResult(){$('step3').scrollIntoView({behavior:'smooth',block:'start'});}
const aiMode=()=>finishMode==='free'||$('useAI').checked;
const matEn={Velours:'velvet',Lin:'linen','Bouclé':'boucle'};
function colorName(hex){const [r,g,b]=hexRGB(hex).map(v=>v/255),mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2,d=mx-mn;let hh=0,sat=0;
 if(d){sat=d/(1-Math.abs(2*l-1));hh=mx===r?((g-b)/d+(g<b?6:0)):mx===g?(b-r)/d+2:(r-g)/d+4;hh*=60;}
 if(sat<.12)return l>.85?'off-white':l>.6?'light grey':l>.3?'grey':'charcoal';
 if(hh>=15&&hh<65&&l>.8)return 'cream';
 if(hh>=15&&hh<50&&l<.45)return 'brown';
 let base=hh<15||hh>=345?'red':hh<40?'orange':hh<65?'yellow':hh<95?'lime green':hh<165?'green':hh<200?'teal':hh<255?'blue':hh<290?'purple':'pink';
 if(base==='red'&&l>.6)base='pink';
 return (l>.72?'light ':l<.25?'dark ':'')+base;}
function buildPrompt(){return finishMode==='free'?$('prompt').value.trim():colorName($('color').value)+' '+matEn[$('texture').value]+' upholstery, realistic fabric texture';}
function updateApply(){const ai=aiMode(),btn=$('apply');
 if(!btn.classList.contains('busy'))btn.textContent=ai?'Générer avec l’IA':'Appliquer la finition';
 const p=$('autoPrompt');p.hidden=!(finishMode==='style'&&$('useAI').checked);if(!p.hidden)p.textContent='Consigne envoyée à l’IA : « '+buildPrompt()+' »';}
function setFinish(m){finishMode=m;document.querySelectorAll('[data-finish]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.finish===m)));$('finish-style').hidden=m!=='style';$('finish-free').hidden=m!=='free';updateApply();}
document.querySelectorAll('[data-finish]').forEach(b=>b.onclick=()=>setFinish(b.dataset.finish));
$('useAI').onchange=()=>{updateApply();if($('useAI').checked&&!/^https:\/\//.test($('server').value.trim())){$('advanced').open=true;message('Collez d’abord l’adresse du serveur IA (Connexion au serveur IA).');}};
$('prompt').oninput=updateApply;
$('apply').onclick=()=>{
 if(!mask.some(Boolean)){message('Sélectionnez d’abord une zone sur l’image (étape 1).');$('step1').scrollIntoView({behavior:'smooth',block:'start'});return;}
 if(aiMode()){runDiffusion();return;}
 busy($('apply'),true,'Application…');message('Application de la finition…');
 setTimeout(()=>{try{finish(synthesize());message('Finition appliquée. Faites glisser le curseur pour comparer.');goResult();}catch(e){message(e.message);}finally{busy($('apply'),false);}},40);};
async function runDiffusion(){
 const version=stamp;
 try{
  const prompt=buildPrompt();if(!prompt)throw Error('Décrivez le résultat voulu.');
  const url=$('server').value.trim();if(!/^https:\/\//.test(url)){$('advanced').open=true;throw Error('Adresse HTTPS du serveur IA requise (Connexion au serveur IA).');}
  busy($('apply'),true,'Génération…');message('Génération sur le serveur (10 à 60 s)…');
  const {Client}=await import('https://cdn.jsdelivr.net/npm/@gradio/client@1.15.0/+esm');
  async function blob(im){const c=document.createElement('canvas');c.width=im.width;c.height=im.height;c.getContext('2d').putImageData(im,0,0);return new Promise(r=>c.toBlob(r));}
  const alpha=new ImageData(edit.width,edit.height);for(let i=0;i<mask.length;i++){alpha.data.fill(mask[i]*255,4*i,4*i+3);alpha.data[4*i+3]=255;}
  const client=await Client.connect(url);const out=await client.predict('/retoucher',[await blob(original),await blob(alpha),prompt,Number($('seed').value)]);
  const im=await loadImage(out.data[0].url);if(stamp!==version)throw Error('Sélection modifiée. Relancez la génération.');
  const c=document.createElement('canvas');c.width=edit.width;c.height=edit.height;const ctx=c.getContext('2d');ctx.drawImage(im,0,0,c.width,c.height);
  finish(ctx.getImageData(0,0,c.width,c.height).data);message('Variante par IA prête. Faites glisser le curseur pour comparer.');goResult();
 }catch(e){message('Diffusion : '+e.message);}finally{busy($('apply'),false);}}
function setColor(hex){$('color').value=hex;document.querySelectorAll('[data-color]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.color.toLowerCase()===hex.toLowerCase())));$('color').parentNode.style.setProperty('--c',hex);drawPreviews();updateApply();}
function setTexture(n){$('texture').value=n;document.querySelectorAll('[data-texture]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.texture===n)));updateApply();}
function drawPreviews(){const rgb=hexRGB($('color').value);document.querySelectorAll('[data-texture]').forEach(b=>{const cv=b.querySelector('canvas'),w=cv.width,h=cv.height,field=noiseField(w,h,textures[b.dataset.texture],$('seed').value),ctx=cv.getContext('2d'),img=ctx.createImageData(w,h);
 for(let i=0;i<field.length;i++)for(let c=0;c<3;c++)img.data[4*i+c]=Math.max(0,Math.min(255,rgb[c]*.9+field[i]));
 for(let i=0;i<field.length;i++)img.data[4*i+3]=255;ctx.putImageData(img,0,0);});}
document.querySelectorAll('[data-color]').forEach(b=>b.onclick=()=>setColor(b.dataset.color));
$('color').oninput=()=>setColor($('color').value);
document.querySelectorAll('[data-texture]').forEach(b=>b.onclick=()=>setTexture(b.dataset.texture));
$('seed').oninput=()=>{$('seedv').textContent=$('seed').value;drawPreviews();};
$('preset').onclick=()=>{setFinish('style');$('useAI').checked=false;setColor('#7a5c3e');setTexture('Lin');$('seed').value=12;$('seedv').textContent=12;drawPreviews();$('apply').click();};
$('split').oninput=show;
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{$('split').value={before:100,split:50,after:0}[b.dataset.view];show();});
let dragging=false;
function setSplit(e){const r=compare.getBoundingClientRect();$('split').value=Math.max(0,Math.min(100,Math.round(100*(e.clientX-r.left)/r.width)));show();}
compare.onpointerdown=e=>{if(!result)return;dragging=true;compare.setPointerCapture(e.pointerId);setSplit(e);};
compare.onpointermove=e=>{if(dragging)setSplit(e);};compare.onpointerup=compare.onpointercancel=()=>dragging=false;
$('fs').onclick=()=>{const s=$('stage');if(document.fullscreenElement)document.exitFullscreen();else if(s.requestFullscreen)s.requestFullscreen();};
$('reset').onclick=()=>{invalidate();message('Image originale rétablie. Votre sélection est conservée.');};
$('regen').onclick=()=>{$('seed').value=Number($('seed').value)%99+1;$('seedv').textContent=$('seed').value;drawPreviews();$('apply').click();};
try{$('server').value=localStorage.getItem('atelier-server')||'';}catch{}
$('server').oninput=()=>{try{localStorage.setItem('atelier-server',$('server').value.trim());}catch{}};
setColor($('color').value);setTexture($('texture').value);setFinish('style');
$('demo').onclick=()=>openScene(sceneURL,true);
$('photo').onchange=async e=>{const file=e.target.files[0];if(!file)return;const u=URL.createObjectURL(file);try{await openScene(u,false);}catch(e){message(e.message);}finally{URL.revokeObjectURL(u);}};
function gallery(){const box=$('gallery');box.replaceChildren();let entries=[];try{entries=JSON.parse(localStorage.getItem('atelier-variantes')||'[]');}catch{}$('galleryEmpty').hidden=entries.length>0;for(const item of entries){const a=document.createElement('a');a.href=item;a.download='variante.jpg';a.title='Télécharger cette variante';const im=new Image();im.src=item;im.alt='Télécharger cette variante';a.append(im);box.append(a);}}
$('save').onclick=()=>{try{const c=document.createElement('canvas');c.width=edit.width;c.height=edit.height;c.getContext('2d').putImageData(result,0,0);const a=JSON.parse(localStorage.getItem('atelier-variantes')||'[]');localStorage.setItem('atelier-variantes',JSON.stringify([c.toDataURL('image/jpeg',.77),...a].slice(0,5)));gallery();message('Variante enregistrée sur cet appareil.');}catch{message('Stockage local indisponible. Utilisez Télécharger le résultat.');}};
$('tests').onclick=()=>{const a=new Uint8ClampedArray([10,10,10,255,12,10,10,255,90,90,90,255,10,10,10,255]);const tests=[['Connexité',()=>selectRegion(a,4,1,0,5).join()==='1,1,0,0'],['Composition',()=>composite(a,new Uint8ClampedArray(16).fill(99),[0,1,0,0]).join()==='10,10,10,255,99,99,99,255,90,90,90,255,10,10,10,255'],['IoU',()=>Math.abs(overlap([1,1,0],[0,1,1])-1/3)<1e-9],['Masques vides',()=>overlap([0],[0])===1]];$('report').textContent=tests.map(([n,f])=>{try{return (f()?'OK':'À revoir')+' · '+n;}catch(e){return n+' · '+e.message;}}).join('\n');};
openScene(sceneURL,true).catch(e=>message(e.message));gallery();
if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol))navigator.serviceWorker.register('./sw.js').catch(()=>{});

async function segmentSAM(x,y){
 const version=++stamp;
 try{
  const url=$('server').value.trim();
  if(!url.startsWith('https://'))throw Error('Renseignez d’abord l’adresse Gradio dans Édition libre par diffusion.');
  message('SAM calcule le masque…');
  const {Client}=await import('https://cdn.jsdelivr.net/npm/@gradio/client@1.15.0/+esm');
  const c=document.createElement('canvas');c.width=edit.width;c.height=edit.height;
  const ctx=c.getContext('2d');ctx.putImageData(original,0,0);
  const blob=await new Promise(r=>c.toBlob(r));
  const client=await Client.connect(url);
  const out=await client.predict('/segmenter',[blob,x,y]);
  const im=await loadImage(out.data[0].url);if(version!==stamp)return;
  ctx.drawImage(im,0,0,c.width,c.height);
  const pix=ctx.getImageData(0,0,c.width,c.height).data;
  for(let i=0;i<mask.length;i++)mask[i]|=Number(pix[4*i]>127);
  invalidate();message('Masque SAM reçu. Corrigez ses contours avant la génération.');
 }catch(e){message('SAM : '+e.message);}
}
