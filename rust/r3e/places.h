#import <AppKit/AppKit.h>
extern bool places_init(const char*);
extern int64_t places_begin(int64_t,bool);
extern int64_t places_op(int,int64_t);
enum {Progress,AddMark,RemoveMark,Flush,Enabled,Toggle,MarkAt};
NSArray *mediaChapters(void);
