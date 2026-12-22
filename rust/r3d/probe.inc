static NSInteger selectedID(BOOL audio){
    for(NSDictionary *r in trackRows(audio))if([r[@"selected"] boolValue])return [r[@"id"] integerValue];
    return 0;
}
-(void)trackProbe{
    if(!state.ready||state.time<.12)return;
    NSString *dir=@(getenv("TF_R3C_OUT"));
    #define CHECK(expr) if(!(expr)){fprintf(stderr,"FAILED phase=%d %s\n",phase,#expr);[NSApp terminate:nil];return;}
    fprintf(stderr,"tracks %d %.3f audio=%ld sub=%ld rows=%lu delays=%ld/%ld\n",phase,state.time,selectedID(YES),selectedID(NO),trackRows(NO).count,delayMs(YES),delayMs(NO));
    switch(phase){
        case 0:{
            [self capture:@"deck.png"];
            CHECK(trackRows(YES).count==2 && trackRows(NO).count==2)
            NSMenu *menu=[self trackMenu];
            for(NSMenuItem *group in menu.itemArray){
                [self changeTrack:[group.submenu itemAtIndex:2]];
                [self changeTrack:[group.submenu.itemArray.lastObject.submenu itemAtIndex:group==menu.itemArray.firstObject?1:4]];
            }
            CHECK(!setDelayMs(NO,30001)&&!chooseTrack(YES,999))
            [self action:buttons[@(Mini)]];break;
        }
        case 1:
            CHECK(compact && selectedID(YES)==2 && selectedID(NO)==2 && delayMs(YES)==-50 && delayMs(NO)==500)
            [self action:buttons[@(Mini)]];
            CHECK(chooseTrack(NO,0))
            break;
        case 2:{
            CHECK(!compact && !selectedID(NO))
            NSString *srt=readCaption([NSURL fileURLWithPath:[dir stringByAppendingPathComponent:@"test.srt"]]);
            CHECK(srt && addCaption(srt,@"test.srt") && addCaption(srt,@"again.srt"))
            CHECK(trackRows(NO).count==3 && selectedID(NO)==3)
            CHECK(!readCaption([NSURL fileURLWithPath:[dir stringByAppendingPathComponent:@"bad.srt"]]))
            [self readSidecar:[NSURL fileURLWithPath:[dir stringByAppendingPathComponent:@"test.vtt"]] revision:revision];
            break;
        }
        case 3:
            if(trackRows(NO).count!=4)return;
            CHECK(selectedID(NO)==4)
            simulateLoss();break;
        case 4:
            if(state.time<1.1)return;
            CHECK(testCaption())
            fprintf(stderr,"PASS decoded WebVTT on CPU\n");
            CHECK(selectedID(YES)==2 && selectedID(NO)==4 && trackRows(NO).count==4 && delayMs(YES)==-50 && delayMs(NO)==500)
            [self action:buttons[@(Next)]];break;
        case 5:
            CHECK(!state.video && trackRows(NO).count==0 && selectedID(YES)==1 && !delayMs(NO) && !delayMs(YES))
            fprintf(stderr,"PASS tracks restore reset\n");[NSApp terminate:nil];return;
    }
    phase++;
    #undef CHECK
}
