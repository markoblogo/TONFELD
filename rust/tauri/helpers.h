// Private macOS diagnostic only. Never count unrelated WebKit processes.
#include <libproc.h>
#include <sys/resource.h>
#include <dlfcn.h>
#include <string.h>
static void sample_helpers(pid_t self) {
    typedef pid_t (*Responsible)(pid_t);
    Responsible owner=(Responsible)dlsym(RTLD_DEFAULT,"responsibility_get_pid_responsible_for_pid");
    if(!owner){fprintf(stderr,"NO_ATTRIBUTION\n");return;}
    pid_t pids[8192];
    int bytes=proc_listpids(PROC_ALL_PIDS,0,pids,sizeof pids);
    if(bytes<=0||bytes>=sizeof pids){fprintf(stderr,"NO_ATTRIBUTION\n");return;}
    unsigned long long total=0;
    int count=0;
    fprintf(stderr,"XPC");
    for(int i=0;i<bytes/(int)sizeof(pid_t);i++){
        pid_t pid=pids[i];
        if(pid<=0||pid==self||owner(pid)!=self)continue;
        char path[PROC_PIDPATHINFO_MAXSIZE];
        if(proc_pidpath(pid,path,sizeof path)<=0)continue;
        const char *name=strrchr(path,'/');
        if(!name||strncmp(name+1,"com.apple.WebKit.",17)!=0)continue;
        struct rusage_info_v4 usage={0};
        if(proc_pid_rusage(pid,RUSAGE_INFO_V4,(rusage_info_t*)&usage)){
            fprintf(stderr," unreadable");continue;
        }
        total+=usage.ri_phys_footprint;
        fprintf(stderr," %s=%d:%.2f",name+18,pid,usage.ri_phys_footprint/1048576.);
        count++;
    }
    fprintf(stderr," count=%d mib=%.2f\n",count,total/1048576.);
}
static int sample_main(pid_t pid, int flavor, rusage_info_t *data) {
    int status=proc_pid_rusage(pid,flavor,data);
    if(getenv("TF_R2_SERIES"))sample_helpers(pid);
    return status;
}
