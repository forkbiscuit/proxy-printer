'use strict'
// MH2 only includes the enemy fetches. Use the original old frame for the allied cycle.
const retro=new Map([
 ['bloodstained mire','ons/313'],['flooded strand','ons/316'],['polluted delta','ons/321'],
 ['windswept heath','ons/328'],['wooded foothills','ons/330'],
 ['arid mesa','mh2/436'],['marsh flats','mh2/437'],['misty rainforest','mh2/438'],
 ['scalding tarn','mh2/439'],['verdant catacombs','mh2/440']
])
const duals=new Set(['badlands','bayou','plateau','savannah','scrubland','taiga','tropical island','tundra','underground sea','volcanic island'])
const autoPrints=new Map()
async function defaultPrint(c){
 const name=clean(c.name)
 const fetchland=retro.get(name)
 if(fetchland){
  const variant=await query('/cards/'+fetchland)
  if(variant&&clean(variant.name)===name&&compact(variant))return variant
 }
 if(duals.has(name)){
  const revised=await query('/cards/named?set=3ed&exact='+encodeURIComponent(c.name))
  if(revised?.border_color==='white'&&compact(revised))return revised
  if(c.border_color==='white')return c
 }
 if(!c.oracle_id||c.set==='slz'||c.flavor_name)return c
 if(c.border_color!=='white'&&c.image_status!=='lowres'&&!duals.has(name))return c
 const candidates=(await search('oracleid:'+c.oracle_id)).filter(x=>!x.flavor_name&&compact(x)&&(!x.games||x.games.includes('paper')))
 if(duals.has(name))return candidates.find(x=>x.border_color==='white')||c
 if(c.border_color==='white'){
  const black=candidates.filter(x=>x.border_color==='black')
  const same=black.filter(x=>c.illustration_id&&c.illustration_id===x.illustration_id)
  const best=prints=>prints.find(x=>x.highres_image&&!x.promo)||prints.find(x=>x.highres_image)||prints[0]
  return best(same)||best(black)||c
 }
 return candidates.find(x=>x.highres_image&&x.border_color==='black')||candidates.find(x=>x.highres_image)||c
}
async function preferredDefault(c){
 if(!autoPrints.has(c.id))autoPrints.set(c.id,defaultPrint(c).catch(()=>{autoPrints.delete(c.id);return c}))
 return autoPrints.get(c.id)
}
function category(c){
 if(c.commander)return 'Commander'
 if(c.auto||/\bToken\b/.test(c.type))return 'Tokens'
 const type=(c.type||'').split(' — ')[0]
 for(const key of ['Land','Creature','Planeswalker','Battle','Artifact','Enchantment','Instant','Sorcery']){
  if(type.includes(key))return key==='Sorcery'?'Sorceries':key+'s'
 }
 return 'Other'
}
// Reversible printings can repeat the same rules name on both faces and
// lack a top-level Oracle ID. Keep genuine two-name cards distinct.
function rulesName(c){
 const name=c.canonical||c.name
 const faces=name.split(' // ')
 return faces.length===2&&clean(faces[0])===clean(faces[1])?faces[0]:name
}
function sameCard(x,y){
 if(x.oracle&&x.oracle===y.oracle)return true
 if(x.oracle&&y.oracle&&rulesName(x)===x.canonical&&rulesName(y)===y.canonical)return false
 return clean(rulesName(x))===clean(rulesName(y))
}
function printingQuery(c){
 const name=rulesName(c)
 const exact='!"'+name.replaceAll('"','')+'"'
 if(!c.oracle||name!==(c.canonical||c.name))return exact
 const oracle='oracleid:'+c.oracle
 // Include reversible variants in a regular card's picker as well.
 if(name.includes(' // ')||c.auto||/\bToken\b/.test(c.type))return oracle
 return '('+oracle+' or '+exact+')'
}
function copies(c){return deck.filter(x=>sameCard(x,c)).reduce((sum,x)=>sum+x.qty,0)}
function replacement(x,c,qty){
 return {...x,qty,auto:c.auto,origin:c.origin,commander:c.commander,split:c.split}
}
function quantity(entries){return entries.reduce((n,x)=>n+x.qty,0)}
function printingEntries(c){
 return deck.filter(x=>x.id===c.id&&!!x.commander===!!c.commander&&(!x.auto||$('tokens').checked))
}
function changePrinting(c,x,copy,scope,entries){
 const index=deck.indexOf(c)
 if(index<0)return
 if(scope==='all'){
  deck=deck.map(old=>sameCard(old,c)?replacement(x,old,old.qty):old)
 }else if(scope==='group'){
  const selected=new Set(entries)
  deck=deck.map(old=>selected.has(old)?replacement(x,old,old.qty):old)
 }else if(c.qty===1)deck[index]=replacement(x,c,1)
 else{
  const parts=[]
  if(copy>0)parts.push({...c,qty:copy})
  parts.push({...replacement(x,c,1),split:true})
  if(c.qty>copy+1)parts.push({...c,qty:c.qty-copy-1})
  deck.splice(index,1,...parts)
 }
 finishChoice()
}
function finishChoice(){
 $('picker').close()
 syncEditor()
 render()
 if($('tokens').checked)syncTokens()
}
function mixCopies(c,versions,entries){
 const qty=quantity(entries)
 const choices=[c]
 const original=versions?.find(x=>x.id===c.id)||c
 const seen=new Set([original.illustration||c.id])
 for(const x of [...(versions||[])].sort((a,b)=>Number(a.low)-Number(b.low))){
  const key=x.illustration||x.id
  if(x.id===c.id||seen.has(key))continue
  choices.push(x)
  seen.add(key)
  if(choices.length===qty)break
 }
 const selected=new Set(entries)
 let n=0
 deck=deck.flatMap(old=>selected.has(old)?Array.from({length:old.qty},()=>({
  ...replacement(choices[n++%choices.length],old,1),split:true
 })): [old])
 finishChoice()
 notice(choices.length+' different artworks across '+qty+' copies.')
}
function copyControls(c,entries){
 const qty=quantity(entries)
 const box=$('copies')
 box.replaceChildren()
 const total=copies(c)
 box.hidden=total<2
 if(total<2)return
 const select=make('select',{id:'scope'})
 select.add(new Option('This copy','one'))
 if(qty>1&&qty<total)select.add(new Option('This printing ('+qty+')','group'))
 select.add(new Option('All '+total+' copies','all'))
 const label=make('label',{textContent:'Change'})
 label.append(select)
 box.append(label)
 if(qty>1){
  box.append(make('button',{id:'mix',textContent:'Mix artwork',disabled:true,title:'Keep the first copy and use distinct illustrations for the rest'}))
 }
}
async function restoreMetadata(){
 if(deck[0]?.canLead&&deck[0].commander===undefined&&deck[0].qty===1)deck[0].commander=true
 const saved=[...deck,...Object.values(prefs)].filter(c=>c.set&&c.type===undefined)
 if(!saved.length)return
 const ids=[...new Set(saved.map(c=>c.id))]
 for(let i=0;i<ids.length;i+=75){
  try{
   const {data}=await query('/cards/collection',{identifiers:ids.slice(i,i+75).map(id=>({id}))})
   for(const old of saved){
    const raw=data.find(x=>x.id===old.id)
    if(raw)Object.assign(old,metadata(raw))
   }
  }catch{continue}
 }
 try{preferenceStorage().setItem('preferences',JSON.stringify(prefs))}catch{}
 if(!busy)render()
}
function metadata(c){
 const front=c.card_faces?.[0]||c
 return {finishes:c.finishes,type:front.type_line||c.type_line||'',border:c.border_color,fullArt:!!(c.full_art||c.border_color==='borderless'||c.frame_effects?.includes('extendedart')),illustration:front.illustration_id||c.illustration_id}
}

// Mixed finishes share a scan. Flag only printings without a nonfoil option.
function finishLabel({finishes=[]}){
 if(finishes.includes('nonfoil'))return ''
 return finishes.includes('foil')||finishes.includes('etched')?'Foil':''
}
function finishSearch(card){
 return finishLabel(card)&&card.finishes.includes('etched')?'etched foil':finishLabel(card)
}
