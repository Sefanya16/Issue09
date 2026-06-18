function redactPII(text) {
    if (!text) return '';
    const phoneRegex = /(08\d{8,11})|(\+62\d{8,11})/g;
    return String(text).replace(phoneRegex, '[REDACTED_PHONE]');
}

function redactObject(value) {
    if (typeof value === 'string') {
        return redactPII(value);
    }

    if (Array.isArray(value)) {
        return value.map(redactObject);
    }

    if (!value || typeof value !== 'object') {
        return value;
    }

    return Object.fromEntries(
        Object.entries(value).map(([key, entryValue]) => [key, redactObject(entryValue)])
    );
}

function getTelegramMessage(update) {
    return update.message || update.edited_message || update.channel_post || update.edited_channel_post || null;
}

function normalizeTelegramUpdate(update) {
    if (!update || typeof update !== 'object') {
        throw new Error('Invalid Telegram update payload');
    }

    if (update.update_id === undefined || update.update_id === null) {
        throw new Error('Telegram update is missing update_id');
    }

    const message = getTelegramMessage(update);

    if (!message) {
        throw new Error('Telegram update does not contain a supported message payload');
    }

    const sender = message.from || message.sender_chat || {};
    const chat = message.chat || {};
    const messageContent = message.text || message.caption || '';
    const messageType = message.text ? 'text' : message.caption ? 'caption' : 'unknown';

    return {
        source_channel: 'telegram',
        idempotency_key: `telegram:${update.update_id}`,
        raw_payload: update,
        normalized_message: {
            source_channel: 'telegram',
            telegram_update_id: update.update_id,
            telegram_message_id: message.message_id ?? null,
            telegram_chat_id: chat.id ?? null,
            sender_id: sender.id ?? null,
            sender_username: sender.username ?? null,
            message_type: messageType,
            message_content: messageContent,
            received_at: message.date ? new Date(message.date * 1000).toISOString() : new Date().toISOString()
        },
        redacted_message: redactPII(messageContent)
    };
}

module.exports = {
    normalizeTelegramUpdate,
    redactPII,
    redactObject
};