"""Run with a local Vite preview and ffmpeg. All sponsor metrics and creative here are fixtures."""
import importlib.util
import io
import os
from pathlib import Path
import subprocess
import tempfile
import wave
from playwright.sync_api import sync_playwright, expect

spec = importlib.util.spec_from_file_location("audit", Path(__file__).with_name("audit-browser-smoke.py"))
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)
BASE = audit.BASE
OUT = Path(os.getenv("SPONSOR_SHOTS", "/tmp/artist-sponsor-shots"))
OUT.mkdir(parents=True, exist_ok=True)
def wav(sec):
    dest = io.BytesIO()
    with wave.open(dest,'wb') as w:
        w.setparams((1,2,8000,0,'NONE','not compressed'))
        w.writeframes(b'\x00\x00'*8000*sec)
    return dest.getvalue()
song, spot = wav(3), wav(5)
creative = '''
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 500">
 <defs><linearGradient id="g" x2="1" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#172619"/><stop offset="1" stop-color="#394f34"/></linearGradient></defs>
 <path fill="#172619" d="M0 0h720v500H0z"/>
 <circle cx="538" cy="226" r="182" fill="#bdd886" opacity=".15"/>
 <circle cx="538" cy="226" r="160" fill="none" stroke="#dbf6a5" opacity=".6" stroke-width="2"/>
 <path d="M418 318 517 157l56 90 30-48 69 119Z" fill="#d6e7b9"/>
 <path d="m469 237 48-80 27 43-21-10-20 26-14-9Z" fill="#fff8d8"/>
 <text x="54" y="107" fill="#d6e7b9" font-size="17" letter-spacing="5" font-family="sans-serif">DEMO CREATIVE</text>
 <text x="50" y="205" fill="#fffae9" font-size="63" font-family="sans-serif" font-weight="bold">Northline</text>
 <text x="54" y="265" fill="#fffae9" font-size="52" font-family="sans-serif">Coffee</text>
 <text x="54" y="352" fill="#d6e7b9" font-size="21" font-family="sans-serif">Good things take a minute.</text>
 <path d="M54 390h172" stroke="#d6e7b9"/>
</svg>
'''
with tempfile.TemporaryDirectory() as temp:
    path = Path(temp)/'ad.mp4'
    subprocess.run(['ffmpeg','-loglevel','error','-f','lavfi','-i','color=c=0x465631:s=640x360:r=25:d=5','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',str(path)],check=True)
    video = path.read_bytes()

HEADERS = {"access-control-allow-origin":"*", "access-control-allow-headers":"authorization, apikey, x-client-info, content-type, x-supabase-api-version"}
CAMPAIGN = dict(id='test', sponsor='Northline Coffee (demo)',title='Winter Listening Sessions',format='audio_image',enabled=True,
                starts_at="2026-12-01T15:00:00Z",ends_at="2027-01-01T05:00:00Z",duration=15,media_path="creative.mp3",
                image_path="creative.webp",priority=5,session_cap=2,click_url="https://example.test")
REPORT = dict(campaign_id='test',sponsor=CAMPAIGN['sponsor'],title=CAMPAIGN['title'],format='audio_image',offers=152,
              starts=140,qualified=126,completions=108,q25=121,q50=117,q75=112,clicks=12,sessions=90,errors=3,dismissed=15,
              seconds=1920,visible_impressions=107,audible_impressions=126)

