-(void)placesProbe{
    if(!state.ready||!bound)return;
    const char *test=getenv("TF_R3E_TEST");
    #define EXPECT(c) if(!(c)){fprintf(stderr,"FAILED %s phase %d at %.3f %s\n",test,phase,state.time,#c);[NSApp terminate:nil];return;}
    if(!strcmp(test,"invalid")){
        EXPECT(!available&&!profileOK)
        fprintf(stderr,"PASS invalid\n");[NSApp terminate:nil];return;
    }
    EXPECT(available&&profileOK)
    NSArray *rows=[self chapters];
    EXPECT(rows.count==3)
    EXPECT([rows[1][@"ms"] intValue]==4000)
    if(!strcmp(test,"new")){
        EXPECT(state.time<2&&places_op(MarkAt,0)<0&&seekUntil==0)
        fprintf(stderr,"PASS new\n");[NSApp terminate:nil];return;
    }
    if(!strcmp(test,"read")){
        if(phase==0){
            if(state.time<3.9)return;
            EXPECT(state.time<5&&places_op(MarkAt,0)==4000&&places_op(MarkAt,1)<0)
            fprintf(stderr,"RESUMED %.3f\n",state.time);
            setValue(Pause,1);[self chapterStep:1];phase++;return;
        }
        if(phase==1){
            if(fabs(state.time-8)>.06||!state.paused)return;
            NSMenu *menu=[self placesMenu];
            [self placeAction:[[menu itemWithTitle:@"Bookmarks"].submenu itemAtIndex:0]];
            phase++;return;
        }
        if(phase==2){
            if(fabs(state.time-4)>.06)return;
            NSMenu *menu=[self placesMenu];
            [self placeAction:[[menu itemWithTitle:@"Remove Bookmark"].submenu itemAtIndex:0]];
            EXPECT(places_op(MarkAt,0)<0)
            [self action:buttons[@(Halt)]];phase++;return;
        }
        if(state.time>.06)return;
        fprintf(stderr,"PASS read\n");[NSApp terminate:nil];return;
    }
    if(phase==0){
        setValue(Pause,1);[self chapterStep:1];phase++;return;
    }
    if(phase==1){
        if(!state.paused||fabs(state.time-4)>.06)return;
        [self chapterStep:-1];phase++;return;
    }
    if(phase==2){
        if(state.time>.06)return;
        [self placeAction:[[[self placesMenu] itemWithTitle:@"Chapters"].submenu itemAtIndex:1]];
        phase++;return;
    }
    if(fabs(state.time-4)>.001)return;
    [self mark:4000 remove:NO];[self mark:4000 remove:NO];
    EXPECT(places_op(MarkAt,0)==4000 && places_op(MarkAt,1)<0)
    [self capture:@"places.png"];
    fprintf(stderr,"PASS write\n");[NSApp terminate:nil];
    #undef EXPECT
}
