#[cfg(feature = "bundle")]
mod diagnostics;
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    env,
    io::{self, BufRead, Read, Write},
    os::unix::process::CommandExt,
    process::{Child, Command, Stdio},
    sync::mpsc::{SyncSender, sync_channel},
    thread,
    time::{Duration, Instant},
};
const LIMIT: u64 = 32 * 1024 * 1024;
const MAX_PENDING: usize = 16;
enum Event {
    Line(u64, Value),
    End(u64),
}
fn reader(input: impl Read + Send + 'static, client: u64, tx: SyncSender<Event>) {
    thread::spawn(move || {
        let mut r = io::BufReader::new(input);
        loop {
            let mut buf = Vec::new();
            if r.by_ref()
                .take(LIMIT + 1)
                .read_until(b'\n', &mut buf)
                .is_err()
                || buf.last() != Some(&b'\n')
                || buf.len() as u64 > LIMIT
            {
                break;
            }
            let Ok(v) = serde_json::from_slice::<Value>(&buf) else {
                break;
            };
            if v["jsonrpc"] != "2.0" {
                break;
            }
            if tx.send(Event::Line(client, v)).is_err() {
                return;
            }
        }
        let _ = tx.send(Event::End(client));
    });
}
fn emit(v: &Value) -> io::Result<()> {
    let mut out = io::stdout().lock();
    writeln!(out, "{v}")?;
    out.flush()
}
fn reject(id: &Value, message: &str) -> io::Result<()> {
    emit(&json!({"jsonrpc":"2.0","id":id,"error":{"code":-32001,"message":message}}))
}
use std::{
    ffi::OsString,
    os::unix::fs::MetadataExt,
    path::{Path, PathBuf},
    sync::mpsc::RecvTimeoutError,
};
const CLIENT: u64 = 0;
struct Worker {
    drain: bool,
    child: Child,
    pipe: Option<SyncSender<Value>>,
}
impl Worker {
    fn launch(args: &[OsString], epoch: u64, tx: SyncSender<Event>) -> io::Result<Self> {
        let mut child = Command::new(&args[0])
            .args(&args[1..])
            .process_group(0)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()?;
        reader(child.stdout.take().unwrap(), epoch, tx.clone());
        let mut input = child.stdin.take().unwrap();
        let (pipe, rx) = sync_channel::<Value>(MAX_PENDING + 2);
        thread::spawn(move || {
            for v in rx {
                if writeln!(input, "{v}").and_then(|_| input.flush()).is_err() {
                    let _ = tx.send(Event::End(epoch));
                    break;
                }
            }
        });
        Ok(Self {
            child,
            pipe: Some(pipe),
            drain: false,
        })
    }
    fn send(&self, v: Value) -> bool {
        self.pipe.as_ref().unwrap().try_send(v).is_ok()
    }
}
impl Drop for Worker {
    fn drop(&mut self) {
        self.pipe.take();
        let group = -(self.child.id() as i32);
        let deadline = Instant::now() + Duration::from_secs(if self.drain { 17 } else { 2 });
        loop {
            let exited = matches!(self.child.try_wait(), Ok(Some(_)));
            if exited && unsafe { libc::kill(group, 0) } != 0 {
                return;
            }
            if Instant::now() >= deadline {
                break;
            }
            thread::sleep(Duration::from_millis(20));
        }
        unsafe {
            libc::kill(group, libc::SIGKILL);
        }
        let _ = self.child.wait();
    }
}
struct Task {
    id: Value,
    method: String,
    deadline: Instant,
}
#[derive(PartialEq)]
struct Grant(u64, u64, u32, u32, u64, i64, i64, Vec<u8>);
fn grant(path: &Path) -> Option<Grant> {
    let m = path.symlink_metadata().ok()?;
    if !m.is_file() || m.len() >= 65536 {
        return None;
    }
    Some(Grant(
        m.dev(),
        m.ino(),
        m.mode(),
        m.uid(),
        m.nlink(),
        m.mtime(),
        m.mtime_nsec(),
        std::fs::read(path).ok()?,
    ))
}
struct Bridge {
    worker: Option<Worker>,
    epoch: u64,
    serial: u64,
    tasks: HashMap<u64, Task>,
    init: Option<Value>,
    ready: bool,
    initialized: bool,
    expected: Vec<Value>,
    args: Vec<OsString>,
    tx: SyncSender<Event>,
    policy: PathBuf,
    grant: Option<Grant>,
}
impl Bridge {
    fn reset(&mut self, reason: &str) -> io::Result<()> {
        self.ready = false;
        self.initialized = false;
        self.epoch += 1;
        self.worker.take();
        for (_, task) in self.tasks.drain() {
            reject(&task.id, reason)?
        }
        Ok(())
    }
    fn send(&mut self, v: Value) -> io::Result<()> {
        if !self.worker.as_ref().is_some_and(|w| w.send(v)) {
            self.reset("EXECUTOR_LOST_NO_REPLAY")?
        }
        Ok(())
    }
    fn start(&mut self) -> io::Result<()> {
        self.worker = Some(Worker::launch(&self.args, self.epoch, self.tx.clone())?);
        Ok(())
    }
    fn check(&mut self) -> io::Result<()> {
        let current = grant(&self.policy);
        if current != self.grant {
            self.grant = current;
            self.reset("PERMISSIONS_CHANGED")?;
        }
        if self.tasks.values().any(|t| Instant::now() >= t.deadline) {
            self.reset("EXECUTOR_TIMEOUT_NO_REPLAY")?
        }
        Ok(())
    }
    fn request(&mut self, mut v: Value) -> io::Result<()> {
        let id = v["id"].clone();
        let method = v["method"].as_str().unwrap_or("").to_owned();
        if id.is_null() {
            if method == "notifications/cancelled" {
                let Some((&wire, _)) = self
                    .tasks
                    .iter()
                    .find(|(_, t)| t.id == v["params"]["requestId"] && t.method == "tools/call")
                else {
                    return Ok(());
                };
                self.tasks.remove(&wire);
                v["params"]["requestId"] = json!(wire);
            } else if !matches!(
                method.as_str(),
                "notifications/initialized" | "notifications/progress"
            ) {
                return Ok(());
            }
            if self.worker.is_some() {
                self.send(v)?
            }
            return Ok(());
        }
        if self.tasks.values().any(|t| t.id == id) {
            return reject(&id, "DUPLICATE_REQUEST");
        }
        if self.tasks.len() >= MAX_PENDING {
            return reject(&id, "BUSY");
        }
        let mut restart = false;
        match method.as_str() {
            "initialize" => {
                if self.worker.is_some() {
                    return reject(&id, "ALREADY_STARTED");
                }
                self.start()?;
                self.init = Some(v.clone());
            }
            "tools/list" if self.initialized => self.ready = false,
            "tools/list" if self.worker.is_none() && self.init.is_some() => {
                self.start()?;
                restart = true;
            }
            "ping" if self.worker.is_some() => {}
            "tools/call" if self.ready => {
                let p = &v["params"];
                #[cfg(feature = "bundle")]
                if p["name"] == "browser_diagnostics" {
                    let result = diagnostics::result(p.get("arguments"), self.expected.len());
                    return emit(&json!({"jsonrpc":"2.0","id":id,"result":result}));
                }
                if !self.expected.iter().any(|t| t["name"] == p["name"]) {
                    return reject(&id, "UNKNOWN_TOOL");
                }
                if p["arguments"].get("microphone").is_some_and(|m| m != false) {
                    return reject(&id, "MICROPHONE_DISABLED");
                }
            }
            _ => return reject(&id, "INITIALIZE_AND_LIST_REQUIRED"),
        }
        self.serial += 1;
        let wire = self.serial;
        let timeout = if method == "tools/call" { 155 } else { 8 };
        if restart {
            v = self.init.clone().unwrap()
        }
        v["id"] = json!(wire);
        self.tasks.insert(
            wire,
            Task {
                id,
                method: if restart { "restart".into() } else { method },
                deadline: Instant::now() + Duration::from_secs(timeout),
            },
        );
        self.send(v)
    }
    fn response(&mut self, mut v: Value) -> io::Result<()> {
        if v["method"] == "notifications/tools/list_changed" {
            self.ready = false
        }
        if v["id"].is_null() {
            return emit(&v);
        }
        let Some(wire) = v["id"].as_u64() else {
            return Ok(());
        };
        let Some(mut task) = self.tasks.remove(&wire) else {
            return Ok(());
        };
        if matches!(task.method.as_str(), "initialize" | "restart") {
            self.initialized =
                v["result"]["serverInfo"] == json!({"name":"tonfeld-browser","version":option_env!("TF_RC_VERSION").unwrap_or(include_str!("../../release/VERSION").trim())});
            if !self.initialized {
                self.init = None;
                self.reset("STALE_EXECUTOR")?;
                return reject(&task.id, "STALE_EXECUTOR");
            }
            if task.method == "restart" {
                self.serial += 1;
                task.method = "tools/list".into();
                self.tasks.insert(self.serial, task);
                self.send(json!({"jsonrpc":"2.0","method":"notifications/initialized"}))?;
                if self.worker.is_none() {
                    return Ok(());
                }
                return self.send(
                    json!({"jsonrpc":"2.0","id":self.serial,"method":"tools/list","params":{}}),
                );
            }
        }
        if task.method == "tools/list" {
            self.ready = self.initialized
                && v["result"]["tools"].as_array().is_some_and(|list| {
                    list.len() == self.expected.len()
                        && self.expected.iter().all(|t| list.contains(t))
                })
                && v["result"]["nextCursor"].is_null();
            if !self.ready {
                return reject(&task.id, "SCHEMA_MISMATCH");
            }
            // Append the local probe only after the pinned worker schema matches.
            #[cfg(feature = "bundle")]
            if let Some(tools) = v["result"]["tools"].as_array_mut() {
                tools.push(diagnostics::tool());
            }
        }
        v["id"] = task.id;
        emit(&v)
    }
}
fn main() -> io::Result<()> {
    let args: Vec<_> = env::args_os().skip(1).collect();
    if args.len() != 3 {
        return Err(io::Error::other(
            "expected node, browser.cjs and Electron paths",
        ));
    }
    #[cfg(feature="bundle")]
    let policy = env::current_dir()?.join("browser-origins.json");
    #[cfg(not(feature="bundle"))]
    let policy = Path::new(&args[1])
        .canonicalize()?
        .ancestors()
        .nth(3)
        .ok_or_else(|| io::Error::other("missing runtime root"))?
        .join("browser-origins.json");
    let (tx, rx) = sync_channel(4);
    reader(io::stdin(), CLIENT, tx.clone());
    let mut b = Bridge {
        worker: None,
        epoch: 1,
        serial: 0,
        tasks: HashMap::new(),
        init: None,
        ready: false,
        initialized: false,
        #[cfg(not(feature = "r5d2"))]
        expected: serde_json::from_str(include_str!("../schema.json"))?,
        #[cfg(feature = "r5d2")]
        expected: serde_json::from_str(include_str!("../../r5d2/schema.json"))?,
        args,
        tx,
        grant: grant(&policy),
        policy,
    };
    loop {
        let e = rx.recv_timeout(Duration::from_millis(250));
        b.check()?;
        match e {
            Ok(Event::End(CLIENT)) | Err(RecvTimeoutError::Disconnected) => {
                // Normal EOF closes stdin immediately. Allow the worker to flush its
                // recording. Fault, permission and watchdog resets keep the short cap.
                if cfg!(feature = "r5d2") {
                    if let Some(worker) = b.worker.as_mut() {
                        worker.drain = true;
                    }
                }
                return Ok(());
            }
            Ok(Event::Line(CLIENT, v)) => b.request(v)?,
            Ok(Event::Line(epoch, v)) if epoch == b.epoch => b.response(v)?,
            Ok(Event::End(epoch)) if epoch == b.epoch => b.reset("EXECUTOR_LOST_NO_REPLAY")?,
            _ => {}
        }
    }
}
