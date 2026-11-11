"""Capture raw App Store screenshots + App Preview clips from the running preview.
Usage: python3 capture_store.py <base_url>
  screenshots -> /app/store_assets/raw/*.jpeg (880x1912)
  clip frames -> /tmp/clips/<name>/ (frames + times.json)
"""
import asyncio
import base64
import json
import os
import sys
import time

from playwright.async_api import async_playwright

BASE = sys.argv[1].rstrip("/")
RAW = "/app/store_assets/raw"
CLIPS = "/tmp/clips"
TOKEN = "test_session_token_123"
SCRIPT_ID = "6a3d17ec01504b9683c56d76421cc9b4"


async def settle(page, tid, ms=2500):
    await page.get_by_test_id(tid).first.wait_for(timeout=40000)
    await page.wait_for_timeout(ms)


async def shot(page, name):
    await page.screenshot(path=f"{RAW}/{name}.jpeg", type="jpeg", quality=92)
    print("shot", name)


class Recorder:
    def __init__(self, page, name):
        self.page, self.name, self.frames = page, name, []

    async def __aenter__(self):
        self.cdp = await self.page.context.new_cdp_session(self.page)

        def on_frame(ev):
            self.frames.append((time.time(), ev["data"]))
            asyncio.ensure_future(self.cdp.send("Page.screencastFrameAck", {"sessionId": ev["sessionId"]}))

        self.cdp.on("Page.screencastFrame", on_frame)
        await self.cdp.send("Page.startScreencast", {"format": "jpeg", "quality": 90, "maxWidth": 886, "maxHeight": 1924, "everyNthFrame": 1})
        return self

    async def __aexit__(self, *a):
        await self.cdp.send("Page.stopScreencast")
        d = f"{CLIPS}/{self.name}"
        os.makedirs(d, exist_ok=True)
        times = []
        for i, (t, data) in enumerate(self.frames):
            open(f"{d}/{i:05d}.jpg", "wb").write(base64.b64decode(data))
            times.append(t)
        json.dump(times, open(f"{d}/times.json", "w"))
        print("clip", self.name, len(times), "frames", round(times[-1] - times[0], 1), "s")


