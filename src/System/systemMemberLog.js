const { EmbedBuilder, Events } = require("discord.js");
const { getGuildSettings } = require("../infrastructure/storage");

const inviteCache = new Map();

function formatDate(timestamp) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(timestamp));
}

function formatDateTime(timestamp) {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(timestamp));
}

function getInviteKey(invite) {
  return invite.code;
}

async function cacheGuildInvites(guild) {
  if (!guild?.available) return;
  const invites = await guild.invites.fetch().catch(() => null);
  if (!invites) return;

  inviteCache.set(
    guild.id,
    new Map(
      [...invites.values()].map((invite) => [
        getInviteKey(invite),
        {
          code: invite.code,
          uses: invite.uses ?? 0,
          inviterId: invite.inviterId ?? invite.inviter?.id ?? null,
          inviterTag: invite.inviter?.tag ?? invite.inviter?.username ?? null,
          url: invite.url ?? null,
        },
      ]),
    ),
  );
}

async function resolveUsedInvite(member) {
  const guild = member.guild;
  const previousInvites = inviteCache.get(guild.id) ?? new Map();
  const currentInvites = await guild.invites.fetch().catch(() => null);
  if (!currentInvites) return null;

  const currentMap = new Map(
    [...currentInvites.values()].map((invite) => [
      getInviteKey(invite),
      {
        code: invite.code,
        uses: invite.uses ?? 0,
        inviterId: invite.inviterId ?? invite.inviter?.id ?? null,
        inviterTag: invite.inviter?.tag ?? invite.inviter?.username ?? null,
        url: invite.url ?? null,
      },
    ]),
  );

  inviteCache.set(guild.id, currentMap);

  for (const [code, currentInvite] of currentMap.entries()) {
    const previousInvite = previousInvites.get(code);
    const previousUses = previousInvite?.uses ?? 0;
    if ((currentInvite.uses ?? 0) > previousUses) {
      return currentInvite;
    }
  }

  return null;
}

function buildMemberJoinEmbed(member, usedInvite) {
  const userName = member.user.globalName || member.user.username;
  const userId = member.user.id;
  const createdAt = formatDate(member.user.createdTimestamp);
  const joinedAt = Date.now();
  const inviteCode = usedInvite?.code ? `\`${usedInvite.code}\`` : "알 수 없음";
  const inviter = usedInvite?.inviterId
    ? `<@${usedInvite.inviterId}>`
    : usedInvite?.inviterTag
      ? usedInvite.inviterTag
      : "알 수 없음";

  return new EmbedBuilder()
    .setColor(0x5dade2)
    .setDescription(`## ${userName}님의 입장 로그`)
    .setThumbnail(member.displayAvatarURL())
    .addFields(
      { name: "유저명", value: userName, inline: true },
      { name: "|  유저 ID", value: `| ${userId}`, inline: true },
      { name: "|  계정 생성일", value: `| ${createdAt}`, inline: true },
      { name: "사용된 초대코드", value: inviteCode, inline: true },
      { name: "|  초대코드 생성자", value: `| ${inviter}`, inline: true },
    )
    .setFooter({ text: `입장 시각 - ${formatDateTime(joinedAt)}` });
}

async function handleGuildMemberAdd(client, member) {
  try {
    const settings = await getGuildSettings(member.guild.id);
    if (!settings?.SYSTEM_MEMBER_LOG_ENABLED || !settings.SYSTEM_MEMBER_LOG_CHANNEL_ID) return;

    const logChannel = await client.channels.fetch(settings.SYSTEM_MEMBER_LOG_CHANNEL_ID).catch(() => null);
    if (!logChannel?.isTextBased?.() || typeof logChannel.send !== "function") return;

    const usedInvite = await resolveUsedInvite(member);
    const embed = buildMemberJoinEmbed(member, usedInvite);

    await logChannel.send({ embeds: [embed] });
  } catch (error) {
    console.error("시스템 멤버 입장 로그 전송 실패:", error);
  }
}

function registerSystemMemberLog(client) {
  client.once(Events.ClientReady, async (readyClient) => {
    await Promise.allSettled([...readyClient.guilds.cache.values()].map((guild) => cacheGuildInvites(guild)));
  });

  client.on(Events.GuildCreate, async (guild) => {
    await cacheGuildInvites(guild).catch(() => {});
  });

  client.on(Events.InviteCreate, async (invite) => {
    await cacheGuildInvites(invite.guild).catch(() => {});
  });

  client.on(Events.InviteDelete, async (invite) => {
    await cacheGuildInvites(invite.guild).catch(() => {});
  });

  client.on(Events.GuildMemberAdd, async (member) => {
    await handleGuildMemberAdd(client, member);
  });
}

module.exports = registerSystemMemberLog;











