require('dotenv').config();
const { Client, GatewayIntentBits, EmbedBuilder, SlashCommandBuilder } = require('discord.js');
const { Player } = require('discord-player');
const { DefaultExtractors } = require('@discord-player/extractor');
const { YoutubeiExtractor } = require('discord-player-youtubei');
const which = require('which');

// Suppress the annoying parser warnings in the console
process.env.YOUTUBEJS_LOG_LEVEL = 'error';

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers
    ]
});

const player = new Player(client);

async function initPlayer() {
    try {
        await player.extractors.register(YoutubeiExtractor, {
            streamOptions: {
                useClient: 'TVHTML5',
                disablePlayerResponseInteractions: true
            }
        });
        await player.extractors.loadMulti(DefaultExtractors);
        console.log("✅ Extractors loaded.");
    } catch (e) {
        console.error("❌ Failed to load extractors:", e);
    }
}
initPlayer();

client.once('ready', async () => {
    console.log(`Logged in as ${client.user.tag}`);
    const commands = [
        new SlashCommandBuilder().setName('play').setDescription('Play a song').addStringOption(opt => opt.setName('query').setDescription('Song name or URL').setRequired(true)),
        new SlashCommandBuilder().setName('skip').setDescription('Skip the song'),
        new SlashCommandBuilder().setName('leave').setDescription('Stop and leave'),
        new SlashCommandBuilder().setName('queue').setDescription('Show queue')
    ];
    await client.application.commands.set(commands);
});

player.events.on('playerStart', (queue, track) => {
    const embed = new EmbedBuilder()
        .setTitle("Now Playing")
        .setDescription(`**${track.title}** by ${track.author}`)
        .setThumbnail(track.thumbnail)
        .setColor(0x00ffaa);
    queue.metadata.send({ embeds: [embed] }).catch(() => {});
});

client.on('interactionCreate', async interaction => {
    if (!interaction.isCommand()) return;
    const { commandName, member, guild } = interaction;

    if (commandName === 'play') {
        if (!member.voice?.channel) return interaction.reply("Join a voice channel first!");
        await interaction.deferReply();
        
        const query = interaction.options.getString('query');

        try {
            const { track } = await player.play(member.voice.channel, query, {
                nodeOptions: {
                    metadata: interaction.channel,
                    selfDeaf: true,
                    volume: 80,
                    leaveOnEnd: false,
                    leaveOnEmpty: true,
                    leaveOnEmptyCooldown: 30000,
                },
                // Use AUTO so it handles Spotify/SoundCloud links correctly 
                // but utilizes our registered Youtubei for the backend audio
                searchEngine: 'auto' 
            });

            return interaction.followUp(`**${track.title}** added to queue!`);
        } catch (e) {
            console.error("Playback Error:", e);
            return interaction.followUp(`Playback failed: ${e.message}. Please try again or use a direct YouTube URL.`);
        }
    }

    if (commandName === 'skip') {
        const queue = player.nodes.get(guild.id);
        if (!queue || !queue.isPlaying()) return interaction.reply("Nothing is playing.");
        queue.node.skip();
        return interaction.reply("Skipped!");
    }

    if (commandName === 'leave') {
        const queue = player.nodes.get(guild.id);
        if (queue) queue.delete();
        return interaction.reply("Left the voice channel.");
    }

    if (commandName === 'queue') {
        const queue = player.nodes.get(guild.id);
        if (!queue) return interaction.reply("Queue is empty.");
        const tracks = queue.tracks.toArray().slice(0, 5).map((t, i) => `${i + 1}. ${t.title}`).join('\n');
        return interaction.reply(`**Queue:**\n${tracks || "Just the current song."}`);
    }
});

client.login(process.env.DISCORD_TOKEN);