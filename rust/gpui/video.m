#import <AppKit/AppKit.h>
#import <Metal/Metal.h>
#import <QuartzCore/CAMetalLayer.h>
#import <OpenGL/gl3.h>
#import <OpenGL/CGLIOSurface.h>
#include <mpv/client.h>
#include <mpv/render_gl.h>
#include <dlfcn.h>
#include <stdatomic.h>
#ifdef TF047_ADAPTIVE
#include "../r3c/adaptive.inc"
#endif
#include <libproc.h>
#include <sys/resource.h>
#include "../r2d/measure.h"

#ifdef TF_R3
extern void r3_quit(void);
#define tf_create r3_create
#define tf_open r3_open
#endif
extern mpv_handle *tf_create(bool);
extern int tf_open(mpv_handle *,const char *);
extern int tf_control(mpv_handle *,int,double);

// OpenGL renders into an IOSurface owned by a Metal texture. Never reuse
// a slot until its last Metal read is complete.
typedef struct {
    GLuint texture, fbo;
    id<MTLTexture> metal;
    id<MTLCommandBuffer> read;
} Slot;
#ifdef TF_FX_PREVIEW
#import "../fx/FX.h"
static FXSettings fx={3,0,.8f};
static BOOL fxDirty;
#endif
@interface Video : NSObject {
#ifdef TF_FX_PREVIEW
    id<MTLRenderPipelineState> fxPipe;
#endif
    NSView *host;
    NSView *pane;
    CAMetalLayer *layer;
    id<MTLCommandQueue> queue;
    NSOpenGLContext *gl;
    Slot slots[3];
    int width,height;
    mpv_handle *mp;
    mpv_render_context *render;
    NSTimer *timer;
    NSString *file;
#ifdef TF_R3
    NSImageView *cpu;
    double deadline,period;
#if defined(TF_R3C) && !defined(TF_TV_PREVIEW)
    uint64_t loadSerial;
    BOOL audioOnly;
#endif
    int swContent;
#ifdef TF_R3D
    NSMutableArray *captions;
    NSDictionary *restoreChoices;
#endif
    BOOL injected,driveLost;
#endif
#ifdef TF047_PROBE
    int probeGeneration;
    double probeStart;
#endif
    BOOL compareRun;
#ifdef TF_R3G
    NSString *nextAudio;
#endif
    BOOL qa,loaded,preroll,seen,stopped;
    int stage,ticks,frames,submitted,skipped;
    double start,ready,last,gap;
}
-(BOOL)attach:(NSView *)root;
-(void)draw;
-(void)open:(NSString *)path;
-(void)stop;
-(void)control:(int)op;
@end
static Video *active;
static atomic_bool pending;
static atomic_int completed,errors,presented;
static void wake(void *ctx){
    if(!atomic_exchange(&pending,true))dispatch_async(dispatch_get_main_queue(),^{
        atomic_store(&pending,false);
        [active draw];
    });
}
static double now(void){return NSProcessInfo.processInfo.systemUptime;}
static void *symbol(void *ctx,const char *name){return dlsym(RTLD_DEFAULT,name);}
static double num(mpv_handle *h,const char *key){
    double d=0;return mpv_get_property(h,key,MPV_FORMAT_DOUBLE,&d)<0?-1:d;
}
@implementation Video
-(void)releaseSlots {
    for(int i=0;i<3;i++){
        Slot *s=&slots[i];
        [s->read waitUntilCompleted];
        s->read=nil;
        if(s->fbo)glDeleteFramebuffers(1,&s->fbo);
        if(s->texture)glDeleteTextures(1,&s->texture);
        s->texture=s->fbo=0;s->metal=nil;
    }
}
-(BOOL)resize:(int)w height:(int)h {
    [self releaseSlots];width=height=0;
    layer.drawableSize=CGSizeMake(w,h);
    MTLTextureDescriptor *desc=[MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatBGRA8Unorm width:w height:h mipmapped:NO];
    desc.storageMode=MTLStorageModeShared;
    for(int i=0;i<3;i++){
        Slot *s=&slots[i];
        IOSurfaceRef surface=IOSurfaceCreate((__bridge CFDictionaryRef)@{
            (__bridge NSString*)kIOSurfaceWidth:@(w),(__bridge NSString*)kIOSurfaceHeight:@(h),
            (__bridge NSString*)kIOSurfaceBytesPerElement:@4,(__bridge NSString*)kIOSurfacePixelFormat:@((unsigned int)'BGRA')});
        if(!surface)return NO;
        s->metal=[layer.device newTextureWithDescriptor:desc iosurface:surface plane:0];
        glGenTextures(1,&s->texture);
        glBindTexture(GL_TEXTURE_RECTANGLE,s->texture);
        CGLError err=CGLTexImageIOSurface2D(gl.CGLContextObj,GL_TEXTURE_RECTANGLE,GL_RGBA8,w,h,GL_BGRA,GL_UNSIGNED_INT_8_8_8_8_REV,surface,0);
        CFRelease(surface);
        if(err||!s->metal)return NO;
        glGenFramebuffers(1,&s->fbo);
        glBindFramebuffer(GL_FRAMEBUFFER,s->fbo);
        glFramebufferTexture2D(GL_FRAMEBUFFER,GL_COLOR_ATTACHMENT0,GL_TEXTURE_RECTANGLE,s->texture,0);
        if(glCheckFramebufferStatus(GL_FRAMEBUFFER)!=GL_FRAMEBUFFER_COMPLETE)return NO;
    }
    width=w;height=h;
    fprintf(stderr,"surface %dx%d\n",w,h);
    return YES;
}
-(void)fail {
    if(stopped)return;
    stopped=YES;
    fprintf(stderr,"R2B_ERROR\n");
    dispatch_async(dispatch_get_main_queue(),^{[NSApp terminate:nil];});
}
#ifdef TF_R3
#include "../r3/fallback.inc"
#else
-(void)recover {[self fail];}
#endif
-(void)draw {
    if(!render||stopped)return;
    BOOL fresh=mpv_render_context_update(render)&MPV_RENDER_UPDATE_FRAME;
    NSSize sz=[pane convertRectToBacking:pane.bounds].size;
    int w=round(sz.width),h=round(sz.height);
    if(w<1||h<1||((long long)w*h)>32000000)return;
#ifdef TF_FX_PREVIEW
    if(fxDirty){fxDirty=NO;}
    else
#endif
    if(!fresh&&width==w&&height==h)return;
#ifdef TF_R3
    if(cpu){[self cpuWidth:w height:h];return;}
    if(atomic_load(&errors)){[self recover];return;}
#endif
    [gl makeCurrentContext];
    if((width!=w||height!=h)&&![self resize:w height:h]){[self recover];return;}
    Slot *s=&slots[submitted%3];
    [s->read waitUntilCompleted];
    int block=0,flip=0;
    mpv_opengl_fbo fbo={(int)s->fbo,w,h,GL_RGBA8};
    mpv_render_param args[]={{MPV_RENDER_PARAM_OPENGL_FBO,&fbo},{MPV_RENDER_PARAM_FLIP_Y,&flip},
        {MPV_RENDER_PARAM_BLOCK_FOR_TARGET_TIME,&block},{0}};
    if(mpv_render_context_render(render,args)<0){[self recover];return;}
    glFinish();
#ifdef TF_FX_PREVIEW
    if(fresh && loaded){
        double pts=num(mp,"time-pos");
        if(isfinite(pts)&&pts>=0)fx.tick=(uint32_t)fmod(round(pts*30),4294967296.);
    }
#endif
    id<CAMetalDrawable> drawable=[layer nextDrawable];
    if(!drawable){skipped++;return;}
    if(drawable.texture.width!=w||drawable.texture.height!=h){skipped++;return;}
    id<MTLCommandBuffer> cmd=[queue commandBuffer];
#ifdef TF_FX_PREVIEW
    if(!fxEncode(cmd,fxPipe,s->metal,drawable.texture,fx))
#endif
    {
    id<MTLBlitCommandEncoder> blit=[cmd blitCommandEncoder];
    [blit copyFromTexture:s->metal toTexture:drawable.texture];
    [blit endEncoding];
    }
    [cmd addCompletedHandler:^(id<MTLCommandBuffer> c){
        if(c.status==MTLCommandBufferStatusCompleted)atomic_fetch_add(&completed,1);
        else atomic_fetch_add(&errors,1);
    }];
    const int sampleStage=compareRun&&fresh&&loaded?stage:0;
    const int ticket=submitted;
#ifdef TF047_PROBE
    // QA only. Read the burned frame number BEFORE this IOSurface can be reused.
    if(probeGeneration&&fresh&&CACurrentMediaTime()-probeStart<.65){
        unsigned char *line=malloc(w*4);
        if(line){
            int frame=0,light=0;
            [s->metal getBytes:line bytesPerRow:w*4 fromRegion:MTLRegionMake2D(0,h*190/270,w,1) mipmapLevel:0];
            for(int j=0;j<9;j++)if(line[4*((55+40*j)*w/480)+1]>127)frame|=1<<j;
            for(int x=0;x<w;x++)if(line[4*x+1]>15)light++;
            free(line);
            int gen=probeGeneration;
            double origin=probeStart;
            [drawable addPresentedHandler:^(id<MTLDrawable> d){
                if(d.presentedTime>origin)fprintf(stderr,"FRAME %d %d %.3f %d\n",gen,frame,1000*(d.presentedTime-origin),light);
            }];
        }
    }
#endif
    if(qa)[drawable addPresentedHandler:^(id<MTLDrawable> d){
        if(sampleStage>=2 && sampleStage<=3)r2dPresent(sampleStage,ticket,d.presentedTime);
        if(d.presentedTime>0)atomic_fetch_add(&presented,1);
    }];
#ifdef TF_R3
    if(fresh && period>0 && !preroll){
        double clock=CACurrentMediaTime();
        deadline+=period;
        if(deadline<clock || deadline>clock+period*1.6)deadline=clock+period*0.82;
        [cmd presentDrawable:drawable atTime:deadline];
    }else
#endif
    [cmd presentDrawable:drawable];
    s->read=cmd;
    [cmd commit];
    submitted++;
    mpv_render_context_report_swap(render);
    if(fresh)seen=YES;
    if(fresh&&loaded){
        double t=now();
        if(last)gap=MAX(gap,t-last);
        last=t;frames++;
    }
}
-(void)open:(NSString *)path {
#ifdef TF_TV_PREVIEW
    if(!mp || (!path.isAbsolutePath && !tvStream(path)))return;
#else
    if(!path.isAbsolutePath||!mp)return;
#endif
#ifdef TF_R3
#ifdef TF_R3D
    captions=[NSMutableArray array];restoreChoices=nil;
    for(NSString *key in @[@"aid",@"sid"])mpv_set_property_string(mp,key.UTF8String,"auto");
    for(NSString *key in @[@"audio-delay",@"sub-delay"])mpv_set_property_string(mp,key.UTF8String,"0");
#endif
    driveLost=NO;
    deadline=period=0;
#if defined(TF_R3C) && !defined(TF_TV_PREVIEW)
    loadSerial+=2;audioOnly=NO;
#endif
#ifdef TF047_PROBE
    if(getenv("TF_R3C_TEST")&&getenv("TF047_START")){
        probeStart=CACurrentMediaTime();probeGeneration++;
    }
#endif
    pane.hidden=NO;
    if(cpu)for(NSString *key in @[@"vid",@"aid",@"sid",@"start"])
        mpv_set_property_string(mp,key.UTF8String,[key isEqual:@"start"]?"none":"auto");
#endif
#ifdef TF_R3G
    nextAudio=nil;
#endif
    file=path;
    preroll=YES;seen=loaded=NO;frames=ticks=0;last=gap=ready=0;start=now();
    mpv_set_property_string(mp,"pause","yes");
    host.window.title=[NSString stringWithFormat:@"%@   /   %@", NSProcessInfo.processInfo.processName, path.lastPathComponent];
#ifdef TF047_PROBE
    if(getenv("TF_R3C_TEST")&&getenv("TF047_STREAM")){
        int port=atoi(getenv("TF047_STREAM"));
        if(port<1024||port>65535){[self fail];return;}
#ifdef TF047_ADAPTIVE
        mpv_set_property_string(mp,"demuxer-readahead-secs","3");
        NSString *endpoint=@"tfabr://screen.ts";
#else
        extern int tf_screen_height(unsigned,unsigned,unsigned,unsigned,unsigned,unsigned);
        unsigned mode=getenv("TF047_TEXT")?1:0;
        NSMutableString *endpoint=[NSMutableString stringWithFormat:@"http://127.0.0.1:%d/screen.ts",port];
        for(unsigned i=0;i<3;i++){
            unsigned a,b,c,budget;
            const char *row=getenv((const char*[]){"TF047_A","TF047_B","TF047_C"}[i]);
            if(!row||sscanf(row,"%u,%u,%u,%u",&a,&b,&c,&budget)!=4){[self fail];return;}
            int selectedHeight=tf_screen_height(a,b,c,budget,720,mode);
            if(selectedHeight<=0){[self fail];return;}
            [endpoint appendFormat:@"/%d",selectedHeight];
        }
#endif
        const char *args[]={"loadfile",endpoint.UTF8String,"replace",NULL};
        if(mpv_command_async(mp,0,args)<0)[self fail];
        return;
    }
#endif
    if(tf_open(mp,path.fileSystemRepresentation)<0)[self fail];
}
-(void)control:(int)op {
    if(!mp)return;
    switch(op){
        case 0:{ NSOpenPanel *panel=NSOpenPanel.openPanel; [panel beginSheetModalForWindow:host.window completionHandler:^(NSModalResponse result){
            if(result==NSModalResponseOK)[self open:panel.URL.path];
        }];break;}
        case 1:tf_control(mp,0,0);break;
        case 2:case 3:tf_control(mp,3,op==2?-5:5);break;
        case 4:case 5:tf_control(mp,2,MAX(0,MIN(100,num(mp,"volume")+(op==4?-5:5))));break;
    }
}
-(void)tick {
    if(!mp||stopped)return;
    for(;;){
        mpv_event *e=mpv_wait_event(mp,0);
        if(e->event_id==MPV_EVENT_NONE)break;
#if defined(TF_R3C) && !defined(TF_TV_PREVIEW)
        if(e->event_id==MPV_EVENT_GET_PROPERTY_REPLY&&e->error>=0){
            mpv_event_property *p=e->data;
            if(e->reply_userdata==loadSerial&&p->format==MPV_FORMAT_DOUBLE&&p->data){
                double fps=*(double*)p->data;
                period=fps>=29.9&&fps<=30.1?1/fps:0;
            }
            if(e->reply_userdata==loadSerial+1&&p->format==MPV_FORMAT_STRING&&p->data){
                char *vid=*(char**)p->data;
                audioOnly=vid&&!strcmp(vid,"no");
            }
        }
#endif
        if(e->event_id==MPV_EVENT_FILE_LOADED){
            loaded=YES;
#ifdef TF_R3G
            [self audioLoaded];
#endif
#ifdef TF_R3D
            if(restoreChoices)[self restoreTracks];
#endif
#ifdef TF_R3
#if defined(TF_R3C) && !defined(TF_TV_PREVIEW)
            // Do not block the render callback on synchronous player-core queries.
            mpv_get_property_async(mp,loadSerial,"container-fps",MPV_FORMAT_DOUBLE);
            mpv_get_property_async(mp,loadSerial+1,"vid",MPV_FORMAT_STRING);
#else
            double fps=num(mp,"container-fps");
            if(fps>=29.9&&fps<=30.1)period=1/fps;
#endif
#endif
        }
        if(e->event_id==MPV_EVENT_END_FILE&&((mpv_event_end_file*)e->data)->error<0){
#ifdef TF_R3G
            nextAudio=nil;loaded=NO;
#endif
            host.window.title=@"TONFELD   /   Could not play file";
        }
    }
#if defined(TF_R3C) && !defined(TF_TV_PREVIEW)
    if(preroll&&loaded&&(seen||audioOnly||now()-start>1)){
        int play=0;
        if(mpv_set_property_async(mp,0,"pause",MPV_FORMAT_FLAG,&play)>=0)preroll=NO;
    }
#else
    if(preroll&&loaded&&(seen||num(mp,"width")<1||now()-start>1)){
        preroll=NO;mpv_set_property_string(mp,"pause","no");
    }
#endif
    if(width&&(!NSEqualSizes([pane convertRectToBacking:pane.bounds].size,CGSizeMake(width,height))))[self draw];
#ifdef TF_R3
    if(!qa && loaded && frames>=10 && getenv("TF_R3_DOCUMENT")){
        fprintf(stderr,"DOCUMENT frames=%d pos=%.3f\n",frames,num(mp,"time-pos"));
        [NSApp terminate:nil];return;
    }
#endif
    if(!qa)return;
    double t=now(),position=num(mp,"time-pos");
#ifdef TF_R3
    if(getenv("TF_R3_TRACKS")){
        if(position>0.6 && !injected){
            fprintf(stderr,"PLAY %.3f vid=%.0f aid=%.0f sid=%.0f cpu=%d frames=%d\n",position,num(mp,"vid"),num(mp,"aid"),num(mp,"sid"),!!cpu,frames);
            injected=YES;
            if(!cpu && !getenv("TF_R3_DRIVE")){ frames=0; [self recover]; }
        }
        if(driveLost && num(mp,"time-pos")<0){
            fprintf(stderr,"DETACHED idle=%g\n",position);[NSApp terminate:nil];return;
        }
        if(cpu && position>1.5 && frames>=10 && swContent){
            char *hw=mpv_get_property_string(mp,"hwdec-current");
            fprintf(stderr,"RESUME %.3f vid=%.0f aid=%.0f sid=%.0f cpu=1 frames=%d hw=%s\n",position,num(mp,"vid"),num(mp,"aid"),num(mp,"sid"),frames,hw?hw:"unknown");
            mpv_free(hw);
            [NSApp terminate:nil];return;
        }
        if(t-start>6)[self fail];
        return;
    }
    if(getenv("TF_R3_FAIL") && stage==3 && position>1 && !injected){
        fprintf(stderr,"BEFORE %.3f vid=%.0f aid=%.0f\n",position,num(mp,"vid"),num(mp,"aid"));
        injected=YES; frames=0;[self recover];return;
    }
    if(injected && position>1.8 && swContent && frames>=10){
        fprintf(stderr,"AFTER %.3f vid=%.0f aid=%.0f frames=%d variation=%d\n",position,num(mp,"vid"),num(mp,"aid"),frames,swContent);
        [NSApp terminate:nil];return;
    }
    if(injected && t-start>4){[self fail];return;}
#endif
    if(t-start>12||atomic_load(&errors)){[self fail];return;}
    // After all timed samples, exercise the transport at compact size.
    if(compareRun && stage==4){
        int paused=0;
        mpv_get_property(mp,"pause",MPV_FORMAT_FLAG,&paused);
        if(ticks==0 && paused && num(mp,"volume")==23){
            tf_control(mp,1,3.5);
            ticks++;
        }else if(ticks==1 && paused && fabs(position-3.5)<0.06){
            fprintf(stderr,"CONTROL seek=%.3f paused=%d volume=%.0f\n",position,paused,num(mp,"volume"));
            tf_control(mp,0,0);
            ticks++;
        }else if(ticks==2 && !paused && position>3.9 && width<1100 && frames>4){
            struct rusage_info_v4 small={0};
            sample_main(getpid(),RUSAGE_INFO_V4,(rusage_info_t*)&small);
            fprintf(stderr,"SMALL %dx%d %.3f %.1f\n",width,height,position,small.ri_phys_footprint/1048576.);
            [self stop];[NSApp terminate:nil];
        }else if(t-start>3){[self fail];}
        return;
    }
    if(!ready&&!preroll&&(!file||(loaded&&position>0&&(stage<2||frames))))ready=t;
    if(!ready||t-ready<ticks+1)return;
    ticks++;
    struct rusage_info_v4 usage={0};
    if(compareRun)sample_main(getpid(),RUSAGE_INFO_V4,(rusage_info_t*)&usage);
    else proc_pid_rusage(getpid(),RUSAGE_INFO_V4,(rusage_info_t*)&usage);
    char *hw=mpv_get_property_string(mp,"hwdec-current");
    printf("%s %d %.1f %.3f %.3f %d %.1f %.0f %.0f %s metal %.0f %d %d %d %d\n",
       file?file.lastPathComponent.UTF8String:"idle",ticks,usage.ri_phys_footprint/1048576.,
       t-ready,position,frames,gap*1000,num(mp,"frame-drop-count"),num(mp,"decoder-frame-drop-count"),
       hw?hw:"-",num(mp,"volume"),submitted,atomic_load(&completed),atomic_load(&errors),skipped);
    mpv_free(hw);fflush(stdout);
    if(ticks>=(stage>=2?5:3)){
        if(compareRun)r2dReport(stage,start,ready,t);
        if(stage>=2&&submitted&&width>=16){
            Slot *s=&slots[(submitted-1)%3];
            [s->read waitUntilCompleted];
            unsigned char *line=malloc(width*4);
            if(!line){[self fail];return;}
            [s->metal getBytes:line bytesPerRow:width*4 fromRegion:MTLRegionMake2D(0,height/2,width,1) mipmapLevel:0];
            int diff=0;
            for(int i=1;i<width;i++)for(int j=0;j<3;j++)diff+=abs(line[4*i+j]-line[j]);
            free(line);
            fprintf(stderr,"Metal check %s variation=%d presented=%d\n",file.lastPathComponent.UTF8String,diff,atomic_load(&presented));
        }
        if(stage==3&&compareRun){
            stage=4;start=t;ticks=frames=0;
            [host.window setContentSize:NSMakeSize(400,265)];
            tf_control(mp,0,0);tf_control(mp,2,23);
            return;
        }
        if(stage==3){[self stop];[NSApp terminate:nil];return;}
        NSString *next=@[@"silence.wav",@"1920x1080.mp4",@"3840x2160.mp4"][stage++];
        [self open:[@(getenv("TF_R2_SERIES")) stringByAppendingPathComponent:next]];
    }
}
#ifdef TF_R3C
#ifdef TF_R3G
#include "../r3g/audio.inc"
#ifdef TF_R6A2
#include "../r6a2/meter.inc"
#endif
#ifdef TF_R3H
#ifdef TF_R3I
static NSString *column(mpv_handle *,int,NSString *);
-(int)selectedStream:(NSString*)type {
    if(!mp||!loaded)return -1;
    int count=num(mp,"track-list/count");
    for(int i=0;i<count;i++){
        if(![column(mp,i,@"type") isEqual:type]||![column(mp,i,@"selected") isEqual:@"yes"])continue;
        NSString *value=column(mp,i,@"ff-index");
        if(value.length&&![column(mp,i,@"external") isEqual:@"yes"])return value.intValue;
    }
    return -1;
}
#ifdef TF_R3J
-(int)shownFrames{return frames;}
int shownFrames(void){return [active shownFrames];}
#endif
int selectedStream(NSString *type){return [active selectedStream:type];}
#endif
-(double)readPicture:(NSString*)key {return mp?num(mp,key.UTF8String):-1;}
double readPicture(NSString *key){return [active readPicture:key];}
-(BOOL)pictureSet:(NSString*)k value:(double)x {
    if(!mp||stopped)return NO;
    if([k isEqual:@"video-rotate"]){
        int64_t angle=(int64_t)x;
        return mpv_set_property(mp,k.UTF8String,MPV_FORMAT_INT64,&angle)>=0;
    }
    return mpv_set_property(mp,k.UTF8String,MPV_FORMAT_DOUBLE,&x)>=0;
}
BOOL pictureSet(NSString *key,double x){return [active pictureSet:key value:x];}
#endif
#endif
#include "../r3c/transport.inc"
#ifdef TF_R3D
#include "../r3d/tracks.inc"
#endif
#endif
-(BOOL)setupGPU {
    layer=[CAMetalLayer layer];layer.device=MTLCreateSystemDefaultDevice();
    layer.pixelFormat=MTLPixelFormatBGRA8Unorm;layer.framebufferOnly=NO;layer.opaque=YES;
    queue=[layer.device newCommandQueue];
    if(!queue)return NO;
#ifdef TF_FX_PREVIEW
    fxPipe=fxBuild(layer.device,@(getenv("TF_FX_SHADER")));
    if(!fxPipe)return NO;
#endif
    pane.layer=layer;pane.wantsLayer=YES;

    NSOpenGLPixelFormatAttribute attrs[]={NSOpenGLPFAOpenGLProfile,NSOpenGLProfileVersion3_2Core,
        NSOpenGLPFAAccelerated,NSOpenGLPFAAllowOfflineRenderers,0};
    NSOpenGLPixelFormat *fmt=[[NSOpenGLPixelFormat alloc] initWithAttributes:attrs];
    if(!fmt)return NO;
    gl=[[NSOpenGLContext alloc] initWithFormat:fmt shareContext:nil];
    if(!gl)return NO;
    [gl makeCurrentContext];
    fprintf(stderr,"Metal %s GL %s\n",layer.device.name.UTF8String,glGetString(GL_RENDERER));

    mpv_opengl_init_params init={symbol,NULL};
    mpv_render_param opts[]={{MPV_RENDER_PARAM_API_TYPE,MPV_RENDER_API_TYPE_OPENGL},
        {MPV_RENDER_PARAM_OPENGL_INIT_PARAMS,&init},{0}};
    if(mpv_render_context_create(&render,mp,opts)<0){render=NULL;return NO;}
    mpv_render_context_set_update_callback(render,wake,NULL);
    return YES;
}
-(BOOL)attach:(NSView *)root {
    host=root;
#ifdef TF_R3C
    qa=NO;
#else
    qa=getenv("TF_R2_SERIES")!=NULL;
#endif
    compareRun=qa&&getenv("TF_R2D")!=NULL;
    if(compareRun)fprintf(stderr,"R2D pid=%d\n",getpid());
#if defined(TF_R3C) || defined(TF_TV_PREVIEW)
    pane=[[NSView alloc] initWithFrame:host.bounds];
#else
    pane=[[NSView alloc] initWithFrame:NSMakeRect(0,host.isFlipped?0:36,host.bounds.size.width,MAX(1,host.bounds.size.height-36))];
#endif
    pane.autoresizingMask=NSViewWidthSizable|NSViewHeightSizable;
    [host addSubview:pane];
#ifdef TF_R3C
    mp=tf_create(getenv("TF_R3C_TEST")!=NULL);
#else
    mp=tf_create(qa);
#endif
    if(!mp)return NO;
#ifdef TF047_ADAPTIVE
    if(getenv("TF047_STREAM")&&mpv_stream_cb_add_ro(mp,"tfabr",NULL,feedOpen)<0)return NO;
#endif
#ifdef TF_R3
    [NSWorkspace.sharedWorkspace.notificationCenter addObserver:self selector:@selector(unmounted:) name:NSWorkspaceDidUnmountNotification object:nil];
    if(getenv("TF_R3_DOCUMENT")){
        mpv_set_property_string(mp,"mute","yes");
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW,7*NSEC_PER_SEC),dispatch_get_main_queue(),^{[NSApp terminate:nil];});
    }
    BOOL forceCPU=qa && getenv("TF_R3_CPU");
