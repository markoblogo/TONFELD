// Fixed-width, synchronous C boundary. The host owns the verified snapshot.
mod plan;
use plan::*;

#[unsafe(no_mangle)]
pub unsafe extern "C" fn photo_geometry(input: *const u32, output: *mut u32) -> i32 {
    if input.is_null() || output.is_null() { return 1; }
    let i = unsafe { std::slice::from_raw_parts(input, 10) };
    if i[6] > 3 || i[9] > 1 { return 1; }
    let doc=Document {
        revision:0, source:[0;32], oriented:Size(i[0],i[1]),
        crop:Crop{x:i[2],y:i[3],size:Size(i[4],i[5])}, turns:i[6] as u8,
        exposure_milli_ev:0, canvas:Size(i[7],i[8])
    };
    let target=if i[9]==1 {Target::Preview} else {Target::Png};
    let Ok(steps)=plan(&doc,0,doc.source,target) else {return 1};
    let mut result=[0,0,0,0,i[7],i[8]];
    for step in steps {
        match step {
            Step::Fit {content:c,..} => result[..4].copy_from_slice(&[c.x,c.y,c.size.0,c.size.1]),
            Step::PreviewSize(Size(w,h))=>{result[4]=w;result[5]=h}
            _=>()
        }
    }
    unsafe { std::ptr::copy_nonoverlapping(result.as_ptr(),output,6) };
    0
}
