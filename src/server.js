const http = require('http');
const { URL } = require('url');
const { getConfig } = require('./config');
const { createDatabaseClient, ensureSchema, persistIntakeMessage } = require('./db');
const { normalizeTelegramUpdate, redactObject } = require('./telegram');

function sendJson(response, statusCode, payload) {
    response.writeHead(statusCode, {
        'content-type': 'application/json; charset=utf-8'
    });
    response.end(JSON.stringify(payload));
}

function readJsonBody(request, maxBytes = 1024 * 1024) {
    return new Promise((resolve, reject) => {
        let rawBody = '';

        request.on('data', (chunk) => {
            rawBody += chunk;

            if (Buffer.byteLength(rawBody, 'utf8') > maxBytes) {
                reject(new Error('Payload terlalu besar'));
                request.destroy();
            }
        });

        request.on('end', () => {
            if (!rawBody) {
                resolve({});
                return;
            }

            try {
                resolve(JSON.parse(rawBody));
            } catch (error) {
                reject(new Error('Body bukan JSON valid'));
            }
        });

        request.on('error', reject);
    });
}

function validateWebhookToken(request, expectedToken) {
    if (!expectedToken) {
        return true;
    }

    const incomingToken = request.headers['x-telegram-bot-api-secret-token'];
    return incomingToken === expectedToken;
}

async function handleRequest(request, response, context) {
    const requestUrl = new URL(request.url, 'http://localhost');

    if (request.method === 'GET' && requestUrl.pathname === '/healthz') {
        sendJson(response, 200, { ok: true });
        return;
    }

    if (request.method !== 'POST' || requestUrl.pathname !== context.webhookPath) {
        sendJson(response, 404, { error: 'Not found' });
        return;
    }

    if (!validateWebhookToken(request, context.telegramSecretToken)) {
        sendJson(response, 401, { error: 'Unauthorized' });
        return;
    }

    const payload = await readJsonBody(request);
    const normalized = normalizeTelegramUpdate(payload);
    const redactedPayload = redactObject(payload);
    const persistMessage = context.persistIntakeMessage || persistIntakeMessage;

    console.log('[INBOUND] Telegram webhook received:', JSON.stringify(redactedPayload));

    const result = await persistMessage(context.dbClient, normalized);

    if (!result.inserted) {
        console.warn(`[IDEMPOTENCY] Duplicate delivery ignored for ${normalized.idempotency_key}`);
        sendJson(response, 200, {
            ok: true,
            inserted: false,
            idempotency_key: normalized.idempotency_key
        });
        return;
    }

    console.log(`[SUCCESS] Intake persisted for ${normalized.idempotency_key}`);
    console.log(`[LOG] Redacted message: "${normalized.redacted_message}"`);

    sendJson(response, 200, {
        ok: true,
        inserted: true,
        idempotency_key: normalized.idempotency_key
    });
}

async function startServer() {
    const config = getConfig();
    const dbClient = createDatabaseClient(config.database);

    dbClient.on('error', (error) => {
        console.error('[ERROR] Database connection lost:', error.message || error);
    });

    await dbClient.connect();
    await ensureSchema(dbClient);

    const context = {
        dbClient,
        webhookPath: config.webhookPath,
        telegramSecretToken: config.telegramSecretToken,
        persistIntakeMessage
    };

    const server = http.createServer((request, response) => {
        handleRequest(request, response, context).catch((error) => {
            console.error('[ERROR] Intake request failed:', error.message || error);
            if (!response.headersSent) {
                sendJson(response, 500, { error: 'Internal Server Error' });
            }
        });
    });

    server.listen(config.port, () => {
        console.log(`[INFO] Telegram intake service listening on port ${config.port}`);
        console.log(`[INFO] Webhook path: ${config.webhookPath}`);
    });

    const shutdown = async () => {
        server.close();
        await dbClient.end();
    };

    process.on('SIGINT', async () => {
        await shutdown();
        process.exit(0);
    });

    process.on('SIGTERM', async () => {
        await shutdown();
        process.exit(0);
    });

    return { server, dbClient };
}

module.exports = {
    startServer,
    handleRequest,
    readJsonBody,
    validateWebhookToken
};