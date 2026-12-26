from pathlib import Path
import sys
r=Path(sys.argv[1])
p=r/'gpui/video.m';s=p.read_text();i=s.index('    if(getenv("TF_R3C_TEST")&&getenv("TF047_STREAM"))')
s=s[:i]+'''    if(getenv("TF_R3C_TEST")&&getenv("TF047_WEB")){
        int port=atoi(getenv("TF047_WEB"));
        if(port<1024||port>65535){[self fail];return;}
        NSString *url=[NSString stringWithFormat:@"http://127.0.0.1:%d/sample.ts",port];
        const char *args[]={"loadfile",url.UTF8String,"replace",NULL};
        if(mpv_command_async(mp,0,args)<0)[self fail];
        return;
    }
'''+s[i:];p.write_text(s)
