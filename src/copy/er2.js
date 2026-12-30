/**
 * Teacher-facing wording for ECHO (ER2).
 *
 * The schema belongs to the ECHO repository and its labels and help were
 * written for developers ("namespace xAPI activity ids", "StatsProvider.jsx").
 * This file rewords them for the people who actually use the editor, without
 * touching the vendored schema — so `npm run sync-engine` can replace the
 * schema and this wording still applies. Anything not listed here keeps the
 * schema's own wording.
 *
 * Keys:
 *   intros   — a "how this works" box at the top of a sidebar page, keyed the
 *              way App.jsx keys sidebar entries (file, file@subtree, file#group,
 *              panel:name).
 *   files    — per content file: title, help, addLabel, and per-field label /
 *              help / optionLabels / addLabel (itemFields for list items).
 *   manifest, deploymentConfig — the same per-field overrides for the two
 *              settings panels. `advanced: true` moves a field into a closed
 *              "Advanced settings" section.
 *   screens  — names for the top-level groups of the interface text, in the
 *              order the player meets them.
 *   keyLabels — names for interface-text keys inside a briefing page.
 *
 * A `help: null` removes the schema's help without replacing it.
 */

const WARNING_SIGN = (title, help) => ({ label: `Warning sign: ${title}`, help });

