'use strict'
const viewState={preview:{zoom:100,top:0,left:0},cards:{zoom:100,top:0,left:0}}
let displayed='',renderedLayout=null
const workMode=()=>grid?'cards':'preview'
const workArea=()=>document.getElementById('work')
function resetScroll(){
 for(const view of Object.values(viewState))view.top=view.left=0
 workArea().scrollTop=workArea().scrollLeft=0
}
function currentSheet(){
 const work=workArea()
 const first=work.querySelector('.sheet')
 if(!first)return 0
 const stride=first.offsetHeight+24
 return Math.min(work.querySelectorAll('.sheet').length-1,Math.max(0,Math.floor((work.scrollTop+work.clientHeight*.35)/stride)))
}
function reflectScroll(){
 const work=workArea()
 if(!displayed)return
 const state=viewState[displayed]
 state.top=work.scrollTop
 state.left=work.scrollLeft
 if(displayed==='preview'&&renderedLayout){
  const pages=Math.ceil(renderedLayout.faces.length/renderedLayout.n)
  page=currentSheet()
  $('counter').textContent='Sheet '+(page+1)+' of '+pages
  $('prev').disabled=page===0
  $('next').disabled=page>=pages-1
 }
}
function scrollSheet(by){
 const first=$('page').firstElementChild
 if(first)workArea().scrollTop=(currentSheet()+by)*(first.offsetHeight+24)
}
function setZoom(value){
 const state=viewState[workMode()]
 const work=workArea()
 const oldHeight=work.scrollHeight,oldWidth=work.scrollWidth
 const fraction=work.scrollTop===0?0:(work.scrollTop+work.clientHeight/2)/oldHeight
 const horizontal=(work.scrollLeft+work.clientWidth/2)/oldWidth
 state.zoom=Math.max(50,Math.min(250,value))
 applyZoom()
 work.scrollTop=fraction*work.scrollHeight-work.clientHeight/2
 work.scrollLeft=horizontal*work.scrollWidth-work.clientWidth/2
 reflectScroll()
}
function applyZoom(){
 const zoom=viewState[workMode()].zoom
 workArea().style.setProperty('--zoom',zoom/100)
 $('zoom').value=zoom
 $('minusZoom').disabled=zoom<=50
 $('plusZoom').disabled=zoom>=250
}
function controlIcon(button,action){
 const paths={
  minus:'M4 10h12',plus:'M4 10h12M10 4v12',
  trash:'M3 5h14M8 5V2.5h4V5M5 5l.75 12h8.5L15 5M8.5 8.5v5m3-5v5',
  prev:'M12 5l-5 5 5 5',next:'M8 5l5 5-5 5'
 }
 button.innerHTML='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[action]+'"/></svg>'
}
function bindViews(){
 for(const [id,icon] of Object.entries({minusZoom:'minus',plusZoom:'plus',prev:'prev',next:'next'}))controlIcon($(id),icon)
 $("undoRemoval").onclick=undoRemoval
 for(let z=50;z<=250;z+=25)$('zoom').add(new Option(z+'%',z))
 $('zoom').onchange=e=>setZoom(+e.target.value)
 $('minusZoom').onclick=()=>setZoom(viewState[workMode()].zoom-25)
 $('plusZoom').onclick=()=>setZoom(viewState[workMode()].zoom+25)
 $('sort').onchange=()=>{workArea().scrollTop=0;render()}
 workArea().addEventListener('scroll',reflectScroll,{passive:true})
 $('prev').onclick=()=>scrollSheet(-1)
 $('next').onclick=()=>scrollSheet(1)
}
function groupCards(){
 const groups=new Map()
 const order=['Commander','Creatures','Planeswalkers','Battles','Instants','Sorceries','Artifacts','Enchantments','Lands','Tokens','Other']
 for(const c of deck){
  if(c.auto&&!$('tokens').checked)continue
  const type=c.commander?'Commander':$('sort').value==='type'?category(c):'Cards'
  if(!groups.has(type))groups.set(type,[])
  groups.get(type).push(c)
 }
 const sorted=[...groups].sort(([a],[b])=>a==='Commander'?-1:b==='Commander'?1:order.indexOf(a)-order.indexOf(b))
 for(const [title,items] of sorted){
  const h=make('h2',{textContent:title})
  h.append(make('small',{textContent:items.reduce((n,x)=>n+x.qty,0)}))
  const group=make('div',{className:'cardGroup'})
  $('grid').append(h,group)
  // Group only for display. Keep the original entries in sheet order.
  const printings=new Map()
  for(const c of items){
   if(!printings.has(c.id))printings.set(c.id,[])
   printings.get(c.id).push(c)
  }
  const tiles=[...printings.values()].sort(([a],[b])=>a.name.localeCompare(b.name,'en',{sensitivity:'base'}))
  for(const entries of tiles)group.append(cardTile(entries))
 }
 if(!sorted.length)$('grid').textContent='No cards added.'
}
const removals=[]
function removeCopy(c){
 const index=deck.indexOf(c)
 if(index<0||c.qty!==1)return
 deck.splice(index,1)
 // Keep token printings and quantities if their last source leaves the deck.
 const needed=new Set(deck.filter(x=>!x.auto).flatMap(x=>x.tokens||[]))
 const extras=deck.filter(x=>x.auto&&!needed.has(x.origin))
 deck=deck.filter(x=>!extras.includes(x))
 removals.push({c,index,extras})
 if(!deck.length)deckLibrary.finish()
 syncEditor()
 render()
 if(!c.auto&&$('tokens').disabled)syncTokens()
 $('undoRemoval').focus({preventScroll:true})
}
function undoRemoval(){
 const item=removals.pop()
 if(!item)return
 const {c,index,extras}=item
 if(!c.auto||!deck.some(x=>x.auto&&x.origin===c.origin))deck.splice(index,0,c)
 for(const token of extras){
  if(!deck.some(x=>x.origin===token.origin||x.id===token.id))deck.push(token)
 }
 syncEditor()
 render()
 if(!c.auto&&$('tokens').checked)syncTokens()
}
function cardTile(entries){
 const c=entries[0],qty=quantity(entries)
 const open=()=>choose(c,0,entries)
 const box=make('div'),b=art(c,open)
 b.append(make('div',{textContent:c.name}),printingLabel(c,c.basic&&$('skip').checked?' · Skipped':''))
 const actions=make('div',{className:'actions'})
 const row=make('div',{className:'row stepper'})
 row.setAttribute('role','group')
 row.setAttribute('aria-label',c.name+' quantity')
 const update=v=>{
  // Reduce from the end so copies already placed earlier stay put.
  let delta=Math.min(Math.max(999,qty),Math.max(1,Math.floor(v)))-qty
  for(let n=entries.length-1;n>=0&&delta;n--){
   const entry=entries[n],i=deck.indexOf(entry)
   if(i<0)return
   const next=Math.max(0,entry.qty+delta)
   delta-=next-entry.qty
   if(next)deck[i]={...entry,qty:next}
   else deck.splice(i,1)
  }
  syncEditor();render()
 }
 const count=make('input',{type:'number',min:1,max:Math.max(999,qty),value:qty,onchange:e=>update(Number(e.target.value)||1)})
 count.setAttribute('aria-label','Quantity of '+c.name)
 const single=qty===1
 const less=make('button',{title:single?'Remove '+c.name:'Decrease quantity',onclick:()=>single?removeCopy(c):update(qty-1)})
 less.setAttribute('aria-label',less.title)
 if(single)less.className='trash'
 const more=make('button',{title:'Increase quantity',disabled:qty>=999,onclick:()=>update(qty+1)})
 more.setAttribute('aria-label',more.title)
 controlIcon(less,single?'trash':'minus')
 controlIcon(more,'plus')
 row.append(less,count,more)
 actions.append(row)
 box.append(b,actions)
 if(c.set&&qty>1)actions.append(make('button',{className:'plain split',textContent:'Split copies',onclick:open}))
 return box
}
function drawSheet(a,start){
 const {W,H,w,h,faces,n}=a
 const sheet=make('div',{className:'sheet'})
 sheet.setAttribute('aria-label','Sheet '+(start/n+1))
 sheet.style.setProperty('--ratio',W/H)
 const batch=faces.slice(start,start+n)
 batch.forEach(({f,c,copy},i)=>{
  const [x,y]=a.pos(i)
  const button=make('button',{className:'slot',title:f.name+' · '+size(c),onclick:()=>choose(c,copy)})
  const [l,t,r,d]=a.bleed(x,y,i,batch.length)
  const filled=useCorners(a,c)
  button.style.cssText='left:'+x/W*100+'%;top:'+y/H*100+'%;width:'+w/W*100+'%;height:'+h/H*100+'%;--ink-edge:'+(c.border==='white'&&!c.fullArt?'white':'black')
  if(l+t+r+d){
   const bleed=make('div',{className:'bleed'})
   bleed.style.cssText='position:absolute;inset:'+[-t/h,-r/w,-d/h,-l/w].map(k=>100*k+'%').join(' ')+';background:var(--ink-edge)'
   // Absolute vertical insets are percentages of the containing height.
   button.append(bleed)
  }
  const base=make('div',{className:'trim'})
  base.style.cssText='position:absolute;inset:0;background:'+(filled?'var(--ink-edge)':'white')
  const img=make('img',{alt:f.name,loading:'lazy',crossOrigin:'anonymous'})
  const urls=[...new Set([f.png,f.large,f.normal].filter(Boolean))]
  img.onload=()=>{
   if(!button.isConnected)return
   button.style.setProperty('--ink-edge','rgb('+frameColour(img,c).join(',')+')')
   if(c.low||!lowScan(img.naturalWidth,img.naturalHeight))return
   c.low=true
   button.title=f.name+' · '+size(c)
   showQuality(a.cards)
  }
  img.onerror=()=>{if(urls.length)img.src=urls.shift()}
  img.src=urls.shift()
  if(isZeta(c)||filled){
   const clip=make('div',{className:'scanClip'})
   clip.style.cssText='position:absolute;inset:0;overflow:hidden;border-radius:'+300/w+'% / '+300/h+'%'
   const inset=scanInset(c,w)
   if(inset)img.style.transform='scale('+(1+2*inset/w)+','+(1+2*inset/h)+')'
   clip.append(img)
   base.append(clip)
  }else base.append(img)
  button.append(base)
  if(a.water)button.append(make('span',{textContent:'Playtest Card'}))
  sheet.append(button)
 })
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
 svg.setAttribute('viewBox',[0,0,W,H].join(' '))
 svg.setAttribute('aria-hidden','true')
 svg.innerHTML=a.guides(batch.length).map(([x,y,u,v,kind])=>'<line x1="'+x+'" y1="'+y+'" x2="'+u+'" y2="'+v+'" stroke="'+(kind==='bleed'?'#b8b8b8':'#858585')+'" stroke-width=".09"/>').join('')
 sheet.append(svg)
 return sheet
}
function render(){
 const work=workArea()
 reflectScroll()
 const a=layout(deck)
 const old=renderedLayout
 const state=viewState[workMode()]
 const first=$('page').firstElementChild
 const anchor=!grid&&displayed==='preview'&&first&&old?Math.floor(state.top/(first.offsetHeight+24))*old.n:null
 persist()
 showQuality(a.cards)
 const pages=Math.ceil(a.faces.length/a.n)
 $('summary').textContent=deck.length?a.faces.length+' to print':'0 cards'
 $('clear').hidden=!deck.length&&!undo
 $('clear').textContent=deck.length?'Clear':'Undo clear'
 editing()
 $('empty').hidden=grid||!!pages
 $('emptyText').textContent=emptyText()
 $('empty').classList.toggle('illustrated',!deck.length&&!grid)
 work.classList.toggle('sheet-view',!grid&&pages>0)
 work.classList.toggle('card-view',grid)
 updateArtwork(deck.length>0)
 $('page').hidden=grid||!pages
 $('grid').hidden=!grid
 const last=removals.at(-1)?.c
 $('removed').hidden=!last
 $('removed').firstElementChild.textContent=last?last.name+' removed.':''
 $('pager').hidden=grid||!pages
 $('tools').hidden=!deck.length
 $('sortLabel').hidden=!grid
 $('cards').setAttribute('aria-pressed',grid)
 $('preview').setAttribute('aria-pressed',!grid)
 $('grid').replaceChildren()
 $('page').replaceChildren()
 applyZoom()
 if(grid)groupCards()
 else for(let i=0;i<pages;i++)$('page').append(drawSheet(a,i*a.n))
 if(anchor!==null&&pages&&(old.n!==a.n||old.W!==a.W||old.H!==a.H)){
  state.top=Math.floor(anchor/a.n)*($('page').firstElementChild.offsetHeight+24)
 }
 displayed=workMode()
 renderedLayout=a
 work.scrollTop=state.top
 work.scrollLeft=state.left
 reflectScroll()
}
