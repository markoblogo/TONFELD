extern double tfMeter(void);
@interface TFVinyl:NSView
@property double seconds;
@property double level;
@end
@implementation TFVinyl
-(NSView*)hitTest:(NSPoint)p{return nil;}
-(void)drawRect:(NSRect)dirty{
    NSRect b=self.bounds;
    [gray(18) setFill];NSRectFill(b);
    CGFloat r=MIN(b.size.width*.34,b.size.height*.41);
    if(r<8)return;
    CGFloat x=NSMidX(b),y=NSMidY(b)+10;
    for(int i=0;i<38;i++){
        CGFloat a=r*(1-.018*i);
        NSBezierPath *ring=[NSBezierPath bezierPathWithOvalInRect:NSMakeRect(x-a,y-a,2*a,2*a)];
        if(!i){[gray(9) setFill];[ring fill];}
        [gray(i%6?29:51) setStroke];[ring stroke];
    }
    [lime() setFill];[NSBezierPath fillRect:NSMakeRect(x-r,8,2*r*_level,4)];
    [[NSBezierPath bezierPathWithOvalInRect:NSMakeRect(x-r*.32,y-r*.32,r*.64,r*.64)] fill];
    [gray(16) setFill];
    double angle=-_seconds*2*M_PI/1.8;
    for(int i=0;i<2;i++){
        CGFloat a=r*.2*i;
        [[NSBezierPath bezierPathWithOvalInRect:NSMakeRect(x+a*cos(angle)-3,y+a*sin(angle)-3,6,6)] fill];
    }
}
@end
