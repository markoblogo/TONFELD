"use strict";
var { Client } = require("@modelcontextprotocol/sdk/client/index.js");
var { StdioClientTransport } = require("@modelcontextprotocol/sdk/client/stdio.js");
var { setTimeout: delay } = require("node:timers/promises");
var path = require("node:path");
async function main() {
  const action = process.argv[2];
  if (!["files", "probe", "inspect", "select", "range", "compare", "session", "note", "collection", "fw", "ab", "review", "send"].includes(action))
    throw Error("Use files, probe, inspect, select, range, compare, session, note, collection, fw, ab, review or send. JSON request on stdin.");
  let body = "";
  if (action !== "files") {
    process.stdin.setEncoding("utf8");
    for await (const piece of process.stdin) {
      body += piece;
      if (body.length > 262144) throw Error("REQUEST_TOO_LARGE");
    }
  }
  const args = JSON.parse(body || "{}");
  const home = path.resolve(__dirname, "../..");
  const transport = new StdioClientTransport({
    command: "/usr/sbin/taskpolicy",
    args: ["-b", process.execPath, path.join(__dirname, "server.js"), home]
  });
  const client = new Client({ name: "tonfeld-fw", version: "1" });
  const call = async (name, input) => {
    const response = await client.callTool({ name: "studio_" + name, arguments: input });
    if (response.isError) throw Error(response.content[0].text);
    return JSON.parse(response.content[0].text);
  };
  let cancelled = false;
  const stop = () => {
    cancelled = true;
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  await client.connect(transport);
  try {
    if (cancelled) throw Error("CANCELLED");
    let row = await call(action, args);
    if (action === "files") return row;
    let last = "";
    const job = { jobId: row.jobId };
    while (!["complete", "failed", "cancelled"].includes(row.phase)) {
      if (last !== row.phase) {
        last = row.phase;
        console.error(JSON.stringify({ ...job, phase: last, progress: row.progress }));
      }
      if (cancelled) {
        await call("cancel", job);
        cancelled = false;
      }
      await delay(250);
      row = await call("status", job);
    }
    if (row.error) throw Error(row.error);
    return row.result;
  } finally {
    await client.close();
  }
}
main().then((result) => console.log(JSON.stringify(result))).catch((error) => {
  console.error(JSON.stringify({ error: error.message }));
  process.exitCode = 1;
});
