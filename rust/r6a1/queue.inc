-(void)shuffleRemaining {
    if(index<0||index+2>=files.count)return;
    NSMutableArray *paths=files.mutableCopy,*keys=queueKeys.mutableCopy;
    for(NSUInteger i=index+1;i+1<paths.count;i++){
        NSUInteger j=i+arc4random_uniform((uint32_t)(paths.count-i));
        [paths exchangeObjectAtIndex:i withObjectAtIndex:j];
        [keys exchangeObjectAtIndex:i withObjectAtIndex:j];
    }
#ifdef TF_R6A2
    if(keys&&[shelf.data[@"queue"] isEqual:queueKeys]){
        id old=shelf.data[@"queue"];shelf.data[@"queue"]=keys.mutableCopy;
        if(![self persist]){shelf.data[@"queue"]=old;return;}
        if(!board.hidden)[self filterShelf:nil];
    }
#endif
    files=paths.copy;queueKeys=keys.copy;
    [self syncAudio:nil];
    [self notice:@"Remaining tracks shuffled"];
}
-(void)setSleepMinutes:(NSInteger)minutes {
    [sleepAlarm invalidate];sleepAlarm=nil;
    if(!minutes){[self notice:@"Sleep timer cancelled"];return;}
#ifdef TF_R6A2
    if(!testing)[NSUserDefaults.standardUserDefaults setInteger:minutes forKey:@"SleepMinutes"];
#endif
    __weak typeof(self) weak=self;
    sleepAlarm=[NSTimer timerWithTimeInterval:minutes*60 repeats:NO block:^(NSTimer *alarm){
        typeof(self) owner=weak;
        if(!owner||owner->sleepAlarm!=alarm)return;
        owner->sleepAlarm=nil;
        if(owner->state.ready)setValue(Pause,1);
        [owner notice:@"Sleep timer finished"];
    }];
    [NSRunLoop.mainRunLoop addTimer:sleepAlarm forMode:NSRunLoopCommonModes];
    [self notice:[NSString stringWithFormat:@"Sleep in %ld min",(long)minutes]];
}
