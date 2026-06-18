const { startServer } = require('./src/server');

startServer().catch((error) => {
    console.error('[FATAL] Failed to start intake service:', error);
    process.exitCode = 1;
});