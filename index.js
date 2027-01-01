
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

function guildData(id) {
  if (!data[id]) {
    data[id] = {
      categoryId: null,
      joinChannelId: null,
      tempChannels: {},
      blacklist: [],
      whitelist: [],
      stats: {}
    };
  }

  const gd = data[id];

  gd.tempChannels ||= {};
  gd.blacklist ||= [];
  gd.whitelist ||= [];
  gd.stats ||= {};

  // Migrate old channel ownership data.
  for (const [channelId, value] of Object.entries(gd.tempChannels)) {
    if (typeof value === 'string') {
      gd.tempChannels[channelId] = {
        ownerId: value,
        creatorId: value
      };
    }
  }

  return gd;
}

function getOwnerId(gd, channelId) {
  return gd.tempChannels[channelId]?.ownerId || null;
}

function getCreatorId(gd, channelId) {
  return gd.tempChannels[channelId]?.creatorId || null;
}

function hasPermission(member, permission) {
  return member.permissions.has(permission);
}

function getOwnedChannel(message) {
  const gd = guildData(message.guild.id);
  const channel = message.member.voice.channel;

  if (!channel || !gd.tempChannels[channel.id]) return null;
  if (getOwnerId(gd, channel.id) !== message.author.id) return null;

  return channel;
}

function isAdmin(member) {
  return member.permissions.has(
    PermissionsBitField.Flags.Administrator
  );
}

function mention(message) {
  return message.mentions.users.first();
}

async function getMember(guild, user) {
  if (!user) return null;
  return guild.members.fetch(user.id).catch(() => null);
}

