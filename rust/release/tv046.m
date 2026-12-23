#import <Foundation/Foundation.h>
#include <unistd.h>
int main(int argc,char **argv){@autoreleasepool{
    NSString *base=NSBundle.mainBundle.bundlePath.stringByDeletingLastPathComponent;
    NSString *exe=[[base stringByAppendingPathComponent:@"electron"] stringByResolvingSymlinksInPath];
    NSString *script=[base stringByAppendingPathComponent:@"TV/youtube.cjs"];
    NSString *dir=[NSHomeDirectory() stringByAppendingPathComponent:@"Library/Application Support/TONFELD TV 046 RC/YouTube"];
    BOOL qa=argc==2&&!strcmp(argv[1],"--local-check");
    if(qa){dir=[NSTemporaryDirectory() stringByAppendingPathComponent:NSUUID.UUID.UUIDString];setenv("TF_ANONYMOUS","1",1);}
    setenv("TF_START","5",1);
    execl(exe.fileSystemRepresentation,exe.fileSystemRepresentation,script.fileSystemRepresentation,
          [@"--user-data-dir=" stringByAppendingString:dir].UTF8String,qa?"--local-check":NULL,NULL);
    return 7;
}}
