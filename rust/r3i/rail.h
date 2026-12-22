@interface CutRail:Rail
@property double leftTime,rightTime;
@property(copy) void (^change)(BOOL,double);
@property(copy) void (^hover)(double);
@property(strong) NSTrackingArea *tracking;
@end
@implementation CutRail
-(void)updateTrackingAreas {
    [super updateTrackingAreas];
    if(self.tracking)[self removeTrackingArea:self.tracking];
    self.tracking=[[NSTrackingArea alloc]initWithRect:NSZeroRect options:NSTrackingMouseMoved|NSTrackingMouseEnteredAndExited|NSTrackingActiveInKeyWindow|NSTrackingInVisibleRect owner:self userInfo:nil];
    [self addTrackingArea:self.tracking];
}
-(double)pixel:(double)t{return 7+t/MAX(.001,self.maxValue)*(NSWidth(self.bounds)-14);}
-(double)point:(NSEvent*)e{return [self convertPoint:e.locationInWindow fromView:nil].x;}
-(double)timeAt:(NSEvent*)e{return MAX(0,MIN(1,([self point:e]-7)/(NSWidth(self.bounds)-14)))*self.maxValue;}
-(void)mouseExited:(NSEvent*)e{self.hover(-1);}
-(void)mouseMoved:(NSEvent*)e{self.hover([self timeAt:e]);}
-(void)drawRect:(NSRect)dirty{
    [super drawRect:dirty];
    if(self.leftTime<0)return;
    CGFloat a=[self pixel:self.leftTime],b=[self pixel:self.rightTime];
    if(self.rightTime>self.leftTime)fill(NSMakeRect(a,6,b-a,7),[lime() colorWithAlphaComponent:.4]);
    fill(NSMakeRect(a-2,1,4,17),lime());
    if(self.rightTime>=0)fill(NSMakeRect(b-2,1,4,17),NSColor.systemOrangeColor);
}
-(void)mouseDown:(NSEvent*)e{
    self.hover(-1);
    double x=[self point:e],a=self.leftTime<0?1000:fabs(x-[self pixel:self.leftTime]),b=self.rightTime<0?1000:fabs(x-[self pixel:self.rightTime]);
    if(MIN(a,b)>6){[super mouseDown:e];return;}
    self.dragging=YES;
    while((e=[self.window nextEventMatchingMask:NSEventMaskLeftMouseDragged|NSEventMaskLeftMouseUp])){
        self.change(a<=b,[self timeAt:e]);
        if(e.type==NSEventTypeLeftMouseUp)break;
    }
    self.dragging=NO;
}
@end
