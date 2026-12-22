'use strict'
// Copy a single pixel from each edge into the bleed. Never scale the card frame.
function extendEdges(canvas,image,w,h,l,t,r,b,black){
 const W=image.naturalWidth||image.width,H=image.naturalHeight||image.height
 const L=Math.round(l*W/w),R=Math.round(r*W/w),T=Math.round(t*H/h),B=Math.round(b*H/h)
 canvas.width=W+L+R;canvas.height=H+T+B
 const ctx=canvas.getContext('2d')
 ctx.fillStyle=black?'black':'white'
 ctx.fillRect(0,0,canvas.width,canvas.height)
 ctx.imageSmoothingEnabled=false
 for(const [x,sw,dx,dw] of [[0,1,0,L],[0,W,L,W],[W-1,1,L+W,R]]){
 for(const [y,sh,dy,dh] of [[0,1,0,T],[0,H,T,H],[H-1,1,T+H,B]]){
 if(dw&&dh)ctx.drawImage(image,x,y,sw,sh,dx,dy,dw,dh)
 }
 }
 return {l:L*w/W,r:R*w/W,t:T*h/H,b:B*h/H}
}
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
 let {width,height}=bitmap
 const padded=a.bleed(a.left,a.top).some(Boolean)
 let pad={l:0,t:0,r:0,b:0}
 if(width<740||c.low)low.add(f.name)
 let filter='/DCTDecode',stream=original
 if(padded||original.type!=='image/jpeg'){
 const canvas=document.createElement('canvas')
 const px=padded?1.5:0
 pad=extendEdges(canvas,bitmap,w,h,px,px,px,px,black&&c.blackBorder)
 width=canvas.width;height=canvas.height
 const ctx=canvas.getContext('2d')
 const rgba=ctx.getImageData(0,0,width,height).data
 const rgb=new Uint8Array(width*height*3)
 for(let i=0,j=0;i<rgba.length;i+=4){rgb[j++]=rgba[i];rgb[j++]=rgba[i+1];rgb[j++]=rgba[i+2]}
 stream=await new Response(new Blob([rgb]).stream().pipeThrough(new CompressionStream('deflate'))).blob()
 filter='/FlateDecode'
 }
 const id=serial++
 object(id,'/Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter '+filter,stream)
 return {id,pad}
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
 const {id,pad}=await images.get(faces[i+p].f.normal)
 refs.add('/I'+id+' '+id+' 0 R')
 const [x,y]=a.pos(i)
 const [l,t,r,b]=a.bleed(x,y)
 const draw=(u,v,dx,dy)=>'q '+u+' 0 0 '+v+' '+dx+' '+dy+' cm /I'+id+' Do Q\n'
 body+='q 1 0 0 1 '+num(x)+' '+num(H-y-h)+' cm\n'
 const scan=draw(w+pad.l+pad.r,h+pad.t+pad.b,-pad.l,-pad.b)
 body+=[-l,-b,w+l+r,h+t+b,'re W n\n'].join(' ')
 if(l+t+r+b&&black&&faces[i+p].c.blackBorder)body+=scan
 if(black&&faces[i+p].c.blackBorder)body+='0 g 0 0 '+w+' '+h+' re f '+rounded(w,h)+'\n'
 body+=scan
 if(a.water)body+='1 g '+w*.23+' '+h*.06+' '+w*.54+' '+w*.095+' re f\n'+text(w*.30,h*.06+w*.025,w*.065,'Playtest Card')
 body+='Q\n'
 }
 body+='0.63 G 0.12 w\n'
 for(const [x,y,u,v] of a.marks)body+=[x,H-y,'m',u,H-v,'l S\n'].join(' ')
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
