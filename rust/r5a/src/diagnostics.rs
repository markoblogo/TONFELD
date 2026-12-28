use serde_json::{Value,json};

pub fn tool() -> Value {
    json!({
        "name":"browser_diagnostics",
        "description":"Read Browser versions after tools/list. Omit arguments for discovery or supply all four strings to check compatibility. Does not launch a browsing space.",
        "inputSchema":{"type":"object","properties":{
            "app":{"type":"string"},"build":{"type":"string"},
            "bridge":{"type":"string"},"schema":{"type":"string"}
        },"additionalProperties":false},
        "annotations":{"readOnlyHint":true,"destructiveHint":false,"idempotentHint":true,"openWorldHint":false}
    })
}

pub fn result(args: Option<&Value>, verified_tools: usize) -> Value {
    let actual = json!({
        "app":option_env!("TF_RC_VERSION").unwrap_or(include_str!("../../release/VERSION").trim()),
        "build":option_env!("TF_BROWSER_BUILD").unwrap_or(include_str!("../../release/BUILD").trim()),
        "bridge":"browser-bridge/2","schema":"browser-r5d2/2"
    });
    let discover=args.is_none_or(|a| a.as_object().is_some_and(|o|o.is_empty()));
    let matched=args==Some(&actual);
    let status=json!({"actual":actual,"connected":true,
        "compatible":if discover {Value::Null} else {json!(matched)},
        "code":if discover {"DISCOVERY"} else if matched {"OK"} else {"VERSION_MISMATCH"},
        "verifiedWorkerTools":verified_tools,"tools":verified_tools+1,"microphone":false});
    json!({"isError":!discover && !matched,"content":[{"type":"text","text":status.to_string()}]})
}