function helpText() {
  return [
    '**👑 ELITE BOT — COMMANDS**',
    '',
    '**🎙️ Voice setup**',
    '`.setup` — Create temporary voice system',
    '`.help` — Show all commands',
    '`.commands` — Show command list',
    '`.vcinfo` — Voice room information',
    '',
    '**🔐 Voice controls**',
    '`.lock` / `.unlock` — Lock or unlock room',
    '`.hide` / `.unhide` — Hide or show room',
    '`.top` / `.bottom` — Move room position',
    '`.transfer @user` — Transfer ownership',
    '`.reclaim` — Original creator gets ownership back',
    '`.claim` — Claim an unowned temporary room',
    '`.name NewName` — Rename room',
    '`.limit 5` — Set member limit (0 = unlimited)',
    '`.bitrate 64000` — Set voice bitrate',
    '',
    '**👥 Member controls**',
    '`.add @user` — Allow member in your room',
    '`.remove @user` — Remove member from your room',
    '`.permit @user` — Allow access to voice channels',
    '`.unpermit @user` — Remove voice permission override',
    '`.reject @user` — Block voice access',
    '`.unreject @user` — Remove voice block',
    '',
    '**💬 Text controls**',
    '`.tlock` / `.tunlock` — Lock or unlock voice chat',
    '`.tmute @user` / `.tunmute @user` — Text mute controls',
    '',
    '**🛡️ Lists**',
    '`.blacklist @user` / `.unblacklist @user`',
    '`.whitelist @user` / `.unwhitelist @user`',
    '',
    '**⚖️ Moderation**',
    '`.kick @user` — Kick member',
    '`.ban @user` — Ban member',
    '`.timeout @user 10m` — Timeout member',
    '`.clear 10` — Delete messages',
    '',
    '**ℹ️ Information**',
    '`.vip` — VIP information',
    '`.wrapped` — Activity recap status',
    '`.task` — Task information',
    '`.resetdata` — Reset bot data (Admin only)',
    '',
    '**Prefix:** `.`'
  ].join('\n');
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
    texteunmute: 'tunmute',
    addman: 'add',
    addmember: 'add',
    removeman: 'remove',
    removemember: 'remove',
    unbanvoice: 'unreject',
    allow: 'permit',
    deny: 'reject'
  };

  const cmd = aliases[command] || command;
  const gd = guildData(message.guild.id);

  try {
    // HELP

    if (cmd === 'help' || cmd === 'commands') {
      return message.reply(helpText());
    }

    if (cmd === 'vip') {
      return message.reply(
        '**👑 ELITE VIP**\n' +
        'ELITE BOT basic features are free.\n' +
        'There are no paid subscriptions configured.'
      );
    }

    if (cmd === 'task') {
      return message.reply(
        '📋 Task system is not configured yet.'
      );
    }

    if (cmd === 'wrapped') {
      return message.reply(
        '📊 Activity recap is not available yet. ' +
        'Statistics collection must be added first.'
      );
    }

    // RESET DATA

    if (cmd === 'resetdata') {
      if (!isAdmin(message.member)) {
        return message.reply('❌ Administrator permission required.');
      }

      return message.reply(
        '⚠️ This will reset saved bot data for this server. ' +
        'It may disconnect existing temporary room ownership. ' +
        'Type `.confirmreset` to confirm.'
      );
    }

    if (cmd === 'confirmreset') {
      if (!isAdmin(message.member)) {
        return message.reply('❌ Administrator permission required.');
      }

      data[message.guild.id] = {
        categoryId: null,
        joinChannelId: null,
        tempChannels: {},
        blacklist: [],
        whitelist: [],
        stats: {}
      };

      saveData();
      return message.reply('✅ Server bot data reset.');
    }

    // SETUP

    if (cmd === 'setup') {
      if (!hasPermission(
        message.member,
        PermissionsBitField.Flags.ManageChannels
      )) {
        return message.reply('❌ Manage Channels permission required.');
      }

      if (
        gd.joinChannelId &&
        message.guild.channels.cache.has(gd.joinChannelId)
      ) {
        return message.reply('⚠️ Voice setup already exists.');
      }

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
        `✅ Setup complete!\nCategory: ${category.name}\n` +
        `Join channel: ${joinChannel.name}`
      );
    }

    // GLOBAL VOICE ACCESS

    if ([
      'permit', 'reject', 'unpermit', 'unreject'
    ].includes(cmd)) {
      if (!hasPermission(
        message.member,
        PermissionsBitField.Flags.ManageChannels
      )) {
        return message.reply('❌ Manage Channels permission required.');
      }

      const user = mention(message);
      if (!user) return message.reply(`Use: .${cmd} @user`);

      const member = await getMember(message.guild, user);
      if (!member) return message.reply('❌ Member not found.');

      const allow = cmd === 'permit' || cmd === 'unreject';
      const reset = cmd === 'unpermit' || cmd === 'unreject';

      let success = 0;
      let failed = 0;

      const channels = message.guild.channels.cache.filter(
        c => c.type === ChannelType.GuildVoice
      );

      for (const [, channel] of channels) {
        try {
          if (reset) {
            await channel.permissionOverwrites.delete(user.id);
          } else {
            await channel.permissionOverwrites.edit(user.id, {
              ViewChannel: allow,
              Connect: allow
            });
          }
          success++;
        } catch (error) {
          failed++;
          console.error(`Voice overwrite failed in ${channel.id}:`, error.message);
        }
      }

      if (cmd === 'permit') {
        gd.blacklist = gd.blacklist.filter(id => id !== user.id);
        if (!gd.whitelist.includes(user.id)) gd.whitelist.push(user.id);
      }

      if (cmd === 'reject') {
        gd.whitelist = gd.whitelist.filter(id => id !== user.id);
        if (!gd.blacklist.includes(user.id)) gd.blacklist.push(user.id);

        if (member.voice.channel) {
          await member.voice.disconnect('Rejected by ELITE-BOT').catch(() => {});
        }
      }

      if (cmd === 'unpermit') {
        gd.whitelist = gd.whitelist.filter(id => id !== user.id);
      }

      if (cmd === 'unreject') {
        gd.blacklist = gd.blacklist.filter(id => id !== user.id);
      }

      saveData();

      return message.reply(
        `✅ ${cmd} completed for ${user.tag}.\n` +
        `Channels updated: ${success}\nFailed: ${failed}`
      );
    }

    // BLACKLIST / WHITELIST

    if ([
      'blacklist', 'unblacklist',
      'whitelist', 'unwhitelist'
    ].includes(cmd)) {
      if (!hasPermission(
        message.member,
        PermissionsBitField.Flags.ManageGuild
      )) {
        return message.reply('❌ Manage Server permission required.');
      }

      const user = mention(message);
      if (!user) return message.reply(`Use: .${cmd} @user`);

      const addBlacklist = cmd === 'blacklist';
      const addWhitelist = cmd === 'whitelist';

      if (addBlacklist || addWhitelist) {
        const list = addBlacklist ? gd.blacklist : gd.whitelist;
        const other = addBlacklist ? gd.whitelist : gd.blacklist;

        other.splice(other.indexOf(user.id), other.includes(user.id) ? 1 : 0);
        if (!list.includes(user.id)) list.push(user.id);
      } else {
        const list = cmd === 'unblacklist' ? gd.blacklist : gd.whitelist;
        const index = list.indexOf(user.id);
        if (index !== -1) list.splice(index, 1);
      }

      saveData();
      return message.reply(`✅ ${cmd} updated for ${user.tag}.`);
    }

    // MODERATION

    if (cmd === 'kick') {
      if (!hasPermission(
        message.member,
        PermissionsBitField.Flags.KickMembers
      )) return message.reply('❌ You do not have permission.');

      const user = mention(message);
      if (!user) return message.reply('Use: .kick @user');

      const member = await getMember(message.guild, user);
      if (!member) return message.reply('❌ Member not found.');

      await member.kick('Kicked by ELITE-BOT');
      return message.reply(`✅ ${user.tag} was kicked.`);
    }

    if (cmd === 'ban') {
      if (!hasPermission(
        message.member,
        PermissionsBitField.Flags.BanMembers
      )) return message.reply('❌ You do not have permission.');

      const user = mention(message);
      if (!user) return message.reply('Use: .ban @user');

      await message.guild.members.ban(user.id);
      return message.reply(`✅ ${user.tag} was banned.`);
    }

    if (cmd === 'timeout') {
      if (!hasPermission(
        message.member,
        PermissionsBitField.Flags.ModerateMembers
      )) return message.reply('❌ You do not have permission.');

      const user = mention(message);
      const duration = args[1];

      if (!user || !duration) {
        return message.reply('Use: .timeout @user 10m');
      }

      const match = duration.match(/^(\d+)(m|h|d)$/i);
      if (!match) return message.reply('Use m, h or d.');

      const amount = Number(match[1]);
      const unit = match[2].toLowerCase();
      const multiplier = {
        m: 60000,
        h: 3600000,
        d: 86400000
      };

      const milliseconds = amount * multiplier[unit];

      if (milliseconds < 60000 || milliseconds > 28 * 86400000) {
        return message.reply('Duration must be between 1 minute and 28 days.');
      }

      const member = await getMember(message.guild, user);
      if (!member) return message.reply('❌ Member not found.');

      await member.timeout(milliseconds);
      return message.reply(`✅ ${user.tag} timed out for ${duration}.`);
    }

    if (cmd === 'clear') {
      if (!hasPermission(
        message.member,
        PermissionsBitField.Flags.ManageMessages
      )) return message.reply('❌ You do not have permission.');

      const amount = Number(args[0]);

      if (!Number.isInteger(amount) || amount < 1 || amount > 100) {
        return message.reply('Use: .clear 10 (1-100)');
      }

      const deleted = await message.channel.bulkDelete(amount + 1, true);

      return message.channel.send(
        `✅ Deleted ${Math.max(0, deleted.size - 1)} messages.`
      );
    }

    // OWNER VOICE COMMANDS

    const ownerCommands = [
      'lock', 'unlock', 'hide', 'unhide',
      'transfer', 'reclaim', 'top', 'bottom',
      'vcinfo', 'tlock', 'tunlock',
      'tmute', 'tunmute', 'add', 'remove',
      'limit', 'name', 'bitrate'
    ];

    if (ownerCommands.includes(cmd)) {
      const channel = getOwnedChannel(message);

      if (!channel) {
        return message.reply(
          '❌ You must be the owner of your temporary voice channel.'
        );
      }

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
        const user = mention(message);
        if (!user) return message.reply('Use: .transfer @user');

        const member = await getMember(message.guild, user);
        if (!member) return message.reply('❌ Member not found.');
        if (member.user.bot) return message.reply('❌ Bots cannot own channels.');

        gd.tempChannels[channel.id].ownerId = user.id;
        saveData();

        return message.reply(`👑 Ownership transferred to ${user.tag}.`);
      }

      if (cmd === 'reclaim') {
        const creatorId = getCreatorId(gd, channel.id);

        if (creatorId !== message.author.id) {
          return message.reply('❌ Only the original creator can reclaim this room.');
        }

        gd.tempChannels[channel.id].ownerId = message.author.id;
        saveData();

        return message.reply('👑 You reclaimed your original channel ownership.');
      }

      if (cmd === 'top') {
        const siblings = message.guild.channels.cache
          .filter(c => c.parentId === channel.parentId && c.type === ChannelType.GuildVoice)
          .sort((a, b) => a.position - b.position);

        const first = siblings.first();

        await channel.setPosition(first ? first.position : 1);
        return message.reply('✅ Channel moved near the top of its category.');
      }

      if (cmd === 'bottom') {
        const siblings = message.guild.channels.cache
          .filter(c => c.parentId === channel.parentId && c.type === ChannelType.GuildVoice)
          .sort((a, b) => a.position - b.position);

        const last = siblings.last();

        await channel.setPosition(last ? last.position : channel.position);
        return message.reply('✅ Channel moved near the bottom of its category.');
      }

      if (cmd === 'vcinfo') {
        return message.reply(
          '**🎙️ Voice Channel Info**\n' +
          `Name: ${channel.name}\n` +
          `Owner: <@${getOwnerId(gd, channel.id)}>\n` +
          `Original creator: <@${getCreatorId(gd, channel.id)}>\n` +
          `Members: ${channel.members.size}\n` +
          `User limit: ${channel.userLimit || 'Unlimited'}\n` +
          `Bitrate: ${channel.bitrate}\n` +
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
        const user = mention(message);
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

      if (cmd === 'add' || cmd === 'remove') {
        const user = mention(message);
        if (!user) return message.reply(`Use: .${cmd} @user`);

        const member = await getMember(message.guild, user);
        if (!member) return message.reply('❌ Member not found.');

        await channel.permissionOverwrites.edit(user.id, {
          ViewChannel: cmd === 'add',
          Connect: cmd === 'add'
        });

        return message.reply(
          cmd === 'add'
            ? `✅ ${user.tag} can now join your room.`
            : `🚫 ${user.tag} was removed from your room.`
        );
      }

      if (cmd === 'limit') {
        const limit = Number(args[0]);

        if (!Number.isInteger(limit) || limit < 0 || limit > 99) {
          return message.reply('Use: .limit 5 (0-99, 0 = unlimited)');
        }

        await channel.setUserLimit(limit);
        return message.reply(`✅ Room user limit set to ${limit || 'unlimited'}.`);
      }

      if (cmd === 'name') {
        const newName = args.join(' ').trim();

        if (!newName || newName.length > 100) {
          return message.reply('Use: .name New Room Name');
        }

        await channel.setName(newName);
        return message.reply(`✅ Room renamed to ${newName}.`);
      }

      if (cmd === 'bitrate') {
        const bitrate = Number(args[0]);

        if (!Number.isInteger(bitrate)) {
          return message.reply('Use: .bitrate 64000');
        }

        const maximum = message.guild.maximumBitrate;

        if (bitrate < 8000 || bitrate > maximum) {
          return message.reply(
            `❌ Bitrate must be between 8000 and ${maximum}.`
          );
        }

        await channel.setBitrate(bitrate);
        return message.reply(`✅ Bitrate set to ${bitrate}.`);
      }
    }

    // CLAIM AN UNOWNED TEMPORARY ROOM

    if (cmd === 'claim') {
      const channel = message.member.voice.channel;

      if (!channel || !gd.tempChannels[channel.id]) {
        return message.reply('❌ Join an ELITE temporary voice room first.');
      }

      const currentOwner = getOwnerId(gd, channel.id);

      if (currentOwner && channel.members.has(currentOwner)) {
        return message.reply('❌ This room already has an active owner.');
      }

      gd.tempChannels[channel.id].ownerId = message.author.id;
      saveData();

      return message.reply('👑 You are now the room owner.');
    }

    // UNKNOWN COMMAND

    const known = [
      'setup', 'help', 'commands', 'vip', 'task', 'wrapped',
      'resetdata', 'confirmreset',
      'permit', 'reject', 'unpermit', 'unreject',
      'blacklist', 'unblacklist', 'whitelist', 'unwhitelist',
      'kick', 'ban', 'timeout', 'clear',
      ...ownerCommands,
      'claim'
    ];

    if (!known.includes(cmd)) {
      return message.reply('❓ Unknown command. Use `.help` to see commands.');
    }

  } catch (error) {
    console.error(`Command ${cmd} error:`, error);

    return message.reply(
      `❌ ${cmd} failed: ${error.message || 'Unknown error'}. ` +
      'Check bot permissions and role hierarchy.'
    ).catch(() => {});
  }
});

