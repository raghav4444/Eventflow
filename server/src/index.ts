import express from 'express';

const app = express();
app.get('/api/v1/health', (_request, response) => response.json({ data: { status: 'ok' } }));
app.listen(Number(process.env.PORT ?? 4000));
