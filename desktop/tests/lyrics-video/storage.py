"""Exercise the actual production IndexedDB transactions and quota rules in Chromium."""
import os
from playwright.sync_api import sync_playwright

base=os.getenv('SC_TEST_URL','http://127.0.0.1:1439')
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None)
    p=b.new_page()
    p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
    p.route(base+'/video-storage-harness',lambda r:r.fulfill(status=200,content_type='text/html',body='<!doctype html>'))
    p.goto(base+'/video-storage-harness')
    result=p.evaluate("""async()=>{
      const {attachLyricsVideo,readLyricsVideo,detachLyricsVideo,clipKey}=await import('/src/lib/local-lyrics-video.ts');
      const sig=new AbortController().signal,key=(i)=>clipKey('a','track-'+i);
      const header=new Uint8Array([0,0,0,24,102,116,121,112,105,115,111,109]), MiB=1024*1024;
      const file=(size)=>new File([header,new Uint8Array(size-header.length)],'from-picker.mp4');
      const why=async(p)=>{try{await p;return 'accepted'}catch(e){return e.reason??e.name}};
      const small=file(16);
      await attachLyricsVideo(key(0),small,'clip',sig);
      const separate=(await readLyricsVideo(clipKey('b','track-0'),sig))===null;
      const c=new AbortController();
      const p=attachLyricsVideo(key(24),small,'clip',c.signal);c.abort();
      const cancelled=await why(p),empty=(await readLyricsVideo(key(24),sig))===null;
      for(let i=1;i<24;i++)await attachLyricsVideo(key(i),small,'clip',sig);
      const count=await why(attachLyricsVideo(key(24),small,'clip',sig));
      await attachLyricsVideo(key(0),file(24),'loop',sig);
      const keep=await readLyricsVideo(key(0),sig),replaced=[keep.media.size,keep.timing,keep.media instanceof File];
      await detachLyricsVideo(key(23),sig);
      const freed=await why(attachLyricsVideo(key(24),small,'clip',sig));
      for(let i=0;i<25;i++)await detachLyricsVideo(key(i),sig);
      const big=file(32*MiB);
      for(let i=0;i<3;i++)await attachLyricsVideo(key(i),big,'clip',sig);
      const bytes=await why(attachLyricsVideo(key(3),small,'clip',sig));
      const size=await why(attachLyricsVideo(key(0),file(32*MiB+1),'loop',sig));
      const unchanged=(await readLyricsVideo(key(0),sig)).timing;
      const untouched=(await readLyricsVideo(key(3),sig))===null;
      await detachLyricsVideo(key(1),sig);
      const space=await why(attachLyricsVideo(key(3),small,'clip',sig));
      return {separate,cancelled,empty,count,replaced,freed,bytes,size,unchanged,untouched,space};
    }""")
    expected={'separate':True,'cancelled':'AbortError','empty':True,'count':'quota',
              'replaced':[24,'loop',False],'freed':'accepted','bytes':'quota','size':'size',
              'unchanged':'clip','untouched':True,'space':'accepted'}
    assert result==expected,result
    print('Real IndexedDB limits/cancellation/replacement:',result,flush=True)
    b.close()
