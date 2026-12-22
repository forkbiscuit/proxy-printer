'use strict'
// Shared between the DOM and PDF. All distances are in millimetres.
function frameColour(image,c){
 const light=c.border==='white'&&!c.fullArt
 const fallback=light?[255,255,255]:[0,0,0]
 if(!light&&!blackFrame(c))return fallback
 const canvas=document.createElement('canvas')
 canvas.width=126;canvas.height=176
 const ctx=canvas.getContext('2d',{willReadFrequently:true})
 try{
  ctx.drawImage(image,0,0,126,176)
  const pixels=ctx.getImageData(0,0,126,176).data
  const samples=[]
  function sample(x,y){
   const i=(y*126+x)*4
   const rgb=Array.from(pixels.slice(i,i+3))
   if(pixels[i+3]>235&&(light?Math.min(...rgb)>165:Math.max(...rgb)<72))samples.push(rgb)
  }
  for(let i=14;i<112;i+=2){sample(i,1);sample(i,174)}
  for(let i=14;i<162;i+=2){sample(1,i);sample(124,i)}
  if(samples.length<100)return fallback
  return fallback.map((_,channel)=>samples.map(v=>v[channel]).sort((a,b)=>a-b)[Math.floor(samples.length/2)])
 }catch{return fallback}
}
function printGuides({W,H,left,top,w,h,pos,cols,rows,bleed},count){
 const lines=new Map()
 function line(x,y,u,v,kind='corner'){
  const points=[Math.min(x,u),Math.min(y,v),Math.max(x,u),Math.max(y,v)].map(n=>+n.toFixed(5))
  lines.set(points.join(','),[...points,kind])
 }
 // At 2.35 mm the arc of a 3 mm punch clears the entire 0.09 mm hairline.
 const arm=2.35
 for(let i=0;i<count;i++){
  const [x,y]=pos(i)
  for(const dx of [1,-1])for(const dy of [1,-1]){
   const X=x+(dx<0?w:0),Y=y+(dy<0?h:0)
   line(X,Y,X+dx*arm,Y)
   line(X,Y,X,Y+dy*arm)
  }
 }
 // Continue trim positions into the paper margins. Offset ticks mark bleed limits.
 const outer=bleed(left,top,0)[0]
 for(let i=0;i<Math.min(cols,count);i++){
  const x=pos(i)[0]
  for(const X of [x,x+w]){
   line(X,.6,X,top,'trim')
   line(X,H-top,X,H-.6,'trim')
  }
  if(outer){
   const [l,,r]=bleed(x,top,i)
   for(const X of [x-l,x+w+r]){
    if(X===x||X===x+w)continue
    line(X,.6,X,Math.min(top-.2,2.2),'bleed')
    line(X,H-Math.min(top-.2,2.2),X,H-.6,'bleed')
   }
  }
 }
 for(let j=0;j<Math.min(rows,Math.ceil(count/cols));j++){
  const y=pos(j*cols)[1]
  for(const Y of [y,y+h]){
   line(.6,Y,left,Y,'trim')
   line(W-left,Y,W-.6,Y,'trim')
  }
  if(outer){
   const [,t,,b]=bleed(left,y,j*cols)
   for(const Y of [y-t,y+h+b]){
    if(Y===y||Y===y+h)continue
    line(.6,Y,Math.min(left-.2,2.2),Y,'bleed')
    line(W-Math.min(left-.2,2.2),Y,W-.6,Y,'bleed')
   }
  }
 }
 return [...lines.values()]
}
function layout(source){
 const [W,H]=$('paper').value.split(',').map(Number)
 const scale=+$('scale').value/100,w=63*scale,h=88*scale,g=parseFloat($('gap').value)
 const cols=Math.floor((W-6+g)/(w+g)),rows=Math.floor((H-6+g)/(h+g)),n=cols*rows
 const left=(W-cols*w-(cols-1)*g)/2,top=(H-rows*h-(rows-1)*g)/2
 const cards=source.filter(c=>(!c.auto||$('tokens').checked)&&!($('skip').checked&&c.basic))
 const faces=cards.flatMap(c=>Array.from({length:c.qty},(_,copy)=>c.faces.map(f=>({f,c,copy}))).flat())
 const pos=i=>[left+i%cols*(w+g),top+Math.floor(i/cols)*(h+g)]
 const extend=$('bleed').checked,marks=$('crop').checked
 const bleed=(x,y,i=0,count=n)=>extend?
  [x-left,y-top,i+1>=count?0:W-x-w-left,i+cols>=count?0:H-y-h-top].map(v=>v<.01?1.5:Math.min(1.5,g/2)):[0,0,0,0]
 const result={W,H,w,h,g,pos,cols,rows,left,top,cards,faces,n,black:$('black').value!=='off',allCorners:$('black').value==='all',water:$('water').checked,list:$('list').checked,bleed}
 result.guides=count=>marks?printGuides(result,count):[]
 return result
}
