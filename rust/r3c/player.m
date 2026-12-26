#ifdef TF_R3J
#import <MediaPlayer/MPRemoteCommandCenter.h>
#import <MediaPlayer/MPRemoteCommand.h>
#import <MediaPlayer/MPRemoteCommandEvent.h>
#import <MediaPlayer/MPNowPlayingInfoCenter.h>
// MPMediaItem also imports the unavailable macOS MPMediaEntity subscript.
extern NSString * const MPMediaItemPropertyTitle;
extern NSString * const MPMediaItemPropertyArtist;
extern NSString * const MPMediaItemPropertyPlaybackDuration;
#import <ImageIO/ImageIO.h>
#endif
#import "transport.h"
#import "widgets.h"
#include <locale.h>
#ifdef TF_R3I
#import "../r3i/rail.h"
#endif
#ifdef TF_R3E
#import "../r3e/places.h"
#endif
#ifdef TF_R3D
#import "../r3d/tracks.h"
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#include <fcntl.h>
#include <sys/stat.h>
#include <unistd.h>
#endif

static NSString *clockText(double seconds){
    long n=MAX(0,(long)seconds);
    return n>=3600?[NSString stringWithFormat:@"%ld:%02ld:%02ld",n/3600,n/60%60,n%60]:
        [NSString stringWithFormat:@"%02ld:%02ld",n/60,n%60];
}
enum {Browse=10,Prev,Back,Play,Forward,Next,Halt,Rate,Sound,Mini,Full,Queue,Go,Position,Gain,Tracks,Places};
#ifdef TF_R3F
#import "../r3f/store.h"
#endif
#ifdef TF_R3K
#import "../r3k/reader.h"
#endif
#ifdef TF_R6A2
#import "../r6a2/vinyl.h"
extern NSDictionary *tfCaption(NSInteger);
#endif
#ifdef TF047_NETWORK
#import "../network/Pane.h"
#import "../network/Relay.h"
#endif
@interface Shell:NSObject<NSApplicationDelegate,NSWindowDelegate,NSTextFieldDelegate,NSTableViewDelegate,NSTableViewDataSource> {
#ifdef TF_R3F
#ifdef TF_R3G
#ifdef TF_R3H
#ifdef TF_R3I
#ifdef TF_R3J
#ifdef TF_R3K
    BookPane *reading;
    NSMenu *sourceMenu;
    NSButton *localSource;
    NSTask *service,*browserQA;
    NSStatusItem *radioStatus;
    BOOL readerMini;
#endif
    NSMutableArray *remoteTargets;
    NSDictionary *published;
    NSInteger lastSecond;
    NSUInteger coverTicket;
    NSImageView *coverView;
    NSArray *formatBatch;
    NSSet *offline;
#endif
    BOOL looping,exportBusy,previewBusy;
    double hoverAt;
    NSUInteger hoverSerial;
    NSImageView *thumb;
    NSTimer *hoverTimer;
    CutRail *cuts;
#endif
    BOOL floatingVideo,pinVideo;
    NSRect savedFrame;
    KeyButton *returnButton;
    double zoomStops,ratio;
    int angle;
    BOOL fillVideo;
#endif
    NSPanel *rack;
    NSPopUpButton *presetBox,*gainBox,*deviceBox;
    NSButton *equalize,*continuous;
    NSMutableArray<NSSlider*> *bands;
    NSMutableArray<NSTextField*> *levels;
    NSString *audioPath,*preferred,*route;
    NSArray *custom;
    double devicePoll;
#endif
    Shelf *shelf;
    NSView *board;
    NSPopUpButton *sections,*order;
    NSSearchField *search;
    NSTableView *table;
    NSTextField *tally;
    NSArray *shown,*queueKeys;
    NSString *currentKey;
    BOOL returnMini,recorded;
    NSUInteger scanID;
#endif
    NSWindow *window;
    NSView *screen;
    Deck *deck;
    NSMutableDictionary<NSNumber*,KeyButton*> *buttons;
    NSTextField *track,*info,*end,*vol,*entry,*status;
    Rail *seek,*gain;
#ifdef TF_R6A2
    TFVinyl *vinyl;
    BOOL showVinyl,publishing,apiVerified;
    NSTask *integrationTask;
    NSPipe *events;
    double nextPublish;
#endif
    BOOL repeatQueue;
    NSTimer *sleepAlarm;
    NSArray<NSString*> *files;
    NSInteger index;
#ifdef TF047_NETWORK
    TFNetworkPane *networkPane;
    NSString *networkDir;
    BOOL networkMini;
#endif
    BOOL attached,compact,transition,advanced,testing,fitNext;
    NSRect normal;
    NSTimer *timer;
    Playback state;
    NSString *quickTimeInput;
#ifdef TF_R3E
    BOOL profileOK,bound,available,gif;
    double deferSnapshotUntil,seekUntil,seekTarget,lastFlush,messageUntil;
    NSString *message;
#endif
    NSUInteger revision;
    int phase;
    double start,lastMotion;
}
@end
@implementation Shell
#ifdef TF_R6A2
#include "../r6a2/integrations.inc"
#endif
-(NSTextField*)label:(CGFloat)font color:(NSColor*)color{
    NSTextField *l=[NSTextField labelWithString:@""];
    l.font=[NSFont monospacedSystemFontOfSize:font weight:NSFontWeightMedium];
    l.textColor=color;l.lineBreakMode=NSLineBreakByTruncatingMiddle;
    [deck addSubview:l];return l;
}
-(Rail*)rail:(int)op name:(NSString*)name{
    Rail *s=[Rail new];
#ifdef TF_R3I
    if(op==Position){cuts=[CutRail new];s=cuts;cuts.leftTime=cuts.rightTime=-1;}
#endif
    s.cell=[RailCell new];s.minValue=0;s.maxValue=100;
    s.target=self;s.action=@selector(action:);s.tag=op;s.continuous=YES;
    s.toolTip=name;[s setAccessibilityLabel:name];[deck addSubview:s];return s;
}
-(void)layout {
    CGFloat w=NSWidth(deck.bounds);
    status.frame=NSMakeRect(148,96,w-236,16);
#ifdef TF_R3E
    status.frame=NSMakeRect(148,96,w-248,16);
#ifdef TF_R3G
    status.frame=NSMakeRect(148,96,w-278,16);
#ifdef TF_R3H
    status.frame=NSMakeRect(148,96,w-308,16);
#ifdef TF_R3I
    status.frame=NSMakeRect(148,96,w-338,16);
#ifdef TF_R3K
    localSource.frame=NSMakeRect(146,94,50,20);
    status.frame=NSMakeRect(198,96,w-418,16);
    buttons[@96].frame=NSMakeRect(w-214,95,27,19);
#endif
    buttons[@97].frame=NSMakeRect(w-184,95,27,19);
#endif
    buttons[@98].frame=NSMakeRect(w-154,95,27,19);
#endif
    buttons[@99].frame=NSMakeRect(w-124,95,27,19);
#endif
    buttons[@(Places)].frame=NSMakeRect(w-94,95,27,19);
#endif
    buttons[@(Mini)].frame=NSMakeRect(w-64,95,27,19);
    buttons[@(Full)].frame=NSMakeRect(w-34,95,27,19);
    track.frame=NSMakeRect(12,66,w-128,17);
    info.frame=NSMakeRect(12,50,w-128,14);
    buttons[@(Go)].frame=entry.frame=NSMakeRect(w-107,65,95,19);
    end.frame=NSMakeRect(w-107,50,95,14);
    seek.frame=NSMakeRect(5,28,w-10,19);
    CGFloat step=w<490?26:32;
    for(int i=Browse;i<=Halt;i++) buttons[@(i)].frame=NSMakeRect(6+(i-Browse)*step,5,step-2,22);
    buttons[@(Queue)].frame=NSMakeRect(6+7*step,5,step-2,22);
    CGFloat x=6+8*step;
    buttons[@(Rate)].frame=NSMakeRect(x+4,5,45,22);
    buttons[@(Sound)].frame=NSMakeRect(x+53,5,25,22);
    vol.frame=NSMakeRect(w-42,9,38,14);
    gain.frame=NSMakeRect(x+81,6,w-x-126,20);
#ifdef TF_R3D
    buttons[@(Tracks)].frame=NSMakeRect(x+53,5,27,22);
    buttons[@(Sound)].frame=NSMakeRect(x+83,5,25,22);
    gain.frame=NSMakeRect(x+111,6,w-x-156,20);
#endif
    deck.needsDisplay=YES;
}
-(void)windowDidResize:(NSNotification*)n{[self layout];}
-(void)showDeck:(BOOL)show {
#ifdef TF_R3I
    if(!show)[self thumbnailAt:-1];
#endif
    if(deck.hidden==!show)return;
    deck.hidden=!show;
    NSRect area=window.contentView.bounds;
    if(show)area.size.height=MAX(0,area.size.height-116);
    screen.frame=area;
}
#ifdef TF_R3H
-(void)windowWillEnterFullScreen:(NSNotification*)n{
    if(floatingVideo)[self leavePip];
    window.level=NSNormalWindowLevel;
}
#endif
-(void)windowWillExitFullScreen:(NSNotification*)n{[self showDeck:YES];}
-(void)windowDidEnterFullScreen:(NSNotification*)n{
    transition=NO;lastMotion=NSProcessInfo.processInfo.systemUptime;[self layout];
}
-(void)windowDidExitFullScreen:(NSNotification*)n{
#ifdef TF_R3H
    if(pinVideo)window.level=NSFloatingWindowLevel;
#endif
    transition=NO;[self layout];
}
-(void)windowDidFailToEnterFullScreen:(NSWindow*)w{transition=NO;}
-(void)windowDidFailToExitFullScreen:(NSWindow*)w{transition=NO;}
-(BOOL)full{return !!(window.styleMask&NSWindowStyleMaskFullScreen);}
#ifdef TF_R3H
#include "../r3h/picture.inc"
#endif
-(void)mini {
#ifdef TF_R3H
    if(floatingVideo)[self leavePip];
#endif
    if(self.full||transition)return;
#ifdef TF_R3F
    if(board&&!board.hidden){board.hidden=YES;returnMini=NO;}
#endif
#ifdef TF_R3I
    [self thumbnailAt:-1];
#endif
    compact=!compact;
    if(compact){
        normal=window.frame;
        window.contentMinSize=NSMakeSize(420,116);
        window.contentMaxSize=NSMakeSize(10000,116);
        screen.hidden=YES;
        [window setFrame:NSMakeRect(normal.origin.x,NSMaxY(normal)-116,MIN(510,NSWidth(normal)),116) display:YES];
    }else{
        window.contentMaxSize=NSMakeSize(10000,10000);
        window.contentMinSize=NSMakeSize(420,280);
        normal.origin=NSMakePoint(NSMinX(window.frame),NSMaxY(window.frame)-NSHeight(normal));
        [window setFrame:[window constrainFrameRect:normal toScreen:window.screen] display:YES];
        screen.hidden=NO;
    }
    buttons[@(Mini)].glyph=compact?@"rectangle.expand.vertical":@"rectangle.compress.vertical";
    buttons[@(Mini)].needsDisplay=YES;
}
#ifdef TF_R3F
#include "../r3f/panel.inc"
#include "../r3f/probe.inc"
#endif
#ifdef TF_R3G
#include "../r3g/rack.inc"
#endif
#ifdef TF_R3I
#include "../r3i/tools.inc"
#endif
#ifdef TF_R3K
#include "../r3k/routes.inc"
#endif
-(void)load:(NSInteger)i {
#ifdef TF047_NETWORK
    [self closeNetwork];
#endif

#ifdef TF_R3K
    if(service.running){[self notice:@"Return from online playback first"];return;}
    [self closeBook:nil];
#endif
    if(!attached||i<0||i>=(NSInteger)files.count)return;
#ifdef TF_R3F
    if(![files[i] length]){[self notice:@"Unavailable · reconnect drive"];return;}
#endif
#ifdef TF_R3E
#ifdef TF_R3H
    if(floatingVideo)[self leavePip];
#ifdef TF_R3I
    [self resetCuts];
#endif
    [self pictureAction:@"Reset Picture"];
#endif
    quickTimeInput=nil;[self savePlaces];bound=available=NO;deferSnapshotUntil=seekUntil=messageUntil=0;
#endif
#ifdef TF_R3F
    currentKey=queueKeys[i];recorded=NO;
    if(currentKey)tf_expect([shelf expected:currentKey].UTF8String);
#endif
    revision++;index=i;advanced=NO;fitNext=YES;state=(Playback){0};
    track.stringValue=files[i].lastPathComponent;track.toolTip=files[i];
    video_open(files[i].fileSystemRepresentation);
}
-(void)application:(NSApplication*)app openFiles:(NSArray<NSString*>*)paths{
    if(!paths.count){[app replyToOpenOrPrint:NSApplicationDelegateReplyFailure];return;}
#ifdef TF_R3F
    if(attached)[self openPaths:paths folder:NO];else files=[paths copy];
#else
    files=[paths copy];[self load:0];
#endif
    [app replyToOpenOrPrint:NSApplicationDelegateReplySuccess];
}
-(void)choose:(NSMenuItem*)item{
    if(item.representedObject)setValue(Speed,[item.representedObject doubleValue]);
    else [self load:item.tag];
}
#ifdef TF_R3D
#include "../r3d/menu.inc"
#endif
#ifdef TF_R3E
#include "../r3e/places.inc"
#include "../r3e/probe.inc"
#else
-(void)go:(double)t{setValue(Seek,t);}
#endif
-(void)action:(NSControl*)sender{
    switch(sender.tag){
#ifdef TF_R3D
#ifdef TF_R3E
        case Places:[[self placesMenu] popUpMenuPositioningItem:nil atLocation:NSZeroPoint inView:sender];break;
#endif
        case Tracks:[[self trackMenu] popUpMenuPositioningItem:nil atLocation:NSZeroPoint inView:sender];break;
#endif
        case Browse:{
            NSOpenPanel *p=[NSOpenPanel openPanel];p.allowsMultipleSelection=YES;p.canChooseDirectories=NO;
            [p beginSheetModalForWindow:window completionHandler:^(NSModalResponse result){
                if(result==NSModalResponseOK){
#ifdef TF_R3F
                    [self openPaths:[p.URLs valueForKey:@"path"] folder:NO];
#else
                    self->files=[p.URLs valueForKey:@"path"];[self load:0];
#endif
                }
            }];break;}
        case Prev:[self load:index-1];break;
        case Next:[self load:repeatQueue&&index+1==files.count?0:index+1];break;
        case Back:case Forward:[self stepSeconds:sender.tag==Back?-5:5];break;
        case Play:
#ifdef TF_R3F
            if(!files.count){[self installQueue:shelf.data[@"queue"] start:0];break;}
#endif
            if(state.eof){setValue(Seek,0);setValue(Pause,0);}else setValue(Pause,!state.paused);break;
        case Halt:
#ifdef TF_R3I
            if(looping)[self setRepeat:NO];
#endif
#ifdef TF_R3E
            if(available){places_op(Progress,0);[self savePlaces];}
            seekUntil=NSProcessInfo.processInfo.systemUptime+3;seekTarget=0;
#endif
            setValue(Stop,0);break;
        case Sound:setValue(Mute,!state.muted);break;
        case Gain:setValue(Volume,gain.doubleValue);break;
        case Position:
            buttons[@(Go)].title=clockText(seek.doubleValue);
            if(!seek.dragging)[self go:seek.doubleValue];
            break;
        case Go:
            quickTimeInput=nil;entry.stringValue=clockText(state.time);entry.hidden=NO;buttons[@(Go)].hidden=YES;
            [window makeFirstResponder:entry];[entry selectText:nil];break;
        case Mini:[self mini];break;
        case Full:
            if(!transition){if(compact)[self mini];transition=YES;[window toggleFullScreen:nil];} break;
#ifdef TF_R3F
        case Queue:[self showShelf];break;
#else
        case Queue:
#endif
        case Rate:{
            BOOL speeds=sender.tag==Rate;
            NSMenu *menu=[NSMenu new];
            NSArray *items=speeds?@[@.25,@.5,@.75,@1,@1.25,@1.5,@2,@3,@4]:files;
            for(NSUInteger i=0;i<items.count;i++){
                id value=items[i];
                NSMenuItem *m=[menu addItemWithTitle:speeds?[NSString stringWithFormat:@"%@×",value]:[value lastPathComponent] action:@selector(choose:) keyEquivalent:@""];
                m.target=self;m.tag=i;if(speeds)m.representedObject=value;
                m.state=(speeds?fabs([value doubleValue]-state.speed)<.001:i==index)?NSControlStateValueOn:NSControlStateValueOff;
            }
            [menu popUpMenuPositioningItem:nil atLocation:NSMakePoint(0,0) inView:sender];break;}
    }
}
-(double)transportTime{
#ifdef TF_R3E
    if(seekUntil>NSProcessInfo.processInfo.systemUptime)return seekTarget;
#endif
    return state.time;
}
-(void)stepSeconds:(NSInteger)delta{
    if(state.ready&&state.duration>0)[self go:MIN(state.duration,MAX(0,self.transportTime+delta))];
}
-(void)controlTextDidEndEditing:(NSNotification*)n{
    entry.hidden=YES;buttons[@(Go)].hidden=NO;
    if([n.userInfo[@"NSTextMovement"] integerValue]!=NSReturnTextMovement)return;
    [self submitTime:entry.stringValue];
}
-(void)submitTime:(NSString*)s{
    BOOL relative=[s hasPrefix:@"+"]||[s hasPrefix:@"-"];
    NSArray *parts=[(relative?[s substringFromIndex:1]:s) componentsSeparatedByString:@":"];
    if(parts.count>3)return;
    double t=0;int i=0;
    for(NSString *part in parts){
        if(!part.length||[part rangeOfCharacterFromSet:NSCharacterSet.decimalDigitCharacterSet.invertedSet].location!=NSNotFound||(i++&&part.integerValue>=60)){NSBeep();return;}
        t=t*60+part.doubleValue;
    }
    if(relative)t=self.transportTime+([s hasPrefix:@"-"]?-t:t);
    [self go:MIN(state.duration,MAX(0,t))];
}
#ifdef TF_R3J
#include "../r3j/system.inc"
#endif
-(void)refresh {
#ifdef TF047_NETWORK
    if(networkPane)return;
#endif

#ifdef TF_R3E
    // Keep the main queue available for the render callback during a paused seek.
    // snapshot() issues synchronous libmpv property reads.
    if(state.paused&&NSProcessInfo.processInfo.systemUptime<deferSnapshotUntil)return;
#endif
    state=snapshot();
#ifdef TF_R3J
#ifdef TF_R3K
    if(service.running){
        if(!state.paused&&state.ready)setValue(Pause,1);
        return;
    }
#endif
#ifdef TF_R6A2
    [self publishLocal];
    vinyl.hidden=!(showVinyl&&state.ready&&!state.video&&!compact);
    if(!vinyl.hidden){
        vinyl.frame=screen.frame;vinyl.seconds=state.time;
        vinyl.level=state.paused?0:MAX(0,tfMeter());vinyl.needsDisplay=YES;
    }
#endif
    [self updateRemote];
#endif
#ifdef TF_R3H
#ifdef TF_R3I
    buttons[@97].enabled=state.ready&&state.duration>0;
    buttons[@97].lit=looping;buttons[@97].needsDisplay=YES;
#endif
    buttons[@98].enabled=state.video&&state.ready;
    if(floatingVideo&&state.ready&&!state.video)[self leavePip];
#endif
#ifdef TF_R3G
    if((rack.visible||![preferred isEqual:@"auto"])&&NSProcessInfo.processInfo.systemUptime>devicePoll){
        devicePoll=NSProcessInfo.processInfo.systemUptime+2;[self routes];
    }
#endif
#ifdef TF_R3E
    [self follow];
    buttons[@(Places)].enabled=state.ready&&state.duration>0;
#endif
#ifdef TF_R3F
    if(currentKey&&!recorded&&state.ready&&!state.paused&&state.time>0&&state.duration>0){
        recorded=YES;
        if(![shelf played:currentKey])[self notice:@"History not saved"];
        if(!board.hidden)[self filterShelf:nil];
    }
    if(self.full&&!transition&&board.hidden){
#else
    if(self.full&&!transition){
#endif
        BOOL idle=NSProcessInfo.processInfo.systemUptime-lastMotion>2;
        BOOL activeControls=quickTimeInput||seek.dragging||gain.dragging||!entry.hidden||window.attachedSheet;
        [self showDeck:!idle||activeControls||!state.video||state.paused||!state.ready];
    }
    if(state.eof&&!advanced&&files.count&&(index+1<files.count||repeatQueue)){advanced=YES;[self load:index+1<files.count?index+1:0];return;}
    BOOL on=state.ready;
#ifdef TF_R3F
    if(!board.hidden)fitNext=NO;
#endif
    if(fitNext && on && !transition){
        fitNext=NO;
#ifdef TF_R6A2
        if(!self.full && compact==(state.video||showVinyl))[self mini];
#else
        if(!self.full && compact==state.video)[self mini];
#endif
    }
#ifdef TF_R3K
    NSString *sourcePrefix=@"";
#else
    NSString *sourcePrefix=@"LOCAL  ";
#endif
    status.stringValue=[NSString stringWithFormat:@"%@·  %@%@",sourcePrefix,on?(state.paused?@"PAUSED":@"PLAYING"):@"PLAYER",files.count?[NSString stringWithFormat:@"   %ld/%lu",index+1,files.count]:@""];
    info.stringValue=on?[NSString stringWithFormat:@"%@   ·   %@",state.video?@"VIDEO":@"AUDIO",files[index].pathExtension.uppercaseString]:
        ([window.title hasPrefix:@"TONFELD   /   "]?[window.title substringFromIndex:14]:(files.count?@"Opening…":@"Open a local file   ⌘O"));
#ifdef TF_R3E
#ifdef TF_R3I
    if(cuts.leftTime>=0)info.stringValue=[self cutText];
#endif
    if(messageUntil>NSProcessInfo.processInfo.systemUptime)info.stringValue=message;
#endif
    if(!seek.dragging){
        seek.maxValue=MAX(.01,state.duration);seek.doubleValue=self.transportTime;
        buttons[@(Go)].title=quickTimeInput?[quickTimeInput stringByAppendingString:@"_"]:clockText(self.transportTime);
    }
    end.stringValue=clockText(state.duration);
    seek.enabled=on&&state.duration>0;
    if(!gain.dragging)gain.doubleValue=state.volume;
    vol.stringValue=[NSString stringWithFormat:@"%.0f%%",state.volume];
    buttons[@(Rate)].title=[NSString stringWithFormat:@"%g×",state.speed];
    buttons[@(Play)].glyph=on&&!state.paused&&!state.eof?@"pause.fill":@"play.fill";
    buttons[@(Sound)].glyph=state.muted?@"speaker.slash.fill":@"speaker.wave.2.fill";
    for(int j=Back;j<=Halt;j++)buttons[@(j)].enabled=on;
    buttons[@(Prev)].enabled=index>0;
    buttons[@(Next)].enabled=index+1<files.count||(repeatQueue&&files.count);
    buttons[@(Tracks)].enabled=on;
#ifdef TF_R3F
    if(!files.count&&[shelf.data[@"queue"] count]){
        buttons[@(Play)].enabled=YES;
        track.stringValue=[NSString stringWithFormat:@"Queue  ·  %lu items",[shelf.data[@"queue"] count]];
        if(messageUntil<=NSProcessInfo.processInfo.systemUptime)info.stringValue=@"Space to play   ·   L for library";
    }
    buttons[@(Queue)].enabled=YES;buttons[@(Queue)].lit=!board.hidden;buttons[@(Queue)].needsDisplay=YES;
#else
    buttons[@(Queue)].enabled=files.count>0;
#endif
    buttons[@(Mini)].enabled=!self.full;
    for(NSNumber *k in @[@(Sound),@(Play),@(Mini),@(Full)]){
        KeyButton *b=buttons[k];b.lit=b.tag==Play?on&&!state.paused:b.tag==Mini?compact:b.tag==Full?self.full:state.muted;b.needsDisplay=YES;
    }
}
-(void)windowDidResignKey:(NSNotification*)note{
    if(note.object==window)quickTimeInput=nil;
}
-(NSEvent*)key:(NSEvent*)e {
#ifdef TF047_NETWORK
    if(networkPane){if(e.keyCode==53&&e.window==window){[self closeNetwork];return nil;}return e;}
#endif

#ifdef TF_R3K
    if(!reading.hidden&&!window.attachedSheet){
        if(e.keyCode==53){[self closeBook:nil];return nil;}
        if(e.keyCode==49&&reading.run.enabled){[reading toggle:nil];return nil;}
        return e;
    }
#endif
    if(window.attachedSheet||!entry.hidden||!window.keyWindow){quickTimeInput=nil;return e;}
    // G accepts timecodes directly. Clicking the clock still uses the full field editor.
    if(quickTimeInput){
        if((e.modifierFlags&NSEventModifierFlagCommand)&&e.keyCode==9){
            quickTimeInput=nil;
            [self action:buttons[@(Go)]];
            [entry.currentEditor paste:nil];return nil;
        }
        NSString *c=e.charactersIgnoringModifiers;
        if(e.keyCode==36||e.keyCode==76){
            NSString *value=quickTimeInput;quickTimeInput=nil;
            if(value.length)[self submitTime:value];
            return nil;
        }
        if(e.keyCode==53){quickTimeInput=nil;return nil;}
        if(e.keyCode==51){
            if(quickTimeInput.length)quickTimeInput=[quickTimeInput substringToIndex:quickTimeInput.length-1];
            return nil;
        }
        if(c.length==1&&[@"0123456789:+-" containsString:c]){
            if(quickTimeInput.length<12)quickTimeInput=[quickTimeInput stringByAppendingString:c];
            return nil;
        }
        quickTimeInput=nil;
    }
#ifdef TF_R3F
    if(!board.hidden && e.keyCode==53){[self hideShelf];return nil;}
    if(!board.hidden && window.firstResponder==search.currentEditor && search.currentEditor){
        if(e.modifierFlags&NSEventModifierFlagCommand){
            if(e.keyCode==9)[search.currentEditor paste:nil];
            else if(e.keyCode==8)[search.currentEditor copy:nil];
            else if(e.keyCode==0)[search.currentEditor selectAll:nil];
            else return e;
            return nil;
        }
        return e;
    }
    if(e.keyCode==37&&!(e.modifierFlags&NSEventModifierFlagCommand)){
#ifdef TF_R3H
        if(floatingVideo)[self leavePip];
#endif
        [self showShelf];return nil;}
    if(!board.hidden&&e.keyCode==36){[self playRow:nil];return nil;}
    if(!board.hidden&&(e.keyCode==125||e.keyCode==126))return e;
#endif
#ifdef TF_R3H
#ifdef TF_R3I
    if(state.ready&&board.hidden&&!(e.modifierFlags&NSEventModifierFlagCommand)){
        NSString *opName=@{@34:@"Set In",@31:@"Set Out",@16:@"Loop Selection",@1:@"Save Frame…"}[@(e.keyCode)];
        if(opName){if(!e.isARepeat)[self cutCommand:opName];return nil;}
    }
#endif
    if(floatingVideo&&(e.keyCode==53||e.keyCode==37||e.keyCode==3||e.keyCode==5||e.keyCode==8)){
        [self leavePip];if(e.keyCode==53)return nil;
    }
    if(state.ready&&state.video&&!(e.modifierFlags&NSEventModifierFlagCommand)){
        NSString *cmd=@{@24:@"Zoom In",@27:@"Zoom Out",@15:@"Rotate Clockwise",@29:@"Reset Picture"}[@(e.keyCode)];
        if(e.keyCode==35&&(e.modifierFlags&NSEventModifierFlagOption))cmd=@"Picture in Picture";
        if(cmd){if(!e.isARepeat||e.keyCode==24||e.keyCode==27)[self pictureAction:cmd];return nil;}
    }
#endif
    if(e.modifierFlags&NSEventModifierFlagCommand){
        if(e.keyCode==12||e.keyCode==13)[NSApp terminate:nil];
        else if(e.keyCode==31)[self action:buttons[@(Browse)]];
        else return e;
        return nil;
    }
    if((e.keyCode==123||e.keyCode==124)&&(e.modifierFlags&NSEventModifierFlagShift)){
        [self stepSeconds:e.keyCode==123?-10:10];return nil;
    }
    if(e.keyCode==5&&buttons[@(Go)].enabled){
        quickTimeInput=@"";buttons[@(Go)].title=@"_";return nil;
    }
    int op=0;
    switch(e.keyCode){
        case 49:op=Play;break;case 123:op=Back;break;case 124:op=Forward;break;
#ifdef TF_R3D
#ifdef TF_R3E
        case 115:[self restartFromBeginning];return nil;
        case 11:[self mark:llround(state.time*1000) remove:NO];return nil;
        case 38:case 40:if(state.ready)[self chapterStep:e.keyCode==38?-1:1];return nil;
        case 35:op=Places;break;
#endif
        case 17:op=Tracks;break;
#endif
        case 46:op=Sound;break;case 3:op=Full;break;case 8:op=Mini;break;case 5:op=Go;break;
        case 53:if(self.full)op=Full;else if(compact)op=Mini;else return e;break;
        case 126:case 125:setValue(Volume,MAX(0,MIN(100,state.volume+(e.keyCode==126?5:-5))));return nil;
        case 43:case 47:if(state.ready)setValue(e.keyCode==43?StepBack:StepForward,0);return nil;
        default:return e;
    }
    if(buttons[@(op)].enabled)[self action:buttons[@(op)]];
    return nil;
}
-(void)applicationDidFinishLaunching:(NSNotification*)n{
    testing=getenv("TF_R3C_TEST")!=NULL && getenv("TF_R3C_OUT")!=NULL;
    window=[[NSWindow alloc]initWithContentRect:NSMakeRect(0,0,746,536)
        styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskFullSizeContentView|NSWindowStyleMaskResizable|NSWindowStyleMaskClosable|NSWindowStyleMaskMiniaturizable backing:NSBackingStoreBuffered defer:NO];
    window.releasedWhenClosed=NO;window.titleVisibility=NSWindowTitleHidden;
    window.titlebarAppearsTransparent=YES;window.title=@"TONFELD R3-C";
    window.appearance=[NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
    window.collectionBehavior=NSWindowCollectionBehaviorFullScreenPrimary;
    window.contentMinSize=NSMakeSize(420,280);window.backgroundColor=NSColor.blackColor;
    screen=[[NSView alloc]initWithFrame:NSMakeRect(0,0,746,420)];
    screen.autoresizingMask=NSViewWidthSizable|NSViewHeightSizable;
    [window.contentView addSubview:screen];
#ifdef TF_R6A2
    vinyl=[[TFVinyl alloc]initWithFrame:screen.frame];
    vinyl.autoresizingMask=screen.autoresizingMask;vinyl.hidden=YES;
    [window.contentView addSubview:vinyl];showVinyl=YES;
#endif
    deck=[[Deck alloc]initWithFrame:NSMakeRect(0,420,746,116)];
    deck.autoresizingMask=NSViewWidthSizable|NSViewMinYMargin;
    deck.logo=[[NSImage alloc]initWithContentsOfFile:[NSBundle.mainBundle pathForResource:@"tonfeld-wordmark" ofType:@"svg"]];
    [window.contentView addSubview:deck];
    buttons=[NSMutableDictionary dictionary];
    NSArray *names=@[@"Open files (⌘O)",@"Previous",@"Back 5 s (←)",@"Play / Pause (Space)",@"Forward 5 s (→)",@"Next",@"Stop",@"Speed",@"Mute (M)",@"Compact (C)",@"Fullscreen (F)",@"Queue",@"Go to time (G)"];
    NSArray *glyphs=@[@"folder",@"backward.end.fill",@"gobackward.5",@"play.fill",@"goforward.5",@"forward.end.fill",@"stop.fill",@"",@"speaker.wave.2.fill",@"rectangle.compress.vertical",@"arrow.up.left.and.arrow.down.right",@"list.bullet",@""];
    for(int i=0;i<names.count;i++){
        KeyButton *b=[KeyButton new];b.bordered=NO;b.title=@"";b.tag=Browse+i;b.toolTip=names[i];
        [b setAccessibilityLabel:names[i]];b.target=self;b.action=@selector(action:);
        if([glyphs[i] length])b.glyph=glyphs[i];
        buttons[@(b.tag)]=b;[deck addSubview:b];
    }
#ifdef TF_R3D
    window.title=@"TONFELD R3-D";
    KeyButton *cc=[KeyButton new];cc.bordered=NO;cc.tag=Tracks;cc.title=@"CC";
    cc.toolTip=@"Audio and subtitles (T)";[cc setAccessibilityLabel:cc.toolTip];
    cc.target=self;cc.action=@selector(action:);buttons[@(Tracks)]=cc;[deck addSubview:cc];
#endif
#ifdef TF_R3E
    window.title=@"TONFELD R3-E";
    NSString *dir=testing?@(getenv("TF_R3C_OUT")):[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/TONFELD R3-E Preview"];
#ifdef TF_R3F
    if(!testing)dir=[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/TONFELD R3-F Preview"];
    window.title=@"TONFELD R3-F";
#ifdef TF_R3G
    if(!testing)dir=[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/TONFELD R3-G Preview"];
    window.title=@"TONFELD R3-G";
#ifdef TF_R3H
    if(!testing)dir=[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/TONFELD R3-H Preview"];
    window.title=@"TONFELD R3-H";
    [self setupPicture];
#ifdef TF_R3I
    if(!testing)dir=[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/TONFELD R3-I Preview"];
    window.title=@"TONFELD R3-I";
    [self setupCuts];
#ifdef TF_R3J
    if(!testing)dir=[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/TONFELD R3-J Preview"];
    window.title=@"TONFELD R3-J";
#ifdef TF_R3K
#ifdef TF_R6B
#ifdef TF_R6D
    if(!testing)dir=[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/TONFELD R6-D Preview"];
    window.title=@"TONFELD PLAYER";
#else
    if(!testing)dir=[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/TONFELD R6-B Preview"];
    window.title=@"TONFELD R6-B";
#endif
#elif defined(TF_R6A2)
    if(!testing)dir=[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/TONFELD R6-A.2 Preview"];
    window.title=@"TONFELD R6-A.2";
#elif defined(TF_R6A1)
    if(!testing)dir=[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/TONFELD R6-A.1 Preview"];
    window.title=@"TONFELD R6-A.1";
#elif defined(TF_R4D)
    if(!testing)dir=[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/TONFELD R4-D Preview"];
    window.title=@"TONFELD R4-D";
#elif defined(TF_R4C1)
    if(!testing)dir=[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/TONFELD R4-C.1 Preview"];
    window.title=@"TONFELD R4-C.1";
#elif defined(TF_R4C)
    if(!testing)dir=[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/TONFELD R4-C Preview"];
    window.title=@"TONFELD R4-C";
#elif defined(TF_R4B)
    if(!testing)dir=[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/TONFELD R4-B Preview"];
    window.title=@"TONFELD R4-B";
#elif defined(TF_R4)
    if(!testing)dir=[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/TONFELD R4 Preview"];
    window.title=@"TONFELD R4";
#else
    if(!testing)dir=[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/TONFELD R3-K Preview"];
    window.title=@"TONFELD R3-K";
#endif
#endif
#endif
#endif
#endif
    KeyButton *eq=[KeyButton new];eq.bordered=NO;eq.title=@"EQ";eq.glyph=@"slider.vertical.3";
    eq.toolTip=@"Equalizer, ReplayGain and output";[eq setAccessibilityLabel:eq.toolTip];
    eq.target=self;eq.action=@selector(showRack:);buttons[@99]=eq;[deck addSubview:eq];
#endif
    buttons[@(Queue)].toolTip=@"Library and queue (L)";
#endif
#ifdef TF_046F
    dir=[NSBundle.mainBundle.bundlePath.stringByDeletingLastPathComponent stringByAppendingPathComponent:@"PlayerProfile"];
    [NSFileManager.defaultManager createDirectoryAtPath:dir withIntermediateDirectories:YES attributes:nil error:nil];
    window.title=@"TONFELD 0.46-F";
#endif
#ifdef TF047_NETWORK
    networkDir=dir;
#endif
    profileOK=places_init(dir.fileSystemRepresentation);
    KeyButton *places=[KeyButton new];places.bordered=NO;places.tag=Places;places.title=@"B";places.glyph=@"bookmark";
    places.toolTip=@"Chapters and bookmarks (P)";[places setAccessibilityLabel:places.toolTip];
    places.target=self;places.action=@selector(action:);buttons[@(Places)]=places;[deck addSubview:places];
#endif
    status=[self label:10 color:lime()];track=[self label:13 color:led()];track.stringValue=@"TONFELD PLAYER";
#ifdef TF_R3K
    localSource=[NSButton buttonWithTitle:@"LOCAL ▾" target:self action:@selector(sourcePopup:)];
    localSource.bordered=NO;
    localSource.attributedTitle=[[NSAttributedString alloc] initWithString:@"LOCAL ▾"
        attributes:@{NSFontAttributeName:status.font, NSForegroundColorAttributeName:lime()}];
    localSource.toolTip=@"Choose source";
    [localSource setAccessibilityLabel:@"LOCAL — Choose source"];
    [deck addSubview:localSource];
#endif
    info=[self label:10 color:lime()];vol=[self label:10 color:lime()];end=[self label:10 color:lime()];end.alignment=NSTextAlignmentRight;
    seek=[self rail:Position name:@"Playback position"];gain=[self rail:Gain name:@"Volume"];
    entry=[NSTextField new];entry.hidden=YES;entry.delegate=self;entry.font=info.font;
#ifdef TF_R3I
    [self hookCuts];
#endif
    [deck addSubview:entry];window.delegate=self;[self layout];[window center];[window makeKeyAndOrderFront:nil];
    attached=video_attach((__bridge void*)screen);
    if(!attached){[NSApp terminate:nil];return;}
    if(testing)files=@[@(getenv("TF_R3C_TEST")),[[@(getenv("TF_R3C_TEST")) stringByDeletingLastPathComponent] stringByAppendingPathComponent:@"silence.wav"]];
#ifdef TF_R3F
    [self setupShelf:dir];
#ifdef TF_R3J
    [self systemMenus];
    [self setupLibraryTools];
#ifdef TF_R3K
    [self setupModes:dir];
#ifdef TF047_NETWORK
    [sourceMenu addItemWithTitle:@"Network Stream…" action:@selector(networkStream:) keyEquivalent:@""].target=self;
#endif
#endif
    if(testing&&getenv("TF_R3J_BATCH")){
        formatBatch=[@(getenv("TF_R3J_BATCH")) componentsSeparatedByString:@"\n"];
        files=formatBatch;
    }
#endif
#ifdef TF_R3G
    [self setupAudio:dir];
#ifdef TF_R6B
    NSData *level=[NSData dataWithContentsOfFile:[dir stringByAppendingPathComponent:@"volume.json"]];
    id volume=level?[NSJSONSerialization JSONObjectWithData:level options:NSJSONReadingFragmentsAllowed error:nil]:nil;
    if([volume isKindOfClass:NSNumber.class]&&[volume doubleValue]>=0&&[volume doubleValue]<=100)setValue(Volume,[volume doubleValue]);
#endif
    if(testing&&getenv("TF_R3G_SINGLE"))files=@[files.firstObject];
#endif
#ifdef TF_R6A2
    if(testing&&getenv("TF_R6_QUEUE")){
        NSString *base=@(getenv("TF_R3C_OUT"));
        files=@[[base stringByAppendingPathComponent:@"tone.wav"],[base stringByAppendingPathComponent:@"two.wav"],[base stringByAppendingPathComponent:@"three.wav"]];
    }
#endif
    if((!testing||getenv("TF_R6_UI"))&&files.count){NSArray *initial=files;files=nil;[self openPaths:initial folder:NO];}
    else
#endif
    if(files.count)[self load:0];else [self mini];
#ifdef TF047_PROBE
    if(testing&&getenv("TF047_START")){
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW,800*NSEC_PER_MSEC),dispatch_get_main_queue(),^{[self load:0];});
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW,1600*NSEC_PER_MSEC),dispatch_get_main_queue(),^{[NSApp terminate:nil];});
    }
#endif
    window.acceptsMouseMovedEvents=YES;
    [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskMouseMoved|NSEventMaskLeftMouseDown|NSEventMaskKeyDown handler:^NSEvent*(NSEvent *e){
        if(e.window==self->window&&self.full){
            self->lastMotion=NSProcessInfo.processInfo.systemUptime;
            [self showDeck:YES];
        }
        return e;
    }];
    [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyDown handler:^NSEvent*(NSEvent *e){return [self key:e];}];
    start=NSProcessInfo.processInfo.systemUptime;
    timer=[NSTimer timerWithTimeInterval:.1 repeats:YES block:^(NSTimer*t){
        [self refresh];if(self->testing)[self probe];
    }];
    [NSRunLoop.mainRunLoop addTimer:timer forMode:NSRunLoopCommonModes];
#ifdef TF047_NETWORK
    tfListen(^(NSString *url){
        if(!self->networkPane)[self networkStream:nil];
        [self->networkPane receive:url];
        [self->window makeKeyAndOrderFront:nil];
        [NSApp activateIgnoringOtherApps:YES];
        if(getenv("TF047I_CHECK"))fprintf(stderr,"HANDOFF %d %ld\n",getpid(),(long)self->window.windowNumber);
    });
    if([NSProcessInfo.processInfo.arguments containsObject:@"--network-stdin"] || getenv("TF047H_CHECK")){
        NSMenu *file=[NSApp.mainMenu itemWithTitle:@"File"].submenu;
        [file performActionForItemAtIndex:[file indexOfItemWithTitle:@"Open Network Stream…"]];
    }
#endif
#ifdef TF_046F
    if(getenv("TF046_CHECK")){
        [self online:[sourceMenu itemWithTag:4]];
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW,13*NSEC_PER_SEC),dispatch_get_main_queue(),^{exit(9);});
    }
#endif
}
-(void)capture:(NSString*)name{
    NSBitmapImageRep *rep=[deck bitmapImageRepForCachingDisplayInRect:deck.bounds];
    [deck cacheDisplayInRect:deck.bounds toBitmapImageRep:rep];
    [[rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:[@(getenv("TF_R3C_OUT")) stringByAppendingPathComponent:name] atomically:YES];
}
#ifdef TF_R3D
#include "../r3d/probe.inc"
#endif
-(void)probe{
#if defined(TF047_ADAPTIVE) && defined(TF047_PROBE)
    if(getenv("TF047_STREAM")&&getenv("TF047_INTERACTIVE"))return;
#endif
    if(NSProcessInfo.processInfo.systemUptime-start>10){
        fprintf(stderr,"FAILED %d ready=%d paused=%d position=%.3f visible=%d\n",
            phase,!!state.ready,!!state.paused,state.time,!!window.visible);
#ifdef TF_R3K
        fprintf(stderr,"Source present=%d running=%d\n",!!service,!!service.running);
#endif
        [NSApp terminate:nil];return;
    }
#ifdef TF047_PROBE
#include "../release/qa047f2/probe.inc"
#include "../release/qa047f/probe.inc"
#endif
    if(transition)return;
#ifdef TF_R6B
    if(getenv("TF_R6C_VOLUME")){
        if(!state.ready||fabs(gain.doubleValue-atof(getenv("TF_R6C_VOLUME")))>.05)return;
        fprintf(stderr,"PASS LEVEL %.2f EQ %ld GAP %ld PRESET %s GAIN %ld\n",gain.doubleValue,(long)equalize.state,(long)continuous.state,presetBox.titleOfSelectedItem.UTF8String,(long)gainBox.indexOfSelectedItem);
        [NSApp terminate:nil];return;
    }
#endif
#ifdef TF_R3D
#ifdef TF_R3E
#ifdef TF_R3F
#ifdef TF_R3G
#ifdef TF_R3H
#ifdef TF_R3I
#ifdef TF_R3J
#ifdef TF_R3K
#ifdef TF_R6A2
#include "../r6a2/probe.inc"
#endif
    if(getenv("TF_R3K_TEST")){[self modeProbe];return;}
#endif
    if(formatBatch||getenv("TF_R3J_REMOTE")||getenv("TF_R3J_LIBRARY")){[self systemProbe];return;}
#endif
    if(getenv("TF_R3I_TEST")){[self cutsProbe];return;}
#endif
    if(getenv("TF_R3H_TEST")){[self pictureProbe];return;}
#endif
    if(getenv("TF_R3G_PCM")){
        if(state.eof){fprintf(stderr,"END index=%ld duration=%.3f\n",(long)index,state.duration);[NSApp terminate:nil];}
        return;
    }
#endif
    if(getenv("TF_R3F_TEST")){[self shelfProbe];return;}
#endif
    if(getenv("TF_R3E_TEST")){[self placesProbe];return;}
#endif
    if(getenv("TF_R3D_TEST")){[self trackProbe];return;}
#endif
    if(phase==0&&state.time>.3){
        NSView *frame=window.contentView.superview;
        NSArray<NSControl*> *controls=buttons.allValues;
        for(NSControl *c in [controls arrayByAddingObjectsFromArray:@[seek,gain]]){
            NSPoint point=[c convertPoint:NSMakePoint(NSMidX(c.bounds),NSMidY(c.bounds)) toView:frame];
            NSView *hit=[frame hitTest:point];
            if(c.enabled && hit!=c)fprintf(stderr,"BLOCKED tag=%ld by=%s\n",c.tag,NSStringFromClass(hit.class).UTF8String);
        }
    }
    switch(phase){
        case 0:if(state.time>.3){[self capture:@"normal.png"];[self action:buttons[@(Play)]];phase++;}break;
        case 1:if(state.paused){
            gain.doubleValue=23;[self action:gain];seek.doubleValue=2;[self action:seek];
            [self action:buttons[@(Mini)]];phase++;
        }break;
        case 2:if(state.paused&&fabs(state.time-2)<.06&&state.volume==23&&compact&&NSHeight(window.frame)==116){
            [self capture:@"mini.png"];fprintf(stderr,"COMPACT %.0fx%.0f paused=1 time=%.3f vol=%.0f\n",NSWidth(window.frame),NSHeight(window.frame),state.time,state.volume);
            [self action:buttons[@(Full)]];phase++;
        }break;
        case 3:if(self.full){fprintf(stderr,"FULLSCREEN %.0fx%.0f\n",NSWidth(window.frame),NSHeight(window.frame));
            [self action:buttons[@(Play)]];
            lastMotion-=3;start=NSProcessInfo.processInfo.systemUptime;phase=9;
        }break;
        case 9:if(NSProcessInfo.processInfo.systemUptime-start>.45&&!state.paused && deck.hidden && NSEqualSizes(screen.bounds.size,window.contentView.bounds.size)){
            fprintf(stderr,"AUTOHIDE full video\n");
            [self key:[NSEvent keyEventWithType:NSEventTypeKeyDown location:NSZeroPoint modifierFlags:0 timestamp:0 windowNumber:window.windowNumber context:nil characters:@"\033" charactersIgnoringModifiers:@"\033" isARepeat:NO keyCode:53]];phase=4;
        }break;
        case 4:if(!self.full&&!deck.hidden){phase++;}break;
        case 5:if(state.time>2.25&&!state.paused){[self action:buttons[@(Halt)]];phase++;}break;
        case 6:if(state.paused&&state.time<.06){fprintf(stderr,"PASS ESC resume stop\n");[self action:buttons[@(Next)]];phase++;}break;
        case 7:if(state.ready&&!state.video&&compact&&state.time>.1){
            fprintf(stderr,"AUDIO compact=%d\n",compact);
            NSMenuItem *rate=[NSMenuItem new];rate.representedObject=@1.5;[self choose:rate];
            [self action:buttons[@(Sound)]];phase=10;
        }break;
        case 10:if(!state.muted&&state.speed==1.5){
            [self action:buttons[@(Sound)]];phase=11;
        }break;
        case 11:if(state.muted){
            fprintf(stderr,"PASS mute speed\n");
            [self action:buttons[@(Prev)]];phase=8;
        }break;
        case 8:if(state.ready&&state.video&&!compact&&state.time>.1){
            fprintf(stderr,"PASS queue restore\n");[NSApp terminate:nil];
        }break;
    }
}
-(BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication*)app{
#ifdef TF_R3K
    if(service.running)return NO;
#endif
    return YES;
}
-(void)applicationWillTerminate:(NSNotification*)note{
#ifdef TF047_NETWORK
    if(tfEndpoint)unlink(tfAddress.sun_path);
    [networkPane detach];networkPane=nil;
#endif
attached=NO;[timer invalidate];
#ifdef TF_R6A2
    [self stopIntegrations];
#endif

#ifdef TF_R3E
    [self savePlaces];
#ifdef TF_R3K
    if(!reading.hidden)[reading saveBook];
#endif
#endif
#ifdef TF_R3J
    [self stopRemote];
#endif
#ifdef TF_R6B
    if(audioPath&&state.ready&&isfinite(state.volume)&&state.volume>=0&&state.volume<=100&&(!testing||getenv("TF_R6C_VOLUME"))){
        NSString *file=[audioPath.stringByDeletingLastPathComponent stringByAppendingPathComponent:@"volume.json"];
        [@(state.volume).stringValue writeToFile:file atomically:YES encoding:NSUTF8StringEncoding error:nil];
    }
#endif
    video_stop();}
@end
int main(void){@autoreleasepool{
#ifdef TF047_NETWORK
    int claim=tfClaim();if(claim>=0)return claim;
#endif
    setlocale(LC_NUMERIC,"C");
    NSApplication *app=NSApplication.sharedApplication;
    [app setActivationPolicy:NSApplicationActivationPolicyRegular];
    __attribute__((objc_precise_lifetime)) Shell *delegate=[Shell new];
    app.delegate=delegate;[app run];
}return 0;}