#ifdef TF_R3H
    if(getenv("TF_R3C_TEST")&&getenv("TF_R3H_TEST")&&getenv("TF_R3_CPU"))forceCPU=YES;
#endif
    if(forceCPU || ![self setupGPU]){
        pane.layer=nil;
        if(![self useCPU])return NO;
    }
#else
    if(![self setupGPU])return NO;
#endif
    start=now();
    timer=[NSTimer scheduledTimerWithTimeInterval:0.05 repeats:YES block:^(NSTimer *t){[active tick];}];
#ifdef TF_R3
    if(qa && getenv("TF_R3_TRACKS")){
        stage=3;
        [self open:@(getenv("TF_R3_TRACKS"))];
        mpv_set_property_string(mp,"aid","2");
        mpv_set_property_string(mp,"sid","2");
    }else if(qa && getenv("TF_R3_STALL")){
        [self open:[@(getenv("TF_R2_SERIES")) stringByAppendingPathComponent:@"silence.wav"]];
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW,300*NSEC_PER_MSEC),dispatch_get_main_queue(),^{
            fprintf(stderr,"QUIT after %.3f\n",now()-self->start);
            [NSApp terminate:nil];
        });
    }else if(qa && getenv("TF_R3_FAIL")){
        stage=3;[self open:[@(getenv("TF_R2_SERIES")) stringByAppendingPathComponent:@"3840x2160.mp4"]];
    }
