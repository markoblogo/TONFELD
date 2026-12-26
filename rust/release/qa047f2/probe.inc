if(getenv("TF047_PHYSICAL")){
    if(!state.ready)return;
    if(!phase){setValue(Volume,80);setValue(Mute,0);phase=1;}
    probeQuality(nil);
    if(state.time>=4.35){
        fprintf(stderr,"PHYSICAL muted=%d volume=%.1f\n",state.muted,state.volume);
        [NSApp terminate:nil];
    }
    return;
}
#ifdef TF047_ADAPTIVE
if(getenv("TF047_WEB")){
    if(!state.ready)return;
    static BOOL selected=NO;
    if(!selected&&state.time>.2){
        NSMenu *m=[[NSApp.mainMenu itemWithTitle:@"Video"].submenu itemWithTitle:@"Streaming Quality"].submenu;
        [m performActionForItemAtIndex:2];
        fprintf(stderr,"SWITCH t=%.3f mode=%u checked=%d\n",state.time,tfGetQualityMode(),(int)[m itemAtIndex:2].state);
        selected=YES;
        extern void tfPlaybackStarted(void);
        tfPlaybackStarted();
    }
    NSString *capture=nil;
    if(phase<2&&state.time>(phase?4.6:2.4)){
        capture=[@(getenv("TF_R3C_OUT")) stringByAppendingPathComponent:[NSString stringWithFormat:@"frame%d.png",(int)phase++]];
    }
    probeQuality(capture);
    if(state.time>=5.1){fprintf(stderr,"WEB END\n");[NSApp terminate:nil];}
    return;
}
if(getenv("TF047_SWITCH")&&state.ready){
    static int next=0;
    if(next<3&&state.time>=((double[]){.20,1.05,2.1})[next]){
        NSMenu *video=[NSApp.mainMenu itemWithTitle:@"Video"].submenu;
        NSMenu *m=[video itemWithTitle:@"Streaming Quality"].submenu;
        int target=(int[]){1,2,0}[next++];
        [m performActionForItemAtIndex:target];
        fprintf(stderr,"SWITCH t=%.3f mode=%u checked=%d\n",state.time,tfGetQualityMode(),(int)[m itemAtIndex:target].state);
    }
}
#endif
