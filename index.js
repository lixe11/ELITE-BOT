require('dotenv').config();

const fs = require('fs');
const path = require('path');

const {
  Client,
  GatewayIntentBits,
  PermissionsBitField,
  ChannelType,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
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

const PREFIX = '.';

// PERSISTENT STORAGE

const DATA_DIR = '/data';
const DATA_FILE = path.join(DATA_DIR, 'elite-data.json');

try {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.accessSync(DATA_DIR, fs.constants.R_OK | fs.constants.W_OK);

  const oldFile = path.join(process.cwd(), 'elite-data.json');

  if (!fs.existsSync(DATA_FILE) && fs.existsSync(oldFile)) {
    fs.copyFileSync(oldFile, DATA_FILE);
  }
} catch (error) {
  console.error('Storage error:', error);
  process.exit(1);
}

let data = {};

try {
  if (fs.existsSync(DATA_FILE)) {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    data = raw.trim() ? JSON.parse(raw) : {};
  }
} catch (error) {
  console.error('Data loading error:', error);
  process.exit(1);
}

function saveData() {
  const tempFile = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(data, null, 2));
  fs.renameSync(tempFile, DATA_FILE);
}

function guildData(id) {
  if (!data[id]) data[id] = {};

  const gd = data[id];

  gd.categoryId ||= null;
  gd.joinChannelId ||= null;
  gd.tempChannels ||= {};
  gd.blacklist ||= [];
  gd.whitelist ||= [];
  gd.aliases ||= {};

  for (const [channelId, room] of Object.entries(gd.tempChannels)) {
    if (typeof room === 'string') {
      gd.tempChannels[channelId] = {
        ownerId: room,
        creatorId: room,
        panelMessageId: null,
        previousPosition: null
      };
    } else if (room && typeof room === 'object') {
      room.ownerId ||= room.creatorId;
      room.creatorId ||= room.ownerId;
      room.panelMessageId ||= null;
      room.previousPosition ??= null;
    }
  }

  return gd;
}

// PERMISSIONS

function isAdmin(member) {
  return member.permissions.has(
    PermissionsBitField.Flags.Administrator
  );
}

function canManage(member) {
  return member.permissions.has(
    PermissionsBitField.Flags.ManageChannels
  );
}

function hasPermission(member, permission) {
  return member.permissions.has(permission);
}

// VOICE HELPERS

function getRoom(message) {
  const channel = message.member.voice.channel;
  const gd = guildData(message.guild.id);

  if (!channel || !gd.tempChannels[channel.id]) return null;

  return channel;
}

function getOwner(gd, id) {
  return gd.tempChannels[id]?.ownerId || null;
}

function getCreator(gd, id) {
  return gd.tempChannels[id]?.creatorId || null;
}

function userMention(message) {
  return message.mentions.users.first();
}

async function fetchMember(guild, user) {
  if (!user) return null;
  return guild.members.fetch(user.id).catch(() => null);
}

// BUILT-IN ALIASES

const builtInAliases = {
  aliases: 'alias',
  show: 'unhide',
  open: 'unlock',
  unlok: 'unlock',
  promote: 'transfer',
  trans: 'transfer',
  tr: 'transfer',
  vtop: 'top',
  info: 'vcinfo',
  vinfo: 'vcinfo',
  voiceinfo: 'vcinfo',
  chatlock: 'tlock',
  textlock: 'tlock',
  lockchat: 'tlock',
  chatunlock: 'tunlock',
  textunlock: 'tunlock',
  unlockchat: 'tunlock',
  textmute: 'tmute',
  textunmute: 'tunmute',
  bl: 'blacklist',
  wl: 'whitelist',
  sub: 'vip'
};

const validCommands = [
  'setup', 'help', 'commands', 'panel', 'alias',
  'lock', 'unlock', 'hide', 'unhide',
  'transfer', 'reclaim', 'top', 'bottom',
  'vcinfo', 'tlock', 'tunlock', 'tmute', 'tunmute',
  'add', 'remove', 'limit', 'name', 'bitrate', 'claim',
  'permit', 'unpermit', 'reject', 'unreject',
  'blacklist', 'unblacklist', 'whitelist', 'unwhitelist',
  'kick', 'ban', 'timeout', 'clear',
  'vip', 'wrapped', 'task'
];