#endif
    return YES;
}
-(void)stop {
#ifdef TF_R3
    [NSWorkspace.sharedWorkspace.notificationCenter removeObserver:self];
    r3_quit();
#endif
    if(!mp && !render)return;
#ifdef TF_R3H
    if(getenv("TF_R3H_TEST"))fprintf(stderr,"output=%s frames=%d\n",cpu?"CPU":"GPU",frames);
#endif
    stopped=YES;[timer invalidate];timer=nil;
    [gl makeCurrentContext];
    if(render){
        mpv_render_context_set_update_callback(render,NULL,NULL);
        mpv_render_context_free(render);render=NULL;
    }
    [self releaseSlots];
    if(mp){mpv_terminate_destroy(mp);mp=NULL;}
#ifdef TF_R3
    if(qa && getenv("TF_R3_STALL"))fprintf(stderr,"CLOSED after %.3f\n",now()-start);
#endif
    [pane removeFromSuperview];
    fprintf(stderr,"stop submitted=%d completed=%d errors=%d skipped=%d\n",submitted,atomic_load(&completed),atomic_load(&errors),skipped);
}
@end
bool video_attach(void *root){
    active=[Video new];
    if([active attach:(__bridge NSView *)root])return true;
    [active stop];active=nil;return false;
}
void video_stop(void){[active stop];active=nil;}
void video_control(int op){[active control:op];}
void video_open(const char *file){[active open:[NSString stringWithUTF8String:file]];}
