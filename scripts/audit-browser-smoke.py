"""Run against a local production preview: python scripts/audit-browser-smoke.py.
Requires Python Playwright and Chromium. All catalog, audio and API data are fixtures.
"""
import io
import json
import os
import wave
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from playwright.sync_api import sync_playwright, expect

BASE = os.getenv("ARTIST_PREVIEW_URL", "http://127.0.0.1:5189")
assert BASE.startswith(("http://127.0.0.1:", "http://localhost:"))
AUDIO = io.BytesIO()
with wave.open(AUDIO, "wb") as wav:
    wav.setparams((1, 2, 8000, 0, "NONE", "not compressed"))
    wav.writeframes(b"\0\0" * 480_000)

def track(key, title):
    return dict(id=key, slug=key, title=title, artist="Fixture Artist", audioSrc=f"{BASE}/{key}.wav",
                coverArt="/cover.svg", duration="1:00", playCount=0, likesCount=0, category="single")

A, B = track("fixture-a", "First fixture track"), track("fixture-b", "Second fixture track")
PROJECT = dict(id="fixture-project", slug="fixture-project", title="Fixture Project", name="Fixture Project",
               coverArt="/cover.svg", songs=[A], category="album")
SINGLE = dict(id="fixture-single", slug="fixture-single", title=B["title"], name=B["title"],
              coverArt="/cover.svg", songs=[B], category="single")

