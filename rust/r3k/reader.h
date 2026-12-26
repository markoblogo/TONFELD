extern char *tf_book(const char*,const char*,const char*);
@interface BookPane:NSView
@property NSString *profile,*bookKey;
@property NSMutableDictionary *prefs;
@property NSPopUpButton *books,*fonts;
@property NSStepper *sizeStep,*speed;
@property NSButton *run;
@property NSTextField *word,*speedText,*hint;
@property NSTextView *page;
@property NSScrollView *scroll;
@property NSTimer *pulse;
@property NSArray<NSValue*> *ranges;
@property NSInteger cursor;
@property NSUInteger generation;
@property BOOL busy;
@end
#include "../r6a1/legacy.h"
@implementation BookPane
#include "../r6a1/reader.inc"
-(NSButton*)button:(NSString*)name at:(CGFloat)x width:(CGFloat)w action:(SEL)action {
    NSButton *b=[NSButton buttonWithTitle:name target:self action:action];
    b.frame=NSMakeRect(x,NSHeight(self.bounds)-34,w,26);b.autoresizingMask=NSViewMinYMargin;
    [self addSubview:b];return b;
}
-(instancetype)initWithFrame:(NSRect)frame profile:(NSString*)path {
    if(!(self=[super initWithFrame:frame]))return nil;
    self.autoresizingMask=NSViewWidthSizable|NSViewHeightSizable;
    self.wantsLayer=YES;self.layer.backgroundColor=gray(20).CGColor;
    _profile=[path stringByAppendingPathComponent:@"reading.plist"];
    _prefs=[NSMutableDictionary dictionaryWithContentsOfFile:_profile]?:[NSMutableDictionary dictionary];
    [self button:@"Open…" at:5 width:80 action:@selector(folder:)];
    _books=[NSPopUpButton new];_fonts=[NSPopUpButton new];
    _books.frame=NSMakeRect(85,NSHeight(frame)-34,NSWidth(frame)-165,26);
    _books.autoresizingMask=NSViewMinYMargin|NSViewWidthSizable;
    _books.target=self;_books.action=@selector(openBook:);[self addSubview:_books];
    _fonts.frame=NSMakeRect(6,5,117,26);
    [_fonts addItemsWithTitles:@[@"Georgia",@"Helvetica",@"Menlo"]];
    [_fonts selectItemAtIndex:MAX(0,MIN(2,[_prefs[@"font"] integerValue]))];
    _fonts.target=self;_fonts.action=@selector(style:);[self addSubview:_fonts];
    _sizeStep=[NSStepper new];_speed=[NSStepper new];
    for(NSStepper *s in @[_sizeStep,_speed]){
        BOOL size=s==_sizeStep;s.frame=NSMakeRect(size?125:259,5,18,26);
        s.minValue=size?14:100;s.maxValue=size?34:1000;s.increment=size?1:25;
        s.integerValue=[_prefs[size?@"size":@"speed"] integerValue]?:(size?20:350);
        s.valueWraps=NO;s.target=self;s.action=@selector(style:);s.toolTip=size?@"Text size":@"Words per minute";[self addSubview:s];
    }
    _speedText=[NSTextField labelWithString:@""];_speedText.frame=NSMakeRect(150,9,108,19);[self addSubview:_speedText];
    _run=[self button:@"Speed Read" at:0 width:116 action:@selector(toggle:)];
    _run.frame=NSMakeRect(287,4,116,27);_run.autoresizingMask=0;_run.enabled=NO;
    _scroll=[[NSScrollView alloc]initWithFrame:NSMakeRect(10,38,NSWidth(frame)-20,NSHeight(frame)-80)];
    _scroll.hasVerticalScroller=YES;_scroll.autoresizingMask=NSViewWidthSizable|NSViewHeightSizable;
    _page=[[NSTextView alloc]initWithFrame:_scroll.contentView.bounds];_page.editable=NO;
    _page.textContainerInset=NSMakeSize(16,12);_page.backgroundColor=gray(17);_page.textColor=gray(225);
    _page.verticallyResizable=YES;_page.autoresizingMask=NSViewWidthSizable;_page.textContainer.widthTracksTextView=YES;
    _page.maxSize=NSMakeSize(CGFLOAT_MAX,CGFLOAT_MAX);_scroll.documentView=_page;[self addSubview:_scroll];
    _word=[NSTextField labelWithString:@""];_word.alignment=NSTextAlignmentCenter;_word.textColor=lime();
    _word.frame=NSMakeRect(10,NSMidY(frame)-28,NSWidth(frame)-20,56);
    _word.autoresizingMask=NSViewWidthSizable|NSViewMinYMargin|NSViewMaxYMargin;_word.hidden=YES;[self addSubview:_word];
    _page.string=@"Open a text file or folder.";[self style:nil];
    return self;
}
-(void)style:(id)sender {
    _prefs[@"font"]=@(_fonts.indexOfSelectedItem);_prefs[@"size"]=@(_sizeStep.integerValue);_prefs[@"speed"]=@(_speed.integerValue);
    _page.font=[NSFont fontWithName:_fonts.titleOfSelectedItem size:_sizeStep.integerValue];
    _word.font=[NSFont fontWithName:_fonts.titleOfSelectedItem size:_sizeStep.integerValue+9];
    _speedText.stringValue=[NSString stringWithFormat:@"%ld pt · %ld wpm",_sizeStep.integerValue,_speed.integerValue];
    if(_pulse){[_pulse invalidate];if(_cursor>0)_cursor--;[self play];}
}
-(void)pause {
    if(!_pulse)return;
    [_pulse invalidate];_pulse=nil;_word.hidden=YES;_scroll.hidden=NO;_run.title=@"Speed Read";
    if(_cursor>0)_cursor--;
    if(_cursor<_ranges.count){NSRange r=_ranges[_cursor].rangeValue;_page.selectedRange=r;[_page scrollRangeToVisible:r];}
}
-(void)saveBook {
    [self pause];
    if(_bookKey){
        NSUInteger n=_page.selectedRange.length&&NSLocationInRange(_page.selectedRange.location,[_page.layoutManager characterRangeForGlyphRange:[_page.layoutManager glyphRangeForBoundingRect:_page.visibleRect inTextContainer:_page.textContainer] actualGlyphRange:NULL])?_page.selectedRange.location:[_page characterIndexForInsertionAtPoint:NSMakePoint(20,NSMinY(_page.visibleRect)+16)];
        _prefs[_bookKey]=@(MIN(n,_page.string.length));
    }
    if(![_prefs writeToFile:_profile atomically:YES])_speedText.stringValue=@"Save failed";
}
-(void)play {
    _word.hidden=NO;_scroll.hidden=YES;_run.title=@"Pause";
    _pulse=[NSTimer scheduledTimerWithTimeInterval:60./_speed.integerValue repeats:YES block:^(NSTimer *t){
        if(self.cursor>=self.ranges.count){[self pause];return;}
        self.word.stringValue=[self.page.string substringWithRange:self.ranges[self.cursor++].rangeValue];
    }];
    [_pulse fire];
}
-(void)toggle:(id)sender {
    if(_pulse){[self pause];return;}
    if(!_ranges.count)return;
    [self saveBook];NSUInteger pos=[_prefs[_bookKey] unsignedIntegerValue];
    _cursor=0;while(_cursor+1<_ranges.count&&_ranges[_cursor+1].rangeValue.location<=pos)_cursor++;
    [self play];
}
-(void)folder:(id)sender {
    NSOpenPanel *p=NSOpenPanel.openPanel;p.canChooseDirectories=YES;p.canChooseFiles=YES;
    [p beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse result){
        if(result!=NSModalResponseOK)return;
        if(p.URL.hasDirectoryPath)[self fetch:p.URL.path file:@"" identity:@""];
        else [self openDocumentPath:p.URL.path];
    }];
}
-(void)openDocumentPath:(NSString*)path {
    [self fetch:path.stringByDeletingLastPathComponent file:path.lastPathComponent identity:@""];
}
-(void)openBook:(id)sender{
    if(_books.titleOfSelectedItem)[self fetch:_prefs[@"root"] file:_books.titleOfSelectedItem identity:_prefs[@"id"]];
}
-(void)fetch:(NSString*)root file:(NSString*)name identity:(NSString*)identity {
    [self saveBook];NSUInteger token=++_generation;_busy=YES;_run.enabled=NO;_bookKey=nil;_ranges=nil;
    _page.string=@"Loading…";
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED,0),^{
        // Normalize macOS directory aliases (/var, /tmp) off the main thread.
        // Leave the final filename untouched for Rust's O_NOFOLLOW check.
        char resolved[PATH_MAX];
        NSString *directory=root;
        if(!identity.length && realpath(root.fileSystemRepresentation,resolved))
            directory=[NSFileManager.defaultManager stringWithFileSystemRepresentation:resolved length:strlen(resolved)];
        char *data=tf_book(directory.fileSystemRepresentation,name.UTF8String,identity.UTF8String);
        NSDictionary *v=data?decodeData([NSData dataWithBytes:data length:strlen(data)]):nil;
        if(data)tf_free(data);
        NSString *text=v[@"text"];
        NSString *snapshot=[self.profile.stringByDeletingLastPathComponent stringByAppendingPathComponent:@"reader.json"];
        NSDictionary *old=text?legacyBook(snapshot,v):nil;
        NSMutableArray *words=[NSMutableArray array];
        if(text){
            NSRegularExpression *re=[NSRegularExpression regularExpressionWithPattern:@"\\S+" options:0 error:nil];
            [re enumerateMatchesInString:text options:0 range:NSMakeRange(0,text.length) usingBlock:^(NSTextCheckingResult *r,NSMatchingFlags f,BOOL *stop){
                if(words.count>=250000){*stop=YES;[words removeAllObjects];}else [words addObject:[NSValue valueWithRange:r.range]];
            }];
        }
        dispatch_async(dispatch_get_main_queue(),^{
            if(token!=self.generation)return;
            self.busy=NO;
            if(!v){self.page.string=@"Cannot read file. Choose supported text up to 8 MiB (UTF-8 or Windows-1251).";return;}
            if(!name.length){
                self.prefs[@"root"]=directory;self.prefs[@"id"]=v[@"id"];
                [self.books removeAllItems];[self.books addItemsWithTitles:[v[@"files"] sortedArrayUsingSelector:@selector(localizedStandardCompare:)]];
                if(!self.books.numberOfItems){self.page.string=@"No supported text files.";return;}
                if(self.prefs[@"last"]&&[self.books.itemTitles containsObject:self.prefs[@"last"]])[self.books selectItemWithTitle:self.prefs[@"last"]];
                [self openBook:nil];return;
            }
            if(!identity.length){
                self.prefs[@"root"]=directory;self.prefs[@"id"]=v[@"id"];
                [self.books removeAllItems];[self.books addItemWithTitle:name];
            }
            self.bookKey=v[@"key"];self.prefs[@"last"]=name;self.page.string=text;self.ranges=words;
            if(old&&!self.prefs[self.bookKey]){
                self.prefs[self.bookKey]=old[@"position"];
                if([old[@"mark"] isKindOfClass:NSNumber.class])
                    self.prefs[[@"mark-" stringByAppendingString:self.bookKey]]=old[@"mark"];
                if(![self.prefs writeToFile:self.profile atomically:YES])self.hint.stringValue=@"Import failed";
            }
            [self style:nil];self.run.enabled=words.count>0;
            NSUInteger pos=MIN(text.length,[self.prefs[self.bookKey] unsignedIntegerValue]);
            self.page.selectedRange=NSMakeRange(pos,0);[self.page scrollRangeToVisible:self.page.selectedRange];
        });
    });
}
@end