function resolveCommand(gd, command) {
  return gd.aliases[command] ||
    builtInAliases[command] ||
    command;
}
// HELP

function helpText() {
  return [
    '**👑 ELITE BOT V4 — COMMANDS**',
    '',
    '**🎙️ Voice System**',
    '`.setup` — Create voice system',
    '`.panel` — Open room panel',
    '`.vcinfo` — Room information',
    '`.claim` — Claim an unowned room',
    '',
    '**🔐 Room Controls**',
    '`.lock` / `.unlock`',
    '`.hide` / `.unhide`',
    '`.top` / `.bottom`',
    '`.transfer @user` / `.reclaim`',
    '`.name New Name`',
    '`.limit 5` (0 = unlimited)',
    '`.bitrate 64000`',
    '',
    '**👥 Members**',
    '`.add @user` / `.remove @user`',
    '`.permit @user` / `.reject @user`',
    '',
    '**💬 Text Controls**',
    '`.tlock` / `.tunlock`',
    '`.tmute @user` / `.tunmute @user`',
    '',
    '**🛡️ Lists**',
    '`.blacklist @user` / `.unblacklist @user`',
    '`.whitelist @user` / `.unwhitelist @user`',
    '',
    '**⚙️ Aliases**',
    '`.aliases` — Alias help',
    '`.alias add reject tfo`',
    '`.alias remove tfo`',
    '`.alias list`',
    '',
    '**⚖️ Moderation**',
    '`.kick @user` `.ban @user`',
    '`.timeout @user 10m`',
    '`.clear 10`',
    '',
    '**ℹ️ Other**',
    '`.vip` `.wrapped` `.task`'
  ].join('\n');
}

// PANEL BUTTONS

function panelRows() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('elite_lock')
        .setLabel('Lock')
        .setEmoji('🔒')
        .setStyle(ButtonStyle.Danger),

      new ButtonBuilder()
        .setCustomId('elite_unlock')
        .setLabel('Unlock')
        .setEmoji('🔓')
        .setStyle(ButtonStyle.Success),

      new ButtonBuilder()
        .setCustomId('elite_hide')
        .setLabel('Hide')
        .setEmoji('🙈')
        .setStyle(ButtonStyle.Secondary),

      new ButtonBuilder()
        .setCustomId('elite_unhide')
        .setLabel('Unhide')
        .setEmoji('👁️')
        .setStyle(ButtonStyle.Primary)
    ),

    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('elite_info')
        .setLabel('Room Info')
        .setEmoji('📊')
        .setStyle(ButtonStyle.Secondary),

      new ButtonBuilder()
        .setCustomId('elite_top')
        .setLabel('Top')
        .setEmoji('⬆️')
        .setStyle(ButtonStyle.Secondary),

      new ButtonBuilder()
        .setCustomId('elite_bottom')
        .setLabel('Bottom')
        .setEmoji('⬇️')
        .setStyle(ButtonStyle.Secondary)
    )
  ];
}

async function sendPanel(channel, ownerId, gd) {
  const room = gd.tempChannels[channel.id];
  if (!room) return;

  const panel = await channel.send({
    content:
      '👑 **ELITE TEMPORARY ROOM PANEL**\n' +
      `Room owner: <@${ownerId}>\n` +
      'Use the buttons below to control your room.',
    components: panelRows()
  });

  room.panelMessageId = panel.id;
  saveData();
}

// ROOM OWNERSHIP

async function getOwnedRoom(message, allowCreator = false) {
  const gd = guildData(message.guild.id);
  const channel = getRoom(message);

  if (!channel) {
    await message.reply(
      '❌ Join your temporary voice room first.'
    );
    return null;
  }

  const owner = getOwner(gd, channel.id);
  const creator = getCreator(gd, channel.id);

  if (owner !== message.author.id) {
    if (!(allowCreator && creator === message.author.id)) {
      await message.reply(
        '❌ You are not the owner of this room.'
      );
      return null;
    }
  }

  return channel;
}

// PANEL ACTIONS

