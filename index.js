
require('dotenv').config();

const fs = require('fs');
const {
  Client,
  GatewayIntentBits,
  PermissionsBitField,
  ChannelType
} = require('discord.js');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.MessageContent
  ]
});

const prefix = '.';
const dataFile = './elite-data.json';

let data = {};

if (fs.existsSync(dataFile)) {
  try {
    data = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  } catch {
    data = {};
  }
}

function saveData() {
  fs.writeFileSync(dataFile, JSON.stringify(data, null, 2));
}

function guildData(guildId) {
  if (!data[guildId]) {
    data[guildId] = {
      categoryId: null,
      joinChannelId: null,
      tempChannels: {},
      blacklist: [],
      whitelist: []
    };
  }
  return data[guildId];
}

function hasPermission(member, permission) {
  return member.permissions.has(permission);
}

function getOwnedChannel(message) {
  const gd = guildData(message.guild.id);
  const voice = message.member.voice.channel;

  if (!voice) return null;
  if (gd.tempChannels[voice.id] !== message.author.id) return null;

  return voice;
}

client.once('ready', () => {
  console.log(`ELITE-BOT online as ${client.user.tag}`);
});

client.on('messageCreate', async message => {
  if (message.author.bot || !message.guild) return;
  if (!message.content.startsWith(prefix)) return;

  const args = message.content.slice(prefix.length).trim().split(/\s+/);
  const command = (args.shift() || '').toLowerCase();

  const aliases = {
    show: 'unhide',
    showchannel: 'unhide',
    open: 'unlock',
    unsed: 'unlock',
    '7el': 'unlock',
    unlok: 'unlock',
    promote: 'transfer',
    trans: 'transfer',
    tr: 'transfer',
    'owner-set': 'transfer',
    event: 'top',
    vtop: 'top',
    info: 'vcinfo',
    vinfo: 'vcinfo',
    voiceinfo: 'vcinfo',
    vstats: 'vcinfo',
    clock: 'tlock',
    chatlock: 'tlock',
    textlock: 'tlock',
    lockchat: 'tlock',
    cunlock: 'tunlock',
    chatunlock: 'tunlock',
    textunlock: 'tunlock',
    unlockchat: 'tunlock',
    textmute: 'tmute',
    textemute: 'tmute',
    textunmute: 'tunmute',
    texteunmute: 'tunmute'
  };

  const cmd = aliases[command] || command;

  try {

    // MODERATION

    if (cmd === 'kick') {
      if (!hasPermission(message.member, PermissionsBitField.Flags.KickMembers))
        return message.reply('❌ You do not have permission.');

      const user = message.mentions.users.first();
      if (!user) return message.reply('Mention a member.');

      const member = await message.guild.members.fetch(user.id);
      await member.kick('Kicked by ELITE-BOT');
      return message.reply(`✅ ${user.tag} was kicked.`);
    }

    if (cmd === 'ban') {
      if (!hasPermission(message.member, PermissionsBitField.Flags.BanMembers))
        return message.reply('❌ You do not have permission.');

      const user = message.mentions.users.first();
      if (!user) return message.reply('Mention a member.');

      await message.guild.members.ban(user.id);
      return message.reply(`✅ ${user.tag} was banned.`);
    }

    if (cmd === 'timeout') {
      if (!hasPermission(message.member, PermissionsBitField.Flags.ModerateMembers))
        return message.reply('❌ You do not have permission.');

      const user = message.mentions.users.first();
      const duration = args[1];

      if (!user || !duration)
        return message.reply('Use: .timeout @user 10m');

      const match = duration.match(/^(\d+)(m|h|d)$/i);
      if (!match) return message.reply('Use m, h or d.');

      const amount = Number(match[1]);
      const unit = match[2].toLowerCase();
      const multiplier = { m: 60000, h: 3600000, d: 86400000 };
      const milliseconds = amount * multiplier[unit];

      if (milliseconds < 60000 || milliseconds > 28 * 86400000)
        return message.reply('Duration must be between 1 minute and 28 days.');

      const member = await message.guild.members.fetch(user.id);
      await member.timeout(milliseconds);
      return message.reply(`✅ ${user.tag} timed out for ${duration}.`);
    }

    if (cmd === 'clear') {
      if (!hasPermission(message.member, PermissionsBitField.Flags.ManageMessages))
        return message.reply('❌ You do not have permission.');

      const amount = Number(args[0]);
      if (!Number.isInteger(amount) || amount < 1 || amount > 100)
        return message.reply('Use: .clear 10 (1-100)');

      const deleted = await message.channel.bulkDelete(amount + 1, true);
      return message.channel.send(`✅ Deleted ${Math.max(0, deleted.size - 1)} messages.`);
    }

    // SETUP TEMPORARY VOICE

    if (cmd === 'setup') {
      if (!hasPermission(message.member, PermissionsBitField.Flags.ManageChannels))
        return message.reply('❌ You need Manage Channels permission.');

      const gd = guildData(message.guild.id);

      if (gd.joinChannelId && message.guild.channels.cache.has(gd.joinChannelId))
        return message.reply('⚠️ Voice setup already exists.');

      const category = await message.guild.channels.create({
        name: 'ELITE TEMP VOICE',
        type: ChannelType.GuildCategory
      });

      const joinChannel = await message.guild.channels.create({
        name: '➕ Join To Create',
        type: ChannelType.GuildVoice,
        parent: category.id
      });

      gd.categoryId = category.id;
      gd.joinChannelId = joinChannel.id;
      saveData();

      return message.reply(
        `✅ Temporary Voice setup complete!\nCategory: ${category.name}\nJoin channel: ${joinChannel.name}`
      );
    }

    // PERMIT / REJECT ALL VOICE CHANNELS

    if (cmd === 'permit' || cmd === 'reject') {
      if (!hasPermission(message.member, PermissionsBitField.Flags.ManageChannels))
        return message.reply('❌ You need Manage Channels permission.');

      const user = message.mentions.users.first();
      if (!user) return message.reply(`Use: .${cmd} @user`);

      const gd = guildData(message.guild.id);
      const allow = cmd === 'permit';

      gd.blacklist = gd.blacklist.filter(id => id !== user.id);
      gd.whitelist = gd.whitelist.filter(id => id !== user.id);

      if (allow) gd.whitelist.push(user.id);
      else gd.blacklist.push(user.id);

      const channels = message.guild.channels.cache.filter(
        c => c.type === ChannelType.GuildVoice
      );

      for (const [, channel] of channels) {
        await channel.permissionOverwrites.edit(user.id, {
          ViewChannel: allow,
          Connect: allow
        });
      }

      if (!allow) {
        const member = await message.guild.members.fetch(user.id).catch(() => null);
        if (member?.voice.channel) {
          await member.voice.disconnect('Rejected by ELITE-BOT');
        }
      }

      saveData();
      return message.reply(
        allow
          ? `✅ ${user.tag} can join voice channels.`
          : `🚫 ${user.tag} is blocked from voice channels and disconnected if connected.`
      );
    }

    // TEMP VOICE CREATION

    if (cmd === 'lock' || cmd === 'unlock' ||
        cmd === 'hide' || cmd === 'unhide' ||
        cmd === 'transfer' || cmd === 'top' ||
        cmd === 'vcinfo' || cmd === 'tlock' ||
        cmd === 'tunlock' || cmd === 'tmute' ||
        cmd === 'tunmute') {

      const gd = guildData(message.guild.id);
      const channel = getOwnedChannel(message);

      if (!channel)
        return message.reply('❌ You must be in your own temporary voice channel.');

      if (cmd === 'lock') {
        await channel.permissionOverwrites.edit(message.guild.id, {
          Connect: false
        });
        await channel.permissionOverwrites.edit(message.author.id, {
          Connect: true,
          ViewChannel: true
        });
        return message.reply('🔒 Voice channel locked.');
      }

      if (cmd === 'unlock') {
        await channel.permissionOverwrites.edit(message.guild.id, {
          Connect: null
        });
        return message.reply('🔓 Voice channel unlocked.');
      }

      if (cmd === 'hide') {
        await channel.permissionOverwrites.edit(message.guild.id, {
          ViewChannel: false
        });
        await channel.permissionOverwrites.edit(message.author.id, {
          ViewChannel: true,
          Connect: true
        });
        return message.reply('🙈 Voice channel hidden.');
      }

      if (cmd === 'unhide') {
        await channel.permissionOverwrites.edit(message.guild.id, {
          ViewChannel: null
        });
        return message.reply('👁️ Voice channel visible.');
      }

      if (cmd === 'transfer') {
        const user = message.mentions.users.first();
        if (!user) return message.reply('Use: .transfer @user');

        const member = await message.guild.members.fetch(user.id);
        if (member.user.bot) return message.reply('Bots cannot own a temporary channel.');

        gd.tempChannels[channel.id] = user.id;
        saveData();

        return message.reply(`👑 Channel ownership transferred to ${user.tag}.`);
      }

      if (cmd === 'top') {
        await channel.setPosition(1);
        return message.reply('✅ Channel moved near the top of its category.');
      }

      if (cmd === 'vcinfo') {
        return message.reply(
          `**Voice Channel Info**\n` +
          `Name: ${channel.name}\n` +
          `Owner: <@${gd.tempChannels[channel.id]}>\n` +
          `Members: ${channel.members.size}\n` +
          `ID: ${channel.id}`
        );
      }

      if (cmd === 'tlock') {
        await channel.permissionOverwrites.edit(message.guild.id, {
          SendMessages: false
        });
        return message.reply('🔒 Voice chat locked.');
      }

      if (cmd === 'tunlock') {
        await channel.permissionOverwrites.edit(message.guild.id, {
          SendMessages: null
        });
        return message.reply('🔓 Voice chat unlocked.');
      }

      if (cmd === 'tmute' || cmd === 'tunmute') {
        const user = message.mentions.users.first();
        if (!user) return message.reply(`Use: .${cmd} @user`);

        await channel.permissionOverwrites.edit(user.id, {
          SendMessages: cmd === 'tmute' ? false : null
        });

        return message.reply(
          cmd === 'tmute'
            ? `🔇 ${user.tag} cannot send messages in this voice chat.`
            : `🔊 ${user.tag} can send messages again.`
        );
      }
    }

  } catch (error) {
    console.error('Command error:', error);
    return message.reply(
      '❌ Something went wrong. Check bot permissions and role hierarchy.'
    ).catch(() => {});
  }
});

