static NSString *stamp(int64_t ms){
    return [NSString stringWithFormat:@"%@.%03lld",clockText(ms/1000),ms%1000];
}
-(void)notice:(NSString*)msg{
    message=msg;messageUntil=NSProcessInfo.processInfo.systemUptime+2;
}
-(void)savePlaces{
    if(profileOK&&places_op(Flush,0)<0)[self notice:@"Could not save playback positions"];
    lastFlush=NSProcessInfo.processInfo.systemUptime;
}
-(void)go:(double)t{
    double now=NSProcessInfo.processInfo.systemUptime;
    seekTarget=t;seekUntil=now+3;
    if(state.paused&&now>=deferSnapshotUntil)deferSnapshotUntil=now+.06;
    setValue(Seek,t);
}
-(void)follow{
    double now=NSProcessInfo.processInfo.systemUptime;
    if(!state.ready||state.duration<=0)return;
    if(!bound){
        bound=YES;
        gif=[files[index].pathExtension.lowercaseString isEqual:@"gif"];
        int64_t saved=places_begin(llround(state.duration*1000),gif);
        available=saved>=0;
        if(saved>0){
            [self go:saved/1000.];
            [self notice:[NSString stringWithFormat:@"Resumed %@   ·   Home to restart",stamp(saved)]];
            messageUntil=now+5;
            return;
        }
    }
    if(!available||gif)return;
    // A previous frame can survive the first refresh after an asynchronous seek.
    if(now<seekUntil&&fabs(state.time-seekTarget)>(state.paused?.04:.5))return;
    seekUntil=0;
    int64_t ms=(!state.eof&&state.time>=3&&state.time<state.duration-2)?llround(state.time*1000):0;
    NSInteger result=places_op(Progress,ms);
    if(result<0)[self notice:@"Playback profile full"];
    if(result>0&&(state.paused||state.eof||now-lastFlush>=2))[self savePlaces];
}
-(void)mark:(int64_t)ms remove:(BOOL)remove{
    if(!available||!bound||!state.ready||ms<0||ms>=state.duration*1000)return;
    int64_t result=places_op(remove?RemoveMark:AddMark,ms);
    if(result<0){[self notice:@"Bookmark limit reached"];return;}
    [self notice:[NSString stringWithFormat:@"%@  %@",remove?@"Removed":result?@"Bookmarked":@"Already saved",stamp(ms)]];
    [self savePlaces];
}
-(NSArray*)chapters{
    NSMutableArray *rows=[NSMutableArray array];
    for(NSDictionary *row in mediaChapters())if([row[@"ms"] longLongValue]<state.duration*1000)[rows addObject:row];
    return rows;
}
-(NSInteger)currentChapter:(NSArray*)rows{
    NSInteger current=-1;
    for(NSDictionary *row in rows){
        if([row[@"ms"] longLongValue]>llround(state.time*1000))break;
        current++;
    }
    return current;
}
-(void)chapterStep:(int)step{
    NSArray *rows=[self chapters];
    NSInteger i=[self currentChapter:rows]+step;
    if(i>=0&&i<(NSInteger)rows.count)[self go:[rows[i][@"ms"] doubleValue]/1000.];
}
-(void)restartFromBeginning{
    if(!state.ready||state.duration<=0)return;
    if(available){places_op(Progress,0);[self savePlaces];}
    [self go:0];[self notice:@"From beginning"];
}
-(void)placeAction:(NSMenuItem*)item{
    if([item.representedObject unsignedIntegerValue]!=revision||!state.ready)return;
    switch(item.tag){
        case -1:[self mark:llround(state.time*1000) remove:NO];break;
        case -2:places_op(Toggle,0);[self savePlaces];break;
        case -3:[self restartFromBeginning];break;
        case -4:[self chapterStep:-1];break;
        case -5:[self chapterStep:1];break;
        default:if(item.tag>=0)[self go:item.tag/1000.];else [self mark:-item.tag-10 remove:YES];
    }
}
-(NSMenu*)placesMenu{
    NSMenu *menu=[NSMenu new];menu.autoenablesItems=NO;
    NSMenuItem *(^add)(NSMenu*,NSString*,NSInteger)=^NSMenuItem*(NSMenu *m,NSString *title,NSInteger tag){
        NSMenuItem *it=[m addItemWithTitle:title action:@selector(placeAction:) keyEquivalent:@""];
        it.target=self;it.tag=tag;it.representedObject=@(self->revision);return it;
    };
    NSArray *rows=[self chapters];
    if(rows.count){
        NSMenu *chap=[NSMenu new];NSInteger current=[self currentChapter:rows],i=0;
        for(NSDictionary *row in rows){
            NSInteger ms=[row[@"ms"] integerValue];
            add(chap,[NSString stringWithFormat:@"%@  %@",stamp(ms),row[@"name"]],ms).state=i++==current;
        }
        [menu addItemWithTitle:@"Chapters" action:nil keyEquivalent:@""].submenu=chap;
        add(menu,@"Previous Chapter    J",-4).enabled=current>0;
        add(menu,@"Next Chapter    K",-5).enabled=current+1<(NSInteger)rows.count;
        [menu addItem:NSMenuItem.separatorItem];
    }
    add(menu,available?@"Add Bookmark Here    B":@"Bookmarks unavailable",-1).enabled=available&&state.time<state.duration;
    NSMenu *links=[NSMenu new],*remove=[NSMenu new];
    for(int i=0;available&&i<128;i++){
        int64_t ms=places_op(MarkAt,i);
        if(ms<0)break;
        add(links,stamp(ms),ms);add(remove,stamp(ms),-10-ms);
    }
    if(links.numberOfItems){
        [menu addItemWithTitle:@"Bookmarks" action:nil keyEquivalent:@""].submenu=links;
        [menu addItemWithTitle:@"Remove Bookmark" action:nil keyEquivalent:@""].submenu=remove;
    }
    [menu addItem:NSMenuItem.separatorItem];
    add(menu,@"Start from Beginning",-3);
    if(!gif){
        NSMenuItem *it=add(menu,@"Remember Playback Positions",-2);
        it.enabled=profileOK;it.state=places_op(Enabled,0)==1;
    }
    return menu;
}