// TEMPORARY VOICE CHANNEL SYSTEM

client.on('voiceStateUpdate', async (oldState, newState) => {
  try {
    const guild = newState.guild || oldState.guild;
    const gd = guildData(guild.id);

    // CREATE TEMP ROOM

    if (
      newState.channelId &&
      newState.channelId === gd.joinChannelId
    ) {
      const member = newState.member;

      if (!member) return;

      if (
        gd.blacklist.includes(member.id) ||
        (gd.whitelist.length > 0 && !gd.whitelist.includes(member.id))
      ) {
        await member.voice.disconnect().catch(() => {});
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

      gd.tempChannels[channel.id] = {
        ownerId: member.id,
        creatorId: member.id
      };

      saveData();

      // Apply blacklist to new room.
      for (const id of gd.blacklist) {
        await channel.permissionOverwrites.edit(id, {
          ViewChannel: false,
          Connect: false
        }).catch(() => {});
      }

      await member.voice.setChannel(channel).catch(async error => {
        console.error('Move member error:', error);
        delete gd.tempChannels[channel.id];
        saveData();
        await channel.delete().catch(() => {});
      });
    }

    // DELETE EMPTY TEMP ROOM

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

if (!process.env.DISCORD_TOKEN) {
  console.error('DISCORD_TOKEN is missing from environment variables.');
  process.exit(1);
}

client.login(process.env.DISCORD_TOKEN);
