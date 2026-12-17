// Dedicated macOS child. Only armed by this exact Preview's explicit Quit.
// Never accepts a PID or executable path from input.
#include <libproc.h>
#include <limits.h>
#include <signal.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include <time.h>
static int same_parent(pid_t parent) {
    char executable[PROC_PIDPATHINFO_MAXSIZE], self[PROC_PIDPATHINFO_MAXSIZE];
    if (parent <= 1 || getppid()!=parent ||
        proc_pidpath(parent,executable,sizeof executable)<=0 ||
        proc_pidpath(getpid(),self,sizeof self)<=0) return 0;
    const char suffix[]=TF_PARENT;
    const char child[]="/Contents/MacOS/quit-watch";
    size_t len=strlen(self);
    if(len<=strlen(child))return 0;
    len-=strlen(child);
    return !strcmp(self+len,child) && !strncmp(executable,self,len) &&
        !strcmp(executable+len,suffix);
}
int main(void) {
    pid_t parent=getppid();
    if (!same_parent(parent))return 1;
    puts("READY"); fflush(stdout);
    if (getchar()!='Q')return 0;
    // The host normally finishes within 5+2 s. Sleep does not count towards this deadline.
    struct timespec start,now;
    clock_gettime(CLOCK_UPTIME_RAW,&start);
    do {
        usleep(100000);
        if(getppid()!=parent)return 0;
        clock_gettime(CLOCK_UPTIME_RAW,&now);
    } while ((now.tv_sec-start.tv_sec)*1000000000LL+now.tv_nsec-start.tv_nsec < 9000000000LL);
    if(same_parent(parent)) kill(parent,SIGKILL);
    return 0;
}