// AUTOMATIC TEMP VOICE CHANNELS

client.on('voiceStateUpdate', async (oldState, newState) => {
  try {
    const guild = newState.guild || oldState.guild;
    const gd = guildData(guild.id);

    // Create a temporary channel when joining Join To Create
    if (newState.channelId && newState.channelId === gd.joinChannelId) {
      const member = newState.member;

      if (!member || gd.blacklist.includes(member.id)) {
        if (member) await member.voice.disconnect().catch(() => {});
        return;
      }

      const channel = await guild.channels.create({
        name: `🔊 ${member.user.username}`,
        type: ChannelType.GuildVoice,
        parent: gd.categoryId,
        permissionOverwrites: [
          {
            id: member.id,
            allow: [
              PermissionsBitField.Flags.ViewChannel,
              PermissionsBitField.Flags.Connect
            ]
          }
        ]
      });

      gd.tempChannels[channel.id] = member.id;
      saveData();

      for (const id of gd.blacklist) {
        await channel.permissionOverwrites.edit(id, {
          ViewChannel: false,
          Connect: false
        }).catch(() => {});
      }

      await member.voice.setChannel(channel).catch(async () => {
        delete gd.tempChannels[channel.id];
        saveData();
        await channel.delete().catch(() => {});
      });
    }

    // Delete empty temporary channels
    if (oldState.channelId && gd.tempChannels[oldState.channelId]) {
      const oldChannel = oldState.channel;

      if (oldChannel && oldChannel.members.size === 0) {
        delete gd.tempChannels[oldState.channelId];
        saveData();
        await oldChannel.delete().catch(() => {});
      }
    }

  } catch (error) {
    console.error('Voice system error:', error);
  }
});

client.login(process.env.DISCORD_TOKEN);
