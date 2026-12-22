-(void)stopIntegrations{
    [events.fileHandleForWriting closeFile];
    events=nil;
    NSTask *old=integrationTask;
    if(old.running)dispatch_after(dispatch_time(DISPATCH_TIME_NOW,2*NSEC_PER_SEC),dispatch_get_main_queue(),^{
        if(old.running)[old terminate];
    });
    integrationTask=nil;
}
-(void)toggleIntegrations:(id)sender{
    if(integrationTask.running){[self stopIntegrations];return;}
    NSString *root=NSBundle.mainBundle.bundlePath.stringByDeletingLastPathComponent;
    NSTask *job=[NSTask new];
    job.executableURL=[NSURL fileURLWithPath:[[root stringByAppendingPathComponent:@"electron"] stringByResolvingSymlinksInPath]];
    job.arguments=@[[root stringByAppendingPathComponent:@"Sources/integrations.cjs"],@"--preview-test"];
    NSMutableDictionary *env=NSProcessInfo.processInfo.environment.mutableCopy;
    env[@"TF_R3K_QA"]=testing?@"1":@"0";job.environment=env;
    NSPipe *reply=[NSPipe pipe];events=[NSPipe pipe];job.standardInput=events;job.standardOutput=reply;
    __weak typeof(self) weak=self;
    __weak NSTask *which=job;
    reply.fileHandleForReading.readabilityHandler=^(NSFileHandle *h){
        NSData *bytes=h.availableData;
        if(!bytes.length){h.readabilityHandler=nil;return;}
        NSString *s=[[NSString alloc]initWithData:bytes encoding:NSUTF8StringEncoding];
        for(NSString *line in [s componentsSeparatedByString:@"\n"])if([line hasPrefix:@"TF_CMD="]){
            dispatch_async(dispatch_get_main_queue(),^{
                typeof(self) owner=weak;
                if(!owner||!which||owner->integrationTask!=which||owner->service.running)return;
                NSString *cmd=[line substringFromIndex:7];
                if([cmd isEqual:@"verified"]&&owner->testing){fprintf(stderr,"PASS API OBS CAST\n");owner->apiVerified=YES;}
                if([cmd isEqual:@"showWindow"])[owner->window makeKeyAndOrderFront:nil];
                if([cmd isEqual:@"hideWindow"])[owner->window orderOut:nil];
                NSNumber *op=@{@"prev":@(Prev),@"next":@(Next),@"playPause":@(Play)}[cmd];
                if(op&&owner->buttons[op].enabled)[owner action:owner->buttons[op]];
            });
        }
    };
    if(![job launchAndReturnError:nil]){[self notice:@"Integrations unavailable"];return;}
    integrationTask=job;
}
-(void)publishLocal{
    if(!integrationTask.running||!state.ready||!currentKey||publishing)return;
    double now=NSProcessInfo.processInfo.systemUptime;
    if(now<nextPublish)return;
    nextPublish=now+.5;
    NSDictionary *msg=@{@"key":currentKey,@"track":@{@"title":[shelf title:currentKey]?:@"",@"artist":[shelf artist:currentKey]?:@"",@"durationSec":@(state.duration),@"source":@"local"},
        @"state":@{@"playing":@(!state.paused&&!state.eof),@"positionSec":@(state.time),@"durationSec":@(state.duration)}};
    NSData *data=[NSJSONSerialization dataWithJSONObject:msg options:0 error:nil];
    if(!data)return;
    NSPipe *dest=events;publishing=YES;
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY,0),^{
        NSMutableData *row=data.mutableCopy;[row appendBytes:"\n" length:1];
        [dest.fileHandleForWriting writeData:row error:nil];
        dispatch_async(dispatch_get_main_queue(),^{self->publishing=NO;});
    });
}
