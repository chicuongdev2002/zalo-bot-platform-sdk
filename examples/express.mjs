// npm install express
// node --env-file=.env examples/express.mjs
// .env: ZALO_BOT_TOKEN=..., ZALO_WEBHOOK_URL=https://your-domain.com/zalo
import express from 'express';
import { ZaloBot } from 'zalo-bot-platform-sdk';

const bot = new ZaloBot();
bot.on('text', (ctx) => ctx.reply(`Bạn vừa nói: ${ctx.text}`));

const app = express();
app.post('/zalo', bot.webhook());

app.listen(3000, async () => {
	const { verification } = await bot.setWebhook(process.env.ZALO_WEBHOOK_URL);
	console.log(verification?.outcome, verification?.hint);
});
