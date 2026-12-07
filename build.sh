#!/bin/bash
# Builds dist/index.html: inlines base + module CSS, and core/data + each module JS
# in its OWN <script> tag (a syntax error in one module can't take down the others).
set -e
cd "$(dirname "$0")"
python3 - <<'PY'
import os
ORDER="crm rates users shipments rfq quotes finance expenses surveys leadership tasks".split()
css=open('css/base.css').read()
for m in ORDER:
    p=f'modules/{m}.css'
    if os.path.exists(p): css+=f'\n/* ===== module: {m} ===== */\n'+open(p).read()
def tag(code,name): return f'<script data-module="{name}">\n'+code.replace('</script','<\\/script')+'\n</script>\n'
js=tag(open('js/core.js').read(),'core')+tag(open('js/data.js').read(),'data')+tag(open('js/sync.js').read(),'sync')
for m in ORDER:
    p=f'modules/{m}.js'
    if os.path.exists(p): js+=tag(open(p).read(),m)
js+=tag(open('js/escalations.js').read(),'escalations')
js+=tag('OP.boot();','boot')
src=open('index.src.html').read()
start=src.index('<script>'); end=src.index('</script>')+len('</script>')
out=src[:start].replace('/*@@CSS@@*/',css)+js+src[end:]
import base64
out=out.replace('@@LOGO_PNG@@','data:image/png;base64,'+base64.b64encode(open('assets/oneport-logo.png','rb').read()).decode())
open('dist/index.html','w').write(out)
print('dist/index.html', len(out)//1024, 'KB')
PY
