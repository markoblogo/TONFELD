if(getenv("TF047_SYNC")){
    if(!state.ready)return;
    probeQuality(nil);
    switch(phase){
    case 0:
        if(state.time<.35)return;
        setValue(Pause,1);phase++;break;
    case 1:
        if(!state.paused)return;
        setValue(Seek,1.4);phase++;break;
    case 2:{
        if(!state.paused||fabs(state.time-1.4)>.06)return;
        NSInteger correction=atoi(getenv("TF047_SYNC"));
        if(!setDelayMs(YES,correction)||delayMs(YES)!=correction)return;
        setValue(Speed,1.25);setValue(Pause,0);phase++;break;
    }
    case 3:
        if(state.time<2.6||state.paused||fabs(state.speed-1.25)>.01)return;
        fprintf(stderr,"PASS sync controls delay=%ld\n",(long)delayMs(YES));
        [NSApp terminate:nil];break;
    }
    return;
}
if(getenv("TF047_STREAM")){
    if(!state.ready)return;
    static BOOL captionsAdded=NO;
    if(!captionsAdded){
        captionsAdded=addCaption(@"1\n00:00:00,000 --> 00:00:07,450\nFRAME 1234 / 5678\n\n",@"probe.srt");
        if(!captionsAdded)return;
        fprintf(stderr,"EXTERNAL SRT selected\n");
    }
    NSString *capture=nil;
#ifdef TF047_ADAPTIVE
    if(phase<3&&state.time>=((double[]){1.95,4.35,6.8})[phase]){
#else
    if(phase<3&&state.time>=phase*1.5+.65){
#endif
        capture=[@(getenv("TF_R3C_OUT")) stringByAppendingPathComponent:[NSString stringWithFormat:@"frame%d.png",(int)phase]];
        phase++;
    }
    probeQuality(capture);
#ifdef TF047_ADAPTIVE
    if(phase==3&&state.time>=7.0){
#else
    if(phase==3&&state.time>=4.22){
#endif
        fprintf(stderr,"PASS quality trace\n");[NSApp terminate:nil];
    }
    return;
}
