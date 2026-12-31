"""Black box subpath tests. Use --live after deployment, with the same staged files."""
import argparse
import re
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import shutil
import subprocess
import threading
from urllib.parse import urljoin
from urllib.request import urlopen
from playwright.sync_api import sync_playwright
from release import ROOT, WEB


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextmanager
def serve(path, live):
    if live:
        yield 'https://loaff123.github.io/heatledge/'
        return
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=path)) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            yield f'http://127.0.0.1:{server.server_port}/heatledge/'
        finally:
            server.shutdown()


def run(browser, base, width, height, folder, axe):
    page = browser.new_page(viewport=dict(width=width, height=height), has_touch=width<=390)
    page.set_default_timeout(8000)
    errors, hits, scans = [], set(), []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type in ('warning','error') else None)
    page.on('requestfailed', lambda r: errors.append((r.url,r.failure)))
    page.on('response',lambda r:hits.add(r.url) if r.ok or r.status==304 else errors.append(r.status))
    loc=page.locator

    def layout():
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')

    def audit(stage):
        if not axe:
            return
        if not page.evaluate("typeof axe === 'object'"):
            page.add_script_tag(path=axe)
        result=page.evaluate("""async () => {
          const a=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})
          return {pass:a.passes.length, review:a.incomplete.flatMap(v=>v.nodes.map(n=>[v.id,n.target[0],n.failureSummary])),
            violations:a.violations.map(v=>[v.id,v.nodes.slice(0,2).map(n=>[n.target,n.failureSummary])])}
        }""")
        review=result.pop('review')
        for rule,target,reason in review:
            assert rule=='color-contrast',(stage,target,reason)
            if loc(target).first.evaluate("e=>e.localName==='text'"):
                assert loc(target).evaluate_all("""els=>els.every(e=>{
                   let r=e.getBBox(),box=e.ownerSVGElement
                   return getComputedStyle(e).fill==='rgb(64, 91, 96)' &&
                     getComputedStyle(e.closest('section')).backgroundColor==='rgb(255, 255, 255)' &&
                     r.x>=0 && r.x+r.width<=box.clientWidth+1 &&
                     (r.y+r.height<28 || r.y>222 || r.x+r.width<box.querySelector('line').x1.baseVal.value-5)
                })"""), target
                continue
            assert target.startswith('#pair') or target in ['#json','#budget','#sample','#edtitle','#sheet','#asjson','#use','#cancel','label[for="json"]','#error'],(stage,target,reason)
            # Check opaque foreground/background contrast and stacking for
            # the matrix and dialog controls that axe cannot resolve.
            assert loc(target).evaluate("""e=>{
              const luminance=s=>{
                const v=s.match(/[0-9]+/g).map(Number).map(n=>n/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4)
                return .2126*v[0]+.7152*v[1]+.0722*v[2]
              }
              e.scrollIntoView({block:'center'})
              const r=e.getBoundingClientRect(),style=getComputedStyle(e)
              const bg=style.backgroundColor==='rgba(0, 0, 0, 0)'?getComputedStyle(e.parentElement).backgroundColor:style.backgroundColor
              const a=luminance(style.color), b=luminance(style.backgroundImage.includes('gradient')?'rgb(255, 233, 217)':bg)
              return (style.backgroundImage.includes('gradient')||bg.startsWith('rgb(')) && (Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5 &&
                [.2,.5,.8].every(i=>[.3,.7].every(j=>document.elementFromPoint(r.left+i*r.width,r.top+j*r.height)===e))
            }"""),target
        result['contrastChecks']=len(review)
        assert not result['violations'],(width,stage,result)
        scans.append([stage,result])

    def save(sel):
        with page.expect_download() as info:
            loc(sel).click()
        return info.value.path().read_bytes()

    def shots(suffix):
        page.evaluate("window.scrollTo(0,0)")
        page.mouse.move(0,0)
        layout()
        page.screenshot(path=folder/f'{width}{suffix}.jpg',full_page=True,quality=82)

    page.goto(base,wait_until='networkidle')
    assert {base,*[base+f for f in WEB if f.endswith(('.mjs','.css'))]}<=hits,hits
    def stats():
        return loc('#stats strong').all_text_contents()
    assert stats()==['1185','210','105','85']
    shots('')
    audit('default')
    raw=save('#save')
    assert json.loads(raw)==json.loads(Path('example.json').read_text())
    assert save('#csv')==subprocess.check_output(['node','cli.mjs','demo','--csv'])
    assert save('#result')==Path('evidence/demo.json').read_bytes()
    loc('#pair2_2').press('Enter')
    assert stats()[0]=='1270' and loc('#pair2_2').evaluate("e=>e===document.activeElement")
    loc('#pair2_2').press('Space')
    loc('#at').press('ArrowRight')
    assert loc('#degree').inner_text()=='21 K'
    loc('#at').press('End')
    assert stats()[0]=='680'
    loc('#budget').fill('0')
    assert 'unreachable' in loc('#answer').inner_text()
    loc('#budget').fill('-1')
    assert loc('#csv').is_disabled() and not loc('#plot rect').count()
    loc('#reset').click()
    loc('#lang').click()
    assert loc('html').get_attribute('lang')=='zh-CN'
    loc('summary').last.press('Enter')
    assert loc('#flow tbody tr').count()==27
    shots('-zh')
    audit('proof')
    loc('#sample').select_option('1')
    assert stats()==['900','40','120','0']
    loc('#sample').select_option('2')
    assert stats()[0]=='400'
    loc('#edit').click()
    loc('#json').fill('H,170,60,6\nH2,150,30,3\nC,20,135,4\nC2,80,140,8')
    loc('#use').click()
    assert stats()[0]=='810'
    loc('#edit').click()
    loc('#asjson').click()
    loc('#json').fill('{')
    loc('#use').click()
    assert 'JSON' in loc('#error').inner_text()
    invalid=json.loads(raw)
    invalid['hot'][0][0]='<img>'
    loc('#json').fill(json.dumps(invalid))
    loc('#use').click()
    assert '编号' in loc('#error').inner_text()
    loc('#json').fill(raw.decode())
    audit('editor')
    loc('#use').click()
    assert save('#save')==raw
    if width==320:
        big=dict(hot=[['HotSource_00000'+str(i),1200,-200,1000] for i in range(8)],
                 cold=[['ColdFluid_00000'+str(i),-200,1200,1000] for i in range(8)],
                 blocked=[],max=100,at=0,budget=11200000)
        loc('#edit').click()
        loc('#asjson').click()
        loc('#json').fill(json.dumps(big))
        loc('#use').click()
        assert stats()[0]=='11200000'
        layout()
    page.reload(wait_until='networkidle')
    assert stats()==['1185','210','105','85'] and loc('html').get_attribute('lang')=='en'
    assert not errors and all(s.startswith(base) for s in hits),(errors,hits)
    print(json.dumps(dict(width=width,height=height,scans=scans,errors=errors,
                          resources=sorted(s[len(base):] for s in hits))),flush=True)
    page.close()
if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('output',type=Path)
    parser.add_argument('--live',action='store_true')
    parser.add_argument('--axe',type=Path)
    args=parser.parse_args()
    args.output.mkdir(exist_ok=True,parents=True)
    target=args.output/'stage'/'heatledge'
    target.mkdir(exist_ok=True,parents=True)
    for f in WEB:
        shutil.copyfile(ROOT/f,target/f)
    assert sorted(p.name for p in target.iterdir())==sorted(WEB)
    with serve(target.parent,args.live) as base,sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=shutil.which('chromium'))
        print('Chromium',b.version,'live' if args.live else 'staged')
        for f in WEB:
            if f=='.nojekyll':
                continue
            with urlopen(urljoin(base, '' if f=='index.html' else f),timeout=20) as r:
                assert r.status==200 and r.read()==(ROOT/f).read_bytes(),(f,r.status)
        for w,h in [(1366,900),(390,844),(320,740),(768,1024)]:
            run(b,base,w,h,args.output,args.axe)
        b.close()