async def main():
    os.makedirs(RAW, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        ctx = await b.new_context(viewport={"width": 443, "height": 962}, device_scale_factor=2, is_mobile=True, has_touch=True)
        page = await ctx.new_page()
        await page.goto(BASE + "/")
        await page.wait_for_timeout(3000)
        await page.evaluate(f"localStorage.setItem('auth_token', JSON.stringify('{TOKEN}')); localStorage.setItem('preview_unlock_all', 'true')")
        await page.goto(BASE + "/")
        await settle(page, "home-screen", 4000)

        mode = sys.argv[2] if len(sys.argv) > 2 else "all"
        if mode in ("all", "bw"):
            await page.goto(BASE + "/sounds?wave=delta")
            await settle(page, "brainwaves-screen", 3000)
            await page.get_by_test_id("wave-info-delta").click()
            await page.get_by_test_id("brainwaves-play").click()
            await page.wait_for_timeout(2600)
            await shot(page, "0_brainwaves")
            await page.get_by_test_id("brainwaves-stop").click()
        if mode in ("all", "core"):
            await page.goto(BASE + "/")
            await settle(page, "home-screen", 4000)
            await shot(page, "1_home")
            await page.get_by_test_id("ai-meditation-card").click()
            await page.wait_for_timeout(2500)
            if await page.get_by_test_id("ai-consent-allow").count():
                await page.get_by_test_id("ai-consent-allow").click()
                await page.wait_for_timeout(1500)
            await page.goto(BASE + "/generate")
            await settle(page, "generate-note-input", 2000)
            await page.get_by_text("Tired", exact=True).first.click()
            await page.get_by_test_id("generate-note-input").fill("Long day with the kids, can't switch off")
            await page.wait_for_timeout(1000)
            await shot(page, "2_generate")
            await page.goto(BASE + f"/session?minutes=5&kind=ai&title=Settling%20Into%20Steady%20Breath&scriptId={SCRIPT_ID}&mood=tired&ambient=ocean")
            await settle(page, "session-script-text", 3000)
            await shot(page, "3_session")
            await page.goto(BASE + "/breathe")
            await settle(page, "breathe-screen", 2000)
            await page.get_by_test_id("breathe-start-button").click()
            await page.wait_for_timeout(2500)
            await shot(page, "4_breathe")
            await page.get_by_test_id("breathe-stop-button").click()
            await page.goto(BASE + "/kids")
            await settle(page, "kids-screen", 3000)
            await page.mouse.wheel(0, 300)
            await page.wait_for_timeout(1200)
            await shot(page, "5_kids")
            await page.goto(BASE + "/journey")
            await settle(page, "journey-library", 3000)
            await page.evaluate("""() => document.querySelector('[data-testid="journey-library"]').scrollIntoView({block: 'center'})""")
            await page.wait_for_timeout(1500)
            await shot(page, "6_journey")

        if mode in ("all", "shots"):
            # 7 Calm Now
            await page.goto(BASE + "/")
            await settle(page, "home-screen", 2500)
            await page.get_by_test_id("home-calm-now-button").click()
            await settle(page, "calm-now-screen", 1500)
            await page.get_by_test_id("calm-now-age-little").first.click()
            await page.wait_for_timeout(6000)
            await shot(page, "7_calm_now")
            await page.get_by_test_id("calm-now-close").click()
            await settle(page, "home-screen", 1500)
            # 8 Journey badges
            await page.goto(BASE + "/journey")
            await settle(page, "journey-badges", 3000)
            await page.mouse.wheel(0, 250)
            await page.wait_for_timeout(1200)
            await shot(page, "8_badges")
            # 9 Check-in
            await page.goto(BASE + "/checkin")
            await settle(page, "checkin-screen", 2000)
            await shot(page, "9_checkin")
            # 10 Voices
            await page.goto(BASE + "/voices")
            await settle(page, "voices-screen", 2500)
            await shot(page, "10_voices")

        if mode in ("all", "clips", "clip_sounds"):
            # Clip: Sounds — pick Delta, read how it helps, add soft pads, play
            await page.goto(BASE + "/sounds?wave=alpha")
            await settle(page, "brainwaves-screen", 3000)
            await page.mouse.move(195, 500)
            async with Recorder(page, "4_sounds"):
                await page.wait_for_timeout(2000)
                await page.get_by_test_id("bed-pads").click()
                await page.wait_for_timeout(1500)
                await page.mouse.wheel(0, 260)
                await page.wait_for_timeout(1500)
                await page.get_by_test_id("wave-delta").click()
                await page.wait_for_timeout(1200)
                await page.get_by_test_id("wave-info-delta").click()
                await page.wait_for_timeout(4500)
                await page.mouse.wheel(0, -400)
                await page.wait_for_timeout(1200)
                await page.get_by_test_id("brainwaves-play").click()
                await page.wait_for_timeout(9000)
            await page.get_by_test_id("brainwaves-stop").click()
            if mode == "clip_sounds":
                await b.close()
                return

        if mode in ("all", "clips", "clip1"):
            # Clip 1: a personal meditation, read aloud, script scrolling
            await page.goto(BASE + "/")
            await settle(page, "home-screen", 2500)
            await page.get_by_test_id("ai-meditation-card").click()
            await page.wait_for_timeout(2500)
            if await page.get_by_test_id("ai-consent-allow").count():
                await page.get_by_test_id("ai-consent-allow").click()
                await page.wait_for_timeout(2000)
            await page.goto(BASE + "/")
            await settle(page, "home-screen", 2500)
            async with Recorder(page, "1a_meditation"):
                await page.wait_for_timeout(2500)
                await page.get_by_test_id("ai-meditation-card").click()
                await settle(page, "generate-screen", 1500)
                for m in ["Tired"]:
                    await page.get_by_text(m, exact=True).first.click()
                    await page.wait_for_timeout(1500)
                await page.get_by_test_id("generate-note-input").press_sequentially("Long day with the kids, can't switch off", delay=45)
                await page.wait_for_timeout(2000)
            await page.goto(BASE + f"/session?minutes=5&kind=ai&title=Settling%20Into%20Steady%20Breath&scriptId={SCRIPT_ID}&mood=tired&ambient=ocean")
            await settle(page, "session-script-text", 2000)
            async with Recorder(page, "1b_meditation"):
                await page.wait_for_timeout(1000)
                await page.get_by_test_id("session-play-pause-button").click()
                await page.wait_for_timeout(3000)
                await page.evaluate("""() => { const el = document.querySelector('[data-testid="session-script-scroll"]');
                    const sc = [el, ...el.querySelectorAll('*')].find(n => n.scrollHeight > n.clientHeight + 20) || el;
                    const t0 = performance.now();
                    const step = (t) => { sc.scrollTop = (t - t0) / 1000 * 22; if (t - t0 < 17000) requestAnimationFrame(step); };
                    requestAnimationFrame(step); }""")
                await page.wait_for_timeout(17000)
            if mode == "clip1":
                await b.close()
                return
            # Clip 2: breathe
            await page.goto(BASE + "/breathe")
            await settle(page, "breathe-screen", 2000)
            async with Recorder(page, "2_breathe"):
                await page.wait_for_timeout(1500)
                await page.get_by_test_id("breathe-start-button").click()
                await page.wait_for_timeout(20000)
            await page.get_by_test_id("breathe-stop-button").click()
            # Clip 3: kids + calm now
            await page.goto(BASE + "/kids")
            await settle(page, "kids-screen", 3000)
            async with Recorder(page, "3_kids_calm"):
                await page.wait_for_timeout(2500)
                await page.mouse.wheel(0, 350)
                await page.wait_for_timeout(2500)
                await page.mouse.wheel(0, -350)
                await page.wait_for_timeout(1500)
                await page.get_by_test_id("kids-calm-now-button").click()
                await settle(page, "calm-now-screen", 1500)
                await page.get_by_test_id("calm-now-age-little").first.click()
                await page.wait_for_timeout(18000)
        await b.close()


asyncio.run(main())
