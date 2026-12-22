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
 const fraction=(work.scrollTop+work.clientHeight/2)/oldHeight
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
function bindViews(){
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
  for(const c of items.sort((a,b)=>a.name.localeCompare(b.name,'en',{sensitivity:'base'})))group.append(cardTile(c))
 }
 if(!sorted.length)$('grid').textContent='No cards added.'
}
function cardTile(c){
 const box=make('div'),b=art(c,()=>choose(c))
 b.append(make('div',{textContent:c.name}),printingLabel(c,c.basic&&$('skip').checked?' · Skipped':''))
 const row=make('div',{className:'row'})
 const update=v=>{
  const i=deck.indexOf(c)
  if(!v){deck.splice(i,1);if(!deck.some(x=>!x.auto))deck=[]}
  else deck[i]={...c,qty:Math.min(999,Math.max(1,Math.floor(v)))}
  syncEditor();render()
  if(!v&&!c.auto)syncTokens()
 }
 const count=make('input',{type:'number',min:1,max:999,value:c.qty,onchange:e=>update(Number(e.target.value)||1)})
 count.setAttribute('aria-label','Quantity of '+c.name)
 row.append(make('button',{textContent:'−',title:'Decrease quantity',disabled:c.qty<=1,onclick:()=>update(c.qty-1)}),count,make('button',{textContent:'+',title:'Increase quantity',onclick:()=>update(c.qty+1)}),make('button',{textContent:'×',title:'Remove '+c.name,onclick:()=>update(0)}))
 box.append(b,row)
 if(c.set&&c.qty>1)box.append(make('button',{className:'plain split',textContent:'Split copies',onclick:()=>splitCopies(c)}))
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
