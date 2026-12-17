// Darwin only. Only called in the main processes, never exposed to a web page.
#include <node_api.h>
#include <Security/Security.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <sys/stat.h>
#include <fcntl.h>
#include <errno.h>
#include <unistd.h>
#include <limits.h>
#include <string.h>

static napi_value number(napi_env env,int n){
    napi_value value;
    napi_create_int32(env,n,&value);
    return value;
}
static napi_value peer(napi_env env,napi_callback_info info){
    size_t count=2,len=0;
    napi_value a[2];
    int fd=-1,ok=0;
    char path[PATH_MAX];
    uid_t uid;gid_t gid;
    audit_token_t token;
    socklen_t size=sizeof(token);
    napi_get_cb_info(env,info,&count,a,NULL,NULL);
    if(count!=2 || napi_get_value_int32(env,a[0],&fd)!=napi_ok ||
       napi_get_value_string_utf8(env,a[1],path,sizeof path,&len)!=napi_ok || len>=sizeof(path)-1 ||
       getpeereid(fd,&uid,&gid)||uid!=getuid()||
       getsockopt(fd,SOL_LOCAL,LOCAL_PEERTOKEN,&token,&size)||size!=sizeof(token))return number(env,0);
    CFURLRef target=CFURLCreateFromFileSystemRepresentation(NULL,(const UInt8*)path,len,true);
    CFDataRef key=CFDataCreate(NULL,(UInt8*)&token,sizeof token);
    const void *keys[]={kSecGuestAttributeAudit},*values[]={key};
    CFDictionaryRef attrs=CFDictionaryCreate(NULL,keys,values,1,&kCFTypeDictionaryKeyCallBacks,&kCFTypeDictionaryValueCallBacks);
    SecCodeRef guest=NULL;
    SecStaticCodeRef actual=NULL,expected=NULL;
    CFDictionaryRef x=NULL,y=NULL;
    CFURLRef location=NULL;
    if(target && !SecCodeCopyGuestWithAttributes(NULL,attrs,0,&guest)
       && !SecCodeCheckValidity(guest,0,NULL)
       && !SecCodeCopyStaticCode(guest,0,&actual)
       && !SecCodeCopyPath(actual,0,&location) && CFEqual(location,target)
       && !SecStaticCodeCreateWithPath(target,0,&expected)
       && !SecStaticCodeCheckValidity(expected,kSecCSDoNotValidateResources,NULL)
       && !SecCodeCopySigningInformation(actual,0,&x)
       && !SecCodeCopySigningInformation(expected,0,&y)){
        CFTypeRef first=CFDictionaryGetValue(x,kSecCodeInfoUnique);
        CFTypeRef second=CFDictionaryGetValue(y,kSecCodeInfoUnique);
        ok=first&&second&&CFEqual(first,second);
    }
    CFTypeRef refs[]={x,y,location,actual,expected,guest,attrs,key,target};
    for(size_t i=0;i<sizeof(refs)/sizeof(refs[0]);i++)if(refs[i])CFRelease(refs[i]);
    return number(env,ok);
}
static napi_value transfer(napi_env env,napi_callback_info info){
    size_t count=2;napi_value a[2];int sock=-1,file=-1;
    napi_get_cb_info(env,info,&count,a,NULL,NULL);
    if(!count||napi_get_value_int32(env,a[0],&sock)!=napi_ok)return number(env,-1);
    char mark='T';
    struct iovec vec={&mark,1};
    union {struct cmsghdr align;char buf[CMSG_SPACE(sizeof(int))];} c={0};
    struct msghdr m={0};
    m.msg_iov=&vec;m.msg_iovlen=1;m.msg_control=c.buf;m.msg_controllen=sizeof c.buf;
    struct cmsghdr *h=CMSG_FIRSTHDR(&m);
    if(count==2){
        if(napi_get_value_int32(env,a[1],&file)!=napi_ok)return number(env,-1);
        h->cmsg_level=SOL_SOCKET;h->cmsg_type=SCM_RIGHTS;h->cmsg_len=CMSG_LEN(sizeof file);
        memcpy(CMSG_DATA(h),&file,sizeof file);
        return number(env,sendmsg(sock,&m,MSG_DONTWAIT)==1?1:-1);
    }
    ssize_t n=recvmsg(sock,&m,MSG_DONTWAIT);
    if(n<0 && (errno==EAGAIN||errno==EINTR))return number(env,-2);
    h=CMSG_FIRSTHDR(&m);
    if(n!=1||!h||h->cmsg_level!=SOL_SOCKET||h->cmsg_type!=SCM_RIGHTS)return number(env,-1);
    if(h->cmsg_len<CMSG_LEN(sizeof file))return number(env,-1);
    memcpy(&file,CMSG_DATA(h),sizeof file);
    struct stat s;
    if(mark!='T'||m.msg_flags&MSG_CTRUNC||fcntl(file,F_SETFD,FD_CLOEXEC)<0||
       (fcntl(file,F_GETFL)&O_ACCMODE)!=O_RDONLY||fstat(file,&s)||!S_ISREG(s.st_mode)||s.st_nlink!=1){
        close(file);return number(env,-1);
    }
    return number(env,file);
}
NAPI_MODULE_INIT(){
    napi_property_descriptor p[]={{.utf8name="peer",.method=peer},{.utf8name="transfer",.method=transfer}};
    napi_define_properties(env,exports,2,p);return exports;
}
