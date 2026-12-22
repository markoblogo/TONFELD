-(BOOL)useCPU {
    if(cpu || stopped || !mp)return NO;
    double pos=num(mp,"time-pos");
    NSMutableDictionary *saved=[NSMutableDictionary dictionary];
    for(NSString *key in @[@"vid",@"aid",@"sid",@"pause"]){
        char *value=mpv_get_property_string(mp,key.UTF8String);
        if(value){saved[key]=@(value);mpv_free(value);}
    }
#ifdef TF_R3D
    if(loaded){
        NSMutableDictionary *choices=[saved mutableCopy];
        for(NSString *key in @[@"audio-delay",@"sub-delay"])choices[key]=@(num(mp,key.UTF8String)).stringValue;
        restoreChoices=choices;
    }
#endif
    int64_t track=0;
    mpv_get_property(mp,"vid",MPV_FORMAT_INT64,&track);
    if(render){
        [gl makeCurrentContext];
        mpv_render_context_set_update_callback(render,NULL,NULL);
        mpv_render_context_free(render);render=NULL;
        [self releaseSlots];
    }
    mpv_render_param opts[]={{MPV_RENDER_PARAM_API_TYPE,MPV_RENDER_API_TYPE_SW},{0}};
    if(mpv_render_context_create(&render,mp,opts)<0)return NO;
    mpv_set_property_string(mp,"hwdec","no");
    cpu=[[NSImageView alloc] initWithFrame:pane.bounds];
    cpu.autoresizingMask=NSViewWidthSizable|NSViewHeightSizable;
    cpu.imageScaling=NSImageScaleAxesIndependently;
    [pane addSubview:cpu];
    width=height=0;
    mpv_render_context_set_update_callback(render,wake,NULL);
    if(file && loaded){
        loaded=seen=NO;
        for(NSString *key in saved)mpv_set_property_string(mp,key.UTF8String,[saved[key] UTF8String]);
        if(pos>0)mpv_set_property_string(mp,"start",[NSString stringWithFormat:@"%.6f",pos].UTF8String);
        if(tf_open(mp,"")<0)return NO;
    }
    fprintf(stderr,"SW switch vid=%lld\n",(long long)track);
    return YES;
}
-(void)cpuWidth:(int)w height:(int)h {
    NSBitmapImageRep *bitmap=[[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL
      pixelsWide:w pixelsHigh:h bitsPerSample:8 samplesPerPixel:3 hasAlpha:NO isPlanar:NO
      colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:w*4 bitsPerPixel:32];
    int dims[]={w,h},block=0; size_t stride=bitmap.bytesPerRow;
    mpv_render_param args[]={{MPV_RENDER_PARAM_SW_SIZE,dims},{MPV_RENDER_PARAM_SW_FORMAT,"rgb0"},
      {MPV_RENDER_PARAM_SW_STRIDE,&stride},{MPV_RENDER_PARAM_SW_POINTER,bitmap.bitmapData},
      {MPV_RENDER_PARAM_BLOCK_FOR_TARGET_TIME,&block},{0}};
    if(!bitmap||mpv_render_context_render(render,args)<0){[self fail];return;}
    NSImage *frame=[[NSImage alloc] initWithSize:pane.bounds.size];
    [frame addRepresentation:bitmap];cpu.image=frame;
    width=w;height=h;seen=YES;frames++;
    if(qa && frames%5==0){
        unsigned char *p=bitmap.bitmapData;
        for(int i=0;i<w*h;i+=997)if(p[i*4]!=p[0]){swContent++;break;}
    }
}
-(void)recover {
    if(![self useCPU])[self fail];
}
-(void)unmounted:(NSNotification *)note {
    NSURL *volume=note.userInfo[NSWorkspaceVolumeURLKey];
    if(!volume.isFileURL || ![file hasPrefix:[volume.path stringByAppendingString:@"/"]])return;
    driveLost=YES;loaded=preroll=NO;file=nil;
    pane.hidden=YES;
    host.window.title=@"TONFELD   /   Drive disconnected";
    const char *args[]={"stop",NULL};
    mpv_command_async(mp,0,args);
    extern void r3_discard(void);
    r3_discard();
}
