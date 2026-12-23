// Anonymous QA only. Never return page content, media URLs or profile details.
-(void)probePlayback:(NSInteger)n{
    [self select:n];
    if(n==3)dispatch_after(dispatch_time(DISPATCH_TIME_NOW,1800*NSEC_PER_MSEC),dispatch_get_main_queue(),^{
        [self->web evaluateJavaScript:@"(()=>{const a=Array.from(document.links).find(a=>a.origin===location.origin&&a.pathname.startsWith('/films/')&&a.pathname.endsWith('.html'));if(a)location.assign(a.href)})()" completionHandler:nil];
    });
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW,4500*NSEC_PER_MSEC),dispatch_get_main_queue(),^{
        [self->web callAsyncJavaScript:
         @"const v=[...document.querySelectorAll('video')].find(x=>x.readyState>1)||document.querySelector('video');"
          "if(!v)return 'NO_VIDEO';if(v.mediaKeys)return 'PROTECTED';"
          "v.muted=true;let count=0;const cb=()=>{if(++count<60)v.requestVideoFrameCallback(cb)};"
          "if(v.requestVideoFrameCallback)v.requestVideoFrameCallback(cb);"
          "let status='pending';const start=v.currentTime;v.play().then(()=>status='play').catch(e=>status=e.name);"
          "await new Promise(r=>setTimeout(r,1500));v.pause();"
          "return [status,v.videoWidth,v.videoHeight,count,Math.round((v.currentTime-start)*1000)].join(' ');"
         arguments:@{} inFrame:nil inContentWorld:WKContentWorld.defaultClientWorld completionHandler:^(id value,NSError *error){
            NSLog(@"QA channel %ld %@ %@",(long)n,self->web.URL.host,value?:@"UNKNOWN");
            [NSApp terminate:nil];
        }];
    });
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW,8*NSEC_PER_SEC),dispatch_get_main_queue(),^{exit(7);});
}
