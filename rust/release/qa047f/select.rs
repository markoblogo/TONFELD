#[path="../../r3e/quality.rs"]
mod quality;
fn main(){
 let args:Vec<u32>=std::env::args().skip(1).map(|a|a.parse().unwrap()).collect();
 if let quality::Choice::Play(i)=quality::choose(&args[2..],args[0],Some(1),args[1]!=0,false){
  println!("{i}");
 }else{std::process::exit(2)}
}
