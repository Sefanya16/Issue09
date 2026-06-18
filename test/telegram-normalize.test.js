const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable, Writable } = require('node:stream');

const { normalizeTelegramUpdate, redactPII } = require('../src/telegram');
const { handleRequest } = require('../src/server');

test('normalizeTelegramUpdate maps Telegram payload to intake_message shape', () => {
    const payload = {
        update_id: 987654321,
        message: {
            message_id: 42,
            date: 1718695500,
            chat: {
                id: 123456789,
                type: 'private'
            },
            from: {
                id: 8807474,
                username: 'grace'
            },
            text: 'Halo, nomor saya 0812345678'
        }
    };

    const normalized = normalizeTelegramUpdate(payload);

    assert.equal(normalized.source_channel, 'telegram');
    assert.equal(normalized.idempotency_key, 'telegram:987654321');
    assert.equal(normalized.normalized_message.telegram_update_id, 987654321);
    assert.equal(normalized.normalized_message.telegram_message_id, 42);
    assert.equal(normalized.normalized_message.sender_id, 8807474);
    assert.equal(normalized.normalized_message.message_content, 'Halo, nomor saya 0812345678');
    assert.equal(normalized.redacted_message, 'Halo, nomor saya [REDACTED_PHONE]');
});

test('redactPII redacts Indonesian phone numbers', () => {
    assert.equal(redactPII('Hubungi +628123456789'), 'Hubungi [REDACTED_PHONE]');
});

test('handleRequest returns inserted false for duplicate deliveries', async () => {
    const payload = {
        update_id: 987654321,
        message: {
            message_id: 42,
            date: 1718695500,
            chat: { id: 123456789, type: 'private' },
            from: { id: 8807474, username: 'grace' },
            text: 'Halo, nomor saya 0812345678'
        }
    };

    const request = Readable.from([JSON.stringify(payload)]);
    request.method = 'POST';
    request.url = '/webhooks/telegram';
    request.headers = {};

    let body = '';
    const response = new Writable({
        write(chunk, encoding, callback) {
            body += chunk.toString();
            callback();
        }
    });

    response.writeHead = () => {};
    response.end = (chunk) => {
        if (chunk) {
            body += chunk.toString();
        }
    };

    let callCount = 0;
    const context = {
        dbClient: {},
        webhookPath: '/webhooks/telegram',
        telegramSecretToken: '',
        persistIntakeMessage: async () => {
            callCount += 1;
            return { inserted: callCount === 1, id: callCount === 1 ? 1 : null };
        }
    };

    await handleRequest(request, response, context);
    const firstResponse = JSON.parse(body);

    body = '';
    const secondRequest = Readable.from([JSON.stringify(payload)]);
    secondRequest.method = 'POST';
    secondRequest.url = '/webhooks/telegram';
    secondRequest.headers = {};

    await handleRequest(secondRequest, response, context);
    const secondResponse = JSON.parse(body);

    assert.equal(firstResponse.inserted, true);
    assert.equal(secondResponse.inserted, false);
    assert.equal(secondResponse.idempotency_key, 'telegram:987654321');
});