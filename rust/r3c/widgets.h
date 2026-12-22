#import <AppKit/AppKit.h>
static NSColor *gray(int c){return [NSColor colorWithWhite:c/255. alpha:1];}
static NSColor *lime(void){return [NSColor colorWithSRGBRed:.72 green:.97 blue:.72 alpha:1];}
static NSColor *led(void){return [NSColor colorWithSRGBRed:.15 green:1 blue:.22 alpha:1];}
static void fill(NSRect r,NSColor *color){[color setFill];NSRectFill(r);}
static void face(NSRect r,int hi,int lo,int border){
    NSBezierPath *path=[NSBezierPath bezierPathWithRoundedRect:NSInsetRect(r,.5,.5) xRadius:2 yRadius:2];
    [[[NSGradient alloc] initWithStartingColor:gray(lo) endingColor:gray(hi)] drawInBezierPath:path angle:90];
    [gray(border) setStroke];[path stroke];
}
@interface KeyButton:NSButton
@property BOOL hot;
@property BOOL lit;
@property(copy) NSString *glyph;
@end
@implementation KeyButton
-(void)updateTrackingAreas{
    [super updateTrackingAreas];
    for(NSTrackingArea *a in self.trackingAreas)if(a.owner==self)[self removeTrackingArea:a];
    [self addTrackingArea:[[NSTrackingArea alloc]initWithRect:NSZeroRect options:NSTrackingMouseEnteredAndExited|NSTrackingActiveInKeyWindow|NSTrackingInVisibleRect owner:self userInfo:nil]];
}
-(void)mouseEntered:(NSEvent*)e{self.hot=YES;self.needsDisplay=YES;}
-(void)mouseExited:(NSEvent*)e{self.hot=NO;self.needsDisplay=YES;}
-(void)drawRect:(NSRect)dirty{
    BOOL down=self.highlighted||self.lit;
    face(self.bounds,down?17:34,down?17:68,self.hot?140:85);
    NSColor *color=!self.enabled?gray(104):down?led():self.hot?NSColor.whiteColor:gray(214);
    NSImage *img=self.glyph?[NSImage imageWithSystemSymbolName:self.glyph accessibilityDescription:self.toolTip]:nil;
    if(img){
        NSImageSymbolConfiguration *cfg=[[NSImageSymbolConfiguration configurationWithPointSize:11 weight:NSFontWeightMedium] configurationByApplyingConfiguration:[NSImageSymbolConfiguration configurationWithPaletteColors:@[color]]];
        img=[img imageWithSymbolConfiguration:cfg];
        [img drawInRect:NSMakeRect(round((NSWidth(self.bounds)-img.size.width)/2),round((NSHeight(self.bounds)-img.size.height)/2),img.size.width,img.size.height) fromRect:NSZeroRect operation:NSCompositingOperationSourceOver fraction:1 respectFlipped:YES hints:nil];
    }else{
        NSDictionary *attrs=@{NSFontAttributeName:[NSFont monospacedSystemFontOfSize:10 weight:NSFontWeightMedium],NSForegroundColorAttributeName:color};
        NSSize size=[self.title sizeWithAttributes:attrs];
        [self.title drawAtPoint:NSMakePoint(round((self.bounds.size.width-size.width)/2),round((self.bounds.size.height-size.height)/2)) withAttributes:attrs];
    }
}
@end
@interface RailCell:NSSliderCell
@end
@implementation RailCell
-(void)drawBarInside:(NSRect)rect flipped:(BOOL)flipped{
    NSRect bar=NSMakeRect(NSMinX(rect),floor(NSMidY(rect))-3,NSWidth(rect),6);
    fill(bar,gray(65));bar=NSInsetRect(bar,1,1);fill(bar,gray(8));
    bar.size.width*= (self.doubleValue-self.minValue)/MAX(.0001,self.maxValue-self.minValue);
    fill(bar,self.enabled?led():gray(72));
}
-(void)drawKnob:(NSRect)r{
    face(NSMakeRect(floor(NSMidX(r))-4,floor(NSMidY(r))-6,8,12),90,190,53);
}
@end
@interface Rail:NSSlider
@property BOOL dragging;
@end
@implementation Rail
-(void)mouseDown:(NSEvent *)e{
    self.dragging=YES;[super mouseDown:e];self.dragging=NO;
    if(self.enabled)[self sendAction:self.action to:self.target];
}
@end
@interface Deck:NSView
@property NSImage *logo;
@end
@implementation Deck
-(BOOL)mouseDownCanMoveWindow{return YES;}
-(void)drawRect:(NSRect)r{
    CGFloat w=self.bounds.size.width;
    face(self.bounds,43,4,60);
    fill(NSMakeRect(0,93,w,23),gray(51));
    fill(NSMakeRect(0,92,w,1),gray(74));
    [self.logo drawInRect:NSMakeRect(76,99,63,10)];
    fill(NSMakeRect(6,47,w-12,40),gray(58));
    fill(NSMakeRect(7,48,w-14,38),gray(4));
}
@end