async function applyRoomAction(interaction, action) {
  const gd = guildData(interaction.guild.id);
  const channel = interaction.channel;

  if (!gd.tempChannels[channel.id]) {
    return interaction.reply({
      content: '❌ This is not an ELITE temporary room.',
      ephemeral: true
    });
  }

  if (getOwner(gd, channel.id) !== interaction.user.id) {
    return interaction.reply({
      content: '❌ Only this room owner can use its panel.',
      ephemeral: true
    });
  }

  if (action === 'lock') {
    await channel.permissionOverwrites.edit(
      interaction.guild.id,
      { Connect: false }
    );
  }

  if (action === 'unlock') {
    await channel.permissionOverwrites.edit(
      interaction.guild.id,
      { Connect: null }
    );
  }

  if (action === 'hide') {
    await channel.permissionOverwrites.edit(
      interaction.guild.id,
      { ViewChannel: false }
    );

    await channel.permissionOverwrites.edit(
      interaction.user.id,
      { ViewChannel: true, Connect: true }
    );
  }

  if (action === 'unhide') {
    await channel.permissionOverwrites.edit(
      interaction.guild.id,
      { ViewChannel: null }
    );
  }

  if (action === 'top' || action === 'bottom') {
    const siblings = interaction.guild.channels.cache
      .filter(c =>
        c.parentId === channel.parentId &&
        c.type === ChannelType.GuildVoice
      )
      .sort((a, b) => a.position - b.position);

    const target = action === 'top'
      ? siblings.first()
      : siblings.last();

    if (target) await channel.setPosition(target.position);
  }

  if (action === 'info') {
    return interaction.reply({
      content:
        `**🎙️ ${channel.name}**\n` +
        `Owner: <@${getOwner(gd, channel.id)}>\n` +
        `Members: ${channel.members.size}\n` +
        `Limit: ${channel.userLimit || 'Unlimited'}\n` +
        `Bitrate: ${channel.bitrate}`,
      ephemeral: true
    });
  }

  return interaction.reply({
    content: `✅ ${action} completed.`,
    ephemeral: true
  });
}

// BOT READY

client.once('ready', () => {
  console.log(`ELITE BOT V4 online as ${client.user.tag}`);
});

// PANEL INTERACTIONS

client.on('interactionCreate', async interaction => {
  if (!interaction.isButton()) return;
  if (!interaction.customId.startsWith('elite_')) return;

  try {
    const action = interaction.customId.replace('elite_', '');
    await applyRoomAction(interaction, action);
  } catch (error) {
    console.error('Panel error:', error);

    const response = {
      content: `❌ Panel error: ${error.message}`,
      ephemeral: true
    };

    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(response).catch(() => {});
    } else {
      await interaction.reply(response).catch(() => {});
    }
  }
});
// COMMANDS

