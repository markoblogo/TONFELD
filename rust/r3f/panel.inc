-(void)setupShelf:(NSString*)dir{
    shelf=[[Shelf alloc]initAt:dir];shelf.blocked|=!profileOK;
    board=[[NSView alloc]initWithFrame:screen.frame];
    board.wantsLayer=YES;board.layer.backgroundColor=gray(23).CGColor;
    board.autoresizingMask=NSViewWidthSizable|NSViewHeightSizable;
    board.hidden=YES;[window.contentView addSubview:board];
    CGFloat w=NSWidth(board.bounds),h=NSHeight(board.bounds);
    sections=[[NSPopUpButton alloc]initWithFrame:NSMakeRect(5,h-33,151,27) pullsDown:NO];
    sections.target=self;sections.action=@selector(sectionChanged:);
    sections.autoresizingMask=NSViewMinYMargin;[board addSubview:sections];
    search=[[NSSearchField alloc]initWithFrame:NSMakeRect(160,h-31,w-268,23)];
    search.placeholderString=@"Title, artist, album";search.target=self;search.action=@selector(filterShelf:);
    search.sendsSearchStringImmediately=YES;search.autoresizingMask=NSViewMinYMargin|NSViewWidthSizable;
    [board addSubview:search];
    order=[[NSPopUpButton alloc]initWithFrame:NSMakeRect(w-104,h-33,98,27) pullsDown:NO];
    [order addItemsWithTitles:@[@"Original",@"Title",@"Artist",@"Album",@"Format"]];
    order.target=self;order.action=@selector(filterShelf:);
    order.autoresizingMask=NSViewMinYMargin|NSViewMinXMargin;[board addSubview:order];
    NSScrollView *scroll=[[NSScrollView alloc]initWithFrame:NSMakeRect(7,38,w-14,h-77)];
    scroll.autoresizingMask=NSViewWidthSizable|NSViewHeightSizable;
    scroll.hasVerticalScroller=YES;scroll.borderType=NSBezelBorder;
    table=[[NSTableView alloc]initWithFrame:scroll.contentView.bounds];
    table.backgroundColor=gray(10);table.rowHeight=23;
    table.dataSource=self;table.delegate=self;table.target=self;table.doubleAction=@selector(playRow:);
    table.allowsColumnReordering=NO;
    for(NSString *name in @[@"★",@"Title",@"Artist",@"Type"]){
        NSTableColumn *col=[[NSTableColumn alloc]initWithIdentifier:name];
        col.title=name;col.minWidth=23;
        col.width=[name isEqual:@"Title"]?w-275:[name isEqual:@"Artist"]?130:[name isEqual:@"Type"]?60:26;
        col.resizingMask=[name isEqual:@"Title"]?NSTableColumnAutoresizingMask:NSTableColumnNoResizing;
        [table addTableColumn:col];
    }
    scroll.documentView=table;[board addSubview:scroll];[table sizeToFit];
    NSInteger i=0;
    for(NSString *name in @[@"Play",@"Favorite",@"Queue",@"Move up",@"Move down",@"Remove",@"Add folder",@"Playlist actions",@"Close"]){
        KeyButton *b=[KeyButton new];b.bordered=NO;b.title=@"";b.tag=i;
        b.glyph=@[@"play.fill",@"star",@"text.badge.plus",@"arrow.up",@"arrow.down",@"minus",@"folder.badge.plus",@"ellipsis",@"xmark"][i];
        b.toolTip=name;[b setAccessibilityLabel:name];
        b.target=self;b.action=@selector(shelfButton:);
        b.frame=NSMakeRect(i==8?w-39:7+i*34,8,31,23);
        if(i==8)b.autoresizingMask=NSViewMinXMargin;
        [board addSubview:b];i++;
    }
    tally=[NSTextField labelWithString:@""];
    tally.font=[NSFont monospacedSystemFontOfSize:11 weight:NSFontWeightRegular];
    tally.textColor=lime();tally.frame=NSMakeRect(285,10,w-333,17);
    tally.autoresizingMask=NSViewWidthSizable;[board addSubview:tally];
    [self rebuildSections:0];
}
-(void)rebuildSections:(NSInteger)pos{
    [sections removeAllItems];
    [sections addItemsWithTitles:@[@"Queue",@"Library",@"Recent",@"Favorites"]];
    NSInteger ordinal=0;
    for(NSDictionary *p in shelf.data[@"playlists"]){
        [sections addItemWithTitle:[NSString stringWithFormat:@"♫ %ld  %@",++ordinal,p[@"name"]]];
    }
    [sections selectItemAtIndex:MAX(0,MIN(pos,sections.numberOfItems-1))];
    [self sectionChanged:nil];
}
-(NSMutableDictionary*)playlist{
    NSInteger i=sections.indexOfSelectedItem-4;
    return i>=0&&i<[shelf.data[@"playlists"] count]?shelf.data[@"playlists"][i]:nil;
}
-(NSArray*)sectionItems{
    switch(sections.indexOfSelectedItem){
        case 0:return shelf.data[@"queue"];
        case 1:return [shelf catalog];
        case 2:return shelf.data[@"recent"];
        case 3:return shelf.data[@"favorites"];
        default:return [self playlist][@"ids"];
    }
}
-(void)sectionChanged:(id)sender{
    search.stringValue=@"";[order selectItemAtIndex:0];[table deselectAll:nil];[self filterShelf:nil];
}
-(NSString*)field:(NSInteger)i key:(NSString*)key{
    NSDictionary *r=[shelf row:key];
    switch(i){
        case 1:return [shelf title:key];
        case 2:return [shelf artist:key];
        case 3:{id a=r[@"album"]?:shelf.data[@"labels"][key][@"album"];return [a isKindOfClass:NSString.class]?a:@"";}
        default:return [r[@"filePath"] pathExtension].uppercaseString?:@"—";
    }
}
-(NSString*)selection{
    NSInteger i=table.selectedRow;
    return i>=0&&i<shown.count?shown[i]:nil;
}
-(void)filterShelf:(id)sender{
    NSString *selected=[self selection],*q=search.stringValue;
    NSMutableArray *keys=[NSMutableArray array];
    for(NSString *key in [self sectionItems]){
        BOOL found=!q.length;
        for(int i=1;i<=4&&!found;i++)found=[[self field:i key:key] localizedCaseInsensitiveContainsString:q];
        if(found)[keys addObject:key];
    }
    NSInteger sort=order.indexOfSelectedItem;
    if(sort>0)[keys sortUsingComparator:^NSComparisonResult(NSString *a,NSString *b){
        return [[self field:sort key:a] localizedStandardCompare:[self field:sort key:b]];
    }];
    shown=keys;[table reloadData];[table deselectAll:nil];
    NSUInteger at=selected?[keys indexOfObject:selected]:NSNotFound;
    if(at!=NSNotFound)[table selectRowIndexes:[NSIndexSet indexSetWithIndex:at] byExtendingSelection:NO];
    tally.stringValue=shelf.blocked?@"Read only":[NSString stringWithFormat:@"%lu items",shown.count];
}
-(NSInteger)numberOfRowsInTableView:(NSTableView*)v{return shown.count;}
-(NSView*)tableView:(NSTableView*)v viewForTableColumn:(NSTableColumn*)col row:(NSInteger)i{
    NSString *key=shown[i];NSInteger c=[v.tableColumns indexOfObject:col];
    NSTextField *f=[v makeViewWithIdentifier:col.identifier owner:self];
    if(!f){f=[NSTextField labelWithString:@""];f.identifier=col.identifier;f.frame=NSMakeRect(0,0,col.width,17);f.autoresizingMask=NSViewWidthSizable;f.font=[NSFont monospacedSystemFontOfSize:11 weight:NSFontWeightRegular];f.lineBreakMode=NSLineBreakByTruncatingMiddle;}
    f.stringValue=!c?([shelf.data[@"favorites"] containsObject:key]?@"★":@""):[self field:c==3?4:c key:key];
#ifdef TF_R3J
    if([offline containsObject:key]&&c==1)f.stringValue=[@"Offline · " stringByAppendingString:f.stringValue];
#endif
    f.toolTip=f.stringValue;
    f.textColor=[currentKey isEqual:key]?led():![shelf row:key]?gray(118):c==1?gray(226):lime();
    return f;
}
-(void)hideShelf{
    if(board.hidden)return;
    board.hidden=YES;[window makeFirstResponder:nil];
    if(returnMini&&!compact&&!self.full){returnMini=NO;[self mini];}
}
-(void)showShelf{
    if(!board.hidden){[self hideShelf];return;}
    if(shelf.blocked)[self notice:@"Library unavailable · check Preview profile"];
    returnMini=compact;if(compact)[self mini];
    [self showDeck:YES];board.frame=screen.frame;board.hidden=NO;
    [self filterShelf:nil];
}
-(BOOL)persist{
    BOOL ok=[shelf commit];
    if(!ok){[self notice:@"Library not saved · check profile or limits"];[self rebuildSections:0];}
    else if(!board.hidden)[self filterShelf:nil];
    return ok;
}
-(void)installQueue:(NSArray*)keys start:(NSUInteger)i{
    if(!keys.count||i>=keys.count)return;
    NSMutableArray *paths=[NSMutableArray array];
    for(NSString *k in keys)[paths addObject:[shelf row:k][@"filePath"]?:@""];
    if(![paths[i] length]){[self notice:@"Unavailable · reconnect drive"];return;}
    queueKeys=[keys copy];files=paths;[self load:i];
}
-(void)openPaths:(NSArray*)paths folder:(BOOL)folder{
#ifdef TF_R3K
    if(!folder && paths.count==1){
        NSString *path=paths.firstObject;
        NSString *ext=path.pathExtension.lowercaseString;
        // Transport streams stay in PLAYER. TypeScript can be opened explicitly in Reader.
        if([@[@"md",@"markdown",@"jsx",@"sh",@"toml",@"sql",@"swift",@"rb",@"ini",@"yml",@"c",@"yaml",@"go",@"tsx",@"json",@"py",@"rs",@"js",@"css",@"txt"] containsObject:ext]){
            if(reading.hidden)[self showBook:path];
            [reading openDocumentPath:path];
            return;
        }
    }
#endif
    [self importPaths:paths folder:folder append:NO];
}
-(void)importPaths:(NSArray*)paths folder:(BOOL)folder append:(BOOL)append{
    NSUInteger token=++scanID;
    [self notice:folder?@"Adding folder…":@"Opening…"];
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED,0),^{
        NSArray *rows=inspectPaths(paths,folder);
        dispatch_async(dispatch_get_main_queue(),^{
            if(token!=self->scanID||!self->attached)return;
#ifdef TF_R3J
            if(folder&&rows.count)[self rememberFolder:paths.firstObject];
#endif
            if(!rows.count){[self notice:@"Unavailable, unsupported or over limit"];return;}
            Shelf *s=self->shelf;
            NSArray *keys=[s registerRows:rows];
            if(append){
                s.data[@"queue"]=[uniqueItems([s.data[@"queue"] arrayByAddingObjectsFromArray:keys]) mutableCopy];
                if([self persist]){[self refreshQueue];[self rebuildSections:0];}
            }else if(folder){
                s.data[@"media"]=[uniqueItems([s.data[@"media"] arrayByAddingObjectsFromArray:keys]) mutableCopy];
                if([self persist])[self rebuildSections:1];
            }else{
                s.data[@"queue"]=[keys mutableCopy];
                if([self persist]){
                    [self hideShelf];[self installQueue:keys start:0];
                }else{self->queueKeys=nil;self->files=[rows valueForKey:@"filePath"];[self load:0];}
            }
        });
    });
}
-(void)playRow:(id)sender{
    NSString *k=[self selection];if(!k)return;
    if(![shelf row:k]){[self notice:@"Unavailable · reconnect source"];return;}
    NSArray *keys=sections.indexOfSelectedItem==0?[shelf.data[@"queue"] copy]:[shown copy];
    shelf.data[@"queue"]=[keys mutableCopy];
    if(![self persist])return;
    [self hideShelf];[self installQueue:keys start:[keys indexOfObject:k]];
}
-(void)refreshQueue{
    NSArray *keys=shelf.data[@"queue"];
    NSUInteger i=currentKey?[keys indexOfObject:currentKey]:NSNotFound;
    if(i==NSNotFound){
        if(currentKey){queueKeys=@[currentKey];files=@[files[index]];index=0;}
#ifdef TF_R3G
        [self syncAudio:nil];
#endif
        return;
    }
    NSMutableArray *paths=[NSMutableArray array];
    for(NSString *k in keys)[paths addObject:[shelf row:k][@"filePath"]?:@""];
    queueKeys=[keys copy];files=paths;index=i;
#ifdef TF_R3G
    [self syncAudio:nil];
#endif
}
-(void)toggleFavorite:(NSString*)key{
    if(!key)return;
    NSMutableArray *a=shelf.data[@"favorites"];
    if([a containsObject:key])[a removeObject:key];else [a addObject:key];
    [self persist];
}
-(void)shelfButton:(NSControl*)sender{
    NSString *key=[self selection];
    NSInteger action=sender.tag,cat=sections.indexOfSelectedItem;
    if(action==8){[self hideShelf];return;}
    if(action==7){[self more:sender];return;}
    if(action==6){
        NSOpenPanel *p=[NSOpenPanel openPanel];p.canChooseDirectories=YES;p.canChooseFiles=NO;
        [p beginSheetModalForWindow:window completionHandler:^(NSModalResponse r){
            if(r==NSModalResponseOK)[self openPaths:@[p.URL.path] folder:YES];
        }];return;
    }
    if(!key){[self notice:@"Select a row"];return;}
    if(action==0){[self playRow:nil];return;}
    if(action==1){[self toggleFavorite:key];return;}
    if(action==2){
        if(![shelf.data[@"queue"] containsObject:key])[shelf.data[@"queue"] addObject:key];
    }else{
        if(cat==1){[self notice:@"Library files are kept on disk"];return;}
        NSMutableArray *items=(NSMutableArray*)[self sectionItems];
        if(action==5)[items removeObject:key];
        else{
            if((cat!=0&&cat<4)||order.indexOfSelectedItem||search.stringValue.length){[self notice:@"Move in original queue or playlist order"];return;}
            NSInteger at=[items indexOfObject:key],to=at+(action==3?-1:1);
            if(to<0||to>=items.count)return;
            [items exchangeObjectAtIndex:at withObjectAtIndex:to];
        }
    }
    if([self persist]&&(cat==0||action==2))[self refreshQueue];
}
-(void)saveList:(NSString*)name target:(NSMutableDictionary*)target fromQueue:(BOOL)seed{
    name=[name stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
    if(!name.length||name.length>80){[self notice:@"Use 1–80 characters"];return;}
    if(target)target[@"name"]=name;
    else{
        NSMutableArray *ids=seed?[shelf.data[@"queue"] mutableCopy]:[NSMutableArray array];
        NSString *uuid=[[NSUUID.UUID.UUIDString stringByReplacingOccurrencesOfString:@"-" withString:@""] lowercaseString];
        [shelf.data[@"playlists"] addObject:[@{@"name":name,@"id":uuid,@"ids":ids} mutableCopy]];
    }
    if([self persist])[self rebuildSections:target?sections.indexOfSelectedItem:3+[shelf.data[@"playlists"] count]];
}
-(void)listAction:(NSMenuItem*)item{
    NSInteger op=item.tag;
    NSMutableDictionary *p=[self playlist];
    if(op==6){
        NSOpenPanel *panel=[NSOpenPanel openPanel];panel.allowsMultipleSelection=YES;
        [panel beginSheetModalForWindow:window completionHandler:^(NSModalResponse result){
            if(result==NSModalResponseOK)[self importPaths:[panel.URLs valueForKey:@"path"] folder:NO append:YES];
        }];return;
    }
    if(op<3){
        NSAlert *a=[NSAlert new];a.messageText=op==2?@"Rename Playlist":@"New Playlist";
        NSTextField *f=[[NSTextField alloc]initWithFrame:NSMakeRect(0,0,260,24)];
        f.stringValue=op==2?p[@"name"]:@"";a.accessoryView=f;
        [a addButtonWithTitle:@"Save"];[a addButtonWithTitle:@"Cancel"];a.window.initialFirstResponder=f;
        [a beginSheetModalForWindow:window completionHandler:^(NSModalResponse r){
            if(r==NSAlertFirstButtonReturn)[self saveList:f.stringValue target:op==2?p:nil fromQueue:op==1];
        }];return;
    }
    if(op==3||op==4){
        NSAlert *a=[NSAlert new];a.messageText=op==3?@"Delete this playlist?":@"Clear recent files?";
        a.informativeText=@"Media files will stay on disk.";
        [a addButtonWithTitle:op==3?@"Delete":@"Clear"];[a addButtonWithTitle:@"Cancel"];
        [a beginSheetModalForWindow:window completionHandler:^(NSModalResponse r){
            if(r!=NSAlertFirstButtonReturn)return;
            if(op==3)[self->shelf.data[@"playlists"] removeObject:p];
            else [self->shelf.data[@"recent"] removeAllObjects];
            if([self persist])[self rebuildSections:op==3?0:2];
        }];return;
    }
    if(op==5){
        NSString *key=[self selection];
        NSMutableArray *list=item.representedObject[@"ids"];
        if(key&&![list containsObject:key]){[list addObject:key];[self persist];}
    }
}
-(void)more:(NSControl*)sender{
    NSMenu *m=[NSMenu new];m.autoenablesItems=NO;
    NSInteger i=0;
    for(NSString *title in @[@"New Playlist…",@"Save Queue as Playlist…",@"Rename Playlist…",@"Delete Playlist…",@"Clear Recent Files…"]){
        NSMenuItem *it=[m addItemWithTitle:title action:@selector(listAction:) keyEquivalent:@""];
        it.target=self;it.tag=i;it.enabled=(i!=2&&i!=3)||[self playlist]!=nil;i++;
    }
#ifdef TF_R3J
    NSMenuItem *refresh=[m addItemWithTitle:@"Refresh Library" action:@selector(refreshLibrary:) keyEquivalent:@""];
    refresh.target=self;
#endif
    NSMenuItem *append=[m addItemWithTitle:@"Add Files to Queue…" action:@selector(listAction:) keyEquivalent:@""];
    append.target=self;append.tag=6;
    if([self selection]&&[shelf.data[@"playlists"] count]){
        NSMenu *lists=[NSMenu new];[m addItemWithTitle:@"Add to Playlist" action:nil keyEquivalent:@""].submenu=lists;
        for(NSDictionary *p in shelf.data[@"playlists"]){
            NSMenuItem *it=[lists addItemWithTitle:p[@"name"] action:@selector(listAction:) keyEquivalent:@""];
            it.target=self;it.tag=5;it.representedObject=p;
        }
    }
    [m popUpMenuPositioningItem:nil atLocation:NSZeroPoint inView:sender];
}
