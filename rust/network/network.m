#import "Pane.h"
@interface Network : TFNetworkPane<NSApplicationDelegate>
@property NSWindow *window;
@end
@implementation Network
-(void)applicationDidFinishLaunching:(NSNotification*)note {
    NSMenu *bar=[NSMenu new];
    NSMenu *app=[NSMenu new],*edit=[NSMenu new];
    [bar addItemWithTitle:@"Network" action:nil keyEquivalent:@""].submenu=app;
    [app addItemWithTitle:@"Close" action:@selector(terminate:) keyEquivalent:@"w"];
    [app addItemWithTitle:@"Quit" action:@selector(terminate:) keyEquivalent:@"q"];
    [bar addItemWithTitle:@"Edit" action:nil keyEquivalent:@""].submenu=edit;
    for(NSString *a in @[@"cut:",@"copy:",@"paste:",@"selectAll:"]){
        NSString *k=@{@"cut:":@"x",@"copy:":@"c",@"paste:":@"v",@"selectAll:":@"a"}[a];
        [edit addItemWithTitle:[a substringToIndex:a.length-1].capitalizedString action:NSSelectorFromString(a) keyEquivalent:k];
    }
    NSApp.mainMenu=bar;
    _window=[[NSWindow alloc]initWithContentRect:NSMakeRect(0,0,840,560) styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskClosable|NSWindowStyleMaskResizable|NSWindowStyleMaskMiniaturizable backing:NSBackingStoreBuffered defer:NO];
    _window.releasedWhenClosed=NO;_window.minSize=NSMakeSize(520,360);
    _window.title=@"TONFELD  /  PLAYER  ·  NETWORK";
    _window.appearance=[NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
    [self mount:_window.contentView resources:NSBundle.mainBundle.resourceURL];
    [_window center];[_window makeKeyAndOrderFront:nil];
    [NSApp activateIgnoringOtherApps:YES];
    if(self.qa)dispatch_after(dispatch_time(DISPATCH_TIME_NOW,11*NSEC_PER_SEC),dispatch_get_main_queue(),^{fprintf(stderr,"TIMEOUT\n");exit(2);});
}
-(BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication*)app{return YES;}
@end
int main(int argc,char **argv){@autoreleasepool{
    [NSApplication sharedApplication];[NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
    static Network *delegate;delegate=[Network new];delegate.qa=argc==2&&!strcmp(argv[1],"--check");
    delegate.link=@"";
    if(delegate.qa||(argc==2&&!strcmp(argv[1],"--stdin"))){
        NSData *bytes=[NSFileHandle.fileHandleWithStandardInput readDataOfLength:8193];
        if(bytes.length>8192)return 4;
        delegate.link=[[NSString alloc]initWithData:bytes encoding:NSUTF8StringEncoding]?:@"";
    }
    NSApp.delegate=delegate;[NSApp run];return 0;
}}
