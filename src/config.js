const dotenv = require('dotenv');

dotenv.config();

function toNumber(value, fallback) {
    const parsed = Number.parseInt(value, 10);
    return Number.isNaN(parsed) ? fallback : parsed;
}

function getConfig() {
    return {
        port: toNumber(process.env.PORT, 3000),
        webhookPath: process.env.TELEGRAM_WEBHOOK_PATH || '/webhooks/telegram',
        telegramSecretToken: process.env.TELEGRAM_WEBHOOK_SECRET || '',
        database: {
            user: process.env.DB_USER || 'postgres',
            password: process.env.DB_PASSWORD || '',
            host: process.env.DB_HOST || '127.0.0.1',
            port: toNumber(process.env.DB_PORT, 5432),
            database: process.env.DB_NAME || 'postgres',
            ssl: process.env.DB_SSL === 'true'
        }
    };
}

module.exports = { getConfig };