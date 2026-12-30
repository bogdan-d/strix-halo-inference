#!/usr/bin/env python3
"""Exercise real native IPC against fixed script fixtures, without running engines."""
import json
import os
import shutil
from pathlib import Path
import socket
import subprocess
import tempfile
import time
import browser

ROOT = Path(__file__).resolve().parents[1]
SCRATCH = ROOT / 'cache/test'
SCRATCH.mkdir(parents=True, exist_ok=True)


def wait_for(test, seconds=10):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        result = test()
        if result:
            return result
        time.sleep(.1)
    raise AssertionError('Condition timed out')


# Controls a theme must show. Losing one would leave an engine action, a setting or a message unreachable.
CONTROLS = ['#stop', '#npu', '#release-kv', '#kv-result', '#exl3-missing', '#monitor', '#messages', '#offline', '#theme-picker', '#theme-details',
            '#logs', '#log', '#tabs', '#follow', '#halogen-open', '#gufo-open', '#nano-open'] + [
    selector.format(engine) for engine in ('halogen', 'gufo', 'crucible')
    for selector in ('.engine-start[data-id="{}"]', '#weights-{}', '#vision-{}', '#vision-hint-{}')]


def check_themes(view):
    """Every theme holds each control exactly once, and leaving it returns them all to the plain layout."""
    pick = lambda theme: view.evaluate(f'(() => {{ const el = byId("theme-picker"); el.value = {json.dumps(theme)}; el.dispatchEvent(new Event("change")); return true; }})()')
    placed = lambda root: view.evaluate(f'{json.dumps(CONTROLS)}.filter(name => document.querySelectorAll(name).length !== 1 || !document.querySelector({json.dumps(root)} + " " + name))')
    themes = view.evaluate('[...byId("theme-picker").options].map(option => option.value)')
    assert view.evaluate('document.documentElement.dataset.theme') == themes[0] == 'stargate', themes
    for theme in [*themes[1:], themes[0]]:
        pick(theme)
        wait_for(lambda: view.evaluate('document.documentElement.dataset.theme') == theme)
        assert placed('#theme-root') == [], theme
        assert view.evaluate('cacheButtons.every(el => el.closest("#theme-root") && el.textContent === "Clear")'), theme
        assert not view.evaluate('byId("notice").textContent'), theme
    view.evaluate('byId("theme-details").click(); true')
    wait_for(lambda: view.evaluate('document.documentElement.dataset.theme') == 'details')
    assert view.evaluate('[...byId("theme-root").attributes].map(item => item.name).sort().join()') == 'hidden,id'
    assert placed('body') == [] and view.evaluate('byId("theme-root").childNodes.length === 0 && byId("caches").children.length === 3')
    view.evaluate('byId("theme-details").click(); true')
    wait_for(lambda: view.evaluate('document.documentElement.dataset.theme') == 'stargate')


