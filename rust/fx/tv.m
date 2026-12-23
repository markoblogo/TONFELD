#import <WebKit/WebKit.h>
#define TF_FX_PREVIEW 1
#define TF_TV_PREVIEW 1
static BOOL tvStream(NSString *s){
    NSURL *u=[NSURL URLWithString:s];
    return [u.scheme.lowercaseString isEqual:@"https"] && u.host.length && !u.user && !u.password &&
        !u.fragment && [u.pathExtension.lowercaseString isEqual:@"m3u8"];
}
#import "../gpui/video.m"
static mpv_handle *player;
static BOOL testing;
static NSString *const demo=@"https://devstreaming-cdn.apple.com/videos/streaming/examples/bipbop_4x3/bipbop_4x3_variant.m3u8";
mpv_handle *tf_create(bool qa){
    mpv_handle *m=mpv_create();
    if(!m)return NULL;
    NSDictionary *options=@{@"config":@"no",@"vo":@"libmpv",@"keep-open":@"yes",
        @"network-timeout":@"5",@"ytdl":@"no",@"load-unsafe-playlists":@"no",
        @"sub-auto":@"no",@"audio-file-auto":@"no",@"volume":@"50"};
    for(NSString *key in options)if(mpv_set_option_string(m,key.UTF8String,[options[key] UTF8String])<0){
        NSLog(@"Invalid option %@",key);mpv_destroy(m);return NULL;
    }
    if(testing){mpv_set_option_string(m,"mute","yes");mpv_set_option_string(m,"terminal","yes");}
    if(mpv_initialize(m)<0){mpv_destroy(m);return NULL;}
    return player=m;
}
int tf_open(mpv_handle *m,const char *path){
    BOOL local=@(path).isAbsolutePath;
    char *keys[]={"demuxer-lavf-o"};
    mpv_node option={.format=MPV_FORMAT_STRING,.u.string=local?"protocol_whitelist=file":"protocol_whitelist=%13%https,tls,tcp"};
    mpv_node_list options={.num=1,.keys=keys,.values=&option};
    mpv_node args[]={
        {.format=MPV_FORMAT_STRING,.u.string="loadfile"},
        {.format=MPV_FORMAT_STRING,.u.string=(char*)path},
        {.format=MPV_FORMAT_STRING,.u.string="replace"},
        {.format=MPV_FORMAT_INT64,.u.int64=-1},
        {.format=MPV_FORMAT_NODE_MAP,.u.list=&options}};
    mpv_node_list list={.num=5,.values=args};
    mpv_node cmd={.format=MPV_FORMAT_NODE_ARRAY,.u.list=&list};
    mpv_set_property_string(m,"loop-file",local&&[@(path).lastPathComponent isEqual:@"demo.mp4"]?"inf":"no");
    return mpv_command_node_async(m,0,&cmd);
}
int tf_control(mpv_handle *m,int op,double val){
    return op?-1:mpv_command_string(m,"cycle pause");
}
static NSColor *mint(void){return [NSColor colorWithRed:.65 green:1 blue:.75 alpha:1];}
#include "TVChannels.inc"
#include "TVCheck.inc"
static NSString *clockText(double v){
    if(!isfinite(v)||v<0)return @"--:--";
    return [NSString stringWithFormat:@"%02ld:%02ld",(long)v/60,(long)v%60];
}
@interface TVPanel:NSView
@end
@implementation TVPanel
-(NSView*)hitTest:(NSPoint)p{
    NSView *hit=[super hitTest:p];return hit==self?nil:hit;
}
@end
static NSWindow *host;
@interface TV:NSObject<NSWindowDelegate,WKNavigationDelegate>{
    NSWindow *win;
    NSView *screen,*deck,*head;
    NSSlider *seek,*volume;
    NSTextField *time,*osd;
    NSButton *pause,*effects,*star,*back,*reload;
    NSMutableArray<NSButton*> *buttons;
    NSMutableArray<NSString*> *streams;
    NSView *panel;
    int action;
    WKWebView *web;
    NSInteger channel;
    NSString *local;
    NSTimer *timer;
    int serial;
}
-(void)start:(NSString*)path;
@end
@implementation TV
#include "TVFavorites.inc"
#include "TVPlayback.inc"
-(NSButton*)key:(NSString*)title tag:(NSInteger)t in:(NSView*)view rect:(NSRect)r{
    NSButton *b=[NSButton buttonWithTitle:title target:self action:@selector(hit:)];
    b.bezelStyle=NSBezelStyleSmallSquare;b.frame=r;b.tag=t;
    b.font=[NSFont monospacedSystemFontOfSize:13 weight:NSFontWeightSemibold];
    [view addSubview:b];return b;
}
-(NSTextField*)label:(NSString*)s in:(NSView*)parent rect:(NSRect)r{
    NSTextField *l=[NSTextField labelWithString:s];l.frame=r;l.textColor=mint();
    l.font=[NSFont monospacedSystemFontOfSize:15 weight:NSFontWeightBold];
    l.alignment=NSTextAlignmentCenter;[parent addSubview:l];return l;
}
-(void)layout{
    CGFloat w=win.contentView.bounds.size.width,h=win.contentView.bounds.size.height;
    head.frame=NSMakeRect(0,h-34,w,34);deck.frame=NSMakeRect(0,0,w,88);
    screen.frame=NSMakeRect(6,88,w-12,h-122);
    osd.frame=NSMakeRect(18,h-169,230,30);
    seek.frame=NSMakeRect(10,66,w-20,20);
    CGFloat x=9,unit=(w-172)/4;
    for(NSButton *b in buttons){
        CGFloat len=b.tag==4?46:b.tag==6?108:unit;
        b.frame=NSMakeRect(x,35,len-2,28);x+=len;
    }
    time.frame=NSMakeRect(170,7,w-428,23);
    volume.frame=NSMakeRect(w-219,6,153,23);
    [deck viewWithTag:10].frame=NSMakeRect(w-57,4,48,28);
    [deck viewWithTag:11].frame=NSMakeRect(w-256,4,36,28);
}
-(void)windowDidResize:(NSNotification*)n{[self layout];}
-(void)notice:(NSString*)s{
    osd.stringValue=s;osd.hidden=NO;int mark=++serial;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW,1600*NSEC_PER_MSEC),dispatch_get_main_queue(),^{
        if(mark==self->serial)self->osd.hidden=YES;
    });
}
-(void)applyFX{
    if(web||(host&&channel==1))effects.title=channel==2?@"FX OFF":[NSString stringWithFormat:@"FX %@ ▾",@[@"OFF",@"WARM",@"CRISP",@"BOTH"][fx.mask]];
    else effects.title=[NSString stringWithFormat:@"FX %@ ▾",@[@"OFF",@"VHS",@"CRT",@"V+C"][fx.mask]];
    if(host&&channel==1)return;
    if(web){
        if(channel==2)return;
        NSString *host=web.URL.host.lowercaseString;
        if(!([host isEqual:@"www.youtube.com"]||[host isEqual:@"rezka-ua.tv"]))return;
        NSString *filter=@[@"none",@"sepia(.32) contrast(1.09) saturate(.82)",@"contrast(1.16) saturate(1.18)",@"sepia(.24) contrast(1.2)"][fx.mask];
        NSString *js=[NSString stringWithFormat:@"(()=>{let s=document.getElementById('tonfeld-tv-fx');if(s)s.remove();if('%@'!='none'){s=document.createElement('style');s.id='tonfeld-tv-fx';s.textContent='video{filter:%@ !important}';document.head.appendChild(s)}return !!document.querySelector('video')})()",filter,filter];
        [web evaluateJavaScript:js completionHandler:nil];
    }else{fxDirty=YES;[active draw];}
}
-(void)webView:(WKWebView*)v didFinishNavigation:(WKNavigation*)nav{
    if(v==web){if(testing)NSLog(@"site loaded %@",v.URL.host);[self applyFX];}
}
-(void)webView:(WKWebView*)v didFailProvisionalNavigation:(WKNavigation*)nav withError:(NSError*)error{
    if(v==web&&error.code!=NSURLErrorCancelled)time.stringValue=@"OFFLINE";
}
-(void)select:(NSInteger)n{
    if(web){[web pauseAllMediaPlaybackWithCompletionHandler:nil];[web stopLoading];[web removeFromSuperview];web=nil;}
    channel=n;action=0;screen.hidden=host&&n==1;
    BOOL site=n<=3;[self updateStar];back.hidden=reload.hidden=!site;
    for(NSButton *b in buttons)b.contentTintColor=(b.tag==(n>=10?4:n))?mint():nil;
    for(NSInteger t=7;t<=9;t++)((NSButton*)[deck viewWithTag:t]).enabled=!site;
    ((NSButton*)[deck viewWithTag:11]).enabled=!site;volume.enabled=!site;seek.enabled=NO;seek.doubleValue=0;
    effects.enabled=n!=2;
    if(site){
        mpv_command_string(player,"stop");
        if(n==1&&host){
            osd.hidden=YES;time.stringValue=@"CH 01 · YOUTUBE";[self applyFX];return;
        }
        WKWebViewConfiguration *cfg=[WKWebViewConfiguration new];
        cfg.websiteDataStore=channelStore(n);
        if(testing)cfg.mediaTypesRequiringUserActionForPlayback=WKAudiovisualMediaTypeAll;
        web=[[WKWebView alloc]initWithFrame:screen.bounds configuration:cfg];
        web.autoresizingMask=NSViewWidthSizable|NSViewHeightSizable;web.navigationDelegate=self;
        [screen addSubview:web];osd.hidden=YES;
        NSString *address=sites()[n];
        if(testing&&getenv("TF_PLAYBACK")&&n==1)address=@"https://www.youtube.com/watch?v=aqz-KE-bpKQ";
        if(testing&&getenv("TF_PLAYBACK")&&n==2)address=@"https://www.netflix.com/watch/80057281";
        [web loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:address]]];
        time.stringValue=[NSString stringWithFormat:@"CH %02ld · %@",(long)n,n==2?@"FX OFF":@"WEB"];
    }else{
        time.stringValue=@"LOADING";
        video_open((n==5?local:streams[n-10]).UTF8String);
        [self notice:n==5?@"LOCAL":[NSString stringWithFormat:@"CH %02ld",(long)n-6]];
    }
    [self applyFX];
}
-(void)hit:(NSControl*)b{
    NSInteger t=b.tag;
    if(t==30){toggleChannel(self.currentChannel);[self updateStar];return;}
    if(t==31){[self favorites:b];return;}
    if(host&&channel==1&&(t==32||t==33)){action=(int)t;return;}
    if(t==32){if(web.canGoBack)[web goBack];return;}
    if(t==33){[web reload];return;}
    if(t>=1&&t<=3){[self select:t];return;}
    if(t==4||t==6||t==12){
        NSMenu *menu=[NSMenu new];
        NSArray *items=t==6?((web||(host&&channel==1))?@[@"Original",@"Warm",@"Contrast",@"Warm + Contrast"]:@[@"Original",@"VHS",@"CRT",@"VHS + CRT"]):
          t==12?@[@"01 YouTube",@"02 Netflix",@"03 Rezka UA",@"Online TV…",@"Local…",@"Reopen local"]:@[];
        if(t==4){
            NSMutableArray *names=[NSMutableArray arrayWithObjects:@"04  DW · LIVE",@"05  Apple HLS · demo",nil];
            for(int i=2;i<streams.count;i++)[names addObject:[NSString stringWithFormat:@"%02d  %@",4+i,[NSURL URLWithString:streams[i]].host]];
            [names addObject:@"＋ Add HTTPS stream…"];items=names;
        }
        for(int i=0;i<items.count;i++){
            NSMenuItem *item=[menu addItemWithTitle:items[i] action:@selector(hit:) keyEquivalent:@""];
            item.target=self;item.tag=t==6?20+i:t==12?(i==5?13:i+1):100+i;
            if((t==6&&fx.mask==i)||(t==4&&channel==10+i))item.state=NSControlStateValueOn;
        }
        [menu popUpMenuPositioningItem:nil atLocation:NSMakePoint(0,b.bounds.size.height) inView:b];return;
    }
    if(t>=100){
        if(t-100==streams.count){
            NSAlert *a=[NSAlert new];a.messageText=@"Add trusted HLS stream";
            a.informativeText=@"HTTPS · .m3u8 · this session only";
            NSTextField *f=[[NSTextField alloc]initWithFrame:NSMakeRect(0,0,380,26)];
            f.placeholderString=@"https://…/live.m3u8";a.accessoryView=f;
            [a addButtonWithTitle:@"Play"];[a addButtonWithTitle:@"Cancel"];
            a.window.initialFirstResponder=f;
            if([a runModal]!=NSAlertFirstButtonReturn)return;
            if(!tvStream(f.stringValue)){time.stringValue=@"INVALID HLS";NSBeep();return;}
            [streams addObject:f.stringValue];
        }
        [self select:t-90];return;
    }
    if(t>=20&&t<=23){fx.mask=(uint32_t)t-20;[self applyFX];return;}
    if(t==5){
        NSOpenPanel *p=[NSOpenPanel openPanel];p.canChooseDirectories=NO;
        if([p runModal]!=NSModalResponseOK)return;
        local=p.URL.path;[self select:5];return;
    }
    if(t==13){[self select:5];return;}
    if(t==10){[win toggleFullScreen:nil];return;}
    if(web||(host&&channel==1))return;
    switch(t){
        case 7:mpv_command_string(player,"seek -10 relative");break;
        case 8:video_control(1);break;
        case 9:mpv_command_string(player,"seek 10 relative");break;
        case 11:mpv_command_string(player,"cycle mute");break;
        case 14:{double v=b.doubleValue;mpv_set_property(player,"volume",MPV_FORMAT_DOUBLE,&v);break;}
        case 15:{double v=b.doubleValue;mpv_set_property(player,"time-pos",MPV_FORMAT_DOUBLE,&v);break;}
    }
}
-(void)refresh{
    if(web||(host&&channel==1))return;
    if([win.title containsString:@"Could not play"]){time.stringValue=@"SOURCE UNAVAILABLE";return;}
    double p=num(player,"time-pos"),d=num(player,"duration");
    if(p<0)return;
    time.stringValue=[NSString stringWithFormat:@"%@ / %@",clockText(p),d>0?clockText(d):@"LIVE"];
    int flag=0;mpv_get_property(player,"pause",MPV_FORMAT_FLAG,&flag);
    pause.title=flag?@"▶":@"Ⅱ";
    seek.enabled=d>0;if(d>0&&!seek.cell.isHighlighted){seek.maxValue=d;seek.doubleValue=p;}
}
-(void)windowWillClose:(NSNotification*)n{[NSApp terminate:nil];}
-(int)pollChannel{
    if(getenv("TF_HIT_TEST")){static int frames;if(++frames==12)NSLog(@"center=%@ deck=%@ other=%@ panel=%@ bounds=%@",[win.contentView.superview hitTest:NSMakePoint(400,270)].class,[win.contentView.superview hitTest:NSMakePoint(60,48)].class,[win.contentView.superview hitTest:NSMakePoint(60,524)].class,[panel hitTest:NSMakePoint(60,524)].class,NSStringFromRect(panel.bounds));}
    int result=(int)channel+100*fx.mask+1000*action;action=0;return result;
}
-(void)shutdown{[timer invalidate];[web stopLoading];video_stop();}
-(void)start:(NSString*)path{
    streams=[NSMutableArray arrayWithObjects:@"https://dwamdstream103.akamaized.net/hls/live/2015526/dwstream103/index.m3u8",demo,nil];local=path;
    win=host?:[[NSWindow alloc]initWithContentRect:NSMakeRect(0,0,812,572) styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskClosable|NSWindowStyleMaskMiniaturizable|NSWindowStyleMaskResizable|NSWindowStyleMaskFullSizeContentView backing:NSBackingStoreBuffered defer:NO];
    win.titlebarAppearsTransparent=YES;win.titleVisibility=NSWindowTitleHidden;
    win.movableByWindowBackground=YES;win.releasedWhenClosed=NO;
    win.appearance=[NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
    win.backgroundColor=[NSColor colorWithWhite:.16 alpha:1];win.minSize=NSMakeSize(680,410);
    panel=win.contentView;
    if(host){
        panel=[[TVPanel alloc]initWithFrame:win.contentView.bounds];
        panel.autoresizingMask=NSViewWidthSizable|NSViewHeightSizable;
        [win.contentView.superview addSubview:panel positioned:NSWindowAbove relativeTo:win.contentView];
    }
    screen=[NSView new];head=[NSView new];deck=[NSView new];
    for(NSView *v in @[screen,head,deck])[panel addSubview:v];
    NSTextField *brand=[self label:@"TONFELD" in:head rect:NSMakeRect(76,6,115,23)];
    brand.font=[NSFont systemFontOfSize:18 weight:NSFontWeightBlack];brand.textColor=NSColor.whiteColor;
    star=[self key:@"☆" tag:30 in:head rect:NSMakeRect(265,4,36,26)];
    star.contentTintColor=mint();
    [self key:@"FAVORITES ▾" tag:31 in:head rect:NSMakeRect(304,4,114,26)];
    back=[self key:@"←" tag:32 in:head rect:NSMakeRect(426,4,38,26)];
    reload=[self key:@"↻" tag:33 in:head rect:NSMakeRect(468,4,38,26)];
    NSTextField *grill=[self label:@"━━━━━━━━━━━" in:head rect:NSMakeRect(531,7,100,22)];
    grill.textColor=NSColor.blackColor;grill.autoresizingMask=NSViewMaxXMargin;
    NSTextField *led=[self label:@"●" in:head rect:NSMakeRect(765,7,26,21)];
    led.autoresizingMask=NSViewMinXMargin;
    [self key:@"TV ▾" tag:12 in:head rect:NSMakeRect(194,4,64,26)].contentTintColor=mint();
    buttons=[NSMutableArray array];
    int i=0;
    for(NSString *s in @[@"01 YOUTUBE",@"02 NETFLIX",@"03 REZKA UA",@"+",@"LOCAL",@"FX ▾"])
        [buttons addObject:[self key:s tag:++i in:deck rect:NSZeroRect]];
    effects=buttons.lastObject;
    for(NSString *s in @[@"◀◀",@"Ⅱ",@"▶▶"]){
        NSButton *btn=[self key:s tag:i+1 in:deck rect:NSMakeRect(9+52*(i-6),4,50,28)];
        if(++i==8)pause=btn;
    }
    [self key:@"⛶" tag:10 in:deck rect:NSZeroRect];
    [self key:@"♫" tag:11 in:deck rect:NSZeroRect].toolTip=@"Mute";
    volume=[NSSlider sliderWithValue:50 minValue:0 maxValue:100 target:self action:@selector(hit:)];
    seek=[NSSlider sliderWithValue:0 minValue:0 maxValue:1 target:self action:@selector(hit:)];
    seek.continuous=NO;volume.tag=14;seek.tag=15;
    for(NSSlider *s in @[volume,seek]){s.trackFillColor=mint();[deck addSubview:s];}
    time=[self label:@"" in:deck rect:NSZeroRect];time.drawsBackground=YES;time.backgroundColor=NSColor.blackColor;
    osd=[self label:@"" in:panel rect:NSZeroRect];osd.alignment=NSTextAlignmentLeft;osd.font=[NSFont monospacedSystemFontOfSize:21 weight:NSFontWeightBold];
    if(!host)win.delegate=self;
    else [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(windowDidResize:) name:NSWindowDidResizeNotification object:win];[self layout];[win center];
    if(!video_attach((__bridge void*)screen))exit(3);
    if(!host&&!testing){[win makeKeyAndOrderFront:nil];[NSApp activate];}
    fx.mask=0;NSInteger startChannel=[NSUserDefaults.standardUserDefaults integerForKey:@"TFChannel"];
    if(host)startChannel=atoi(getenv("TF_START")?:"5");
    [self select:(!testing&&startChannel>=1&&startChannel<=3)?startChannel:5];
    timer=[NSTimer scheduledTimerWithTimeInterval:.25 repeats:YES block:^(NSTimer *t){[self refresh];}];
    if(testing&&getenv("TF_PLAYBACK")&&startChannel>=1&&startChannel<=3){
        [self probePlayback:startChannel];
    }else if(testing && getenv("TF046_CHECK")){
        [self select:3];
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW,4*NSEC_PER_SEC),dispatch_get_main_queue(),^{
            [self->web evaluateJavaScript:@"document.body.innerText.length>100" completionHandler:^(id ok,NSError *error){
                if(![ok boolValue] || ![self->web.URL.host isEqual:@"rezka-ua.tv"])exit(6);
                NSLog(@"PASS Rezka UA public page");[NSApp terminate:nil];
            }];
        });
    }else if(testing && getenv("TF_TV_STORAGE")){
        BOOL write=!strcmp(getenv("TF_TV_STORAGE"),"write");
        if(write){
            [tvDefaults() removeObjectForKey:@"favorites"];
            toggleChannel(sites()[1]);toggleChannel(demo);toggleChannel(@"https://example.org/a.m3u8?temporary=yes");
        }
        if(![savedChannels() isEqual:@[sites()[1],demo]])exit(9);
        if(!write){toggleChannel(demo);if(savedChannels().count!=1)exit(10);}
        NSLog(@"QA favorites OK");
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW,5*NSEC_PER_SEC),dispatch_get_main_queue(),^{exit(13);});
        sessionProbe(1,write);
    }else if(testing && getenv("TF_TV_WEB")){
        for(int i=1;i<=5;i++){
            dispatch_after(dispatch_time(DISPATCH_TIME_NOW,(i-1)*2600LL*NSEC_PER_MSEC),dispatch_get_main_queue(),^{
                if(self->web)NSLog(@"channel %ld host %@ progress %.2f",(long)self->channel,self->web.URL.host,self->web.estimatedProgress);
                if(i<=3)[self select:i];
                else if(i==4)[self select:5];
                else{NSLog(@"return local %.0f",num(player,"width"));[NSApp terminate:nil];}
            });
        }
    }else if(testing){
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW,1.6*NSEC_PER_SEC),dispatch_get_main_queue(),^{
            NSLog(@"local width %.0f frames %d",num(player,"width"),atomic_load(&completed));
            fx.mask=3;[self applyFX];[self select:10];
        });
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW,6*NSEC_PER_SEC),dispatch_get_main_queue(),^{
            NSLog(@"HLS width %.0f time %.2f errors %d",num(player,"width"),num(player,"time-pos"),atomic_load(&errors));
            [NSApp terminate:nil];
        });
    }
}
@end
@interface Life:NSObject<NSApplicationDelegate>
@property(strong) TV *tv;
@end
@implementation Life
-(NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication*)app{
    // Allow WebKit network processes to commit recent session changes.
    if(!testing||getenv("TF_TV_STORAGE")){
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW,1200*NSEC_PER_MSEC),dispatch_get_main_queue(),^{
            [app replyToApplicationShouldTerminate:YES];
        });
        return NSTerminateLater;
    }
    return NSTerminateNow;
}
-(void)applicationWillTerminate:(NSNotification*)n{[_tv shutdown];}
@end
int main(int argc,char **argv){@autoreleasepool{
    NSString *resources=NSBundle.mainBundle.resourcePath;
    if(!getenv("TF_TV_QA")){
        NSString *root=NSBundle.mainBundle.bundlePath.stringByDeletingLastPathComponent;
        NSString *exe=[[root stringByAppendingPathComponent:@"kit/preview-electron"] stringByResolvingSymlinksInPath];
        NSString *profile=[@"--user-data-dir=" stringByAppendingString:[root stringByAppendingPathComponent:@"YT-Profile"]];
        NSString *script=[root stringByAppendingPathComponent:@"youtube.cjs"];
        setenv("TF_START",[@([NSUserDefaults.standardUserDefaults integerForKey:@"TFChannel"]) stringValue].UTF8String,1);
        execl(exe.fileSystemRepresentation,exe.fileSystemRepresentation,profile.UTF8String,script.fileSystemRepresentation,NULL);
        return 7;
    }
    NSString *media=argc==2&&@(argv[1]).isAbsolutePath?@(argv[1]):[resources stringByAppendingPathComponent:@"demo.mp4"];
    if(!getenv("TF_FX_SHADER"))setenv("TF_FX_SHADER",[resources stringByAppendingPathComponent:@"effects.metal"].fileSystemRepresentation,1);
    if(![NSFileManager.defaultManager fileExistsAtPath:media])return 2;
    [NSApplication sharedApplication];testing=getenv("TF_TV_QA")!=NULL;
    [NSApp setActivationPolicy:testing?NSApplicationActivationPolicyAccessory:NSApplicationActivationPolicyRegular];
    NSMenu *main=[NSMenu new];
    NSMenuItem *root=[main addItemWithTitle:@"TV" action:nil keyEquivalent:@""];
    NSMenu *menu=[[NSMenu alloc]initWithTitle:@"TV"];root.submenu=menu;
    [menu addItemWithTitle:@"Quit TV" action:@selector(terminate:) keyEquivalent:@"q"];
    [menu addItemWithTitle:@"Paste" action:@selector(paste:) keyEquivalent:@"v"];
    [menu addItemWithTitle:@"Select All" action:@selector(selectAll:) keyEquivalent:@"a"];
    NSApp.mainMenu=main;
    Life *life=[Life new];life.tv=[TV new];NSApp.delegate=life;
    [life.tv start:media];[NSApp run];(void)life.tv;return 0;
}}
#ifdef TV_NODE
#include <node_api.h>
static TV *controller;
static napi_value bridge(napi_env env,napi_callback_info info){
    size_t count=1,len=0; napi_value arg,out;void *bytes=NULL;
    napi_get_cb_info(env,info,&count,&arg,NULL,NULL);
    if(count&&napi_get_buffer_info(env,arg,&bytes,&len)==napi_ok&&len==sizeof(void*)&&!controller){
        NSView *view=(__bridge NSView *)(*(void**)bytes);
        host=view.window;
        if(!host){napi_throw_error(env,NULL,"TV window missing");return NULL;}
        controller=[TV new];[controller start:@(getenv("TF_DEMO"))];
    }else if(count){[controller shutdown];controller=nil;host=nil;}
    napi_create_int32(env,[controller pollChannel],&out);return out;
}
NAPI_MODULE_INIT(){
    napi_value fn;napi_create_function(env,"bridge",NAPI_AUTO_LENGTH,bridge,NULL,&fn);return fn;
}
#endif