def interceptor(fmt, *, turned_off=False, fetch_fail=False, asset_fail=False, no_link=False):
    offered = False
    settings=dict(enabled=not turned_off,track_interval=1,session_cap=3,cooldown_seconds=180)
    def intercept(route,log):
        nonlocal offered,settings
        url,req = route.request.url,route.request
        if req.method=='OPTIONS': return False
        if url in (BASE+'/fixture-a.wav',BASE+'/fixture-b.wav'):
            route.fulfill(body=song,content_type='audio/wav'); return True
        if url==BASE+'/sponsor-destination':
            route.fulfill(body='<title>Fixture sponsor booking</title>',content_type='text/html'); return True
        if url==BASE+'/sponsor-art.svg':
            route.fulfill(body=creative,content_type='image/svg+xml'); return True
        if url==BASE+'/sponsor.wav' or url==BASE+'/sponsor.mp4':
            route.fulfill(status=404 if asset_fail else 200,body=(spot if url.endswith('wav') else video),content_type='audio/wav' if url.endswith('wav') else 'video/mp4'); return True
        if url.endswith('/advertisements'):
            b=req.post_data_json
            log.append(('ad:'+b['op'],b))
            if b['op']=='policy': data=settings
            elif b['op']=='offer':
                if fetch_fail:
                    route.fulfill(status=503,json={'error':'fixture'},headers=HEADERS); return True
                ad=dict(id='ad-fixture',format=fmt,sponsor=CAMPAIGN['sponsor'],title=CAMPAIGN['title'],duration=5,
                    media=None if fmt=='image' else BASE+('/sponsor.mp4' if fmt=='video' else '/sponsor.wav'),
                    image=BASE+'/sponsor-art.svg' if fmt in ('image','audio_image') else None,clickUrl=None if no_link else BASE.replace('http:','https:')+'/sponsor-destination')
                data={'ad':None if offered else ad}
                offered=True
            else: data={'ok':True}
            route.fulfill(json=data,headers=HEADERS); return True
        if url.endswith('/admin-mutate'):
            b=req.post_data_json
            result=None
            if b['op']=='ads.settings':
                settings=b.get('payload') or settings
                result=dict(data=settings)
            if b['op']=='ads.report': result=dict(data=[REPORT])
            if b.get('table')=='ad_campaigns':
                result=dict(data=[CAMPAIGN] if b['op']=='list' else (b.get('payload')|{'id':'test'}))
            if result is not None:
                log.append(('admin:'+b['op'],b)); route.fulfill(json=result,headers=HEADERS); return True
        return False
    return intercept

