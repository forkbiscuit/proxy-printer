'use strict'
// The Zeta Birds scan includes a dark rim. Keep its ink inside the same
// trim box and use paper white outside the curve, including for cached decks.
function isZeta(c){return c.set==='slz'}
function blackFrame(c){return !isZeta(c)&&c.blackBorder}
// A full-art scan needs an opaque backing, but its artwork must never be sampled as a border.
function useCorners(layout,c){
 return layout.black&&(layout.allCorners||blackFrame(c)||(!isZeta(c)&&c.fullArt))
}
function scanInset(c,w){return isZeta(c)&&Number(c.number)===71?w*0.45/63:0}
function lowScan(width,height){return width<740||height<1030}
// Millimetres throughout the layout. Each PDF page has one conversion to points.
async function createPDF(a,signal,report){
 const {W,H,w,h,n,faces,black}=a
 const mm=72/25.4, num=v=>Number(v.toFixed(6))
 const parts=['%PDF-1.7\n'], offsets=[0], pages=[], images=new Map(), low=new Set()
 let length=parts[0].length
 function append(x){parts.push(x);length+=typeof x==='string'?x.length:x.size}
 function object(id,dict,stream){
 offsets[id]=length
 append(id+' 0 obj\n<< '+dict)
 if(stream){
 append(' /Length '+stream.size+' >>\nstream\n')
 append(stream)
 append('\nendstream')
 }else append(' >>')
 append('\nendobj\n')
 }
 let serial=4
 object(1,'/Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >>')
 object(3,'/Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding')
 function page(content,refs=''){
 const stream=serial++,id=serial++
 object(stream,'',new Blob([content]))
 object(id,'/Type /Page /Parent 2 0 R /MediaBox [0 0 '+num(W*mm)+' '+num(H*mm)+'] /Resources << /Font << /F 3 0 R >> /XObject << '+refs+' >> >> /Contents '+stream+' 0 R')
 pages.push(id+' 0 R')
 }
 async function embed(f,c){
 for(const url of new Set([f.png,f.large,f.normal].filter(Boolean))){
 signal.throwIfAborted()
 let bitmap
 try{
 const response=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(25000)])})
 if(!response.ok)continue
 const original=await response.blob()
 bitmap=await createImageBitmap(original)
 const colour=frameColour(bitmap,c)
 let {width,height}=bitmap
 if(lowScan(width,height)||c.low){c.low=true;low.add(f.name)}
 let filter='/DCTDecode',stream=original
 if(original.type!=='image/jpeg'){
 const canvas=document.createElement('canvas')
 canvas.width=width
 canvas.height=height
 const ctx=canvas.getContext('2d')
 ctx.fillStyle=useCorners(a,c)?'rgb('+colour.join(',')+')':'white'
 ctx.fillRect(0,0,width,height)
 ctx.drawImage(bitmap,0,0)
 const rgba=ctx.getImageData(0,0,width,height).data
 const rgb=new Uint8Array(width*height*3)
 for(let i=0,j=0;i<rgba.length;i+=4){rgb[j++]=rgba[i];rgb[j++]=rgba[i+1];rgb[j++]=rgba[i+2]}
 stream=await new Response(new Blob([rgb]).stream().pipeThrough(new CompressionStream('deflate'))).blob()
 filter='/FlateDecode'
 }
 const id=serial++
 object(id,'/Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter '+filter,stream)
 return {id,colour}
 }catch{signal.throwIfAborted()}finally{bitmap?.close()}
 }
 throw Error('Could not download '+f.name+' ('+(c.set||'back')+'). Retry or choose another printing.')
 }
 // Four tangent quarter circles. Fill the square first, then clip the scan.
 function rounded(w,h){
 const r=3,k=r*(1-4*(Math.sqrt(2)-1)/3)
 return [r,0,'m',w-r,0,'l',w-k,0,w,k,w,r,'c',w,h-r,'l',w,h-k,w-k,h,w-r,h,'c',r,h,'l',k,h,0,h-k,0,h-r,'c',0,r,'l',0,k,k,0,r,0,'c h W n'].join(' ')
 }
 const start='q '+mm+' 0 0 '+mm+' 0 0 cm\n'
 const text=(x,y,s,t)=>'0 g BT /F '+s+' Tf '+x+' '+y+' Td ('+t.replace(/[’‘]/g,"'").replace(/[^\x20-\x7e\xa0-\xff]/g,'?').replace(/[()\\]/g,'\\$&').replace(/[\xa0-\xff]/g,ch=>'\\'+ch.charCodeAt(0).toString(8))+') Tj ET\n'
 let done=0
 for(let p=0;p<faces.length;p+=n){
 let body=start
 const refs=new Set()
 const slice=faces.slice(p,p+n)
 async function worker(){
 while(slice.length){
 const {f,c}=slice.shift()
 signal.throwIfAborted()
 if(!images.has(f.normal))images.set(f.normal,embed(f,c))
 await images.get(f.normal)
 report('Prepared '+(++done)+' of '+faces.length+' images')
 }
 }
 report('Preparing '+faces.length+' images…')
 await Promise.all([worker(),worker(),worker()])
 for(let i=0;i<n&&i+p<faces.length;i++){
 const {id,colour}=await images.get(faces[i+p].f.normal)
 refs.add('/I'+id+' '+id+' 0 R')
 const [x,y]=a.pos(i)
 const [l,t,r,b]=a.bleed(x,y,i,Math.min(n,faces.length-p))
 const ink=colour.every(v=>!v)?'0 g':colour.map(v=>num(v/255)).join(' ')+' rg'
 const draw=(u,v,dx,dy)=>'q '+u+' 0 0 '+v+' '+dx+' '+dy+' cm /I'+id+' Do Q\n'
 body+='q 1 0 0 1 '+num(x)+' '+num(H-y-h)+' cm\n'
 if(l+t+r+b)body+=[ink,-l,-b,w+l+r,h+t+b,'re 0 0',w,h,'re f*\n'].join(' ')
 const print=faces[i+p].c
 const inset=scanInset(print,w)
 if(isZeta(print)&&!useCorners(a,print))body+='1 g 0 0 '+w+' '+h+' re f '+rounded(w,h)+'\n'
 else if(useCorners(a,print))body+=ink+' 0 0 '+w+' '+h+' re f '+rounded(w,h)+'\n'
 body+=draw(w+2*inset,h+2*inset,-inset,-inset)
 if(a.water)body+='1 g '+w*.23+' '+h*.475+' '+w*.54+' '+w*.095+' re f\n'+text(w*.30,h*.475+w*.025,w*.065,'Playtest Card')
 body+='Q\n'
 }
 body+='0.09 w\n'
 for(const [x,y,u,v,kind] of a.guides(Math.min(n,faces.length-p)))body+=[kind==='bleed'?'0.72 G':'0.52 G',x,H-y,'m',u,H-v,'l S\n'].join(' ')
 page(body+'Q',[...refs].join(' '))
 }
 if(a.list){
 let body='',y=0
 for(const c of a.cards){
 const row=c.qty+'   '+c.name+(c.set?'   ('+c.set.toUpperCase()+') '+c.number:'')
 for(const line of row.match(new RegExp('.{1,'+Math.floor((W-30)/3.1)+'}','g'))){
 if(y<14){
 if(body)page(body+'Q')
 body=start+text(14,H-18,6,'Decklist')
 y=H-30
 }
 body+=text(14,y,3.6,line)
 y-=6
 }
 }
 if(body)page(body+'Q')
 }
 signal.throwIfAborted()
 object(2,'/Type /Pages /Count '+pages.length+' /Kids ['+pages.join(' ')+']')
 const xref=length
 append('xref\n0 '+serial+'\n0000000000 65535 f \n')
 for(let i=1;i<serial;i++)append(String(offsets[i]).padStart(10,'0')+' 00000 n \n')
 append('trailer\n<< /Size '+serial+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n')
 return {blob:new Blob(parts,{type:'application/pdf'}),low:[...low]}
}
