// node --env-file=.env examples/bot.mjs
// .env: ZALO_BOT_TOKEN=12345689:abc-xyz
import { ZaloBot } from 'zalo-bot-platform-sdk';

const bot = new ZaloBot();

bot.command('start', (ctx) => ctx.reply(`Xin chào ${ctx.from.display_name ?? 'bạn'}!`));

// Shows the IDs needed to send notifications to this chat later.
bot.command('id', (ctx) => ctx.reply(`Chat ID: ${ctx.chatId}`));

bot.hears(/cảm ơn/i, (ctx) => ctx.reply('Không có gì!'));

bot.on('text', (ctx) =>
	ctx.withTyping(async () => {
		// Call your AI or database here.
		await ctx.reply(`Bạn vừa nói: **${ctx.text}**`, { parseMode: 'markdown' });
	}),
);

bot.on('file', async (ctx) => {
	const file = await ctx.download();
	await ctx.reply(`Đã nhận ${file.name} (${file.data.length} byte)`);
});

await bot.start();