def setup(browser, *, required=False, storage_block=None, width=390, intercept=None):
    profile = dict(id="fixture-profile", socials={}, frontend_sections=["next_up"],
                   mailing_modal_enabled=False, mailing_required=required)
    context = browser.new_context(viewport={"width": width, "height": 844}, timezone_id="America/New_York",
                                  service_workers="block")
    context.add_init_script(f"""sessionStorage.setItem('artist-profile-cache-v2',JSON.stringify({{t:Date.now(),profile:{json.dumps(profile)}}}));
    sessionStorage.setItem('music-library-cache-v14',JSON.stringify({{t:Date.now(),albums:{json.dumps([PROJECT,SINGLE])}}}));
    sessionStorage.setItem('admin_auth_token','fixture-local-only');
    localStorage.setItem('mailingListPromptSeen','true');
    const nativeAudio=window.Audio;
    window.Audio=new Proxy(nativeAudio,{{construct(target,args){{ const audio=Reflect.construct(target,args);window.auditCurrentAudio=audio;return audio; }}}});
    const blocked={json.dumps(storage_block)};
    if (blocked) {{
      const backing=blocked==='localStorage'?localStorage:sessionStorage;
      const get=Storage.prototype.getItem, set=Storage.prototype.setItem;
      Storage.prototype.getItem=function(k){{ if(this===backing)throw new DOMException('Storage denied','SecurityError');return get.call(this,k); }};
      Storage.prototype.setItem=function(k,v){{ if(this===backing)throw new DOMException('Storage denied','SecurityError');return set.call(this,k,v); }};
    }}""")
    payloads = []
    signup_count = 0
    def mock(route):
        nonlocal signup_count
        url, request = route.request.url, route.request
        if intercept and intercept(route, payloads): return
        headers = {"access-control-allow-origin": "*", "access-control-allow-headers": "authorization, apikey, x-client-info, content-type, x-supabase-api-version"}
        if url.endswith(".wav") and url.startswith(BASE):
            return route.fulfill(body=AUDIO.getvalue(), content_type="audio/wav")
        if url.endswith("/cover.svg") and url.startswith(BASE):
            return route.fulfill(body='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="#493166" d="M0 0h32v32H0z"/></svg>', content_type="image/svg+xml")
        if url.startswith(BASE):
            return route.continue_()
        if request.method == "OPTIONS":
            return route.fulfill(status=204, headers=headers)
        if "ipapi.co" in url:
            payloads.append(("geo", {}))
            return route.fulfill(status=503, json={}, headers=headers)
        if "/functions/v1/" in url:
            name = url.rsplit("/", 1)[-1]
            body = request.post_data_json or {}
            payloads.append((name, body))
            if name == "track-listen":
                data = {"ok": True}
            elif name == "mailing-signup":
                signup_count += 1
                data = {"error": "Fixture failure"} if signup_count == 1 else {"ok": True}
            elif name == "campaign-track":
                data = {"destination_url": BASE + "/?fixture-campaign=1"}
            elif name == "admin-auth":
                data = {"valid": True}
            elif name == "admin-mutate":
                now = datetime.now(timezone.utc)
                if body["op"] == "stats":
                    data = {k: [] for k in ("songs", "events", "merch", "donations", "listens", "mailing", "releases", "expenses", "merch_clicks")}
                    data["listens"] = [
                        {"created_at": (now - timedelta(hours=1)).isoformat()},
                        {"created_at": (now - timedelta(hours=40)).isoformat()},
                        {"created_at": (now + timedelta(hours=1)).isoformat()},
                    ]
                elif body.get("table") == "events":
                    today = datetime.now(ZoneInfo("America/New_York")).date().isoformat()
                    data = {"data": [{"id": "event-fixture", "title": "Today fixture", "status": "active", "event_date": today}]}
                else:
                    data = {"data": []}
            else:
                data = {}
            return route.fulfill(json=data, headers=headers)
        if "/rest/v1/artist_profile" in url:
            return route.fulfill(json=profile, headers=headers)
        if "/rest/v1/" in url:
            return route.fulfill(json=[], headers=headers)
        return route.abort()
    context.route("**/*", mock)
    context.route_web_socket("**/*", lambda _: None)
    page = context.new_page()
    page.set_default_timeout(8000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    return context, page, payloads, errors

def transport(browser, width):
    ctx, page, log, errors = setup(browser, width=width)
    page.goto(BASE + "/track/fixture-a")
    main = page.get_by_role("region", name="Main music player")
    main.get_by_role("button", name="Play", exact=True).click()
    main.get_by_role("button", name="Music Library", exact=True).click()
    library = page.get_by_role("dialog", name="Music Library")
    expect(library.get_by_role("button", name="Projects")).to_be_visible()
    library.get_by_role("button", name="Singles", exact=True).click()
    library.get_by_role("button", name="Play Second fixture track", exact=True).click()
    mini = library.get_by_role("region", name="Library mini-player")
    expect(mini.get_by_text(B["title"])).to_be_visible()
    page.wait_for_function("window.auditCurrentAudio?.currentTime > 0.15")
    mini.get_by_role("button", name="Pause current song").click()
    expect(mini.get_by_role("button", name="Resume current song")).to_be_visible()
    mini.get_by_role("button", name="Resume current song").click()
    page.evaluate("window.auditAudio=window.auditCurrentAudio;window.auditTime=auditAudio.currentTime")
    before = page.url
    mini.get_by_role("button", name="Back to main player: Second fixture track").click()
    expect(library).to_have_count(0)
    expect(main).to_be_focused()
    expect(main.get_by_role("button", name="Pause", exact=True)).to_be_visible()
    assert page.url == before
    assert page.evaluate("auditAudio===window.auditCurrentAudio && !auditAudio.paused && auditAudio.currentTime>=auditTime")
    assert page.evaluate("document.documentElement.scrollWidth===innerWidth")
    main.get_by_role("button", name="Music Library", exact=True).click()
    mini.get_by_role("button", name="Next song", exact=True).click()
    expect(mini.get_by_text(A["title"])).to_be_visible()
    expect(library).to_be_visible()
    page.wait_for_timeout(200)
    assert sum(name == "geo" for name, _ in log) == 1, log
    assert any(name == "track-listen" and body["songId"] == B["id"] for name, body in log), log
    assert not errors, errors
    ctx.close()

if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"), args=["--no-sandbox"])
        for width in (390, 1440):
            transport(browser, width)
        print("PASS: Phone/desktop library selection, pause/resume, skip, return, same continuing audio, shared URL, single geo request, listen logged after geo failure")
        for storage in (None, "localStorage"):
            ctx, page, log, errors = setup(browser, required=True, storage_block=storage)
            page.goto(BASE + "/track/fixture-a")
            signup = page.get_by_role("dialog", name="Stay in the loop")
            expect(signup).to_be_visible()
            signup.get_by_label("Email", exact=True).fill("fixture@example.test")
            signup.get_by_role("button", name="Join the list").click()
            expect(page.get_by_text("Something went wrong. Please try again.")).to_be_visible()
            signup.get_by_role("button", name="Join the list").click()
            expect(page.get_by_text("You're on the list", exact=False)).to_be_visible()
            expect(signup).to_have_count(0)
            assert not errors, errors
            ctx.close()
        print("PASS: Required signup ignores prior dismissal; retry and success work with normal or blocked local storage")
        ctx, page, log, errors = setup(browser, storage_block="sessionStorage")
        page.goto(BASE + "/c/fixture")
        page.wait_for_url("**/?fixture-campaign=1")
        assert any(name == "campaign-track" and body["code"] == "fixture" for name, body in log), log
        assert not errors, errors
        ctx.close()
        print("PASS: Campaign uses configured destination when session storage is blocked")
        ctx, page, log, errors = setup(browser)
        page.goto(BASE + "/admin")
        expect(page.get_by_text("1 captured")).to_be_visible()
        expect(page.get_by_text("Today fixture")).to_be_visible()
        assert not errors, errors
        ctx.close()
        print("PASS: Dashboard 24-hour count excludes stale/future rows and includes today’s show")
        browser.close()
