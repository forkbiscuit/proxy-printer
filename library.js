'use strict'
;(()=>{
 const dialog=$('library'),body=$('libBody'),status=$('libStatus')
 const endpoint='https://proxy-printer-decks.forkbiscuit.chatgpt.site/api/decks'
 const el=(tag,textContent,className='')=>make(tag,{textContent,className})
 const button=(label,onclick,style='plain')=>make('button',{type:'button',textContent:label,onclick,className:style})
 const actions=(...items)=>{const row=el('div','','actions');row.append(...items);return row}
 const update=()=>{
  $('account').textContent=accountSession?'My decks':'Sign in'
  editing()
 }
 function screen(title,...nodes){
  $('libTitle').textContent=title
  status.textContent=''
  body.replaceChildren(...nodes)
  if(!dialog.open)dialog.showModal()
  dialog.scrollTop=0
  ;(body.querySelector('input')||body.querySelector('button'))?.focus()
 }
 let pending=false
 async function run(action){
  if(pending)return
  pending=true
  body.inert=true
  dialog.querySelector('form button').disabled=true
  status.textContent='Working…'
  try{await action()}
  catch(error){
   status.textContent=error.message
  }finally{
   pending=false
   body.inert=false
   dialog.querySelector('form button').disabled=false
   if(dialog.open&&body.querySelector('input'))body.querySelector('input').focus()
  }
 }
 dialog.oncancel=e=>{if(pending)e.preventDefault()}
 dialog.addEventListener('click',e=>{if(pending)e.stopImmediatePropagation()},true)
 dialog.addEventListener('close',()=>{if(!dialog.open)body.replaceChildren()})
 async function request(op,params={}){
  let res,result
  try{
   res=await fetch(endpoint,{method:'POST',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',
    body:JSON.stringify({op,token:accountSession?.token,...params}),signal:AbortSignal.timeout(20000)})
   result=await res.json()
  }catch{throw Error('Could not reach your decks. Check your connection and try again.')}
  if(res.status===401&&accountSession&&op!=='logout')auth(false,true)
  if(!res.ok)throw Error(result.error||'Please try again.')
  return result
 }
 function form(label,input,submit,...extra){
  const f=make('form')
  const caption=el('label',label)
  caption.htmlFor=input.id
  f.append(caption,input,...extra,make('button',{textContent:submit,className:'primary',type:'submit'}))
  return f
 }
 function logout(){
  run(async()=>{
   try{await request('logout')}catch{ /* Always discard the local session. */ }
   sessionStorage.removeItem('printerSession')
   sessionStorage.removeItem('proxy1')
   location.reload()
  })
 }
 function auth(register=false,expired=false){
  const title=register?'Create a PIN':'Sign in'
  const pin=make('input',{id:'playerPin',type:'password',inputMode:'numeric',pattern:'[0-9]{4}',maxLength:4,required:true,autocomplete:'off',placeholder:'••••'})
  pin.oninput=()=>{pin.value=pin.value.replace(/\D/g,'')}
  const info=el('p',register?'Use a unique PIN you don’t use elsewhere. Anyone with it can open your decks. The admin can view saved lists. There’s no PIN recovery.':'Access saved decks on any device.')
  const f=form('4-digit PIN',pin,title)
  const alt=expired?button('Sign out',logout):button(register?'Back to sign in':'Create a PIN',()=>auth(!register))
  screen(title,info,f,actions(alt))
  f.onsubmit=e=>{
   e.preventDefault()
   run(async()=>{
    const value=pin.value
    pin.value=''
    const session=await request(register?'register':'login',{pin:value})
    if(expired&&session.uid!==accountSession.uid)throw Error('Sign in with the original PIN or sign out.')
    accountSession=session
    sessionStorage.setItem('printerSession',JSON.stringify(session))
    persist()
    update()
    screen('My decks',actions(button('Retry',()=>browse()),button('Sign out',logout)))
    await list()
   })
  }
 }
 const browse=(admin=false,offset=0)=>run(()=>list(admin,offset))
 async function list(admin=false,offset=0){
  const {items,more}=await request(admin?'adminList':'list',{offset})
  const top=actions()
  if(admin)top.append(button('My decks',()=>browse()))
  else{
   if(deck.length)top.append(button('Save deck',()=>save(),'primary'))
   if(accountSession.admin)top.append(button('Admin panel',()=>browse(true)))
  }
  top.append(button('Sign out',()=>screen('Sign out?',el('p','Save your changes first. Signing out restores the deck from before you signed in.'),actions(button('Cancel',()=>browse(admin,offset)),button('Sign out',logout,'primary')))))
  screen(admin?'Admin panel':'My decks',top)
  if(admin)body.append(el('p','Player decks · Read only'))
  if(!items.length)body.append(el('p',admin?'No player decks yet.':'No saved decks yet. Add cards, then choose Save deck.'))
  for(const item of items){
   const row=el('div','','entry')
   const open=button(item.name,()=>run(async()=>{
    const saved=await request(admin?'adminView':'get',{id:item.id})
    const back=button('Back',()=>browse(admin,offset))
    const preview=el('pre',saved.data.input)
    if(admin){screen(saved.name,el('p','Player '+item.player),preview,back);return}
    const load=button('Load deck',()=>{
     applyDeck(saved.data)
     undo=null;removals.length=0
     resetScroll();grid=false
     $('input').scrollTop=0
     render();notice('Loaded '+saved.name+'.')
     dialog.close()
    },'primary')
    screen(saved.name,preview,el('p','Loading replaces the current list and print settings.'),actions(back,load))
   }))
   open.append(el('small',(admin?'Player '+item.player+' · ':'')+item.cards+(item.cards===1?' card':' cards')+' · '+new Date(item.updated).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})))
   row.append(open)
   if(!admin){
    if(deck.length)row.append(button('Replace',()=>save(item)))
    row.append(button('Delete',()=>screen('Delete deck?',el('p','“'+item.name+'” will be permanently deleted.'),actions(button('Cancel',()=>browse(false,offset)),button('Delete deck',()=>run(async()=>{
     await request('delete',{id:item.id,version:item.updated})
     await list()
    }),'danger')))))
   }
   body.append(row)
  }
  const nav=actions()
  if(offset)nav.append(button('Previous',()=>browse(admin,offset-20)))
  if(more)nav.append(button('Next',()=>browse(admin,offset+20)))
  if(nav.childElementCount)body.append(nav)
 }
 function save(item){
  if($('input').value!==applied){status.textContent='Update the deck to apply your edits first.';return}
  const title=item?'Replace deck':'Save deck'
  const name=make('input',{id:'deckName',maxLength:100,required:true,value:item?.name||(deck.find(c=>c.commander)||deck[0]).name.slice(0,100)})
  const f=form('Deck name',name,title,el('p',(item?'Replace “'+item.name+'” with ':'Save ')+ 'the current list, printings and print settings.'))
  screen(title,f,button('My decks',()=>browse()))
  name.select()
  f.onsubmit=e=>{
   e.preventDefault()
   run(async()=>{
    if(!name.value.trim())throw Error('Enter a deck name.')
    await request('save',{name:name.value.trim(),data:snapshot(),id:item?.id,version:item?.updated})
    notice('Saved '+name.value.trim()+'.')
    dialog.close()
   })
  }
 }
 $('account').onclick=()=>{
  if(!accountSession)return auth()
  screen('My decks',actions(button('Retry',()=>browse()),button('Sign out',logout)))
  browse()
 }
 $('saveDeck').onclick=()=>save()
 update()
})()