client.on('messageCreate', async message => {
  if (message.author.bot || !message.guild) return;
  if (!message.content.startsWith(PREFIX)) return;

  const args = message.content
    .slice(PREFIX.length)
    .trim()
    .split(/\s+/);

  const originalCommand = (args.shift() || '').toLowerCase();

  const gd = guildData(message.guild.id);
  const cmd = resolveCommand(gd, originalCommand);

  try {
    // HELP

    if (cmd === 'help' || cmd === 'commands') {
      return message.reply(helpText());
    }

    // ALIAS SYSTEM

    if (cmd === 'alias') {
      const action = (args[0] || '').toLowerCase();

      if (!action) {
        return message.reply(
          '**『 Alias 』**\n' +
          'Manage your custom command aliases\n\n' +
          '**Actions:**\n' +
          '`.alias add <command> <alias>`\n' +
          '`.alias remove <command | alias>`\n' +
          '`.alias list`'
        );
      }

      if (action === 'list') {
        const entries = Object.entries(gd.aliases);

        return message.reply(
          '**『 Alias List 』**\n' +
          (
            entries.length
              ? entries.map(([alias, command]) =>
                  `\`${alias}\` → \`${command}\``
                ).join('\n')
              : 'No aliases configured.'
          )
        );
      }

      if (action === 'add') {
        const target = (args[1] || '').toLowerCase();
        const alias = (args[2] || '').toLowerCase();

        if (!target || !alias) {
          return message.reply(
            'Use: `.alias add <command> <alias>`'
          );
        }

        if (!validCommands.includes(target)) {
          return message.reply('❌ Unknown command.');
        }

        if (
          validCommands.includes(alias) ||
          builtInAliases[alias] ||
          gd.aliases[alias]
        ) {
          return message.reply('❌ Alias already reserved.');
        }

        if (!/^[a-z0-9_-]{2,20}$/.test(alias)) {
          return message.reply(
            '❌ Alias must be 2-20 characters.'
          );
        }

        gd.aliases[alias] = target;
        saveData();

        return message.reply(
          `✅ Alias created: \`.${alias}\` → \`.${target}\``
        );
      }

      if (action === 'remove') {
        const name = (args[1] || '').toLowerCase();

        if (!name) {
          return message.reply(
            'Use: `.alias remove <command | alias>`'
          );
        }

        let removed = 0;

        if (gd.aliases[name]) {
          delete gd.aliases[name];
          removed++;
        }

        for (const [alias, command] of Object.entries(gd.aliases)) {
          if (command === name) {
            delete gd.aliases[alias];
            removed++;
          }
        }

        if (!removed) {
          return message.reply(
            '❌ Alias or command not found.'
          );
        }

        saveData();

        return message.reply(
          `✅ Removed ${removed} alias(es).`
        );
      }

      return message.reply(
        '❌ Unknown action. Use `.aliases` to see help.'
      );
    }

    // PANEL

    if (cmd === 'panel') {
      const channel = await getOwnedRoom(message);
      if (!channel) return;

      await sendPanel(channel, message.author.id, gd);

      return message.reply(
        '✅ Panel sent inside your voice room chat.'
      );
    }

    // SETUP

    if (cmd === 'setup') {
      if (!canManage(message.member)) {
        return message.reply(
          '❌ Manage Channels permission required.'
        );
      }

      if (
        gd.joinChannelId &&
        message.guild.channels.cache.has(gd.joinChannelId)
      ) {
        return message.reply(
          '⚠️ Voice setup already exists.'
        );
      }

      const category = await message.guild.channels.create({
        name: 'ELITE TEMP VOICE',
        type: ChannelType.GuildCategory
      });

      const join = await message.guild.channels.create({
        name: '➕ Join To Create',
        type: ChannelType.GuildVoice,
        parent: category.id
      });

      gd.categoryId = category.id;
      gd.joinChannelId = join.id;
      saveData();

      return message.reply(
        '✅ ELITE voice setup created.'
      );
    }

    // VIP / TASK / WRAPPED

    if (cmd === 'vip') {
      return message.reply(
        '👑 ELITE BOT features are free. No paid subscription is configured.'
      );
    }

    if (cmd === 'task') {
      return message.reply(
        '📋 Task system is not configured yet.'
      );
    }

    if (cmd === 'wrapped') {
      return message.reply(
        '📊 Wrapped statistics are not available yet. Historical activity was not collected.'
      );
    }

    // REJECT / PERMIT / UNREJECT / UNPERMIT

    if (['permit', 'unpermit', 'reject', 'unreject'].includes(cmd)) {
      if (!canManage(message.member)) {
        return message.reply(
          '❌ Manage Channels permission required.'
        );
      }

      const user = userMention(message);
      if (!user) {
        return message.reply(`Use: .${cmd} @user`);
      }

      const member = await fetchMember(message.guild, user);
      if (!member) {
        return message.reply('❌ Member not found.');
      }

      const rejecting = cmd === 'reject';
      const permitting = cmd === 'permit';

      if (rejecting) {
        if (!gd.blacklist.includes(user.id)) {
          gd.blacklist.push(user.id);
        }

        gd.whitelist = gd.whitelist.filter(
          id => id !== user.id
        );
      }

      if (permitting) {
        gd.blacklist = gd.blacklist.filter(
          id => id !== user.id
        );
      }

      if (cmd === 'unreject') {
        gd.blacklist = gd.blacklist.filter(
          id => id !== user.id
        );
      }

      let success = 0;
      let failed = 0;

      const channels = message.guild.channels.cache.filter(
        channel => channel.type === ChannelType.GuildVoice
      );

      for (const [, channel] of channels) {
        try {
          await channel.permissionOverwrites.edit(
            user.id,
            {
              ViewChannel: rejecting ? false : null,
              Connect: rejecting ? false : null
            }
          );

          success++;
        } catch (error) {
          failed++;
          console.error(
            'Voice permission error:',
            channel.id,
            error.message
          );
        }
      }

      if (rejecting && member.voice.channel) {
        await member.voice.disconnect().catch(() => {});
      }

      saveData();

      return message.reply(
        `✅ ${cmd} completed for ${user.tag}.\n` +
        `Voice channels updated: ${success}\n` +
        `Failed: ${failed}`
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
        return message.reply(
          '❌ Manage Server permission required.'
        );
      }

      const user = userMention(message);
      if (!user) {
        return message.reply(`Use: .${cmd} @user`);
      }

      const black = cmd.includes('blacklist');
      const adding = !cmd.startsWith('un');

      const list = black ? gd.blacklist : gd.whitelist;
      const other = black ? gd.whitelist : gd.blacklist;

      if (adding) {
        if (!list.includes(user.id)) list.push(user.id);

        const index = other.indexOf(user.id);
        if (index !== -1) other.splice(index, 1);
      } else {
        const index = list.indexOf(user.id);
        if (index !== -1) list.splice(index, 1);
      }

      saveData();

      return message.reply(
        `✅ ${cmd} updated for ${user.tag}.`
      );
    }

    // KICK

    if (cmd === 'kick') {
      if (!hasPermission(
        message.member,
        PermissionsBitField.Flags.KickMembers
      )) {
        return message.reply(
          '❌ Kick Members permission required.'
        );
      }

      const user = userMention(message);
      if (!user) return message.reply('Use: .kick @user');

      const member = await fetchMember(message.guild, user);
      if (!member) {
        return message.reply('❌ Member not found.');
      }

      await member.kick('Kicked by ELITE BOT');

      return message.reply(`✅ ${user.tag} kicked.`);
    }

    // BAN

    if (cmd === 'ban') {
      if (!hasPermission(
        message.member,
        PermissionsBitField.Flags.BanMembers
      )) {
        return message.reply(
          '❌ Ban Members permission required.'
        );
      }

      const user = userMention(message);
      if (!user) return message.reply('Use: .ban @user');

      await message.guild.members.ban(user.id);

      return message.reply(`✅ ${user.tag} banned.`);
    }

    // TIMEOUT

    if (cmd === 'timeout') {
      if (!hasPermission(
        message.member,
        PermissionsBitField.Flags.ModerateMembers
      )) {
        return message.reply(
          '❌ Moderate Members permission required.'
        );
      }

      const user = userMention(message);
      const duration = args[1];

      if (!user || !duration) {
        return message.reply('Use: .timeout @user 10m');
      }

      const match = duration.match(/^(\d+)(m|h|d)$/i);

      if (!match) {
        return message.reply('Use m, h or d.');
      }

      const multiplier = {
        m: 60000,
        h: 3600000,
        d: 86400000
      };

      const time =
        Number(match[1]) *
        multiplier[match[2].toLowerCase()];

      if (time < 60000 || time > 28 * 86400000) {
        return message.reply(
          'Duration must be 1 minute to 28 days.'
        );
      }

      const member = await fetchMember(message.guild, user);
      if (!member) {
        return message.reply('❌ Member not found.');
      }

      await member.timeout(time);

      return message.reply(
        `✅ ${user.tag} timed out for ${duration}.`
      );
    }

    // CLEAR MESSAGES

    if (cmd === 'clear') {
      if (!hasPermission(
        message.member,
        PermissionsBitField.Flags.ManageMessages
      )) {
        return message.reply(
          '❌ Manage Messages permission required.'
        );
      }

      const amount = Number(args[0]);

      if (
        !Number.isInteger(amount) ||
        amount < 1 ||
        amount > 99
      ) {
        return message.reply('Use: .clear 10 (1-99)');
      }

      const deleted = await message.channel.bulkDelete(
        amount + 1,
        true
      );

      return message.channel.send(
        `✅ Deleted ${Math.max(0, deleted.size - 1)} messages.`
      );
    }

    // CLAIM ROOM

    if (cmd === 'claim') {
      const channel = getRoom(message);

      if (!channel) {
        return message.reply(
          '❌ Join an ELITE temporary room first.'
        );
      }

      const currentOwner = getOwner(gd, channel.id);

      if (currentOwner && channel.members.has(currentOwner)) {
        return message.reply(
          '❌ This room already has an active owner.'
        );
      }

      gd.tempChannels[channel.id].ownerId = message.author.id;
      saveData();

      return message.reply(
        '👑 You are now the room owner.'
      );
    }

    // ROOM COMMANDS

    const roomCommands = [
      'lock', 'unlock', 'hide', 'unhide',
      'transfer', 'reclaim', 'top', 'bottom',
      'vcinfo', 'tlock', 'tunlock', 'tmute', 'tunmute',
      'add', 'remove', 'limit', 'name', 'bitrate'
    ];

    if (roomCommands.includes(cmd)) {
      const channel = await getOwnedRoom(
        message,
        cmd === 'reclaim'
      );

      if (!channel) return;

      if (cmd === 'lock') {
        await channel.permissionOverwrites.edit(
          message.guild.id,
          { Connect: false }
        );

        return message.reply('🔒 Room locked.');
      }

      if (cmd === 'unlock') {
        await channel.permissionOverwrites.edit(
          message.guild.id,
          { Connect: null }
        );

        return message.reply('🔓 Room unlocked.');
      }

      if (cmd === 'hide') {
        await channel.permissionOverwrites.edit(
          message.guild.id,
          { ViewChannel: false }
        );

        await channel.permissionOverwrites.edit(
          message.author.id,
          { ViewChannel: true, Connect: true }
        );

        return message.reply('🙈 Room hidden.');
      }

      if (cmd === 'unhide') {
        await channel.permissionOverwrites.edit(
          message.guild.id,
          { ViewChannel: null }
        );

        return message.reply('👁️ Room visible.');
      }

      if (cmd === 'transfer') {
        const user = userMention(message);
        if (!user) {
          return message.reply('Use: .transfer @user');
        }

        const member = await fetchMember(message.guild, user);

        if (!member || member.user.bot) {
          return message.reply(
            '❌ Valid human member required.'
          );
        }

        gd.tempChannels[channel.id].ownerId = user.id;
        saveData();

        return message.reply(
          `👑 Ownership transferred to ${user.tag}.`
        );
      }

      if (cmd === 'reclaim') {
        if (getCreator(gd, channel.id) !== message.author.id) {
          return message.reply(
            '❌ Only the original creator can reclaim.'
          );
        }

        gd.tempChannels[channel.id].ownerId = message.author.id;
        saveData();

        return message.reply(
          '👑 Original ownership reclaimed.'
        );
      }

      if (cmd === 'top' || cmd === 'bottom') {
        const siblings = message.guild.channels.cache
          .filter(c =>
            c.parentId === channel.parentId &&
            c.type === ChannelType.GuildVoice
          )
          .sort((a, b) => a.position - b.position);

        const target = cmd === 'top'
          ? siblings.first()
          : siblings.last();

        if (target) {
          await channel.setPosition(target.position);
        }

        return message.reply(`✅ Room moved to ${cmd}.`);
      }

      if (cmd === 'vcinfo') {
        return message.reply(
          '**🎙️ ROOM INFORMATION**\n' +
          `Name: ${channel.name}\n` +
          `Owner: <@${getOwner(gd, channel.id)}>\n` +
          `Creator: <@${getCreator(gd, channel.id)}>\n` +
          `Members: ${channel.members.size}\n` +
          `Limit: ${channel.userLimit || 'Unlimited'}\n` +
          `Bitrate: ${channel.bitrate}`
        );
      }
            // TEXT LOCK / UNLOCK

      if (cmd === 'tlock' || cmd === 'tunlock') {
        await channel.permissionOverwrites.edit(
          message.guild.id,
          {
            SendMessages: cmd === 'tlock' ? false : null
          }
        );

        return message.reply(
          cmd === 'tlock'
            ? '🔒 Room chat locked.'
            : '🔓 Room chat unlocked.'
        );
      }

      // TEXT MUTE / UNMUTE

      if (cmd === 'tmute' || cmd === 'tunmute') {
        const user = userMention(message);
        if (!user) {
          return message.reply(`Use: .${cmd} @user`);
        }

        await channel.permissionOverwrites.edit(
          user.id,
          {
            SendMessages: cmd === 'tmute' ? false : null
          }
        );

        return message.reply(
          `✅ ${cmd} completed for ${user.tag}.`
        );
      }

      // ADD / REMOVE MEMBER

      if (cmd === 'add' || cmd === 'remove') {
        const user = userMention(message);
        if (!user) {
          return message.reply(`Use: .${cmd} @user`);
        }

        const member = await fetchMember(message.guild, user);
        if (!member) {
          return message.reply('❌ Member not found.');
        }

        await channel.permissionOverwrites.edit(
          user.id,
          {
            ViewChannel: cmd === 'add',
            Connect: cmd === 'add'
          }
        );

        if (
          cmd === 'remove' &&
          member.voice.channelId === channel.id
        ) {
          await member.voice.disconnect().catch(() => {});
        }

        return message.reply(
          cmd === 'add'
            ? `✅ ${user.tag} can join your room.`
            : `🚫 ${user.tag} removed from your room.`
        );
      }

      // ROOM LIMIT

      if (cmd === 'limit') {
        const limit = Number(args[0]);

        if (
          !Number.isInteger(limit) ||
          limit < 0 ||
          limit > 99
        ) {
          return message.reply('Use: .limit 5 (0-99)');
        }

        await channel.setUserLimit(limit);

        return message.reply(
          `✅ Limit set to ${limit || 'unlimited'}.`
        );
      }

      // ROOM NAME

      if (cmd === 'name') {
        const name = args.join(' ').trim();

        if (!name || name.length > 100) {
          return message.reply('Use: .name New Room Name');
        }

        await channel.setName(name);

        return message.reply(`✅ Room renamed to ${name}.`);
      }

      // ROOM BITRATE

      if (cmd === 'bitrate') {
        const bitrate = Number(args[0]);

        if (!Number.isInteger(bitrate)) {
          return message.reply('Use: .bitrate 64000');
        }

        if (
          bitrate < 8000 ||
          bitrate > message.guild.maximumBitrate
        ) {
          return message.reply(
            `❌ Maximum bitrate is ${message.guild.maximumBitrate}.`
          );
        }

        await channel.setBitrate(bitrate);

        return message.reply(
          `✅ Bitrate set to ${bitrate}.`
        );
      }
    }

    if (!validCommands.includes(cmd)) {
      return message.reply(
        '❓ Unknown command. Use `.help`.'
      );
    }

  } catch (error) {
    console.error(`Command ${cmd} error:`, error);

    return message.reply(
      `❌ ${cmd} failed: ${error.message || 'Unknown error'}`
    ).catch(() => {});
  }
});

