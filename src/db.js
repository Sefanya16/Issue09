const { Client } = require('pg');

function createDatabaseClient(databaseConfig) {
    return new Client({
        user: databaseConfig.user,
        password: databaseConfig.password,
        host: databaseConfig.host,
        port: databaseConfig.port,
        database: databaseConfig.database,
        ssl: databaseConfig.ssl ? { rejectUnauthorized: false } : false
    });
}

async function ensureSchema(client) {
    await client.query(`
        CREATE TABLE IF NOT EXISTS intake_message (
            id BIGSERIAL PRIMARY KEY,
            idempotency_key VARCHAR(255) UNIQUE NOT NULL,
            source_channel VARCHAR(50) NOT NULL,
            raw_payload JSONB NOT NULL,
            normalized_message JSONB NOT NULL,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
    `);
}

async function persistIntakeMessage(client, record) {
    const query = `
        INSERT INTO intake_message (
            idempotency_key,
            source_channel,
            raw_payload,
            normalized_message
        )
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (idempotency_key) DO NOTHING
        RETURNING id;
    `;

    const result = await client.query(query, [
        record.idempotency_key,
        record.source_channel,
        JSON.stringify(record.raw_payload),
        JSON.stringify(record.normalized_message)
    ]);

    return {
        inserted: result.rowCount === 1,
        id: result.rows[0]?.id ?? null
    };
}

module.exports = {
    createDatabaseClient,
    ensureSchema,
    persistIntakeMessage
};