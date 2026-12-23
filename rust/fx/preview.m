#define TF_FX_PREVIEW 1
#import "../gpui/video.m"
mpv_handle *tf_create(bool qa){
    mpv_handle *m=mpv_create();
    if(!m)return NULL;
    mpv_set_option_string(m,"config","no");
    mpv_set_option_string(m,"vo","libmpv");
    mpv_set_option_string(m,"audio","no");
    mpv_set_option_string(m,"loop-file","inf");
    if(mpv_initialize(m)<0){mpv_destroy(m);return NULL;}
    return m;
}
int tf_open(mpv_handle *m,const char *path){
    const char *args[]={"loadfile",path,"replace",NULL};
    return mpv_command_async(m,0,args);
}
int tf_control(mpv_handle *m,int op,double val){
    return op?-1:mpv_command_string(m,"cycle pause");
}
@interface Preview:NSObject<NSWindowDelegate>
@end
@implementation Preview
-(void)change:(NSControl*)sender {
    if(sender.tag==1)fx.mask=(uint32_t)[(NSSegmentedControl*)sender selectedSegment];
    else fx.strength=sender.floatValue;
    fxDirty=YES;[active draw];
}
-(void)windowWillClose:(NSNotification*)n{[NSApp stop:nil];}
@end
int main(int argc,char **argv){@autoreleasepool{
    if(argc!=2||!getenv("TF_FX_SHADER"))return 2;
    [NSApplication sharedApplication];
    BOOL test=getenv("TF_FX_QA")!=NULL;
    [NSApp setActivationPolicy:test?NSApplicationActivationPolicyAccessory:NSApplicationActivationPolicyRegular];
    NSWindow *w=[[NSWindow alloc] initWithContentRect:NSMakeRect(0,0,960,576)
      styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskClosable|NSWindowStyleMaskResizable backing:NSBackingStoreBuffered defer:NO];
    w.releasedWhenClosed=NO; w.minSize=NSMakeSize(600,380);
    w.appearance=[NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
    Preview *owner=[Preview new];w.delegate=owner;
    NSSegmentedControl *bar=[NSSegmentedControl segmentedControlWithLabels:@[@"ORIGINAL",@"VHS",@"CRT",@"VHS + CRT"] trackingMode:NSSegmentSwitchTrackingSelectOne target:owner action:@selector(change:)];
    bar.frame=NSMakeRect(8,4,370,28);bar.tag=1;bar.selectedSegment=3;
    NSSlider *slider=[NSSlider sliderWithValue:.8 minValue:0 maxValue:1 target:owner action:@selector(change:)];
    slider.frame=NSMakeRect(400,5,170,24);
    [w.contentView addSubview:bar];[w.contentView addSubview:slider];[w center];
    if(!video_attach((__bridge void*)w.contentView))return 3;
    video_open(argv[1]);
    if(test){
        [w orderBack:nil];
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW,1800*NSEC_PER_MSEC),dispatch_get_main_queue(),^{
            fprintf(stderr,"tick=%u\n",fx.tick);[NSApp stop:nil];
            [NSApp postEvent:[NSEvent otherEventWithType:NSEventTypeApplicationDefined location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:0 context:nil subtype:0 data1:0 data2:0] atStart:NO];
        });
    }else{[w makeKeyAndOrderFront:nil];[NSApp activate];}
    [NSApp run];video_stop();
    return test&&(atomic_load(&completed)<5||atomic_load(&errors)||!fx.tick);
}}
