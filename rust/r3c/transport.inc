#include "transport.h"
-(Playback)state {
    Playback v={0};
    if(!mp||stopped||preroll)return v;
    v.ready=loaded&&!preroll;
    v.volume=num(mp,"volume");v.speed=num(mp,"speed");
    int flag=0;
    mpv_get_property(mp,"mute",MPV_FORMAT_FLAG,&flag);v.muted=flag;
    if(v.ready){
        v.time=MAX(0,num(mp,"time-pos"));v.duration=MAX(0,num(mp,"duration"));
        v.video=num(mp,"width")>0;
        flag=0;mpv_get_property(mp,"pause",MPV_FORMAT_FLAG,&flag);v.paused=flag;
        flag=0;mpv_get_property(mp,"eof-reached",MPV_FORMAT_FLAG,&flag);v.eof=flag;
    }
#ifdef TF_R3G
    // The core can already be on the next track before the event pump has
    // delivered FILE_LOADED. Never seek, advance twice or save stale places.
    if(nextAudio&&(v.eof||num(mp,"playlist-pos")>0)){
        v.ready=NO;v.eof=NO;
    }
#endif
    return v;
}
-(void)setAction:(int)op value:(double)x {
    if(!mp||stopped||!isfinite(x))return;
    if(op==Seek||op==Volume){tf_control(mp,op,x);return;}
    if(op==StepBack||op==StepForward){
        const char *args[]={op==StepBack?"frame-back-step":"frame-step",NULL};
        mpv_command_async(mp,0,args);return;
    }
    if(op==Speed){
        if(x>=.25&&x<=4)mpv_set_property_async(mp,0,"speed",MPV_FORMAT_DOUBLE,&x);
        return;
    }
    int flag=op==Stop||x!=0;
    mpv_set_property_async(mp,0,op==Mute?"mute":"pause",MPV_FORMAT_FLAG,&flag);
    if(op==Stop)tf_control(mp,1,0);
}
Playback snapshot(void){return [active state];}
void setValue(int op,double x){[active setAction:op value:x];}

-(BOOL)clockDeltaMs:(double *)value {
    double seconds;
    if(!value||!mp||stopped||!loaded||preroll||
       mpv_get_property(mp,"avsync",MPV_FORMAT_DOUBLE,&seconds)<0||!isfinite(seconds))return NO;
    *value=seconds*1000;
    return YES;
}
BOOL playerClockDeltaMs(double *value){return [active clockDeltaMs:value];}
#ifdef TF047_PROBE
-(void)qualityCapture:(NSString*)path {
    double delta;
    int buffering=-1,paused=-1;
    mpv_get_property(mp,"pause",MPV_FORMAT_FLAG,&paused);
    mpv_get_property(mp,"paused-for-cache",MPV_FORMAT_FLAG,&buffering);
    fprintf(stderr,"CLOCK %.3f %.3f %.3f %d %d %d %.2f\n",now(),num(mp,"time-pos"),
        playerClockDeltaMs(&delta)?delta:NAN,(int)num(mp,"height"),buffering,
        paused,num(mp,"speed"));
    if(path){
        const char *args[]={"screenshot-to-file",path.fileSystemRepresentation,"video",NULL};
        mpv_command_async(mp,0,args);
        NSString *window=[path.stringByDeletingPathExtension stringByAppendingString:@"-window.png"];
        const char *full[]={"screenshot-to-file",window.fileSystemRepresentation,"window",NULL};
        mpv_command_async(mp,0,full);
    }
}
void probeQuality(NSString *path){[active qualityCapture:path];}
#endif
