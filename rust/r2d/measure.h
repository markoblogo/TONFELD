// Fixed-size probe for short R2-D series. No heap allocation or logging from
// Metal's callback. A slot belongs to a submission, not the callback order.
#ifndef proc_pid_rusage
#include "../tauri/helpers.h"
#endif
#define R2D_CAPACITY 1536
static _Atomic uint64_t r2dTimes[4][R2D_CAPACITY];
static void r2dPresent(int stage,int ticket,double when) {
    if(stage>=2 && stage<=3 && ticket>=0 && ticket<R2D_CAPACITY && when>0)
        atomic_store(&r2dTimes[stage][ticket],(uint64_t)(when*1e9));
}
static void r2dReport(int stage,double start,double ready,double end) {
    fprintf(stderr,"CLOCK %d %.9f %.9f %.9f\n",stage,start,ready,end);
    if(stage<2)return;
    fprintf(stderr,"PRESENT %d",stage);
    for(int i=0;i<R2D_CAPACITY;i++){
        uint64_t when=atomic_load(&r2dTimes[stage][i]);
        if(when)fprintf(stderr," %llu",(unsigned long long)when);
    }
    fprintf(stderr,"\n");
}
