// app/api/zalo/route.ts
import { after } from 'next/server';
import { ZaloBot } from 'zalo-bot-platform-sdk';

const bot = new ZaloBot();
bot.on('text', (ctx) => ctx.reply(`Bạn vừa nói: ${ctx.text}`));

// `after` keeps the function alive until the handlers finish.
export const POST = bot.webhookFetch({ waitUntil: (work) => after(() => work) });

// Run once after deploying: await new ZaloBot().setWebhook('https://your-domain.com/api/zalo')
