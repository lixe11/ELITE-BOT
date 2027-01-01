
require('dotenv').config();

const {
  Client,
  GatewayIntentBits,
  PermissionsBitField
} = require('discord.js');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.MessageContent
  ]
});

const prefix = '.';

client.once('ready', () => {
  console.log(`ELITE-BOT is online as ${client.user.tag}`);
});

client.on('messageCreate', async (message) => {
  if (message.author.bot || !message.guild) return;
  if (!message.content.startsWith(prefix)) return;

  const args = message.content.slice(prefix.length).trim().split(/\s+/);
  const command = args.shift()?.toLowerCase();

  try {
    if (command === 'kick') {
      if (!message.member.permissions.has(PermissionsBitField.Flags.KickMembers))
        return message.reply('❌ You do not have permission.');

      const user = message.mentions.users.first();
      if (!user) return message.reply('❌ Mention a member.');

      const member = await message.guild.members.fetch(user.id);
      await member.kick('Kicked by ELITE-BOT');
      return message.reply(`✅ ${user.tag} was kicked.`);
    }

    if (command === 'ban') {
      if (!message.member.permissions.has(PermissionsBitField.Flags.BanMembers))
        return message.reply('❌ You do not have permission.');

      const user = message.mentions.users.first();
      if (!user) return message.reply('❌ Mention a member.');

      await message.guild.members.ban(user.id, {
        reason: 'Banned by ELITE-BOT'
      });
      return message.reply(`✅ ${user.tag} was banned.`);
    }

    if (command === 'timeout') {
      if (!message.member.permissions.has(PermissionsBitField.Flags.ModerateMembers))
        return message.reply('❌ You do not have permission.');

      const user = message.mentions.users.first();
      const duration = args[1];

      if (!user || !duration)
        return message.reply('❌ Use: .timeout @user 10m');

      const match = duration.match(/^(\d+)(m|h|d)$/i);
      if (!match) return message.reply('❌ Use m, h, or d.');

      const amount = Number(match[1]);
      const unit = match[2].toLowerCase();
      const multiplier = { m: 60000, h: 3600000, d: 86400000 };
      const milliseconds = amount * multiplier[unit];

      if (milliseconds > 28 * 86400000 || milliseconds < 60000)
        return message.reply('❌ Duration must be between 1 minute and 28 days.');

      const member = await message.guild.members.fetch(user.id);
      await member.timeout(milliseconds, 'Timeout by ELITE-BOT');

      return message.reply(`✅ ${user.tag} was timed out for ${duration}.`);
    }

    if (command === 'clear') {
      if (!message.member.permissions.has(PermissionsBitField.Flags.ManageMessages))
        return message.reply('❌ You do not have permission.');

      const amount = Number(args[0]);

      if (!Number.isInteger(amount) || amount < 1 || amount > 100)
        return message.reply('❌ Use: .clear 10 (1-100)');

      const deleted = await message.channel.bulkDelete(amount + 1, true);
      const reply = await message.channel.send(`✅ Deleted ${deleted.size - 1} messages.`);
      setTimeout(() => reply.delete().catch(() => {}), 5000);
    }

  } catch (error) {
    console.error(error);
    message.reply('❌ Something went wrong. Check bot permissions and role hierarchy.');
  }
});

client.login(process.env.DISCORD_TOKEN);
