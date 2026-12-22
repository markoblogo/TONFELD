-(void)cutsProbe {
    static double prev;
    static BOOL wrapped;
    if(!state.ready||!state.video||exportBusy)return;
    NSString *dir=@(getenv("TF_R3C_OUT"));
    if(!phase){
        [self boundary:YES time:.25];cuts.change(YES,.5);cuts.change(NO,1.5);
        [self cutCommand:@"Loop Selection"];cuts.hover(.75);
        fprintf(stderr,"streams %d %d loop %d\n",selectedStream(@"video"),selectedStream(@"audio"),looping);
        phase++;return;
    }
    if(phase==1){
        if(prev>1.25&&state.time>=.45&&state.time<.85)wrapped=YES;
        prev=state.time;
        if(!wrapped||thumb.hidden||!thumb.image)return;
        fprintf(stderr,"PASS loop and thumbnail\n");
        [self setRepeat:NO];setValue(Pause,1);cuts.hover(-1);
        phase++;return;
    }
    if(phase<=5){
        int kind=phase-1;
        NSString *file=@[@"frame.png",@"audio.wav",@"clip.mp4",@"loop.gif"][kind-1];
        [self writeCut:kind to:[dir stringByAppendingPathComponent:file] start:cuts.leftTime end:cuts.rightTime audio:selectedStream(@"audio") video:selectedStream(@"video")];
        phase++;return;
    }
    if(phase==6){
        phase++;
        NSString *src=files[index],*other=[dir stringByAppendingPathComponent:@"other.mkv"];
        NSString *dst=[dir stringByAppendingPathComponent:@"frame.png"];
        int video=selectedStream(@"video");
        exportBusy=YES;
        dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY,0),^{
            int mismatch=tf_extract(other.fileSystemRepresentation,dst.fileSystemRepresentation,1,0,0,-1,video);
            int collision=tf_extract(src.fileSystemRepresentation,dst.fileSystemRepresentation,1,0,0,-1,video);
            if(mismatch==2&&collision==5)fprintf(stderr,"PASS identity and collision\n");
            dispatch_async(dispatch_get_main_queue(),^{self->exportBusy=NO;});
        });
        return;
    }
    [self cutCommand:@"Clear Selection"];
    if(!looping&&cuts.leftTime<0&&cuts.rightTime<0)fprintf(stderr,"PASS clear\n");
    [NSApp terminate:nil];
}
