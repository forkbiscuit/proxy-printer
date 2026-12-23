import fitz,glob,io,re,json,urllib.parse as u
from playwright.sync_api import sync_playwright
from PIL import Image
images=[]
buf=io.BytesIO()
Image.new('RGB',(745,1040),'#eb5137').save(buf,'PNG')
def card(name,num='1',set='abc'):
 id=name+num+set
 return dict(highres_image=set!='abc',border_color='white' if name=='Island' else 'black',id=id,oracle_id=name,set=set,set_name=set.upper(),name=name,collector_number=num,type_line='Legendary Creature — Plant' if name=='Bristly Bill, Spine Sower' else 'Basic Land' if name=='Island' else 'Instant',image_uris={k:'https://cards.scryfall.io/'+k+'/'+str(sum(map(ord,id))%9) for k in ('normal','png','large')},all_parts=[dict(component='token',id='Goblin1abc')] if name=='Birds of Paradise' else [])
fetches={
 '/cards/mh2/436':'Arid Mesa','/cards/mh2/437':'Marsh Flats','/cards/mh2/438':'Misty Rainforest',
 '/cards/mh2/439':'Scalding Tarn','/cards/mh2/440':'Verdant Catacombs',
 '/cards/ons/313':'Bloodstained Mire','/cards/ons/316':'Flooded Strand','/cards/ons/321':'Polluted Delta',
 '/cards/ons/328':'Windswept Heath','/cards/ons/330':'Wooded Foothills'
}
def swallows():
 c=card('Birds of Paradise // Birds of Paradise','1675','sld')
 c.pop('oracle_id')
 images=c.pop('image_uris')
 c['card_faces']=[dict(name='Birds of Paradise',flavor_name=alias,image_uris=images) for alias in ('African Swallow','European Swallow')]
 return c
