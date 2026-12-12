#import <Foundation/Foundation.h>
#import <MediaPlayer/MediaPlayer.h>
#include <napi.h>

// All ownership changes and TSFN submissions run on the main queue.
namespace {
napi_threadsafe_function commands = nullptr;
NSMutableArray *targets;
uint64_t generation = 0;

void releaseSession() {
    if (!commands) return;
    ++generation;
    for (NSArray *pair in targets) {
        MPRemoteCommand *command = pair[0];
        [command removeTarget:pair[1]];
    }
    targets = nil;
    MPNowPlayingInfoCenter *center = [MPNowPlayingInfoCenter defaultCenter];
    center.playbackState = MPNowPlayingPlaybackStateStopped;
    center.nowPlayingInfo = nil;
    napi_release_threadsafe_function(commands, napi_tsfn_abort);
    commands = nullptr;
}

void deliver(napi_env env, napi_value callback, void *, void *data) {
    if (!env || !callback) return;
    napi_value value, receiver;
    napi_get_undefined(env,&receiver);
    napi_create_string_utf8(env,static_cast<const char *>(data),NAPI_AUTO_LENGTH,&value);
    napi_call_function(env,receiver,callback,1,&value,nullptr);
}

void listen(MPRemoteCommand *command, const char *name) {
    const uint64_t owner = generation;
    id token = [command addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
        dispatch_async(dispatch_get_main_queue(), ^{
            if (owner == generation && commands)
                napi_call_threadsafe_function(commands,const_cast<char *>(name),napi_tsfn_nonblocking);
        });
        return MPRemoteCommandHandlerStatusSuccess;
    }];
    [targets addObject:@[command,token]];
}

Napi::Value bindSession(const Napi::CallbackInfo& info) {
    auto env = info.Env();
    releaseSession();
    if (!info[0].IsFunction()) return env.Undefined();
    auto label = Napi::String::New(env,"TONFELD remote commands");
    if (napi_create_threadsafe_function(env,info[0],nullptr,label,32,1,nullptr,nullptr,nullptr,deliver,&commands)!=napi_ok)
        return Napi::Boolean::New(env,false);
    napi_unref_threadsafe_function(env,commands);
    targets = [NSMutableArray new];
    MPRemoteCommandCenter *remote = [MPRemoteCommandCenter sharedCommandCenter];
    listen(remote.playCommand,"play");
    listen(remote.pauseCommand,"pause");
    listen(remote.togglePlayPauseCommand,"playPause");
    listen(remote.previousTrackCommand,"prev");
    listen(remote.nextTrackCommand,"next");
    return Napi::Boolean::New(env,true);
}

Napi::Value publish(const Napi::CallbackInfo& info) {
    auto env = info.Env();
    if (!commands || info.Length()!=6 || !info[0].IsString() || !info[1].IsString() ||
        !info[2].IsBoolean() || !info[3].IsNumber() || !info[4].IsNumber() || !info[5].IsNumber())
        return env.Undefined();
    NSString *title = [NSString stringWithUTF8String:info[0].As<Napi::String>().Utf8Value().c_str()];
    NSString *artist = [NSString stringWithUTF8String:info[1].As<Napi::String>().Utf8Value().c_str()];
    bool playing = info[2].As<Napi::Boolean>().Value();
    double duration = info[3].As<Napi::Number>().DoubleValue();
    double seconds = info[4].As<Napi::Number>().DoubleValue();
    double speed = info[5].As<Napi::Number>().DoubleValue();
    NSMutableDictionary *meta = [@{MPMediaItemPropertyTitle:title, MPMediaItemPropertyArtist:artist,
        MPNowPlayingInfoPropertyPlaybackRate:@(playing ? speed : 0.0)} mutableCopy];
    if (duration>0) {
        meta[MPMediaItemPropertyPlaybackDuration]=@(duration);
        meta[MPNowPlayingInfoPropertyElapsedPlaybackTime]=@(seconds);
    }
    MPNowPlayingInfoCenter *center = [MPNowPlayingInfoCenter defaultCenter];
    center.nowPlayingInfo = meta;
    center.playbackState = playing ? MPNowPlayingPlaybackStatePlaying : MPNowPlayingPlaybackStatePaused;
    return Napi::Boolean::New(env,center.nowPlayingInfo!=nil && targets.count==5);
}
}

void InitRemote(Napi::Env env,Napi::Object exports) {
    exports.Set("bindRemote",Napi::Function::New(env,bindSession));
    exports.Set("publishRemote",Napi::Function::New(env,publish));
    napi_add_env_cleanup_hook(env,[](void*){releaseSession();},nullptr);
}
