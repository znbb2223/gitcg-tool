import os,sys,subprocess as sp,threading,zipfile,mimetypes,json
from pathlib import Path as P
from urllib.parse import urlsplit,unquote
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from rebuild import aliases as decode_index
z=zipfile.ZipFile(os.environ['APK'])
aliases=decode_index(z.read('assets/images44.idx'))
def key(n,v):
 if n=='app.html':n='index.html'
 d='web'
 if n.startswith('assets/') and n.endswith('.js'):
  if v<94 or ('.worker-' in n and v<141):d='js83'
  elif v<105 and n=='assets/App-CFd_X-YR.js':d='css83'
  elif v<133 and 'assets/js94/'+n in z.NameToInfo:d='js94'
 if n.endswith('.css') and v<120:d='css83' if v<105 else 'css105'
 if n.endswith('.html') and v<105:d='css83'
 return 'assets/'+aliases.get(d+'/'+n,d+'/'+n)
class Handler(BaseHTTPRequestHandler):
 def log_message(self,*a):pass
 def do_GET(self):
  n=unquote(urlsplit(self.path).path.lstrip('/'));k=key(n,self.server.v)
  if '..' in n or k not in z.NameToInfo:return self.send_error(404)
  b=z.read(k)
  self.send_response(200);self.send_header('Content-Type',mimetypes.guess_type(n)[0] or 'application/octet-stream');self.send_header('Content-Length',str(len(b)));self.end_headers()
  try:self.wfile.write(b)
  except OSError:pass
if __name__=='__main__':
 server=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=server.serve_forever,daemon=True).start()
 for num in sys.argv[1:]:
  v=int(num);server.v=v;env=os.environ.copy();env.pop('NODE_OPTIONS',None);env.update(PORT=str(server.server_port),V=num)
  script=str(P(__file__).resolve().with_name('button.cjs'))
  cmd=['node',script] if v==159 else ['xvfb-run','-a','-s','-screen 0 2700x1250x24',env['ELECTRON_'+num],'--disable-dev-shm-usage','--disable-gpu','--lang=zh-CN',script]
  folder=P(env['RUN']);folder.mkdir(exist_ok=True);env['RUN']=str(folder.resolve())
  with (folder/(num+'.log')).open('a') as log:ret=sp.call(cmd,env=env,stdout=log,stderr=log,timeout=100)
  print(v,ret,(folder/num/'result.json').exists(),flush=True)
  if ret:sys.exit(ret)
  record=json.loads((folder/num/'result.json').read_bytes())
  hand,dice=record['hand'],record['dice']
  if not (record['action'] and not record['errors'] and hand['cards']==5 and len(dice['dice'])==8 and all(dice['dice'])):raise SystemExit('phase failed')
  for c in [hand,dice]:
   if not (c['art'] and all(c['hit']) and c['screen']==[2560,1152] and c['text']=='确定' and max(abs(a-b) for a,b in zip(c['box'],[1040,916,480,120]))<.5):raise SystemExit('button failed')
  if max(abs(a-b) for a,b in zip(hand['box'],dice['box']))>.25:raise SystemExit('geometry mismatch')