def route(r):
 url=u.urlparse(r.request.url)
 if 'localhost' in url.netloc:return r.continue_()
 if 'cards.scryfall' in url.netloc:
  if 'png' in url.path:return r.fulfill(body=buf.getvalue(),content_type='image/png',headers={'Access-Control-Allow-Origin':'*'})
  return r.fulfill(body=buf.getvalue(),content_type='image/png')
 q=dict(u.parse_qsl(url.query))
 if url.path=='/cards/sld/2404':obj=dict(card('Dosan the Falling Leaf','2404','sld'),flavor_name='Tripitaka, Seeker from Tang')
 elif url.path=='/cards/sld/1675':obj=swallows()
 elif 'search' in url.path and '!"Birds of Paradise"' in q.get('q',''):
  obj=dict(data=[dict(swallows(),finishes=['foil']),dict(card('Birds of Paradise','71','slz'),finishes=['nonfoil']),dict(card('Birds of Paradise','165','m12'),finishes=['nonfoil','foil'])])
 elif url.path=='/cards/mb2/75' or q.get('exact')=='Veil of Summer':obj=dict(card('Veil of Summer','75','mb2'),border_color='white',illustration_id='veil-mb2')
 elif 'search' in url.path and 'Veil of Summer' in q.get('q',''):obj=dict(data=[dict(card('Veil of Summer','198','m20'),illustration_id='veil-core')])
 elif 'named' in url.path and q.get('exact','').startswith('Tripitaka'):obj=card('Dosan the Falling Leaf')
 elif 'search' in url.path and 'Dosan' in q.get('q',''):obj=dict(data=[dict(card('Dosan the Falling Leaf','2404','sld'),flavor_name='Tripitaka, Seeker from Tang')])
 elif url.path in fetches or url.path=='/cards/mh3/436':
  _,_,code,number=url.path.split('/')
  obj=card(fetches.get(url.path,'Flooded Strand'),number,code)
 elif 'named' in url.path and q.get('set')=='3ed':obj=dict(card(q['exact'],set='3ed'),border_color='white')
 elif 'search' in url.path and 'Vitalize' in q.get('q',''):obj=dict(data=[dict(card('Vitalize',set='new'),illustration_id='different'),dict(card('Vitalize',set='wth'),illustration_id='shared')])
 elif 'collection' in url.path:obj=dict(data=[card(i.get('name','Goblin')) for i in r.request.post_data_json['identifiers']])
 elif url.path.startswith('/cards/art/'):obj=card('Forest',url.path.split('/')[-1],'art')
 elif url.path=='/cards/slc/58':obj=dict(card('Biorhythm','58','slc'),border_color='borderless',full_art=True)
 elif url.path=='/cards/slz/71':obj=card('Birds of Paradise','71','slz')
 elif 'named' in url.path:obj=card(q['exact'],set=q.get('set','abc'))
 elif 'search' in url.path and 'Forest' in q.get('q',''):obj=dict(data=[dict(card('Forest',str(i),'art'),illustration_id=str(i)) for i in range(1,15)])
 elif 'search' in url.path:obj=dict(data=[card('Island','2','new')])
 else:
  obj=card('Island',url.path.split('/')[-1],url.path.split('/')[-2])
  obj.update(artist='Test Artist',set_name=url.path,illustration_id=url.path)
  obj['image_uris']['art_crop']='https://cards.scryfall.io/png'+url.path
 r.fulfill(json=obj,headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'})
with sync_playwright() as p:
 b=p.chromium.launch(channel='chrome',args=['--no-sandbox'])
 t=b.new_page(viewport={'width':1300,'height':900})
 t.set_default_timeout(4000)
 t.on('pageerror',lambda e:print('ERROR',e))
 t.route('**/*',route)
 t.goto('http://localhost:8444')
 t.wait_for_selector('#empty')
 t.wait_for_selector('#credit')
 t.wait_for_selector('#library.welcome #welcomeArt img')
 assert t.locator('#libBody button').all_text_contents()==['Register','Sign in']
 t.set_viewport_size({'width':320,'height':700})
 assert t.locator('#library').evaluate("e=>e.scrollWidth<=e.clientWidth")
 t.keyboard.press('Escape')
 t.set_viewport_size({'width':1300,'height':900})
 assert not t.is_visible('#library')
 crop=t.get_by_role('checkbox',name='Crop marks')
 assert crop.is_checked()
 t.locator('label:has(#crop)').click(position={'x':8,'y':28})
 assert not crop.is_checked()
 crop.press('Space')
 assert crop.is_checked()
 assert t.locator('header img').evaluate("e=>e.naturalWidth>0")
 for width in [320,360,390,414,530,768,1300]:
  t.set_viewport_size({'width':width,'height':900})
  assert t.evaluate("document.documentElement.scrollWidth===window.innerWidth")
  assert t.is_visible('#shuffle')
  assert t.locator('header img').is_visible()
 previous=t.inner_text('#credit')
 t.get_by_role('button',name='Next artwork').click()
 t.wait_for_function("!document.querySelector('#shuffle').disabled")
 assert t.inner_text('#credit')!=previous
 first=t.inner_text('#credit')
 assert 'Test Artist' in first
 t.reload()
 t.wait_for_selector('#credit')
 second=t.inner_text('#credit')
 assert second!=first
 t.select_option('#gap','3 mm')
 assert t.inner_text('#credit')==second
 art=t.evaluate("getComputedStyle(document.querySelector('#work')).getPropertyValue('--art')")
 t.select_option('#gap','0')
 assert not t.locator('.slot').count()
 t.screenshot(path='/tmp/screen.png')
 click=lambda x:t.locator('#'+x).click()
 js=t.evaluate
 def add(v):
  t.fill('#input',v);click('add');t.wait_for_function('!busy');print(js('deck.map(c=>[c.name,c.qty,c.set])'))
 add('Island')
 assert js('deck[0].set')=='slz'
 assert not t.is_visible('#credit')
 assert art and art in js("getComputedStyle(document.querySelector('#work')).backgroundImage")
 assert js("getComputedStyle(document.querySelector('.sheet')).backgroundColor")== 'rgb(255, 255, 255)'
 click('cards')
 assert js("getComputedStyle(document.querySelector('#work')).backgroundImage")=='none'
 click('preview')
 assert art in js("getComputedStyle(document.querySelector('#work')).backgroundImage")
 t.locator('.slot').first.click()
 t.locator('#filter').click()
 assert t.is_visible('#picker')
 t.mouse.down();t.mouse.move(5,5,steps=5);t.mouse.up()
 assert t.is_visible('#picker')
 t.mouse.click(5,5)
 assert not t.is_visible('#picker')
 t.locator('.slot').first.click()
 t.locator('#options .plain').last.click()
 click('clear')
 t.wait_for_selector('#credit')
 assert t.inner_text('#credit') not in (first,second)
 t.reload()
 add('Island')
 assert js('deck[0].set')=='new'
 assert t.input_value('#input')=='1 Island (NEW) 2'
 click('manage')
 t.mouse.click(5,5)
 assert not t.is_visible('#saved')
 click('manage')
 t.locator('#savedList button').click()
 t.locator('#saved form button').click()
 assert js("!prefs.island")
 add('1 Island (NEW) 2\nIsland (abc) 1')
 assert js('deck[1].set')=='abc'
 assert 'Low resolution (1)' in t.inner_text('#quality')
 assert 'Island (ABC #1)' in t.inner_text('#quality')
 click('cards')
 assert t.locator('#grid .low').count()==1
 click('preview')
 assert js("lowScan(488,680)&&!lowScan(744,1039)")
 click('clear')
 t.set_input_files('#file',{'name':'deck.txt','mimeType':'text/plain','buffer':b'9 Birds of Paradise\n1 Island'})
 t.wait_for_function('deck.length===2&&!busy')
 assert '9 Birds of Paradise' in t.input_value('#input')
 click('add');t.wait_for_function('!busy')
 assert js('deck[0].qty===9')
 click('tokens');t.wait_for_function('deck.length===3')
 guides=js('layout(deck).guides(9)')
 assert {g[-1] for g in guides}=={'corner','trim','bleed'}
 assert max(abs(x-u)+abs(y-v) for x,y,u,v,k in guides if k=='corner')<2.5
 t.select_option('#gap','3 mm')
 assert js('layout(deck).bleed(13,8,0)').count(1.5)==4
 t.select_option('#gap','0')
 assert t.locator('.sheet').count()==2
 assert t.locator('.slot img').count()==11
 click('next')
 t.wait_for_function('currentSheet()===1')
 click('water')
 assert js('currentSheet()')==1
 assert '88 mm' not in t.inner_text('#counter')
 assert t.locator('.sheet').last.locator('.bleed').count()==2
 click('prev')
 click('list')
 with t.expect_download(timeout=15000) as dl:click('download')
 assert dl.value.suggested_filename=='ProxyDeck.pdf'
 dl.value.save_as('/tmp/test.pdf')
 t.set_viewport_size({'width':375,'height':800})
 assert js('document.documentElement.scrollWidth')==375
 click('cards')
 assert js('document.documentElement.scrollWidth')==375
 print('OK')
 pdf=fitz.open('/tmp/test.pdf')
 assert len(pdf)==3
 assert pdf[0].read_contents().count(b' Do Q')==9
 assert pdf[1].read_contents().count(b' Do Q')==2
 assert pdf[1].get_image_info()[0]['width']==745
 assert abs(pdf[1].get_image_info()[0]['bbox'][0]*25.4/72-13.45)<.001
 assert pdf[0].read_contents().count(b'c h W n')==9
 assert pdf[1].read_contents().count(b're f*')==2
 assert pdf[1].read_contents().count(b'0 0 63 88 re f ')==2
 assert pdf[1].read_contents().count(b'0 g 0 0 63 88 re f ')==1
 assert 'Island' in pdf[2].get_text()
 t.select_option('#black','off')
 assert js('!layout(deck).black')
 assert not js("compact({border_color:'black',full_art:true,image_uris:{}}).blackBorder")
 assert not js("compact({border_color:'borderless',image_uris:{}}).blackBorder")
 print('PDF and border checks passed')

 click('reset')
 click('preview')
 add('Birds of Paradise (SLZ) 0071\nIsland (SLZ) 368')
 assert t.locator('.scanClip').count()==2
 assert not t.is_visible('#quality')
 with t.expect_download(timeout=15000) as dl:click('download')
 dl.value.save_as('/tmp/zeta.pdf')
 zeta=fitz.open('/tmp/zeta.pdf')
 stream=zeta[0].read_contents()
 assert stream.count(b'1 g 0 0 63 88 re f')==2 and b'0 g 0 0 63 88 re f' not in stream
 assert b'63.9 0 0 88.9 -0.45 -0.45 cm' in stream
 pix=zeta[0].get_pixmap(matrix=fitz.Matrix(4,4))
 for x in (13.45,76.45):
  for dx,dy in [(0.3,0.3),(0.3,87.7),(62.7,0.3),(62.7,87.7)]:
   assert min(pix.pixel(round((x+dx)*288/25.4),round((7.7+dy)*288/25.4)))>245
 print('SLZ 71 and 368: eight white corner samples passed')

 t.select_option('#black','all')
 with t.expect_download(timeout=15000) as dl:click('download')
 dl.value.save_as('/tmp/all.pdf')
 allpdf=fitz.open('/tmp/all.pdf')
 assert allpdf[0].read_contents().count(b'0 g 0 0 63 88 re f ')==1 and b'1 1 1 rg 0 0 63 88 re f ' in allpdf[0].read_contents()
 assert allpdf[0].read_contents().count(b'c h W n')==2
 t.reload()
 assert t.input_value('#black')=='all'
 alias='Tripitaka, Seeker from Tang'
 for line in [alias,'1 '+alias+' (SLD) 2404','Dosan the Falling Leaf (SLD) 2404']:
  click('clear')
  add(line)
  assert t.input_value('#input')=='1 '+alias+' (SLD) 2404'
  assert js("deck[0].canonical==='Dosan the Falling Leaf'")
 click('clear')
 add('Island (SLD) 2404')
 assert js('!deck.length')
 print('Alternate names and optional all-card corners passed')
 assert js("getComputedStyle(document.querySelector('#add')).borderRadius==='0px'")
 assert js("getComputedStyle(document.body).colorScheme==='light'")
 for width in [360,390,768,1440]:
  t.set_viewport_size({'width':width,'height':850})
  assert js('document.documentElement.scrollWidth')==width

 assert js('''(()=>{
 const saved=artCycle
 artCycle={remaining:[]}
 const sequence=Array.from({length:gallery.length*2},()=>artCycle.last=drawArtwork())
 artCycle=saved
 return new Set(sequence.slice(0,gallery.length)).size===gallery.length &&
 new Set(sequence.slice(gallery.length)).size===gallery.length &&
 sequence.every((v,i)=>i===0||v!==sequence[i-1])
 })()''')
 print('Artwork rotation, reload, stable settings, clearing and two full cycles passed')

 click('reset')
 bill='1 Bristly Bill, Spine Sower'
 main='1 Vitalize\n1 Vorinclex, Monstrous Raider\n1 Wild Growth\n1 Worldly Tutor\n1 Zopandrel, Hunger Dominus'
 add(main+'\n\n'+bill)
 assert t.input_value('#input').startswith(bill+' (')
 assert t.locator('.slot img').first.get_attribute('alt')==bill[2:]
 click('list')
 with t.expect_download(timeout=15000) as dl:click('download')
 assert dl.value.suggested_filename=='bristlyBillSpineSower-ProxyDeck.pdf'
 assert js("deckFilename([{commander:true,name:'Tymna the Weaver'},{commander:true,name:'Kraum, Ludevic’s Opus'}])")=='tymnaTheWeaverKraumLudevicsOpus-ProxyDeck.pdf'
 assert js("deckFilename([{commander:true,name:'Muad’Dib // Back'}])")=='muadDib-ProxyDeck.pdf'
 dl.value.save_as('/tmp/commander.pdf')
 commander_pdf=fitz.open('/tmp/commander.pdf')
 printed=commander_pdf[-1].get_text()
 assert printed.index('Bristly Bill')<printed.index('Vitalize')
 click('clear')
 t.set_input_files('#file',{'name':'export.txt','mimeType':'text/plain','buffer':(main+'\r\n  \r\n'+bill+'\r\n').encode()})
 t.wait_for_function('deck.length===6&&!busy')
 assert t.input_value('#input').startswith(bill)
 for suffix in ['\n'+bill,'\n\n1 Lightning Bolt','\n\nSideboard\n'+bill]:
  add(main+suffix)
  assert t.input_value('#input').startswith('1 Vitalize')
 for suffix in ['\nCommander\n'+bill,'\n'+bill+' *CMDR*']:
  add(main+suffix)
  assert t.input_value('#input').startswith(bill)
 print('Commander order passed for paste, file, PDF and ordinary lists')

 click('cards')
 assert t.locator('#grid h2').first.inner_text().startswith('Commander')
 t.select_option('#sort','name')
 assert t.locator('#grid h2').first.inner_text().startswith('Commander')
 assert js('deck[1].name')=='Vitalize'
 assert t.locator('#grid .cardGroup').last.locator('img').first.get_attribute('alt')=='Vitalize'
 click('clear')
 add('10 Forest')
 click('preview')
 t.locator('.slot').nth(3).click()
 assert t.input_value('#scope')=='one'
 t.locator('#options .art').nth(1).click()
 assert js('deck.map(c=>c.qty)')==[3,1,6]
 assert js('deck[1].set')=='art'
 t.locator('.slot').first.click()
 t.select_option('#scope','all')
 t.locator('#options .art').nth(2).click()
 assert js('new Set(deck.map(x=>x.id)).size')==1
 assert js('layout(deck).faces.length')==10
 click('clear')
 add('10 Forest')
 t.locator('.slot').first.click()
 click('mix')
 assert js('new Set(deck.map(x=>x.id)).size')==10
 assert len(t.input_value('#input').splitlines())==10
 t.reload()
 assert js('deck.length')==10
 click('plusZoom')
 assert t.input_value('#zoom')=='125'
 assert t.input_value('#scale')=='100'
 click('cards')
 assert t.input_value('#zoom')=='100'
 click('plusZoom')
 assert t.input_value('#zoom')=='125'
 assert js('''()=>{
 const swatch=document.createElement('canvas')
 swatch.width=126;swatch.height=176
 const ctx=swatch.getContext('2d')
 ctx.fillStyle='rgb(17,19,20)'
 ctx.fillRect(0,0,126,176)
 return frameColour(swatch,{blackBorder:true}).join()==='17,19,20'&&
 frameColour(swatch,{fullArt:true}).join()==='0,0,0'
 }''')
 print('Commander grouping, scrolling, artwork splitting, zoom and border sampling passed')
 for level in [50,75,100,125,150,175,200,225,250]:
  t.select_option('#zoom',str(level))
  assert abs(t.locator('#grid img').first.bounding_box()['width']-166*level/100)<1

 click('clear')
 add('1 Flooded Strand\n1 Scalding Tarn\n1 Underground Sea')
 assert js('deck.map(c=>c.set)')==['ons','mh2','3ed']
 assert js('deck[2].border')=='white'
 assert js("""async()=> (await defaultPrint({name:'Vitalize',oracle_id:'Vitalize',border_color:'white',illustration_id:'shared'})).set==='wth'""")
 assert js("""async()=> (await defaultPrint({name:'Vitalize',oracle_id:'Vitalize',border_color:'white',illustration_id:'other',set:'6ed'})).set==='new'""")
 print('Zoom measurements, retro fetches, Revised duals and illustration matching passed')

 click('clear')
 click('reset')
 click('preview')
 add('1 Biorhythm (SLC) 0058')
 assert t.locator('.slot .scanClip').count()==1
 assert js("getComputedStyle(document.querySelector('.trim')).backgroundColor")=='rgb(0, 0, 0)'
 assert js("useCorners(layout(deck),{fullArt:true,blackBorder:false})")
 assert not js("useCorners(layout(deck),{border:'white',fullArt:false})")
 with t.expect_download(timeout=15000) as dl:click('download')
 dl.value.save_as('/tmp/biorhythm.pdf')
 with fitz.open('/tmp/biorhythm.pdf') as proof:
  assert proof[0].read_contents().count(b'c h W n')==1
  pix=proof[0].get_pixmap(matrix=fitz.Matrix(4,4))
  for x in (.3,62.7):
   for y in (.3,87.7):
    assert max(pix.pixel(round((13.45+x)*288/25.4),round((7.7+y)*288/25.4)))<10
  assert pix.pixel(round(15.45*288/25.4),round(9.7*288/25.4))[0]>200
 t.select_option('#black','off')
 assert t.locator('.slot .scanClip').count()==0
 print('Biorhythm SLC 58 preview, four black PDF corners, intact interior and Off passed')
 click('clear')
 add('2 Nyxbloom Ancient')
 click('cards')
 assert t.locator('.row button').count()==2
 assert not t.locator('.trash').count()
 t.locator('.row button').first.click()
 assert t.locator('.row input').input_value()=='1'
 assert t.locator('.trash svg').count()==1
 original=t.input_value('#input')
 t.get_by_role('button',name='Remove Nyxbloom Ancient').click()
 assert not js('deck.length') and t.input_value('#input')==''
 assert t.is_visible('#undoRemoval')
 click('undoRemoval')
 assert t.input_value('#input')==original and not t.is_visible('#removed')
 t.locator('.row button').last.click()
 assert not t.locator('.trash').count()
 click('clear')
 add('1 Vitalize\n1 Nyxbloom Ancient\n1 Sol Ring')
 original=t.input_value('#input')
 t.get_by_role('button',name='Remove Nyxbloom Ancient').click()
 t.get_by_role('button',name='Remove Vitalize').click()
 click('undoRemoval')
 click('undoRemoval')
 assert t.input_value('#input')==original
 print('Quantity controls, last-card deletion and ordered multi-level undo passed')

 click('clear')
 add('1 Veil of Summer')
 assert t.input_value('#input')=='1 Veil of Summer (M20) 198'
 add('1 Veil of Summer (MB2) 75')
 assert t.input_value('#input')=='1 Veil of Summer (MB2) 75'
 print('Veil of Summer black fallback and exact white request passed')
 click('clear')
 add('1 Nyxbloom Ancient\n2 Vorinclex, Monstrous Raider')
 for width in [1440,1024,768,390,320]:
  t.set_viewport_size({'width':width,'height':850})
  for level in [50,100,150,250]:
   t.select_option('#zoom',str(level))
   assert js('document.documentElement.scrollWidth')==width
   assert js('''()=>{
    const images=[...document.querySelectorAll('.cardGroup img')].map(e=>e.getBoundingClientRect())
    const rows=[...document.querySelectorAll('.cardGroup .row')].map(e=>e.getBoundingClientRect())
    return images.length===2 && (images[0].top!==images[1].top||rows[0].top===rows[1].top)
   }''')
   assert js('''()=>[...document.querySelectorAll('.stepper')].every(s=>{
     const parts=Array.from(s.children,e=>e.getBoundingClientRect())
     return parts.every(r=>r.height===32&&r.width>=24)&&parts[0].right===parts[1].left&&parts[1].right===parts[2].left
   })''')
   assert js('''()=>new Set([...document.querySelectorAll('.cardGroup .row')].map(r=>r.getBoundingClientRect().height)).size===1''')
   assert js("getComputedStyle(document.querySelector('.row input')).appearance==='textfield'")
   assert js("document.querySelector('nav').scrollWidth<=document.querySelector('nav').clientWidth")
 print('Compact controls at all tested zoom levels and device widths passed')

 click('clear')
 add('\n'.join('1 '+name for name in fetches.values()))
 assert js("deck.map(c=>'/cards/'+c.set+'/'+c.number)")==list(fetches)
 add('1 Flooded Strand (MH3) 436')
 assert t.input_value('#input')=='1 Flooded Strand (MH3) 436'
 print('Ten old-frame fetch defaults and exact printing override passed')
 click('clear')
 add('3 Forest (ART) 1\n1 Forest (ART) 2\n4 Forest (ART) 1')
 assert t.locator('#grid .row').count()==2
 assert js('Array.from(document.querySelectorAll("#grid .row input"),i=>i.value)')==['7','1']
 assert js('deck.map(c=>c.qty)')==[3,1,4]
 t.locator('#grid .row').first.locator('button').first.click()
 assert js('deck.map(c=>c.qty)')==[3,1,3]
 t.locator('#grid .split').first.click()
 t.select_option('#scope','group')
 t.locator('#options .art').nth(1).click()
 assert t.locator('#grid .row').count()==1
 assert t.locator('#grid .row input').input_value()=='7'
 assert js('layout(deck).faces.length')==7
 t.locator('#grid .art').first.click()
 click('mix')
 assert t.locator('#grid .row').count()==7
 print('Identical printing grouping, quantity edits, sheet order and mixing passed')

 click('clear')
 click('preview')
 t.set_viewport_size({'width':1300,'height':900})
 alias='African Swallow // European Swallow'
 add('1 '+alias+' (SLD) 1675')
 t.reload()
 t.locator('.slot').first.click()
 assert t.inner_text('#title')==alias+' (Birds of Paradise)'
 t.locator('#options .art').filter(has_text='SLZ #71').click()
 assert t.input_value('#input')=='1 Birds of Paradise (SLZ) 71'
 click('cards')
 t.locator('#grid .art').first.click()
 t.locator('#options .art').filter(has_text='SLD #1675').click()
 assert t.input_value('#input')=='1 '+alias+' (SLD) 1675'
 assert js("rulesName({canonical:'Fire // Ice'})==='Fire // Ice'")
 assert js("sameCard(deck[0],{canonical:'Birds of Paradise',oracle:'ordinary'})")
 print('Reversible alias lookup, both printing directions and distinct face names passed')

 t.locator('#grid .art').first.click()
 t.locator('#options .finish').first.wait_for()
 assert t.locator('#options .finish').all_text_contents()==['Foil']
 assert t.locator('#options .art').count()==3
 assert t.locator('#options .art').filter(has_text='M12 #165').locator('.finish').count()==0
 t.fill('#filter','foil')
 assert t.locator('#options .art').count()==1 and 'SLD #1675' in t.inner_text('#options')
 for finishes in [['foil'],['etched'],['foil','etched']]:
  assert js('finishLabel({finishes:'+json.dumps(finishes)+'})')=='Foil'
  assert js('finishLabel({finishes:'+json.dumps(['nonfoil']+finishes)+'})')==''
 assert js("finishSearch({finishes:['etched']})")=='etched foil'
 assert js("finishSearch({finishes:['etched','nonfoil']})")==''
 assert js("finishLabel({})")==''
 print('Exclusive foil flag, mixed finishes and filtering passed')
 for width in [1300,375]:
  t.set_viewport_size({'width':width,'height':850})
  assert js("""()=>{
   const foil=document.querySelector('#options .finish')
   const low=document.createElement('strong')
   low.className='low'
   foil.after(low)
   const a=getComputedStyle(foil),b=getComputedStyle(low)
   const matches=['padding','fontSize','fontWeight','lineHeight','borderRadius','margin','display'].every(k=>a[k]===b[k])
   const distinct=a.backgroundColor!==b.backgroundColor&&a.backgroundColor!=='rgba(0, 0, 0, 0)'
   low.remove()
   return matches&&distinct&&!foil.children.length&&getComputedStyle(foil,'::before').content==='none'
  }""")
 print('Foil chip matches warning dimensions with separate colour and no icon')

 # Confirm the deployed API accepts a request from Pages and rejects anonymous reads.
 probe=b.new_page()
 probe.route('https://forkbiscuit.github.io/proxy-printer/',lambda r:r.fulfill(content_type='text/html',body='<title>Origin check</title>'))
 probe.goto('https://forkbiscuit.github.io/proxy-printer/')
 assert probe.evaluate("""async()=>{const r=await fetch('https://proxy-printer-decks.forkbiscuit.chatgpt.site/api/decks',{method:'POST',credentials:'omit',body:JSON.stringify({op:'list'})});return r.status===401&&!!(await r.json()).error}""")
 probe.close()
 print('Live deck service accepts Pages origin and rejects anonymous reads')
 # UI tests use an isolated fake library. No PINs, players or decks are created in production.
 saved_decks=[]
 account_prefs={}
 def library(r):
  req=json.loads(r.request.post_data)
  op=req['op']
  reply={}
  if op in ['register','login']:reply=dict(token='fake',admin=op=='login',uid='tester',preferences=account_prefs)
  if op=='preference':
   if req['printing']:account_prefs[req['card']]=req['printing']
   else:account_prefs.pop(req['card'],None)
  if op=='preferences':reply=dict(preferences=account_prefs)
  if op=='save':
   n=int(req.get('id',len(saved_decks)))
   version=req.get('version',0)+1
   if n<len(saved_decks):assert saved_decks[n]['updated']==req['version']
   saved_decks[n:n+1]=[dict(id=str(n),updated=version,name=req['name'],data=req['data'],cards=5,player='tester')]
   reply=dict(id=str(n),version=version)
  if op in ['adminList','list']:reply=dict(items=saved_decks)
  if op in ['adminView','get']:reply=saved_decks[0]
  r.fulfill(json=reply,headers={'Access-Control-Allow-Origin':'*'})
 t.route('https://proxy-printer-decks.forkbiscuit.chatgpt.site/**',library)
 t.reload()
 t.set_viewport_size({'width':1300,'height':900})
 add('5 Island')
 click('account')
 def act(text):t.locator('#libBody').get_by_role('button',name=text,exact=True).click()
 act('Create a PIN')
 t.fill('#playerPin','0123')
 t.press('#playerPin','Enter')
 act('Save deck')
 t.fill('#deckName','Islands')
 t.press('#deckName','Enter')
 t.wait_for_selector('#library',state='hidden')
 click('clear')
 click('account')
 t.locator('#libBody .entry button').first.click()
 act('Load deck')
 assert js("deck[0].qty===5 && deck[0].set==='slz'")
 for count in [5,3]:
  add(str(count)+' Island')
  with t.expect_download(timeout=15000):click('download')
 assert len(saved_decks)==2 and saved_decks[1]['data']['deck'][0]['qty']==3
 add('6 Island')
 click('clear')
 add('2 Island')
 with t.expect_download(timeout=15000):click('download')
 assert len(saved_decks)==3 and saved_decks[1]['data']['deck'][0]['qty']==3
 t.locator('.slot').first.click()
 t.locator('#options .plain').last.click()
 t.wait_for_selector('#picker',state='hidden')
 assert account_prefs['island']['set']=='new'
 t.reload()
 add('Island')
 assert js('deck[0].set')=='new'
 click('manage')
 t.locator('#savedList button').click()
 t.wait_for_selector('#savedList button',state='hidden')
 assert not account_prefs
 t.keyboard.press('Escape')
 print('Final export replacement, clear boundary and account preferences passed')
 act_logout=lambda: (act('Sign out'),act('Sign out'),t.wait_for_selector('#account:text("Sign in")'))
 click('account')
 act_logout()
 click('account')
 t.fill('#playerPin','0000')
 t.press('#playerPin','Enter')
 act('Admin panel')
 t.locator('#libBody .entry button').first.click()
 assert 'Island' in t.inner_text('#libBody pre')
 assert not t.locator('#libBody').get_by_text('Load deck').count()
 print('Registration, save, restore, sign out and read-only admin passed')
