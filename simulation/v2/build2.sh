#!/bin/sh
# Builds the single self-contained page v2/index.html
cd "$(dirname "$0")" && exec python3 -I - <<'PY'
page=open('page2.html',encoding='utf-8').read()
for n in ['world2','realcity','streetlife','meso','micro2','smooth','render2','parking','taxi','transit','control','recorder']:
    src=open(n+'.js',encoding='utf-8').read()
    assert '</script' not in src.lower(), n
    mark='/*'+n+'*/</script>'
    assert page.count(mark)==1, n
    page=page.replace(mark,src+'</script>')
import os
for n in ['ui','layers','stats','dash','infra','peds','drive']: # added when the file is there
    src=open(n+'.js',encoding='utf-8').read() if os.path.exists(n+'.js') else ''
    assert '</script' not in src.lower(), n
    page=page.replace('/*'+n+'*/</script>',src+'</script>')
for n in ['panels','console','street']:
    page=page.replace('/*'+n+'*/',open(n+'.js',encoding='utf-8').read())
open('index.html','w',encoding='utf-8').write(page)
print('index.html',len(page),'bytes')
PY