def player_case(browser,fmt,**kwargs):
    ctx,page,log,errs=audit.setup(browser,intercept=interceptor(fmt,**kwargs))
    page.goto(BASE+'/track/fixture-a')
    player=page.get_by_role('region',name='Main music player')
    expect(player.get_by_role('heading',name=audit.A['title'],exact=True)).to_be_visible()
    player.get_by_role('button',name='Play',exact=True).click()
    dialog=page.get_by_role('dialog',name=CAMPAIGN['sponsor'])
    if kwargs.get('turned_off') or kwargs.get('fetch_fail'):
        expect(player.get_by_role('heading',name=audit.B['title'],exact=True)).to_be_visible(timeout=6000)
        expect(dialog).to_have_count(0)
        assert not any(name=='ad:event' for name,_ in log),log
    elif kwargs.get('no_link'):
        expect(dialog).to_be_visible(timeout=8000)
        expect(dialog.locator('img')).to_be_visible()
        expect(dialog.get_by_role('link')).to_have_count(0)
        dialog.get_by_role('button',name='Dismiss advertisement').click()
        expect(player.get_by_role('heading',name=audit.B['title'],exact=True)).to_be_visible()
    elif kwargs.get('asset_fail'):
        expect(player.get_by_role('heading',name=audit.B['title'],exact=True)).to_be_visible(timeout=10000)
        assert any(name=='ad:event' and b['event']=='error' for name,b in log),log
    else:
        expect(dialog).to_be_visible(timeout=8000)
        expect(dialog.get_by_role('progressbar')).to_be_visible()
        try:
            page.wait_for_function("""() => [...document.querySelectorAll('[role=progressbar]')].some(p=>p.getAttribute('aria-label')==='Advertisement progress' && +p.getAttribute('aria-valuenow') >= 25) || document.body.innerText.includes('Tap play to start')""")
            if dialog.get_by_role('button',name='Play advertisement').is_visible():
                dialog.get_by_role('button',name='Play advertisement').click()
                page.wait_for_function("""() => +document.querySelector('[aria-label="Advertisement progress"]')?.getAttribute('aria-valuenow') >= 25""")
        except Exception:
            print(page.locator('body').inner_text(),log,errs,flush=True)
            raise
        assert page.evaluate('window.auditCurrentAudio.paused')
        if fmt in ('audio_image','image'):
            if fmt=='audio_image': page.screenshot(path=OUT/'Artist_Node_Ad_Listener_Mobile.png')
            art=dialog.get_by_role('link',name=f"Visit {CAMPAIGN['sponsor']} from ad artwork")
            target=BASE.replace('http:','https:')+'/sponsor-destination'
            expect(art).to_have_attribute('href',target)
            expect(dialog.get_by_role('link',name='Sponsor site')).to_have_attribute('href',target)
            ctx.route(target, lambda route:route.fulfill(body='<title>Fixture sponsor booking</title>',content_type='text/html'))
            with ctx.expect_page() as landing:
                art.get_by_role('img').click()
            expect(landing.value).to_have_title('Fixture sponsor booking')
            landing.value.close()
            assert any(name=='ad:event' and b['event']=='click' for name,b in log),log
        if fmt=='video': expect(dialog.locator('video')).to_be_visible()
        if fmt=='audio':
            dialog.get_by_role('button',name='Pause advertisement').click()
            expect(dialog.get_by_role('button',name='Play advertisement')).to_be_visible()
            dialog.get_by_role('button',name='Play advertisement').click()
        expect(dialog).to_have_count(0,timeout=9000)
        expect(player.get_by_role('heading',name=audit.B['title'],exact=True)).to_be_visible()
        events=[b for name,b in log if name=='ad:event']
        assert [b['event'] for b in events].count('start')==1,events
        assert [b['event'] for b in events].count('complete')==1,events
        assert events[-1]['qualified']>=2000,events
    assert not errs,errs
    ctx.close()

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--no-sandbox'])
    for kind in ['audio','audio_image','image','video']:
        player_case(browser,kind)
        print('PASS',kind,flush=True)
    for option in ['turned_off','fetch_fail','asset_fail']:
        player_case(browser,'audio',**{option:True})
        print('PASS',option,flush=True)

    player_case(browser,'image',no_link=True)
    print('PASS no destination leaves artwork unlinked',flush=True)
    ctx,page,log,errs=audit.setup(browser,intercept=interceptor('image',turned_off=True))
    page.goto(BASE)
    player=page.get_by_role('region',name='Main music player')
    page.wait_for_function("!!localStorage.getItem('artist-last-home-track')")
    first=page.evaluate("localStorage.getItem('artist-last-home-track')")
    page.reload()
    page.wait_for_function("(old) => !!localStorage.getItem('artist-last-home-track') && localStorage.getItem('artist-last-home-track') !== old",arg=first)
    page.goto(BASE+'/track/fixture-a')
    expect(player.get_by_role('heading',name=audit.A['title'],exact=True)).to_be_visible()
    ctx.close()
    print('PASS randomized first track does not repeat on reload; shared link still opens its exact track',flush=True)

    ctx,page,log,errs=audit.setup(browser,width=1430,intercept=interceptor('audio_image'))
    page.set_viewport_size({'width':1430,'height':1200})
    page.goto(BASE+'/admin')
    page.get_by_role('button',name='Advertising',exact=True).filter(visible=True).click()
    expect(page.get_by_role('heading',name='Advertising',exact=True)).to_be_visible()
    page.get_by_role('button',name='Winter Listening Sessions').click()
    page.get_by_label('Completed tracks between ads').fill('3')
    page.get_by_role('button',name='Save delivery rules').click()
    expect(page.get_by_role('status')).to_have_text('Site delivery rules saved.')
    page.get_by_role('button',name='Save campaign').click()
    expect(page.get_by_role('status')).to_have_text('Campaign saved.')
    page.screenshot(path=OUT/'Artist_Node_Admin_Advertising.png',full_page=True)
    page.get_by_role('button',name='Analytics',exact=True).filter(visible=True).click()
    expect(page.get_by_role('heading',name='Advertisement Analytics')).to_be_visible()
    expect(page.get_by_text('126',exact=True).first).to_be_visible()
    with page.expect_download() as download:
        page.get_by_role('button',name='Export CSV').click()
    assert 'Winter Listening Sessions' in Path(download.value.path()).read_text()
    page.locator('section').filter(has=page.get_by_role('heading',name='Advertisement Analytics')).first.screenshot(path=OUT/'Artist_Node_Advertisement_Analytics.png')
    assert not errs,errs
    ctx.close()
    browser.close()
    print('PASS admin settings, campaign edits, report and CSV',flush=True)