// TEMPORARY VOICE CHANNELS

client.on('voiceStateUpdate', async (oldState, newState) => {
  try {
    const guild = newState.guild || oldState.guild;
    const gd = guildData(guild.id);

    // CREATE TEMPORARY ROOM

    if (
      newState.channelId &&
      newState.channelId === gd.joinChannelId
    ) {
      const member = newState.member;
      if (!member) return;

      // Reject list only.
      if (gd.blacklist.includes(member.id)) {
        await member.voice.disconnect().catch(() => {});
        return;
      }

      const channel = await guild.channels.create({
        name: `🔊 ${member.user.username}`.slice(0, 100),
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
        creatorId: member.id,
        panelMessageId: null,
        previousPosition: null
      };

      saveData();

      // Apply blacklist to the new room.

      for (const id of gd.blacklist) {
        await channel.permissionOverwrites.edit(id, {
          ViewChannel: false,
          Connect: false
        }).catch(() => {});
      }

      await member.voice.setChannel(channel).catch(async error => {
        console.error('Moving member failed:', error);

        delete gd.tempChannels[channel.id];
        saveData();

        await channel.delete().catch(() => {});
      });

      // Send room panel.

      if (member.voice.channelId === channel.id) {
        await sendPanel(channel, member.id, gd).catch(error => {
          console.error('Panel sending failed:', error);
        });
      }
    }

    // DELETE EMPTY TEMPORARY ROOM

    if (
      oldState.channelId &&
      gd.tempChannels[oldState.channelId]
    ) {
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

// LOGIN

if (!process.env.DISCORD_TOKEN) {
  console.error('DISCORD_TOKEN is missing.');
  process.exit(1);
}

client.login(process.env.DISCORD_TOKEN);
