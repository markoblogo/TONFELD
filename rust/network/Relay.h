// One private endpoint per executable/profile. No URL in argv or on disk.
#import <CommonCrypto/CommonDigest.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <sys/file.h>
#include <libproc.h>
#include <unistd.h>
static dispatch_source_t tfEndpoint;
static int tfLock=-1;
static struct sockaddr_un tfAddress;
static BOOL tfPeer(int fd) {
    uid_t uid;gid_t gid;pid_t pid=0;socklen_t len=sizeof(pid);
    char peer[PROC_PIDPATHINFO_MAXSIZE],ours[PROC_PIDPATHINFO_MAXSIZE];
    return getpeereid(fd,&uid,&gid)==0&&uid==getuid()&&
        !getsockopt(fd,SOL_LOCAL,LOCAL_PEERPID,&pid,&len)&&pid>0&&
        proc_pidpath(pid,peer,sizeof peer)>0&&proc_pidpath(getpid(),ours,sizeof ours)>0&&!strcmp(peer,ours);
}
static void tfTimeout(int fd){
    struct timeval t={1,0};int yes=1;
    setsockopt(fd,SOL_SOCKET,SO_RCVTIMEO,&t,sizeof t);
    setsockopt(fd,SOL_SOCKET,SO_SNDTIMEO,&t,sizeof t);
    setsockopt(fd,SOL_SOCKET,SO_NOSIGPIPE,&yes,sizeof yes);
}
// Return -1 to continue as the owner. Only a network invocation forwards.
static int tfClaim(void){
    BOOL handoff=[NSProcessInfo.processInfo.arguments containsObject:@"--network-stdin"];
    NSString *key=[NSString stringWithFormat:@"%@\n%@",NSBundle.mainBundle.executablePath,NSHomeDirectory()];
    NSData *bytes=[key dataUsingEncoding:NSUTF8StringEncoding];
    unsigned char hash[CC_SHA256_DIGEST_LENGTH];CC_SHA256(bytes.bytes,(CC_LONG)bytes.length,hash);
    char tmp[PATH_MAX];if(!confstr(_CS_DARWIN_USER_TEMP_DIR,tmp,sizeof tmp))return 2;
    NSMutableString *path=[NSMutableString stringWithFormat:@"%stf-",tmp];
    for(int i=0;i<10;i++)[path appendFormat:@"%02x",hash[i]];
    tfAddress.sun_family=AF_UNIX;tfAddress.sun_len=sizeof tfAddress;
    if(strlcpy(tfAddress.sun_path,path.fileSystemRepresentation,sizeof tfAddress.sun_path)>=sizeof tfAddress.sun_path)return 2;
    tfLock=open([path stringByAppendingString:@".lock"].fileSystemRepresentation,O_CREAT|O_RDWR|O_CLOEXEC|O_NOFOLLOW,0600);
    if(tfLock<0)return 2;
    if(!flock(tfLock,LOCK_EX|LOCK_NB)){
        int server=socket(AF_UNIX,SOCK_STREAM,0);
        unlink(tfAddress.sun_path);
        if(server<0||bind(server,(struct sockaddr*)&tfAddress,sizeof tfAddress)||listen(server,8))return 3;
        fcntl(server,F_SETFD,FD_CLOEXEC);fcntl(server,F_SETFL,O_NONBLOCK);
        tfEndpoint=dispatch_source_create(DISPATCH_SOURCE_TYPE_READ,server,0,dispatch_queue_create("tf.stream",DISPATCH_QUEUE_SERIAL));
        return -1;
    }
    if(!handoff)return -1;
    NSData *data=[NSFileHandle.fileHandleWithStandardInput readDataOfLength:8193];
    if(data.length>8192)return 4;
    for(int i=0;i<25;i++){
        int fd=socket(AF_UNIX,SOCK_STREAM,0);
        if(fd<0)return 5;
        if(connect(fd,(struct sockaddr*)&tfAddress,sizeof tfAddress)){close(fd);usleep(20000);continue;}
        tfTimeout(fd);char ack=0;
        BOOL ok=tfPeer(fd)&&send(fd,data.bytes,data.length,0)==(ssize_t)data.length;
        shutdown(fd,SHUT_WR);
        ok=ok&&recv(fd,&ack,1,0)==1&&ack==1;
        close(fd);return ok?0:6;
    }
    return 7;
}
static void tfListen(void (^openLink)(NSString *)){
    if(!tfEndpoint)return;
    dispatch_source_set_event_handler(tfEndpoint,^{
        int fd=accept((int)dispatch_source_get_handle(tfEndpoint),NULL,NULL);
        if(fd<0)return;
        @autoreleasepool {
            fcntl(fd,F_SETFL,0);tfTimeout(fd);
            if(tfPeer(fd)){
                char buf[8193];ssize_t used=0,n=0;
                while(used<sizeof buf&&(n=recv(fd,buf+used,sizeof buf-used,0))>0)used+=n;
                NSString *url=n==0&&used<=8192?[[NSString alloc]initWithBytes:buf length:used encoding:NSUTF8StringEncoding]:nil;
                if(url){
                    dispatch_async(dispatch_get_main_queue(),^{openLink(url);});
                    send(fd,"\1",1,0);
                }
            }
            close(fd);
        }
    });
    dispatch_resume(tfEndpoint);
}
