// R2. The AppKit bridge owns the render context and calls us on the main thread.
use std::ffi::{CStr, CString, c_char, c_int, c_void};
use std::ptr;
type Handle = *mut c_void;
unsafe extern "C" {
    fn mpv_create() -> Handle;
    fn mpv_initialize(h: Handle) -> c_int;
    fn mpv_set_option_string(h: Handle, k: *const c_char, v: *const c_char) -> c_int;
    fn mpv_command_async(h: Handle, id: u64, args: *const *const c_char) -> c_int;
    fn mpv_terminate_destroy(h: Handle);
}
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tf_create(quiet: bool) -> Handle {
    unsafe {
        let h = mpv_create();
        if h.is_null() { return h; }
        for (key,value) in [
            (c"config",c"no"),(c"load-scripts",c"no"),(c"vo",c"libmpv"),
            (c"hwdec",c"videotoolbox-copy"),(c"keep-open",c"yes"),
            (c"audio-display",c"no"),(c"mute",if quiet {c"yes"} else {c"no"}),
            (c"ytdl",c"no"),(c"volume",c"50")
        ] {
            if mpv_set_option_string(h,key.as_ptr(),value.as_ptr()) < 0 {
                mpv_terminate_destroy(h);
                return ptr::null_mut();
            }
        }
        #[cfg(feature = "collection")]
        if quiet && std::env::var_os("TF_R3G_PCM").is_some() {
            let path = std::path::PathBuf::from(std::env::var_os("TF_R3C_OUT").unwrap_or_default()).join("output.wav");
            if !path.is_absolute() || path.exists() { mpv_terminate_destroy(h); return ptr::null_mut(); }
            let dest = CString::new(path.as_os_str().as_encoded_bytes()).unwrap();
            for (k,v) in [(c"ao",c"pcm"),(c"ao-pcm-file",dest.as_c_str()),(c"audio-format",c"s16"),(c"volume",c"100"),(c"mute",c"no")] {
                if mpv_set_option_string(h,k.as_ptr(),v.as_ptr()) < 0 {mpv_terminate_destroy(h);return ptr::null_mut();}
            }
        }
        if mpv_initialize(h)<0 {mpv_terminate_destroy(h);return ptr::null_mut();}
        h
    }
}
unsafe fn send(h:Handle,args:&[&CStr])->i32 {
    let mut pointers:Vec<_>=args.iter().map(|a| a.as_ptr()).collect();
    pointers.push(ptr::null());
    unsafe {mpv_command_async(h,1,pointers.as_ptr())}
}
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tf_open(h:Handle,file:*const c_char)->i32 {
    if h.is_null() || file.is_null(){return -1;}
    let path=unsafe {CStr::from_ptr(file)};
    if !path.to_bytes().starts_with(b"/"){return -1;}
    unsafe {send(h,&[c"loadfile",path,c"replace"])}
}
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tf_control(h:Handle,action:i32,value:f64)->i32 {
    if h.is_null() || !value.is_finite(){return -1;}
    let Ok(n)=CString::new(value.to_string()) else {return -1};
    unsafe {
        match action {
            0=>send(h,&[c"cycle",c"pause"]),
            1 if value>=0.0=>send(h,&[c"seek",&n,c"absolute+exact"]),
            2 if (0.0..=100.0).contains(&value)=>send(h,&[c"set",c"volume",&n]),
            3=>send(h,&[c"seek",&n,c"relative+exact"]),
            _=>-1
        }
    }
}
