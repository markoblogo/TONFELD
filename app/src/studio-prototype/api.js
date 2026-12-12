const http = require('node:http');
const { timingSafeEqual } = require('node:crypto');
const { failure } = require('./session');

async function createApi({ token, getSession, port = 0, handleRequest, apiName = 'tonfeld-studio-prototype/1', capabilities = ['exact-still', 'range-export', 'cancel'] }) {
    const server = http.createServer(async (req, res) => {
        const reply = (status, data) => {
            res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
            res.end(JSON.stringify(data));
        };
        try {
            const supplied = Buffer.from(String(req.headers.authorization || '').replace(/^Bearer /, ''));
            const expected = Buffer.from(token);
            if (req.headers.origin) return reply(403, { error: 'BROWSER_ORIGIN_DENIED' });
            if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return reply(401, { error: 'UNAUTHORIZED' });
            const url = new URL(req.url, 'http://127.0.0.1');
            const session = getSession();
            if (req.method === 'GET' && url.pathname === '/status') return reply(200, {
                api: apiName, capabilities,
                state: session?.state() || null, rootRequired: !session
            });
            if (!session) throw failure('ROOT_REQUIRED');
            if (req.method === 'GET' && handleRequest) {
                const extra = await handleRequest(req.method, url.pathname, null);
                if (extra?.handled) return reply(200, extra.value);
            }
            if (req.method !== 'POST') return reply(404, { error: 'NOT_FOUND' });
            let text = '';
            for await (const chunk of req) {
                text += chunk;
                if (Buffer.byteLength(text) > 32768) throw failure('BODY_TOO_LARGE');
            }
            let body;
            try { body = JSON.parse(text); } catch { throw failure('INVALID_JSON'); }
            if (!body || typeof body !== 'object' || Array.isArray(body)) throw failure('INVALID_JSON');
            if (handleRequest) {
                const extra = await handleRequest(req.method, url.pathname, body);
                if (extra?.handled) return reply(extra.status || 200, extra.value);
            }
            if (url.pathname === '/open') {
                if (typeof body.path !== 'string' || body.path.length > 4096) throw failure('INVALID_PATH');
                return reply(200, await session.open(body.path));
            }
            if (url.pathname === '/seek') return reply(200, await session.seek(body));
            if (url.pathname === '/export') return reply(202, session.beginExport(body));
            if (url.pathname === '/cancel') return reply(200, session.cancel(body.jobId));
            return reply(404, { error: 'NOT_FOUND' });
        } catch (error) {
            if (!res.headersSent) reply(['BUSY', 'SESSION_CONFLICT', 'SOURCE_CHANGED'].includes(error.code) ? 409 : 400,
                { error: error.code || 'FAILED', message: error.message });
        }
    });
    server.requestTimeout = 130000; server.headersTimeout = 10000;
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, '127.0.0.1', resolve);
    });
    return { server, port: server.address().port, close: () => new Promise((resolve) => server.close(resolve)) };
}
module.exports = { createApi };
