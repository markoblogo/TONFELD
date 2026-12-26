# TONFELD Browser MCP

For 0.47.0, use the [bundled executable and diagnostic handshake](../docs/updating.md#native-0470) and keep the enclosing application folder intact.

The packaged Rust bridge verifies the eleven worker tools before adding browser_diagnostics. The standalone worker does not advertise this extra tool.

## Standalone development setup

Optional local stdio server for Apple Silicon Macs. Build the app dependencies, native helpers and media runtime first, following the [desktop build](../README.md#build-from-source). Use Node 22 or newer and a new private directory outside the checkout.

```sh
cd agent
npm ci
npm test
umask 077
home="$(mktemp -d "$HOME/tonfeld-agent.XXXXXX")"
printf '[]\n' > "$home/browser-origins.json"
bash stage-browser.sh "$home/Browser-0.41.14"
node "$home/Browser-0.41.14/agent/browser.cjs"
```

Configure the client to run Node with the absolute path to the staged browser.cjs. The staging script applies the worker-specific recording and media changes to a copy of the desktop modules. Rebuild in a fresh directory after updates. Restart the MCP client to pick up the new process.

- Start with browser_space create. Use the same space ID on every operation. Use browser_tab openPublic for anonymous HTTPS. An empty origin list still permits public browsing. Use open for explicitly allowed origins.
- Use browser_page read to obtain temporary references. An explicit click on Reject all can dismiss YouTube guest consent. Keep sign-ins and sensitive fields under owner control.
- Use browser_tab record or browser_record_sequence, inspect status, release inputs and stop the space. Verify the file with verifyTake using the original space and job IDs. Check recorded content independently.
- Keep browser-origins.json, Output, ServiceProfiles, grants and account data outside Git. Only enable individual service profiles with owner approval. Do not copy cookies or personal browser profiles. Only capture and download material you are allowed to use.