def main():
    with tempfile.TemporaryDirectory(prefix='desktop-fixture-', dir=SCRATCH) as directory, socket.create_server(('127.0.0.1', 0)) as health:
        root = Path(directory)
        (root/'bin').mkdir()
        (root/'commands').mkdir()
        (root/'cache/desktop').mkdir(parents=True)
        (root/'containers.json').write_text('[]')
        (root/'bin/weights.py').write_text("""import json, sys
engine, action = sys.argv[1:]
assert action == 'dashboard'
profile = 'mistral-5-nano' if engine == 'crucible' else 'default'
entry = {'id': profile, 'available': True, 'label': 'Fixture', 'vision_available': engine != 'gufo', 'exl3_available': True,
         'vision_download': f'bin/models.sh download {engine} {profile} --projector' if engine == 'gufo' else None}
if engine == 'gufo':
    entry |= {'context': 262144, 'max_context': 262144, 'efforts': ['off', 'low', 'medium', 'xhigh'], 'drafter': 'DFlash2', 'mtp_available': False}
long = {'max_context': 1048576, 'efforts': ['off', 'low', 'high', 'xhigh'], 'mtp_available': True} if engine == 'gufo' else {}
print(json.dumps([entry] if engine == 'crucible' else [entry, entry | long | {'id':'qwen4-35b-a3b', 'label':'Qwen4 35B-A3B'}]))
""")
        (root/'commands/podman').write_text('#!/usr/bin/env python3\nimport json,sys\nfrom pathlib import Path\ntext=Path("containers.json").read_text()\nif "{{.Names}} {{.ID}}" in sys.argv:\n    text="\\n".join(f"{c[\'Names\'][0]} {c[\'Id\']}" for c in json.loads(text) if c.get("State")=="running")\n    print("WARN[0000] stub warning",file=sys.stderr)\nprint(text)\n')
        # Record the scope instead of creating a real user unit that could collide with a live engine's.
        (root/'commands/systemctl').write_text('#!/bin/sh\nexit 0\n')
        (root/'commands/systemd-run').write_text('#!/bin/sh\necho "$@" > scope.txt\nwhile [ "$1" != -- ]; do shift; done\nshift\nexec "$@"\n')
        # Keep the real curl deadlines while directing fixture traffic to a private listener.
        curl = shutil.which('curl')
        assert curl
        (root/'commands/curl').write_text(f'#!/bin/sh\nexec "{curl}" --connect-to "::127.0.0.1:{health.getsockname()[1]}" "$@"\n')
        stub = '''#!/usr/bin/env python3
import json,os,sys,time
from pathlib import Path
a=sys.argv[1:]
if a[-1]=='--follow':
    Path('viewer.pid').write_text(str(os.getpid()))
    while True:
        print('fixture log ñ',flush=True);time.sleep(.1)
assert not any(n in os.environ for n in ('WEIGHTS','GUFO_MODEL'))
action={'argv':a,'npu':os.environ.get('NPU_MODELS'),'vision':os.environ.get('VISION')}
if a[:2]==['halogen','start']:
    action['halogen']=[os.environ[k] for k in ('CONTEXT','HALOGEN_KV_SLOTS','KV8','HALOGEN_PROMPT_CACHE','HALOGEN_SSD_GIB','HALOGEN_DRAFTER','SPECULATIVE','HALOGEN_REASONING','HALOGEN_MAX_THINKING_TOKENS')]
if a[:2]==['gufo','start']:
    action['gufo']=[os.environ[k] for k in ('CONTEXT','GUFO_SESSIONS','GUFO_RAM_GIB','GUFO_SSD_GIB','SPECULATIVE','GUFO_REASONING')]
if a[:2]==['crucible','start']:
    action['nano']=[os.environ[k] for k in ('CONTEXT','CRUCIBLE_CACHE_MIB','CRUCIBLE_SSD_GIB','CRUCIBLE_REASONING','CRUCIBLE_PRECISION','CRUCIBLE_NEMO_REUSE_REPLY','SPECULATIVE','CRUCIBLE_LOOKUP',
                                          'CRUCIBLE_PI_MODEL','CRUCIBLE_MAX_THINKING_TOKENS','CRUCIBLE_THINKING_ANSWER_ROOM','CRUCIBLE_TOOL_CALL_RETRY','CRUCIBLE_KV_COLD_MAX_IDLE_SECONDS')]
    assert 'CRUCIBLE_EXACT' not in os.environ and 'CRUCIBLE_NEMO_TRUNK' not in os.environ
else:
    assert 'CRUCIBLE_EXACT' not in os.environ and 'CRUCIBLE_SSD_GIB' not in os.environ and 'CRUCIBLE_KV_COLD_MAX_IDLE_SECONDS' not in os.environ
Path('action.json').write_text(json.dumps(action))
time.sleep(2)
print(a[0], 'fixture refused');sys.exit(1)
'''
        for name in ('run.sh','cache.sh','monitor.sh'):
            # Native backend invokes bash, as the real launchers are Bash scripts.
            (root/'bin'/name).write_text('#!/bin/bash\nexec python3 "'+str(root/'action.py')+'" "$@"\n')
        (root/'action.py').write_text(stub)
        for name in ('podman','curl','systemctl','systemd-run'):
            (root/'commands'/name).chmod(0o755)
        with socket.socket() as reservation:
            reservation.bind(('127.0.0.1',0)); port=reservation.getsockname()[1]
        address=f'127.0.0.1:{port}'
        env=dict(os.environ,INFERENCE_ROOT=str(root),WEBKIT_INSPECTOR_HTTP_SERVER=address,
                 PATH=str(root/'commands')+':'+os.environ['PATH'],CACHE_ROOT=str(root/'cache'),
                 WEIGHTS='wrong',GUFO_MODEL='wrong',NPU_MODELS='wrong',VISION='wrong',CRUCIBLE_EXACT='1',CRUCIBLE_SSD_GIB='64',
                 CRUCIBLE_KV_COLD_MAX_IDLE_SECONDS='60',DASHBOARD_NPU_MODELS='decider-0.8b')
        os.environ['INFERENCE_INSPECTOR']=address
        with (SCRATCH/'desktop-fixture.log').open('w') as log:
            def launch():
                (root/'cache/desktop/inspector').unlink(missing_ok=True)
                return subprocess.Popen([str(ROOT/'cache/desktop/target/release/inference-desktop')],env=env,stdout=log,stderr=log)
            def connect():
                wait_for(lambda:(root/'cache/desktop/inspector').exists())
                time.sleep(.7)
                view=browser.view('@main')
                wait_for(lambda:view.evaluate('!!state'))
                return view
            app=launch()
            try:
                view=connect()
                assert view.evaluate('state.engines.halogen.state')=='stopped'
                check_themes(view)
                health.settimeout(8)
                (root/'containers.json').write_text(json.dumps([{'Names':['strix-halo-halogen'],'State':'running','StartedAt':1}]))
                with health.accept()[0] as client:
                    client.settimeout(3)
                    assert client.recv(4096).startswith(b'GET /health ')
                    time.sleep(1.3)  # Halogen can spend more than a second waiting for its engine PONG.
                    client.sendall(b'HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n')
                wait_for(lambda:view.evaluate('document.querySelector("#status-halogen").textContent')=='ready', 3)
                with health.accept()[0] as client:
                    client.settimeout(3)
                    assert client.recv(4096).startswith(b'GET /health ')
                    client.sendall(b'HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\n\r\n')
                wait_for(lambda:view.evaluate('state?.engines.halogen.state')=='starting')
                (root/'containers.json').write_text('[]')
                wait_for(lambda:view.evaluate('state?.engines.halogen.state')=='stopped')
                assert view.evaluate('document.querySelector("#metrics b").textContent')!='—'
                assert subprocess.run([str(ROOT/'cache/desktop/target/release/inference-desktop')],env=env,capture_output=True,timeout=5).returncode==0
                # Real command validation refuses injection before a helper can run.
                options = dict(context=32768,cache_mib=0,ssd_gib=0,reasoning='max',precision='exact',reuse_reply=False,mtp=False,lookup=False,
                               pi_model='mistral-5-nano',max_thinking_tokens=0,answer_room='0',tool_retry=False,kv_cleanup_seconds=0)
                halogen = dict(context=65536,slots=2,kv8=False,prompt_cache=0,ssd_gib=0,drafter='block',reasoning='low',max_thinking_tokens=0)
                start = dict(kind='start',engine='halogen',profile='qwen4-35b-a3b',npu=False,halogen=halogen)
                gufo = dict(context=262144,sessions=1,ram_gib=2,ssd_gib=16,speculative='on',reasoning='xhigh')
                gufo_start = dict(kind='start',engine='gufo',profile='default',npu=False,gufo=gufo)
                for action in ({'kind':'start','engine':'other','profile':'default','npu':False},
                               start|{'engine':'gufo'}, start|{'profile':'default'},
                               start|{'halogen':halogen|{'ssd_gib':16}}, start|{'halogen':halogen|{'context':1048577}},
                               start|{'halogen':halogen|{'max_thinking_tokens':65537}},
                               start|{'profile':'default','halogen':halogen|{'drafter':'auto','context':524288}},
                               {'kind':'start','engine':'gufo','profile':'default','npu':False,'crucible':options},
                               gufo_start|{'engine':'halogen'}, gufo_start|{'gufo':gufo|{'sessions':3}}, gufo_start|{'gufo':gufo|{'context':1}},
                               gufo_start|{'gufo':gufo|{'speculative':'dflash2'}}, gufo_start|{'gufo':gufo|{'ssd_gib':1}},
                               {'kind':'start','engine':'crucible','profile':'mistral-5-nano','npu':False,'crucible':options|{'context':1048577}},
                               {'kind':'start','engine':'crucible','profile':'mistral-5-nano','npu':False,'crucible':options|{'lookup':True}},
                               {'kind':'start','engine':'crucible','profile':'mistral-5-nano','npu':False,'crucible':options|{'ssd_gib':16}},
                               {'kind':'start','engine':'crucible','profile':'mistral-5-nano','npu':False,'crucible':options|{'kv_cleanup_seconds':61}},
                               {'kind':'start','engine':'crucible','profile':'mistral-5-nano','npu':False,'crucible':options|{'reuse_reply':True}},
                               {'kind':'start','engine':'crucible','profile':'mistral-5-nano','npu':False,'crucible':options|{'answer_room':'262145'}},
                               {'kind':'start','engine':'crucible','profile':'mistral-5-nano','npu':False,'crucible':options|{'max_thinking_tokens':65537}},
                               {'kind':'start','engine':'crucible','profile':'mistral-5-nano','npu':False,'crucible':options|{'pi_model':'unknown'}},
                               {'kind':'start','engine':'crucible','profile':'mistral-5-nano','npu':False,'crucible':options|{'precision':'/tmp'}},
                               {'kind':'start','engine':'halogen','profile':'../bad','npu':False},
                               {'kind':'start','engine':'gufo','profile':'default','npu':True},
                               {'kind':'start','engine':'gufo','profile':'default','npu':False,'vision':True},
                               {'kind':'start','engine':'halogen','profile':'default','npu':False,'vision':'invalid'}):
                    assert view.evaluate(f'window.__TAURI__.core.invoke("dashboard_action",{{action:{json.dumps(action)}}}).then(()=>false,()=>true)')
                assert not (root/'action.json').exists()
                assert view.evaluate('document.querySelector("#vision-gufo").disabled && !document.querySelector("#vision-gufo").checked')
                assert view.evaluate('!document.querySelector("#vision-hint-gufo").hidden && document.querySelector("#vision-hint-gufo").textContent.includes("download gufo default --projector")')
                assert view.evaluate('!document.querySelector(".engine-start[data-id=gufo]").disabled')
                assert view.evaluate('byId("gufo-summary").textContent')=='256K · DFlash2 · Pi xhigh · RAM 2 GiB · SSD 16 GiB'
                assert view.evaluate('''const gf = byId("gufo-form").elements;
                    const weigh = id => { const sel = byId("weights-gufo"); sel.value=id; sel.dispatchEvent(new Event("change")); };
                    byId("gufo-open").click();
                    gf.speculative.value==="on" && gf.speculative[1].disabled && gf.reasoning[3].disabled && !gf.reasoning[2].disabled &&
                    gf.context.value==="262144" && [...gf.context.options].every(o=>Number(o.value)<=262144)''')
                assert view.evaluate('''byId("gufo-cancel").click(); weigh("qwen4-35b-a3b"); byId("gufo-open").click();
                    gf.speculative[1].click(); gf.reasoning.value="high"; gf.context.value="1048576"; gf.sessions.value="2";
                    gf.ram_gib.value="0"; gf.ssd_gib.value="4"; byId("gufo-form").requestSubmit();
                    byId("gufo-summary").textContent==="1M · MTP · Pi high · 2 sessions · RAM off · SSD 4 GiB"''')
                assert view.evaluate('''weigh("default"); byId("gufo-open").click();
                    gf.context.value==="262144" && gf.sessions.value==="1" && gf.reasoning.value==="xhigh"''')
                assert view.evaluate('''byId("gufo-cancel").click(); weigh("qwen4-35b-a3b"); byId("gufo-open").click();
                    const kept = gf.context.value==="1048576" && gf.speculative.value==="mtp"; byId("gufo-defaults").click(); gf.sessions.value="8";
                    gufo?.select({...state.weights.gufo[1], vision_available: true});
                    const reset = gf.context.value==="262144" && gf.speculative.value==="on"; const edited = gf.sessions.value==="8"; byId("gufo-cancel").click(); kept && reset && edited''')
                view.evaluate('document.querySelector(".engine-start[data-id=gufo]").click();true')
                wait_for(lambda:view.evaluate('document.querySelector("#notice").textContent.includes("fixture refused")'))
                assert json.loads((root/'action.json').read_text())=={'argv':['gufo','start','--weights','qwen4-35b-a3b'],'npu':None,'vision':'off',
                    'gufo':['1048576','2','0','4','mtp','high']}
                assert ' --unit=strix-halo-gufo-' in (root/'scope.txt').read_text()
                (root/'action.json').unlink()
                assert view.evaluate('document.querySelector("#weights-crucible").value')=='mistral-5-nano'
                assert view.evaluate('document.querySelector("#vision-crucible").checked')
                assert view.evaluate('byId("nano-summary").textContent')=='Packed · 256K · Pi low · SSD off'
                view.evaluate('byId("nano-open").click(); byId("nano-lookup").click(); byId("nano-mtp").click(); true')
                assert view.evaluate('byId("nano-lookup").disabled && !byId("nano-lookup").checked')
                assert view.evaluate('''const nano = byId("nano-form").elements;
                    nano.ssd_gib.value="16"; nano.cache_mib.value="0"; nano.cache_mib.dispatchEvent(new Event("change", {bubbles:true}));
                    nano.ssd_gib.disabled && nano.ssd_gib.value === "0"''')
                assert view.evaluate('''!nano.reuse_reply.checked && !nano.reuse_reply.disabled''')
                assert view.evaluate('''nano.pi_model.value === "mistral-5-nano" && nano.room.value === "0" &&
                    nano.max_thinking_tokens.value === "0" && nano.tokens.disabled && !nano.tool_retry.checked && byId("release-kv").hidden &&
                    nano.kv_cleanup_seconds.value === "0" && !nano.kv_cleanup_seconds.disabled''')
                assert view.evaluate('''nano.reuse_reply.click(); byId("nano-exact").click();
                    nano.reuse_reply.disabled && !nano.reuse_reply.checked''')
                view.evaluate('''nano.cache_mib.value="4096"; nano.cache_mib.dispatchEvent(new Event("change", {bubbles:true}));
                    nano.reasoning.value="max"; nano.max_thinking_tokens.value="8192"; byId("nano-exl3").click(); nano.reuse_reply.click();
                    nano.pi_model.value="mistral-5-nano-prime-ablit"; byId("nano-custom").click(); nano.tokens.value="768"; nano.tool_retry.click();
                    nano.context.value="1048576"; nano.ssd_gib.value="16"; nano.kv_cleanup_seconds.value="1800";
                    document.querySelector(".nano-save").click(); true''')
                assert not (root/'action.json').exists()
                assert view.evaluate('byId("nano-open").click(); nano.tokens.value === "768" && !nano.tokens.disabled && nano.tool_retry.checked')
                assert view.evaluate('''byId("nano-defaults").click(); nano.ssd_gib.value === "0" && nano.precision.value === "packed" &&
                    nano.max_thinking_tokens.value === "0" && !nano.reuse_reply.checked && nano.tokens.disabled && nano.kv_cleanup_seconds.value === "0"''')
                view.evaluate('byId("nano-cancel").click(); true')
                view.evaluate('document.querySelector(".engine-start[data-id=crucible]").click();true')
                wait_for(lambda:view.evaluate('document.querySelector("#notice").textContent.includes("crucible fixture refused")'))
                assert json.loads((root/'action.json').read_text())=={'argv':['crucible','start','--weights','mistral-5-nano'],
                    'npu':None,'vision':'on','nano':['1048576','4096','16','max','exl3','1','off','0','mistral-5-nano-prime-ablit','8192','768','1','1800']}
                (root/'action.json').unlink()
                view.evaluate('byId("vision-crucible").click();true')
                assert view.evaluate('!document.querySelector("#vision-halogen").checked')
                assert view.evaluate('''const hf = byId("halogen-form").elements;
                    const choose = id => { const sel = byId("weights-halogen"); sel.value=id; sel.dispatchEvent(new Event("change")); };
                    byId("halogen-open").click();
                    hf.drafter.value==="auto" && hf.drafter[2].disabled && hf.reasoning.value==="xhigh" &&
                    hf.context.value==="262144" && hf.slots.value==="1" && hf.kv8.checked && hf.ssd_gib.value==="16"''')
                assert view.evaluate('''byId("halogen-cancel").click(); choose("qwen4-35b-a3b"); byId("halogen-open").click();
                    hf.drafter[1].click(); hf.prompt_cache[2].click(); hf.slots.value="2"; hf.context.value="1048576";
                    hf.kv8.click(); hf.reasoning.value="high"; hf.max_thinking_tokens.value="4096";
                    hf.ssd_gib.disabled && hf.ssd_gib.value==="0" && hf.drafter.value==="mtp"''')
                assert view.evaluate('''byId("halogen-form").requestSubmit(); byId("halogen-summary").textContent.includes("Thinking cap 4K")''')
                assert view.evaluate('''choose("default"); byId("halogen-open").click();
                    hf.context.value==="262144" && [...hf.context.options].every(o=>Number(o.value)<=262144) &&
                    hf.max_thinking_tokens.value==="0" && hf.drafter.value==="auto" && hf.kv8.checked && hf.ssd_gib.value==="16" && !hf.ssd_gib.disabled''')
                assert view.evaluate('''byId("halogen-cancel").click(); choose("qwen4-35b-a3b"); byId("halogen-open").click();
                    hf.max_thinking_tokens.value==="4096" && hf.context.value==="1048576" && hf.drafter.value==="mtp" && hf.ssd_gib.disabled && hf.reasoning.value==="high"''')
                assert view.evaluate('byId("halogen-defaults").click(); byId("halogen-cancel").click(); hf.max_thinking_tokens.value==="0"')
                view.evaluate('document.querySelector("#vision-halogen").click();document.querySelector("#npu").click();true')
                wait_for(lambda:(root/'action.json').exists())
                view.evaluate('window.__TAURI__.window.getCurrentWindow().close(); true')
                time.sleep(.2)
                assert app.poll() is None, 'close interrupted a lifecycle operation'
                wait_for(lambda:view.evaluate('document.querySelector("#notice").textContent.includes("halogen fixture refused")'))
                assert json.loads((root/'action.json').read_text())=={'argv':['halogen','start','--weights','qwen4-35b-a3b'],'npu':'decider-0.8b','vision':'on',
                    'halogen':['1048576','2','off','0','0','mtp','on','high','4096']}
                view.evaluate('tail("halogen");true')
                wait_for(lambda:view.evaluate('document.querySelector("#log").textContent.includes("fixture log ñ")'))
                pid=int((root/'viewer.pid').read_text())
                view.evaluate('closeLogs();true')
                wait_for(lambda:not Path(f'/proc/{pid}').exists())
                view.evaluate('tail("prometheus");true')
                wait_for(lambda:int((root/'viewer.pid').read_text())!=pid)
                pid=int((root/'viewer.pid').read_text())
                view.call('Page.reload',{'ignoreCache':True})
                wait_for(lambda:not Path(f'/proc/{pid}').exists())
                wait_for(lambda:view.evaluate('!!window.inferenceTransport'))
                assert view.evaluate('document.getElementById("nano-summary").textContent')==(
                    'EXL3 · 1M · Pi max · Prime + Abliterated · Thinking cap 8K · Answer room 768 · Tool retry on · Reply reuse on · KV cleanup 30 min · SSD 16 GiB')
                view.evaluate('document.querySelector("#metrics").click();true')
                assert view.evaluate('localStorage.getItem("metrics-view")')=='graphs'
                view.evaluate('tail("halogen");true')
                wait_for(lambda:int((root/'viewer.pid').read_text())!=pid)
                pid=int((root/'viewer.pid').read_text())
                # Close asks Podman itself, so an engine started since the last poll still warns.
                gufo=lambda id:(root/'containers.json').write_text(json.dumps([{'Id':id,'Names':['strix-halo-gufo'],'State':'running','StartedAt':1}]))
                warned=lambda:view.evaluate('document.querySelector("#notice").textContent.startsWith("Gufo is still running")')
                gufo('first')
                view.evaluate('window.__TAURI__.window.getCurrentWindow().close(); true')
                wait_for(warned)
                time.sleep(2.5)  # The warning must survive the next state poll.
                assert app.poll() is None and warned()
                # The acknowledgement covers only that container; a new run warns again.
                gufo('second')
                view.evaluate('failure="";document.querySelector("#notice").textContent="";window.__TAURI__.window.getCurrentWindow().close(); true')
                wait_for(warned)
                assert app.poll() is None
                # Changed right before closing, so the restart below also covers a late write.
                view.evaluate('document.querySelector("#metrics").click();true')
                browser.close_view(view)
                app.wait(timeout=5)
                wait_for(lambda:not Path(f'/proc/{pid}').exists())
                saved=json.loads((root/'cache/desktop/window-state.json').read_text())
                assert saved['width']==1200 and saved['height']==800,saved
                assert app.returncode==0
                (root/'containers.json').write_text('[]')
                app=launch()
                view=connect()
                kept=view.evaluate('''({weights: ["halogen", "gufo"].map(selectedWeights),
                    vision: ["halogen", "crucible"].map(id => byId(`vision-${id}`).checked),
                    settings: ["halogen", "gufo", "nano"].map(id => byId(`${id}-summary`).textContent.split(" · ")[0]),
                    metrics: localStorage.getItem("metrics-view")})''')
                assert kept=={'weights':['qwen4-35b-a3b']*2,'vision':[True,False],'settings':['1M','1M','EXL3'],'metrics':'numbers'},kept
                # Image input belongs to its profile: another one keeps its own default.
                assert view.evaluate('''{ const sel = byId("weights-halogen"); sel.value="default"; sel.dispatchEvent(new Event("change"));
                    !byId("vision-halogen").checked && !byId("vision-halogen").disabled }''')
                browser.close_view(view)
                app.wait(timeout=5)
                print('Themes, native IPC policy, environment, refused actions, busy-close guard, running-engine close warning, logs/reload cleanup, single-instance, state-save and restart checks passed.')
            finally:
                if app.poll() is None:
                    app.terminate();app.wait(timeout=5)

if __name__=='__main__':
    main()
