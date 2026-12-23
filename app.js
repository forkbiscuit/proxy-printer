'use strict'
const $=id=>document.getElementById(id)
const make=(tag,props={})=>Object.assign(document.createElement(tag),props)
const api='https://api.scryfall.com'
const defaults={crop:true,black:true,bleed:true,skip:false,list:false,water:false,tokens:false}
const labels=['Crop marks','Black corners','Bleed','Skip basic lands','Print decklist','Playtest watermark','Include tokens']
for(const [i,id] of Object.keys(defaults).entries()){
 const label=make('label',{textContent:labels[i]})
 if(id==='black'){
 const select=make('select',{id})
 select.add(new Option('3 mm · Auto','auto'))
 select.add(new Option('3 mm · All cards','all'))
 select.add(new Option('Off','off'))
 label.append(select)
 $('checks').append(label)
 continue
 }
 if(id==='bleed')label.append(make('small',{textContent:'Up to 1.5 mm'}))
 label.append(make('input',{type:'checkbox',id,checked:defaults[id]}))
 $('checks').append(label)
}
for(let i=50;i<=150;i++)$('scale').add(new Option(i+'%',i,false,i===100))
let unresolved=[],applied="",deck=[],page=0,grid=false,busy=false,undo=null
const notice=t=>$('status').textContent=t
let accountSession=null
try{accountSession=JSON.parse(sessionStorage.getItem('printerSession'))}catch{}
function snapshot(){
 return {deck,unresolved,applied,input:$('input').value,settings:[...document.querySelectorAll('#settings select,#checks input')].map(e=>e.type==='checkbox'?e.checked:e.value)}
}
function persist(){
 try{
  const storage=accountSession?sessionStorage:localStorage
  storage.setItem('proxy1',JSON.stringify(snapshot()))
 }
 catch{notice('Browser storage full. Changes may be lost on reload.')}
}
function applyDeck(saved){
 deck=saved.deck
 unresolved=saved.unresolved||[]
 applied=saved.applied??saved.input
 $('input').value=saved.input
 document.querySelectorAll('#settings select,#checks input').forEach((e,i)=>e.type==='checkbox'?e.checked=saved.settings[i]:e.value=e.id==='black'&&typeof saved.settings[i]==='boolean'?(saved.settings[i]?'auto':'off'):saved.settings[i])
}
try{
 const saved=JSON.parse((accountSession?sessionStorage:localStorage).getItem('proxy1'))
 if(saved)applyDeck(saved)
}catch{notice('Could not restore your last list.')}
let queue=Promise.resolve()
const delay=ms=>new Promise(r=>setTimeout(r,ms))
async function query(path,body){
 for(let n=0;n<3;n++){
 const turn=queue
 queue=turn.then(()=>delay(140))
 await turn
 const res=await fetch(api+path,{headers:{Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,method:body?'POST':'GET',signal:AbortSignal.timeout(18000)})
 if(res.status===404)return null
 if(res.ok)return res.json()
 if(res.status===429||res.status>=500){await delay(1300*(n+1));continue}
 throw Error('Check the card name or set code.')
 }
 throw Error('Scryfall is busy. Try again shortly.')
}
async function search(q,order='released'){
 let path='/cards/search?unique=prints&include_extras=true&include_variations=true&order='+order+'&q='+encodeURIComponent(q),out=[]
 while(path){
 const r=await query(path)
 if(!r)break
 out.push(...r.data)
 path=r.has_more?r.next_page.slice(api.length):null
 }
 return out
}
const clean=s=>s.normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim()
function parse(line){
 let s=line.replace(/^(SB|MB):\s*/i,'').replace(/\s+(?:\*F\*|\*E\*|#.*|\[.*\]).*$/i,'').trim()
 const count=s.match(/^(\d+)x?\s+/i)
 if(count)s=s.slice(count[0].length)
 const mtgo=s.match(/^\[([\w]+)(?::([^\]]+))?\]\s+(.+)$/)
 const m=mtgo?[null,mtgo[3],mtgo[1],mtgo[2]]:s.match(/^(.+?)\s+\(([\w]+)\)(?:\s+(\S+))?$/)
 return {line,qty:count?Number(count[1]):1,name:(m?m[1]:s).replace(/[’‘]/g,"'"),set:m?.[2]?.toLowerCase(),num:m?.[3]?.replace(/^0+(?=\d+$)/,'')}
}
// Keep the displayed title separate from the rules name.
function printedTitle(c){
 return c.flavor_name||c.printed_name||(c.card_faces?.some(f=>f.flavor_name||f.printed_name)
 ?c.card_faces.map(f=>f.flavor_name||f.printed_name||f.name).join(' // '):c.name)
}
// Read section boundaries before flattening the imported decklist.
function importLines(text){
 const lines=[],commanders=[],groups=[]
 let section='',lastSection='',start=true
 for(const raw of text.split(/\r\n?|\n/)){
  const line=raw.trim()
  if(!line){start=true;section='';continue}
  const heading=line.match(/^(?:\/\/\s*|#\s*)?(deck|mainboard|sideboard|commanders?|companion|maybeboard|about|tokens|lands|creatures|spells|artifacts|instants|sorceries|enchantments|planeswalkers):?$/i)
  if(heading){section=lastSection=heading[1].toLowerCase();start=true;continue}
  if(/^(?:\/\/|#)/.test(line))continue
  if(start){groups.push([]);start=false}
  const tagged=/\s+\*CMDR\*/i.test(line)
  const entry=line.replace(/\s+\*CMDR\*/ig,'').trim()
  groups.at(-1).push(entry)
  if(tagged||section.startsWith('commander'))commanders.push(entry)
  else lines.push(entry)
 }
 const tail=groups.at(-1)||[]
 const unlabelled=!lastSection||['deck','mainboard'].includes(lastSection)
 const isolated=!commanders.length&&unlabelled&&groups.length>1&&tail.length===1&&/^1x?\s+/i.test(tail[0])
 return {lines:commanders.concat(lines),isolated,leaders:commanders}
}
function commanderEligible(c){
 const front=c.card_faces?.[0]||c
 const type=front.type_line||''
 return /Legendary.*Creature/i.test(type)||/can be your commander/i.test(front.oracle_text||c.oracle_text||'')
}
function compact(c,qty=1){
 const faces=(c.image_uris?[c]:c.card_faces||[]).filter(f=>f.image_uris).map(f=>({name:printedTitle(f),...f.image_uris}))
 if(!faces.length||c.image_status==='missing')return null
 return {...metadata(c),canLead:commanderEligible(c),blackBorder:c.border_color==='black'&&!c.full_art&&!c.frame_effects?.includes('extendedart'),tokens:(c.all_parts||[]).filter(x=>x.component==="token"&&x.id!==c.id).map(x=>x.id),qty,faces,id:c.id,name:printedTitle(c),canonical:c.name,set:c.set,number:c.collector_number,artist:c.artist,setName:c.set_name,oracle:c.oracle_id,basic:/Basic .*Land/.test(c.type_line),low:c.highres_image===false||['lowres','placeholder'].includes(c.image_status)||faces.some(f=>!f.png&&!f.large)}
}
const backURL='https://backs.scryfall.io/normal/0/a/0aeebaf5-8c7d-4636-9e82-8c27447861f7.jpg'
function matches(c,p){
 return (!p.set||p.set===c.set)&&(!p.num||clean(p.num)===clean(c.collector_number))&&
 [c,...c.card_faces||[]].some(f=>[f.name,f.flavor_name,f.printed_name,printedTitle(f)].some(n=>n&&clean(n)===clean(p.name)))
}
async function resolvePrinting(p,initial){
 if(initial)return initial
 if(p.num){
 const exact=await query('/cards/'+encodeURIComponent(p.set)+'/'+encodeURIComponent(p.num))
 return exact&&matches(exact,p)?exact:null
 }
 const named=await query('/cards/named?exact='+encodeURIComponent(p.name)+(p.set?'&set='+encodeURIComponent(p.set):''))
 if(named&&matches(named,p))return named
 // Named lookups can resolve an alias to another printing of the same card.
 const quoted='"'+p.name.replaceAll('"','')+'"'
 const scope=p.set?' set:'+p.set:''
 const queries=named?.oracle_id?['oracleid:'+named.oracle_id]:['!'+quoted,quoted+' is:flavorname']
 for(const q of queries){
 const found=await search(q+scope)
 const hit=found.find(c=>matches(c,p))
 if(hit)return hit
 }
 return null
}
async function resolveLines(lines,report){
 const requests=lines.map(parse),result=[],miss=[]
 if(requests.length===1&&/^[a-z0-9]{2,6}$/i.test(lines[0])&&clean(lines[0])!=='back'){
 const code=lines[0].toLowerCase()
 const card=await query('/cards/named?exact='+encodeURIComponent(code))
 if(!card&&await query('/sets/'+code)){
 const all=await search('set:'+code,'set')
 for(const c of all){const item=compact(c);item?result.push(item):miss.push(c.name+' ('+code+') '+c.collector_number)}
 if(all.length)return {result,miss}
 }
 }
 for(let i=0;i<requests.length;i+=75){
 const batch=requests.slice(i,i+75)
 const ids=batch.filter(p=>clean(p.name)!=='back').map(p=>p.set&&p.num?{set:p.set,collector_number:p.num}:{name:p.name,set:p.set})
 let data=[]
 if(ids.length>1)try{data=(await query('/cards/collection',{identifiers:ids})).data}catch{}
 for(const p of batch){
 report?.(i+batch.indexOf(p)+1)
 if(!p.qty||p.qty>999||!p.name){miss.push(p.line);continue}
 if(clean(p.name)==='back'){
 result.push({qty:p.qty,id:'back',low:true,name:'Card back',faces:[{name:'Card back',large:backURL,normal:backURL}]})
 continue
 }
 let c=(p.set&&deck.find(x=>x.set===p.set&&x.number===p.num&&clean(x.name)===clean(p.name)))||data.find(c=>matches(c,p))
 if(c?.faces){const source=data.find(raw=>matches(raw,p));result.push({...c,canLead:c.canLead??(source&&commanderEligible(source)),qty:p.qty,auto:false});continue}
 if(!p.set){
 const pref=prefs[clean(p.name)]
 if(pref?.id){result.push({...pref,canLead:pref.canLead??(c&&commanderEligible(c)),qty:p.qty});continue}
 if(/^(plains|island|swamp|mountain|forest|wastes)$/i.test(p.name)){
 try{const z=await query('/cards/named?exact='+encodeURIComponent(p.name)+'&set=slz');if(z&&compact(z))c=z}catch{}
 }
 }
 try{
 c=await resolvePrinting(p,c)
 const requestedAlias=c&&clean(c.name)!==clean(p.name)
 if(c&&!p.set&&!requestedAlias)c=await preferredDefault(c)
 const item=c&&(!p.num||matches(c,p))&&compact(c,p.qty)
 item?result.push({...(!p.set&&prefs[clean(item.name)]?.id?prefs[clean(item.name)]:item),qty:p.qty}):miss.push(p.line)
 }catch{miss.push(p.line)}
 }
 }
 return {result,miss}
}
function syncEditor(){
 applied=[...deck.filter(c=>!c.auto).map(c=>c.qty+' '+(c.id==='back'?'back':c.name+' ('+c.set.toUpperCase()+') '+c.number)),...unresolved].join('\n')
 $('input').value=applied
}
function editing(){
 $('account').disabled=busy||$('tokens').disabled
 $('saveDeck').disabled=busy||$('tokens').disabled||$('input').value!==applied
 $('saveDeck').hidden=!accountSession||!deck.length
 $('hint').hidden=!$('saveDeck').hidden
 const pending=$('input').value!==applied
 $('undoRemoval').disabled=pending||busy
 $('add').textContent=deck.length?'Update deck':'Add cards'
 $('work').inert=busy||pending&&deck.length>0
 $('download').disabled=pending||busy||$('tokens').disabled||!deck.length||!layout(deck).faces.length
 for(const button of $('quality').querySelectorAll('button'))button.disabled=pending||busy
 $('changeNote').hidden=!pending||!deck.length
}
if(deck.length&&!$('input').value)syncEditor()
async function add(){
 if(busy)return
 if(/^https?:\/\//im.test($('input').value.trim())){notice('Paste the card names or import a text file.');return}
 const {lines,isolated,leaders}=importLines($('input').value)
 if(!lines.length){notice('Enter at least one card name.');return}
 busy=true
 editing()
 $('suggest').replaceChildren()
 $('input').disabled=$('add').disabled=$('importList').disabled=true
 $('add').textContent='Finding cards…'
 notice('Looking up '+lines.length+' lines…')
 try{
 const {result,miss}=await resolveLines(lines,i=>notice('Checking '+i+' of '+lines.length+'…'))
 if(!result.length&&miss.length){notice('No cards matched. Check the list or connection and retry.');return}
 // A final singleton after a blank line is the Moxfield commander convention.
 const leading=leaders.filter(line=>!miss.includes(line)).length
 const lastCommander=isolated&&!miss.includes(lines.at(-1))&&result.at(-1)?.canLead
 if(lastCommander)result.unshift(result.pop())
 const oldLeaders=deck.filter(c=>c.commander)
 for(const [i,c] of result.entries()){
  c.commander=leading?i<leading:lastCommander?i===0:(i<oldLeaders.length&&sameCard(oldLeaders[i],c))||(i===0&&c.canLead&&c.qty===1&&result.reduce((n,x)=>n+x.qty,0)===100)
 }
 result.sort((a,b)=>Number(b.commander)-Number(a.commander))
 const extras=deck.filter(c=>c.auto)
 deck=[]
 for(const c of result){
 const old=deck.at(-1)
 if(c.split||old?.split||old?.id!==c.id||old.commander!==c.commander||old.qty+c.qty>999){deck.push(c);continue}
 old.qty+=c.qty
 }
 unresolved=miss
 if($('tokens').checked)deck.push(...extras.filter(x=>!deck.some(c=>c.id===x.id)))
 syncEditor()
 $('input').scrollTop=0
 notice(miss.length?miss.length+' unresolved. Check the names, printings or connection and retry.':'')
 resetScroll();undo=null;removals.length=0
 if($('tokens').checked)await syncTokens()
 if(miss.length)notice(miss.length+' unresolved at the end of the list. Those cards will not print.')
 }catch(e){notice(e.message)}
 finally{
 busy=false
 $('input').disabled=$('add').disabled=$('importList').disabled=false
 $('add').textContent='Add cards'
 render()
 }
}
$('add').onclick=add
$('importList').onclick=()=>$('file').click()
$('file').onchange=async e=>{
 const f=e.target.files[0]
 if(f){$('input').value=[$('input').value,await f.text()].filter(Boolean).join('\n');persist();e.target.value='';await add()}
}
let timer
$('input').oninput=()=>{
 editing()
 persist()
 clearTimeout(timer)
 $('suggest').replaceChildren()
 const value=$('input').value
 if(value.includes('\n')||value.trim().length<3)return
 timer=setTimeout(async()=>{
 try{
 const q=parse(value).name
 const r=await query('/cards/autocomplete?include_extras=true&q='+encodeURIComponent(q))
 if(value!==$('input').value||busy)return
 for(const name of r.data.slice(0,6)){
 const b=make('button',{textContent:name})
 b.onclick=()=>{$('input').value=parse(value).qty+' '+name;add()}
 $('suggest').append(b)
 }
 }catch{}
 },300)
}
document.addEventListener('click',e=>{if(!e.target.closest('.editor'))$('suggest').replaceChildren()})
$('input').onkeydown=e=>{
 if(e.key==='Escape')$('suggest').replaceChildren()
 if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();add()}
}
let prefs=Object.create(null)
function preferenceStorage(){return accountSession?sessionStorage:localStorage}
function accountPreferences(values){
 prefs=Object.assign(Object.create(null),values)
 $('manage').hidden=!Object.keys(prefs).length
 try{sessionStorage.setItem('preferences',JSON.stringify(prefs))}catch{}
}
try{
 Object.assign(prefs,JSON.parse(preferenceStorage().getItem('preferences')))
 for(const [key,card] of Object.entries(prefs)){
  const original=clean(rulesName(card))
  if(key===original||key!==clean(card.canonical||card.name))continue
  prefs[original]??=card
  delete prefs[key]
 }
}catch{}
const code=c=>c.set?c.set.toUpperCase()+' #'+c.number:'Card back'
const warning=()=>make('strong',{className:'low',textContent:'Low resolution'})
const size=c=>code(c)+(c.low?' · Low resolution':'')
function printingLabel(c,extra=''){
 const label=make('small',{textContent:code(c)+extra})
 if(c.low)label.prepend(warning())
 return label
}
function showQuality(cards){
 const panel=$('quality')
 const flagged=[...new Map(cards.filter(c=>c.low).map(c=>[c.id,c])).values()]
 panel.replaceChildren()
 panel.hidden=!flagged.length
 if(!flagged.length)return
 const title=make('strong',{textContent:'Low resolution ('+flagged.length+')'})
 panel.append(title)
 for(const c of flagged){
 const text=c.set?c.name+' ('+code(c)+')':c.name
 const item=c.set?make('button',{className:'plain',textContent:text,onclick:()=>choose(c),title:'Change printing',disabled:$('input').value!==applied||busy}):make('span',{textContent:text})
 panel.append(item)
 }
}
const cache=new Map()
async function storePreference(key,x){
 if(accountSession)await deckLibrary.preference(key,x)

 const next={...prefs}
 if(x)next[key]=x
 else delete next[key]
 if(!accountSession)localStorage.setItem('preferences',JSON.stringify(next))
 else try{sessionStorage.setItem('preferences',JSON.stringify(next))}catch{}
 prefs=Object.assign(Object.create(null),next)
 $('manage').hidden=!Object.keys(prefs).length
}
function showPreferences(){
 $('savedList').replaceChildren()
 for(const key of Object.keys(prefs).sort()){
 const x=prefs[key]
 const row=make('div',{className:'line'})
 const remove=make('button',{className:'plain',textContent:'Remove',onclick:async()=>{
 remove.disabled=true
 try{await storePreference(key,null);showPreferences()}catch{remove.disabled=false;remove.textContent='Retry removal'}
 }})
 remove.setAttribute('aria-label','Remove preference for '+x.name)
 const details=make('div',{textContent:x.name+' · '+code(x)})
 if(x.low)details.append(warning())
 row.append(make('img',{src:x.faces[0].small||x.faces[0].normal,width:42,alt:''}),details,remove)
 $('savedList').append(row)
 }
 if(!$('savedList').children.length)$('savedList').textContent='No preferred printings saved.'
}
$('manage').hidden=!Object.keys(prefs).length
$('manage').onclick=()=>{showPreferences();$('saved').showModal()}
let selection=0
async function choose(c,copy=0,entries=printingEntries(c)){
 if(!c.set)return
 const token=++selection
 $('title').textContent=c.name
 const original=rulesName(c)
 if(original!==c.name)$('title').append(make('small',{textContent:' ('+original+')'}))
 $('filter').value=''
 copyControls(c,entries)
 $('picker').showModal()
 $('picker').scrollTop=0
 $('options').textContent='Loading printings…'
 const key=clean(original)
 const change=x=>changePrinting(c,x,copy,$('scope')?.value||'one',entries)
 function preference(){
 const pref=prefs[key]
 $('preference').textContent=pref?'Preferred · '+code(pref)+' ':''
 if(pref?.low)$('preference').append(warning())
 if(pref)$('preference').append(make('button',{className:'plain',textContent:'Remove preference',onclick:()=>save(null)}))
 }
 async function save(x){
 const picker=$('picker')
 picker.inert=true
 try{await storePreference(key,x)}
 catch(e){$('preference').textContent='Could not save preference. '+e.message;return}
 finally{picker.inert=false}
 if(token!==selection||!picker.open)return
 preference()
 if(x)change(x)
 else $('filter').oninput?.()
 }
 preference()
 $('filter').oninput=null
 try{
 const q=printingQuery(c)
 if(!cache.has(q))cache.set(q,(await search(q)).map(x=>compact(x)).filter(Boolean))
 if(token!==selection)return
 const list=cache.get(q).slice()
 for(const item of [c,...deck]){
  if(sameCard(c,item)&&!list.some(x=>x.id===item.id))list.unshift(item)
 }
 const mix=$('mix')
 if(mix){mix.disabled=list.length<2;mix.onclick=()=>mixCopies(c,list,entries)}
 function show(){
 const filter=clean($('filter').value)
 $('options').replaceChildren()
 for(const x of list.filter(x=>clean([x.name,x.canonical,x.setName,size(x),x.artist,finishSearch(x)].join(' ')).includes(filter))){
 const wrap=make('div')
 const b=art(x,()=>change(x))
 b.setAttribute('aria-pressed',x.id===c.id)
 if(x.name!==c.name)b.append(make('div',{textContent:x.name}))
 b.append(make('div',{textContent:x.setName}),printingLabel(x))
 const finish=finishLabel(x)
 if(finish)b.append(make('span',{className:'finish',textContent:finish}))
 wrap.append(b,make('button',{className:'plain',textContent:prefs[key]?.id===x.id?'Remove preference':'Save as preferred',onclick:()=>save(prefs[key]?.id===x.id?null:x)}))
 $('options').append(wrap)
 }
 if(!$('options').children.length)$('options').textContent='No matching printings.'
 }
 $('filter').oninput=show
 show()
 }catch{if(token===selection)$('options').textContent='Unable to load printings. Close and retry.'}
}
function art(c,onclick){
 const b=make('button',{className:'art',onclick})
 b.append(make('img',{src:c.faces[0].normal,alt:c.name,loading:'lazy'}))
 return b
}
// Keep a single illustration across the editor and sheet. Rotate on a fresh visit or clear.
const series=(set,start,count)=>Array.from({length:count},(_,i)=>set+'/'+(start+i))
const gallery=[
 ...series('unh',136,5), ...series('zen',230,20),
 ...series('mir',330,20), ...series('ody',331,20),
 'lea/232','lea/161','lea/39','lea/186','tmp/315',
 'usg/321','all/28','leg/307','arn/76','ice/244'
]
const galleryKey='proxy-printer-art-v1'
let artCycle={remaining:[]},hadDeck=null,artRequest=0
try{
 const stored=JSON.parse(localStorage.getItem(galleryKey))
 if(Array.isArray(stored?.remaining)){
  artCycle={...stored,remaining:stored.remaining.filter(id=>gallery.includes(id))}
 }
}catch{}
function drawArtwork(){
 if(!artCycle.remaining.length){
  const pool=gallery.slice()
  for(let i=pool.length-1;i>0;i--){
   const j=Math.floor(Math.random()*(i+1))
   ;[pool[i],pool[j]]=[pool[j],pool[i]]
  }
  if(pool.at(-1)===artCycle.last)pool.reverse()
  artCycle.remaining=pool
 }
 return artCycle.remaining.pop()
}
$('shuffle').onclick=async()=>{
 const button=$('shuffle')
 button.disabled=true
 try{await updateArtwork(false,true)}
 finally{button.disabled=false}
}
async function updateArtwork(hasDeck,manual=false){
 const rotate=hadDeck===null||(hadDeck&&!hasDeck)
 hadDeck=hasDeck
 if(!rotate&&!manual)return
 const request=++artRequest
 const credit=$('credit'),work=$('work')
 if(!manual){
  work.style.removeProperty('--art')
  credit.hidden=true
  $('pager').removeAttribute('title')
 }
 for(let attempt=0;attempt<3&&request===artRequest;attempt++){
  const id=drawArtwork()
  try{
   const card=await query('/cards/'+id)
   const src=card?.image_uris?.art_crop
   if(request!==artRequest)return
   if(!src||id===artCycle.last||(card.illustration_id&&card.illustration_id===artCycle.illustration))continue
   const image=new Image()
   image.src=src
   await image.decode()
   if(request!==artRequest)return
   work.style.setProperty('--art','url("'+image.src+'")')
   work.style.setProperty('--focus',image.naturalHeight>image.naturalWidth?'81%':'50%')
   $('welcomeArt').querySelector('img').src=image.src
   $('welcomeArt').querySelector('figcaption').textContent=[card.name,card.artist].filter(Boolean).join(' · ')
   $('welcomeArt').hidden=false
   $('artName').textContent=card.name
   $('artDetail').textContent=[card.set_name,card.artist].filter(Boolean).join(' · ')
   $('pager').title=card.name+' · '+$('artDetail').textContent
   if(manual&&!deck.length&&!busy&&$('status').textContent.startsWith('Could not load another artwork'))notice('')
   credit.hidden=false
   artCycle.last=id
   artCycle.illustration=card.illustration_id
   try{localStorage.setItem(galleryKey,JSON.stringify(artCycle))}catch{}
   return
  }catch{ /* Skip an unavailable scan without blocking the deck editor. */ }
 }
 if(manual&&request===artRequest&&!deck.length)notice('Could not load another artwork. Try again.')
}

function emptyText(){return deck.length?'All cards are skipped. Turn off Skip basic lands.':'Add cards to preview your sheet.'}
$('clear').onclick=()=>{deckLibrary.finish();removals.length=0;if(deck.length){undo={deck,unresolved};deck=[];unresolved=[]}else{deck=undo.deck;unresolved=undo.unresolved;undo=null}syncEditor();notice('');render()}
$('cards').onclick=()=>{grid=true;render()}
$('preview').onclick=()=>{grid=false;render()}
bindViews()
$('help').onclick=()=>$('guide').showModal()
$('settings').onchange=()=>render()
$('reset').onclick=()=>{
 for(const k in defaults)if(k!=='black')$(k).checked=defaults[k]
 $('black').value='auto'
 $('gap').selectedIndex=$('paper').selectedIndex=0
 $('scale').value=100
 render()
}
function deckFilename(cards){
 const names=cards.filter(c=>c.commander).map(c=>c.name.split(' // ')[0])
 const words=names.join(' ').normalize('NFC').replace(/['’](?=\p{Lu})/gu,' ').replace(/['’]/g,'').match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu)||[]
 const stem=words.map((word,i)=>{
  const lower=word.toLowerCase()
  return i?lower.replace(/^./u,ch=>ch.toUpperCase()):lower
 }).join('')
 return (stem?stem+'-':'')+'ProxyDeck.pdf'
}
$('download').onclick=async()=>{
 const controller=new AbortController()
 $('progress').showModal()
 $('cancel').onclick=$('progress').oncancel=()=>controller.abort()
 try{
 const a=layout(deck)
 const result=await createPDF(a,controller.signal,text=>$('message').textContent=text)
 if(controller.signal.aborted)return
 if(result.low.length)render()
 let outcome=''
 if(accountSession){
  $('message').textContent='Saving to My decks…'
  $('cancel').disabled=true
  $('progress').oncancel=e=>e.preventDefault()
  try{await deckLibrary.download();outcome='Saved to My decks. '}
  catch(e){outcome='PDF generated, deck not saved. '+e.message+' '}
 }
 const url=URL.createObjectURL(result.blob)
 make('a',{href:url,download:deckFilename(deck)}).click()
 setTimeout(()=>URL.revokeObjectURL(url),60000)
 notice(outcome+(result.low.length?'Lower resolution: '+result.low.join(', '):'Print at actual size (100%).'))
 }catch(e){notice(controller.signal.aborted?'Download cancelled.':e.message)}
 finally{$('cancel').disabled=false;$('progress').close()}
}
render()
restoreMetadata()

let tokenTask=0
async function syncTokens(){
 const job=++tokenTask
 $('tokens').disabled=false
 if(!$('tokens').checked||!deck.length){render();return}
 const needed=new Set(deck.filter(c=>!c.auto).flatMap(c=>c.tokens||[]))
 deck=deck.filter(c=>!c.auto||needed.has(c.origin))
 const pending=[...needed].filter(id=>!deck.some(c=>c.id===id||c.origin===id))
 if(!pending.length){render();return}
 $('tokens').disabled=true;editing()
 $('download').disabled=true
 notice('Finding tokens…')
 try{
 const items=[]
 for(let i=0;i<pending.length;i+=75){
 const ids=pending.slice(i,i+75)
 let data
 try{data=(await query('/cards/collection',{identifiers:ids.map(id=>({id}))})).data}
 catch{data=[];for(const id of ids)data.push(await query('/cards/'+id))}
 for(const id of ids){
 const c=data.find(x=>x?.id===id)
 const item=c&&compact(c)
 if(!item)throw Error('Missing token')
 const key=clean(item.name)
 const pref=prefs[key]
 items.push({...((pref?.oracle&&pref.oracle===item.oracle)?pref:item),auto:true,origin:id,qty:1})
 }
 }
 if(job!==tokenTask)return
 for(const x of items)if(!deck.some(c=>c.id===x.id||(x.oracle&&x.oracle===c.oracle)))deck.push(x)
 notice(deck.filter(c=>c.auto).length+' token types added. Adjust quantities in Cards.')
 }catch{if(job===tokenTask){$('tokens').checked=false;notice('Could not load all tokens. Switch Include tokens on to retry.')}}
 finally{if(job===tokenTask){$('tokens').disabled=false;render()}}
}
$('tokens').onchange=()=>syncTokens()

// Close on deliberate backdrop clicks, never on a drag that starts inside.
for(const dialog of [$('picker'),$('saved'),$('guide'),$('library')]){
 let startedOutside=false
 function outside(event){
 const box=dialog.getBoundingClientRect()
 return event.target===dialog&&(event.clientX<box.left||event.clientX>=box.right||
 event.clientY<box.top||event.clientY>=box.bottom)
 }
 dialog.addEventListener('pointerdown',event=>{
 startedOutside=event.button===0&&outside(event)
 })
 dialog.addEventListener('pointercancel',()=>{startedOutside=false})
 dialog.addEventListener('click',event=>{
 if(startedOutside&&outside(event))dialog.close()
 startedOutside=false
 })
 dialog.addEventListener('close',()=>{startedOutside=false})
}
