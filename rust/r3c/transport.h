#import <AppKit/AppKit.h>
typedef struct {
    double time,duration,volume,speed;
    BOOL ready,paused,muted,video,eof;
} Playback;
extern bool video_attach(void *);
extern void video_open(const char *);
extern void video_stop(void);
extern void video_control(int);
Playback snapshot(void);
void setValue(int,double);
enum {Seek=1,Volume,Pause,Mute,Speed,Stop,StepBack,StepForward};

// Engine clocks only. Missing clocks are not evidence of zero drift.
BOOL playerClockDeltaMs(double *value);
#ifdef TF047_PROBE
void probeQuality(NSString *capture);
#endif

#ifdef TF047_ADAPTIVE
void tfQualityMode(unsigned mode);
unsigned tfGetQualityMode(void);
#endif
