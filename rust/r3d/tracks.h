#import <AppKit/AppKit.h>
NSArray *trackRows(BOOL audio);
BOOL chooseTrack(BOOL audio,NSInteger ident);
NSInteger delayMs(BOOL audio);
BOOL setDelayMs(BOOL audio,NSInteger value);
BOOL addCaption(NSString *text,NSString *name);
void simulateLoss(void);
BOOL testCaption(void);