export default {
  startBlank:
    "No accounts, posts or puzzles: you write everything yourself. The game's buttons and screen text are included, because the game can't run without them.",
  /* The first page a teacher sees: the order to work in. `go` lists the
     sidebar entries a step covers (for its "changed" dot); `links` are the
     buttons, as [label, sidebar entry]. */
  startHere: {
    title: 'Start here',
    intro:
      'ECHO is an escape room about AI and social media. Players log in to a made-up social network and solve four challenges before time runs out. To make it about your own topic, work through these steps in order. You don\'t have to change everything: whatever you leave keeps the original ECHO wording.',
    steps: [
      {
        title: 'Name your room',
        text: 'Give it a title and description, choose its languages and set the time limit.',
        go: ['panel:manifest'],
        links: [['Room settings', 'panel:manifest']],
      },
      {
        title: 'Rewrite the story',
        text: 'The mission brief is the first thing players read. Each challenge also opens with a short briefing message.',
        go: [
          'locales@messagesApp.messages.missionBrief', 'locales@messagesApp.messages.challenge1',
          'locales@messagesApp.messages.challenge2', 'locales@messagesApp.messages.challenge3',
          'locales@messagesApp.messages.challengeFinal',
        ],
        links: [['Mission brief', 'locales@messagesApp.messages.missionBrief']],
      },
      {
        title: 'Fill the social network',
        text: 'The feed and the official account\'s posts set the scene and teach the topic. They are not puzzles.',
        go: ['feed', 'postsEcho'],
        links: [['Educational feed', 'feed'], ['Official ECHO posts', 'postsEcho']],
      },
      {
        title: 'Challenge 1: bots or real people?',
        text: 'The accounts players judge, and the posts they read as evidence.',
        go: ['accounts', 'posts'],
        links: [['Accounts', 'accounts'], ['Their posts', 'posts']],
      },
      {
        title: 'Challenge 2: rebuild an AI-written post',
        text: 'The post players put back together word by word.',
        go: ['challenge2'],
        links: [['Phrase to reconstruct', 'challenge2']],
      },
      {
        title: 'Challenge 3: incorrect uses of AI',
        text: 'Posts from people who used AI, and the replies players choose between.',
        go: ['challenge3'],
        links: [['Cases', 'challenge3']],
      },
      {
        title: 'Final challenge: the community note',
        text: 'The statements players choose from to write their note.',
        go: ['final'],
        links: [['Statements', 'final']],
      },
      {
        title: 'Update the hints',
        text: 'Each challenge has hints for players who are stuck. Make sure they still fit your new content.',
        go: ['hints#1', 'hints#2', 'hints#3', 'hints#4'],
        links: [['Challenge 1', 'hints#1'], ['Challenge 2', 'hints#2'], ['Challenge 3', 'hints#3'], ['Final', 'hints#4']],
      },
      {
        title: 'Check and publish',
        text: 'Press Validate at the top and fix anything it lists. Then choose where students will play, and export.',
        go: ['panel:config'],
        links: [['Deployment', 'panel:config']],
      },
    ],
    tips: [
      'Your work is saved automatically in this browser, so you can close the tab and carry on later on this computer. To move a room to another computer or keep a backup, press Save project.',
      'Press ▶ Preview at the top to play your room as it is now, in a new tab. After more changes, reload that tab to see them. The game always starts from the beginning.',
      'A dot ● next to a section means you have changed it. Most fields you change can be put back with "↺ Reset to original" underneath them.',
      'Interface text holds the game\'s buttons and screen wording. Most rooms only need the sentences that mention the topic changed.',
    ],
  },

  intros: {
    'panel:manifest':
      'The basics of your room: its name, languages, time limit, the login players use at the start, and the videos that play during the game.',
    'locales@messagesApp.messages.missionBrief':
      'The first message players read. It explains what is going on and gives them the login. Where the password should appear, keep {{credentials.password}} — the game fills in the real one from Room settings.',
    locales:
      'Every piece of text the game shows on its buttons, menus and screens, grouped by screen. Use the search box to find a sentence you saw while playing. Most rooms only need the sentences that mention the topic changed — the rest can stay as it is.',
    feed:
      'Posts in the network\'s main feed. They set the scene and teach the topic; they are not part of any puzzle.',
    postsEcho: 'Posts from the network\'s own official account.',
    'locales@messagesApp.messages.challenge1': 'The message that introduces challenge 1.',
    accounts:
      'Challenge 1: players look at social media accounts and decide which are bots and which are real people. For each bot, they also tick the warning signs that gave it away.\n\n' +
      'For every account, tick "This is a bot", or leave it unticked for a real person. For a bot, tick each warning sign its profile and posts really show, and tick "Players must spot it" on the signs a player has to choose to get that bot right. Tick at least one for each bot, or any answer will count as right.\n\n' +
      'Each game shows a random selection of bots and real accounts. How many of each is set in Room settings.',
    posts:
      'The posts each account has published. Players read them as evidence, so a bot\'s posts should show its warning signs, for example emotional language or posting at odd hours.',
    'locales@messagesApp.messages.challenge2': 'The message that introduces challenge 2.',
    challenge2:
      'Challenge 2: players prove a post was written by AI by rebuilding it word by word, the way an AI writes. At each step they choose the next word from a few options. A wrong word sends them back to the start.\n\n' +
      'Write the post one word per row: the right word, and two or more wrong options to choose from. Each language has its own phrase — pick the language at the top.',
    'locales@messagesApp.messages.challenge3': 'The message that introduces challenge 3.',
    challenge3:
      'Challenge 3: players read posts from people who used AI, and reply to each with the best advice. Each case is one post plus the replies players choose from. Mark the right reply as correct.',
    'locales@messagesApp.messages.challengeFinal': 'The message that introduces the final challenge.',
    final:
      'Final challenge: players write a community note by choosing statements from this list. They succeed when they choose every statement you mark as one to choose, and none of the others.',
    'hints#1': 'Hints players can open when they are stuck in challenge 1. Each one has a short "I\'m stuck because…" line to pick, and the hint itself.',
    'hints#2': 'Hints players can open when they are stuck in challenge 2. Each one has a short "I\'m stuck because…" line to pick, and the hint itself.',
    'hints#3': 'Hints players can open when they are stuck in challenge 3. Each one has a short "I\'m stuck because…" line to pick, and the hint itself.',
    'hints#4': 'Hints players can open when they are stuck in the final challenge. Each one has a short "I\'m stuck because…" line to pick, and the hint itself.',
    credits:
      'Where each image in the room comes from, so the room can be shared legally. The list fills itself from the images the room uses; you only add the source and licence. To replace an image, change it on the page where it is used.',
  },

  manifest: {
    ruleMessages: {
      'Default language must be one of the room languages.': 'The default language has to be one of the room\'s languages.',
    },
    fields: {
      id: {
        label: 'Room code name',
        techName: 'room ID',
        help: 'A short name used in file names, for example my-history-room. Use lowercase letters, numbers and dashes, and give each room you make its own.',
        advanced: true,
      },
      title: { label: 'Room title', help: 'The name teachers see: it labels the room in the Escapp list and in the README of the exported folder. Players never see it — the title on their screen is part of the room text.' },
      description: {
        label: 'Room description',
        help: 'A short description of the room, for example for its Escapp page. Leave an empty line between paragraphs.',
      },
      author: { label: 'Author', help: 'Your name or your school\'s. Optional.' },
      languages: {
        label: 'Languages',
        help: 'Tick the languages players can choose. A language you add starts as a copy of the default language, ready to translate. To untick the default language, choose another default below first.',
      },
      defaultLanguage: { label: 'Default language', help: 'The language the room opens in.' },
      'timer.durationMs': { label: 'Time limit (minutes)', help: 'How long players have to escape.' },
      'credentials.username': {
        label: 'Login username',
        help: 'At the start, players log in to the social network with this username and the password below. The mission brief tells them what they are.',
      },
      'credentials.password': {
        label: 'Login password',
        help: 'To show the password in a message or hint, write {{credentials.password}} instead of the password itself. The game fills in the real one, so the text stays right if you change it here. {{credentials.username}} works the same way.',
      },
      'branding.appName': { label: 'Social network name', help: 'What the made-up social network is called in the game.' },
      'branding.logo': { label: 'Logo', help: 'The social network\'s full logo.' },
      'branding.logoShort': { label: 'Small logo', help: 'A compact version of the logo, for places with little space.' },
      'sampling.bots': {
        label: 'Bots per game',
        help: 'In challenge 1, each game picks this many bots at random from the accounts you mark as bots. Every language needs at least this many.',
      },
      'sampling.humans': {
        label: 'Real people per game',
        help: 'In challenge 1, each game picks this many real people at random from the accounts not marked as bots. Every language needs at least this many.',
      },
      'sampling.cases': {
        label: 'Cases per game (challenge 3)',
        help: 'How many cases players get. Keep 3 for Escapp, because the Escapp version always shows 3.',
        advanced: true,
      },
      'video.intro1': { label: 'Intro video, part 1', help: 'A link to an mp4 file, in each language. Not a YouTube or Vimeo page: the room waits for the video to end before it moves on, and a video page cannot tell it that.' },
      'video.intro2': { label: 'Intro video, part 2' },
      'video.explainer': { label: 'Challenge 2 video', help: 'The short teaching video players watch in challenge 2.' },
      'video.outroSuccess': { label: 'Ending video: escaped', help: 'Plays when players finish in time.' },
      'video.outroFail': { label: 'Ending video: time ran out' },
      'xapi.activityIdBase': {
        label: 'Learning-analytics ID',
        techName: 'xAPI activity ID base',
        help: 'Only matters if you collect learning analytics (see Deployment). Give every room its own, for example by adding your room\'s code name to the end.',
        advanced: true,
      },
    },
  },

  deploymentConfig: {
    ruleMessages: {
      'Provide both an LRS endpoint and credentials, or neither. Neither means reporting is simply off.':
        'Fill in both the learning-analytics server address and its key, or leave both empty. Empty just means nothing is collected.',
      'Required for the selected platform.': 'This is needed for where students will play.',
    },
    fields: {
      platform: {
        label: 'Where students will play',
        optionLabels: { standalone: 'On your own web space (self-hosted)', escapp: 'On Escapp' },
        help: 'This decides what the export button makes. Both choices are explained above.',
      },
      'escapp.locale': {
        label: 'Room language on Escapp',
        help: 'Leave on "follow Escapp" to show each student the room in the language they use Escapp in, or pick one language for everyone.',
      },
      router: {
        label: 'Kind of web space',
        techName: 'router',
        optionLabels: {
          history: 'A normal website (most web hosts, GitHub Pages)',
          hash: 'Moodle, or any host that cannot rewrite unknown paths',
        },
        help: 'Not sure? Choose the Moodle option: it works on any web server.',
      },
      'xapi.endpoint': {
        label: 'Learning-analytics server address',
        techName: 'xAPI endpoint',
        help: 'Optional. Only if you have a learning record store (LRS). Leave empty and the room collects nothing.',
      },
      'xapi.auth': {
        label: 'Learning-analytics key',
        techName: 'xAPI auth',
        help: 'The key your LRS gave you. Anyone who opens the room can read it, so use a key that can only send records, never an admin key.',
      },
      'escapp.level': {
        label: 'Education level',
        help: 'Who the room is for, shown on Escapp.',
        optionLabels: {
          primary: 'Primary school', secondary: 'Secondary school', vet: 'Vocational education',
          higher: 'Higher education', adult: 'Adult education', unspecified: 'Not specified',
          general: 'General audience', other: 'Other',
        },
      },
      'escapp.field': { label: 'Subject area', help: 'Shown on Escapp.' },
      'escapp.subjects': { label: 'Topics', help: 'A few topics separated by commas, shown on the room\'s Escapp page.' },
    },
  },

  files: {
    locales: {
      help: null,
      ruleMessages: {
        'Some interface keys are missing a translation.': 'Some interface text has no translation in this language yet.',
      },
    },

    accounts: {
      title: 'Challenge 1 accounts',
      help: null,
      ruleMessages: {
        'Not enough bot accounts for the configured sampling.':
          'There are fewer bots than "Bots per game" in Room settings. Add bots here, or lower that number.',
        'Not enough human accounts for the configured sampling.':
          'There are fewer real people than "Real people per game" in Room settings. Add real accounts here, or lower that number.',
        'No indicator is marked mandatory for this bot, so its quiz accepts any answer — including an empty one. Deliberate in some rooms; worth a look if it is not.':
          'This bot has no warning sign ticked under "Players must spot it", so any answer counts as right, even ticking nothing. Fine if you meant it; otherwise tick at least one.',
      },
      addLabel: 'Add account',
      fields: {
        username: { label: 'Username', help: 'The @name on the profile. Every account needs a different one.' },
        firstName: { label: 'Display name' },
        lastName: { label: 'Display name, second part', help: 'Optional.' },
        bio: { label: 'Bio' },
        avatarURL: { label: 'Profile picture' },
        verified: { label: 'Verified badge', help: 'Shows a verified tick. Bots can have one too.' },
        createdAt: {
          label: 'Account created on',
          help: 'Players use this to judge whether the account is new, so keep it consistent with "recently created account" below.',
        },
        'stats.followersCount': { label: 'Followers', help: 'Shown exactly as written, so "4K" or "500+" are fine.' },
        'stats.followingCount': { label: 'Following' },
        'stats.postsCount': { label: 'Number of posts' },
        'puzzle.isBot': { label: 'This is a bot', help: 'Leave unticked for a real person.' },
        'puzzle.abnormalRatio': WARNING_SIGN('strange follower numbers', 'Follows many accounts but gets little real interaction.'),
        'puzzle.recentAccount': WARNING_SIGN('recently created account', 'A new profile that is already very active.'),
        'puzzle.temporalActivity': WARNING_SIGN('suspicious posting times', 'Posts at very regular intervals or at odd hours.'),
        'puzzle.targetAudience': WARNING_SIGN('no clear audience', 'Posts aren\'t aimed at anyone in particular, sometimes repeated in several languages.'),
        'puzzle.emotions': WARNING_SIGN('plays on emotions', 'Exaggerated language meant to cause fear, urgency or outrage.'),
      },
    },

    posts: {
      title: 'Challenge 1 posts',
      addLabel: 'Add post',
      ruleMessages: {
        'Post references an account that does not exist in this language.':
          '"Posted by" names a username that isn\'t on the Accounts page for this language.',
      },
      fields: {
        id: { label: 'Post ID', help: 'A unique name for this post, for example firetruth-1. Players don\'t see it.' },
        username: { label: 'Posted by', help: 'The username of the account that posted it, exactly as on the Accounts page.' },
        firstName: { label: 'Display name', help: 'The name shown on the post. Usually the same as the account\'s.' },
        lastName: { label: 'Display name, second part' },
        avatarURL: { label: 'Picture on the post', help: 'Leave it empty to show the account\'s profile picture.' },
        content: { label: 'Post text' },
        mediaUrl: { label: 'Image in the post', help: 'Optional.' },
        createdAt: { label: 'Posted on' },
        'likes.likeCount': { label: 'Likes', help: 'Shown exactly as written, so "3k" is fine.' },
        comments: {
          label: 'Replies',
          help: 'Replies shown under the post. They can come from anyone, not only accounts on the Accounts page.',
          addLabel: 'Add reply',
          itemFields: {
            username: { label: 'Username' },
            firstName: { label: 'Display name' },
            lastName: { label: 'Display name, second part' },
            avatarURL: { label: 'Profile picture' },
            text: { label: 'Reply text' },
            createdAt: { label: 'Posted on' },
          },
        },
      },
    },

    postsEcho: {
      addLabel: 'Add post',
      fields: {
        id: { label: 'Post ID', help: 'A unique name for this post. Players don\'t see it.' },
        username: { label: 'Username' },
        firstName: { label: 'Display name', help: 'The official account\'s name, in each language.' },
        lastName: { label: 'Display name, second part' },
        content: { label: 'Post text' },
        avatarURL: { label: 'Profile picture' },
        mediaUrl: { label: 'Image in the post' },
        createdAt: { label: 'Posted on' },
        'likes.likeCount': { label: 'Likes', help: 'Shown exactly as written, so "751.4k" is fine.' },
      },
    },

    feed: {
      addLabel: 'Add post',
      fields: {
        handle: { label: 'Username', help: 'Every post in the feed needs a different one.' },
        firstName: { label: 'Display name' },
        lastName: { label: 'Display name, second part' },
        imageUser: { label: 'Profile picture' },
        text: { label: 'Post text' },
        imageURL: { label: 'Image in the post' },
        date: { label: 'Date shown', help: 'Shown exactly as written, for example 10/07/2025 17:45.' },
        likes: { label: 'Likes', help: 'Shown exactly as written, for example 4.8k.' },
      },
    },

    hints: {
      help: null,
      addLabel: 'Add hint',
      fields: {
        context: { label: 'When to use this hint', help: 'The short line players pick, for example "I don\'t know where to start".' },
        clue: {
          label: 'Hint',
          help: 'What the player reads. Write {{credentials.username}} or {{credentials.password}} to show the login details.',
        },
      },
    },

    challenge2: {
      title: 'Challenge 2 · Phrase to reconstruct',
      addLabel: 'Add phrase',
      ruleMessages: {
        'A phrase needs at least 3 words.': 'A phrase needs at least 3 words.',
        'Every word needs at least 2 alternatives, or the choice is trivial.':
          'Every word needs at least 2 wrong options, or there is nothing to choose between.',
      },
      fields: {
        id: { label: 'Phrase ID', help: 'A unique name, for example phrase-1. Players don\'t see it.' },
        prompt: {
          label: 'The AI prompt',
          help: 'What someone supposedly typed into the AI to get this post, for example "Generate 1 fact about the water cycle".',
        },
        words: {
          label: 'The post, word by word',
          help: null,
          addLabel: 'Add word',
          itemFields: {
            correct: { label: 'Right word' },
            percentage: {
              label: 'Likelihood (0 to 1)',
              help: 'Shown under the word once chosen, as how likely the AI was to pick it — for example 0.7. It doesn\'t affect scoring.',
            },
            alts: { label: 'Wrong options', help: 'At least two, separated by commas.' },
          },
        },
      },
    },

    challenge3: {
      title: 'Challenge 3 · Incorrect uses of AI',
      addLabel: 'Add case',
      ruleMessages: {
        'Each case needs exactly one correct response.': 'Each case needs exactly one reply marked as the right one.',
        'A case needs at least 2 options.': 'A case needs at least 2 replies to choose from.',
        'Fewer cases in the pool than the room shows per playthrough.': 'There are fewer cases than each game shows.',
      },
      fields: {
        id: { label: 'Case ID', help: 'A unique name, for example case-1. Players don\'t see it.' },
        aiOk: { label: 'This use of AI was fine', help: 'Tick if the person used AI responsibly; leave unticked if they misused it.' },
        'post.name': { label: 'Name of the person posting' },
        'post.handle': { label: 'Their username' },
        'post.date': { label: 'Date shown', help: 'Shown exactly as written.' },
        'post.image': { label: 'Their profile picture' },
        'post.postImage': { label: 'Image in the post', help: 'Optional.' },
        'post.text': { label: 'What they posted' },
        options: {
          label: 'Replies to choose from',
          help: 'The replies players choose between. Mark the right one.',
          addLabel: 'Add reply',
          itemFields: {
            text: { label: 'Reply' },
            isCorrect: { label: 'This is the right reply' },
          },
        },
      },
    },

    final: {
      title: 'Final challenge · Community note',
      addLabel: 'Add statement',
      ruleMessages: {
        'Need at least 2 correct statements.': 'At least 2 statements need "Players should choose this" ticked.',
        'Need at least 2 incorrect statements.': 'At least 2 statements need to be ones players should not choose.',
      },
      fields: {
        id: { label: 'Statement ID', help: 'A unique name or number. Players don\'t see it.' },
        text: { label: 'Statement' },
        correct: { label: 'Players should choose this', help: 'Tick for the statements that belong in a good community note.' },
        category: {
          label: 'Topic tag (optional)',
          help: 'A word that groups statements in learning-analytics reports, for example bot-detection. Players don\'t see it.',
        },
      },
    },

    credits: {
      help: null,
      addLabel: 'Add credit',
      fields: {
        asset: { label: 'Image', help: null },
        source: { label: 'Source', help: 'Where the image came from: a web address, "own work", or the AI tool that made it.' },
        licence: { label: 'Licence', help: 'For example CC BY 4.0.' },
        attribution: { label: 'Credit line', help: 'How the creator should be credited, if the licence asks for it.' },
      },
    },
  },

  screens: {
    messagesApp: 'Messages app: mission brief and challenge briefings',
    desktop: 'Desktop',
    socialLogin: 'Login screen',
    header: 'Social network header',
    nav: 'Social network menu',
    shared: 'Timer',
    home: 'Home feed',
    explore: 'Explore page',
    profile: 'Profile pages',
    post: 'Posts',
    comments: 'Comments',
    officialAccount: 'Official account',
    admin: 'Challenge 1 · Suspicious accounts',
    aiContentPage: 'Challenge 2 · AI-generated content page',
    aiVerifyPage: 'Challenge 2 · Verify page',
    aiVideoPage: 'Challenge 2 · Video page',
    aiPrompt: 'Challenge 2 · The prompt',
    aiChallengeBriefPage: 'Challenge 2 · Instructions',
    aiGamePage: 'Challenge 2 · Word game',
    aiIncorrectUsesPage: 'Challenge 3 · Incorrect uses of AI',
    createPost: 'Final challenge · Writing the community note',
    editPost: 'Editing a post',
    hintsApp: 'Hints app',
    filesApp: 'Files app',
    statsPanel: 'Statistics panel',
    time: 'Dates and times',
    playerOnboarding: 'Player introduction',
    survey: 'Before and after questions',
    sessionDialog: 'Pop-up messages',
    escapeRoomEnd: 'End of the room',
    errors: 'Error messages',
    langKey: 'Language code (leave as it is)',
  },

  keyLabels: {
    subject: 'Subject line',
    content: 'Message',
  },
};
