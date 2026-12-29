/**
 * Teacher-facing wording for Last Chance (ER3).
 *
 * Same idea and same keys as src/copy/er2.js: the schema belongs to the Last
 * Chance repository and is re-vendored by sync-engine, so its developer
 * wording is reworded here instead. Last Chance keeps nearly all of its
 * content in the game text, so most of this file is "how this works" boxes
 * for those pages.
 */

const PLACEHOLDERS =
  'Keep words in curly brackets, like {friend} or {minutes}, exactly as they are: the game fills them in.';

const districtIntro = (what) => `${what} ${PLACEHOLDERS}`;

const HINT_STEPS =
  'Hints for this part, step by step. In each step, "Prompts" are the questions players can pick and "Items" are the hints they open, in the same order: prompt #1 opens item #1. "Context" is the short line at the top.';

export default {
  startBlank:
    'No puzzle codes, test answer key or media credits: you fill those in yourself. The game text dictionary (the story, districts, questions and hints) is still pre-filled from the original room, because the game can\'t run without those keys.',

  startHere: {
    title: 'Start here',
    intro:
      'Last Chance is an escape room about ads, scams and fraudulent websites. A friend is about to buy a too-good-to-be-true deal, and players travel through four districts of a "Physical Internet" to collect evidence and talk them out of it before the offer expires. To make it your own, work through these steps. You don\'t have to change everything: whatever you leave keeps the original wording.',
    steps: [
      {
        title: 'Name your room',
        text: 'Give it a title and description, choose its languages and set the time limit.',
        go: ['panel:manifest'],
        links: [['Room settings', 'panel:manifest']],
      },
      {
        title: 'Set up the story',
        text: 'The welcome screen, the friend\'s deal and the mission players read before the clock starts.',
        go: ['locales@welcome', 'locales@intro', 'locales@names'],
        links: [['Welcome screen', 'locales@welcome'], ['Intro & portal', 'locales@intro'], ['Character names', 'locales@names']],
      },
      {
        title: 'Pre-test and post-test',
        text: 'The same three questions are asked before and after the districts, so you can see what players learned.',
        go: ['locales@story', 'testItems'],
        links: [['Questions', 'locales@story'], ['Correct answers', 'testItems']],
      },
      {
        title: 'The districts',
        text: 'Each district and corridor teaches one trick. Rewrite the text players read in each.',
        go: ['locales@rooms.link', 'locales@rooms.roulette', 'locales@rooms.influencer', 'locales@rooms.algorithm', 'locales@rooms.ads', 'locales@rooms.persuasion'],
        links: [
          ['Link District', 'locales@rooms.link'], ['Roulette', 'locales@rooms.roulette'],
          ['Influencer Avenue', 'locales@rooms.influencer'], ['Algorithm Control Room', 'locales@rooms.algorithm'],
          ['Ads corridor', 'locales@rooms.ads'], ['Persuasion Lab', 'locales@rooms.persuasion'],
        ],
      },
      {
        title: 'Update the hints',
        text: 'Each district has hints for players who are stuck. Make sure they still fit your new content.',
        go: ['locales@hints.room.link', 'locales@hints.room.rouletteInvestigation', 'locales@hints.room.influencer', 'locales@hints.room.algorithm', 'locales@hints.room.ads', 'locales@hints.room.persuasion'],
        links: [
          ['Link District', 'locales@hints.room.link'], ['Roulette', 'locales@hints.room.rouletteInvestigation'],
          ['Influencer Avenue', 'locales@hints.room.influencer'], ['Algorithm Control Room', 'locales@hints.room.algorithm'],
          ['Ads corridor', 'locales@hints.room.ads'], ['Persuasion Lab', 'locales@hints.room.persuasion'],
        ],
      },
      {
        title: 'Codes and the ending',
        text: 'The codes players type to open locked places, and what they read when they win or run out of time.',
        go: ['codes', 'locales@end', 'locales@escapeRoomEnd'],
        links: [['Puzzle codes', 'codes'], ['Win / lose', 'locales@end'], ['After the room', 'locales@escapeRoomEnd']],
      },
      {
        title: 'Check and publish',
        text: 'Press Validate at the top and fix anything it lists. Then choose where students will play, and export.',
        go: ['panel:config'],
        links: [['Deployment', 'panel:config']],
      },
    ],
    tips: [
      PLACEHOLDERS,
      'Your work is saved automatically in this browser, so you can close the tab and carry on later on this computer. To move a room to another computer or keep a backup, press Save project.',
      'Press ▶ Preview at the top to play your room as it is now, in a new tab. After more changes, reload that tab to see them. The game always starts from the beginning.',
      'A dot ● next to a section means you have changed it. Text you change can be put back with ↺ next to it.',
      'The web addresses on the Link District doors and the words inside the room photos cannot be changed.',
    ],
  },

  intros: {
    'panel:manifest':
      'The basics of your room: its name, languages and time limit. The time limit is also the friend\'s offer countdown in the story.',
    'locales@welcome': 'The first screen: players choose an alias, enter their age, pick a language and choose a character, Mia or Max.',
    'locales@names':
      'The two characters\' names. Some languages, like Finnish and Serbian, change a name\'s ending depending on its role in the sentence, so each name has a form for each case. In English and Spanish they are all the same. The game picks the right form wherever the text mentions a character.',
    'locales@intro': districtIntro('The story set-up players read before the clock starts: the friend\'s too-good-to-be-true deal, and the mission.'),
    'locales@map': 'The map players use to travel between districts.',
    'locales@items': districtIntro('The tools players collect in their bag, with a name and a short description for each.'),
    locales:
      `Every piece of text the game shows, grouped by part of the game. Use the search box to find a sentence you saw while playing. Most of it is also on the pages in the menu; this page shows it all in one place. ${PLACEHOLDERS}`,
    'locales@story':
      `The conversation with the friend before and after the districts, including the three test questions and their answer options ("Rounds"). The same questions are asked before and after, so you can compare what players learned. Which option is right is set on Correct answers. ${PLACEHOLDERS}`,
    testItems:
      'Which answer is right for each test question. The wording of the questions is on the Questions page; changing the right answer here changes it in every language. The other fields are only for learning-analytics reports and players don\'t see them.',
    'locales@rooms.link':
      `${districtIntro('District 1: players see three doors, each a link claiming to be a store, and block the fraudulent ones. Then they pick the warning signs that gave the fakes away.')}\n\n` +
      'The web addresses of the doors and the words inside the photos cannot be changed. Keep each note matching its real door address:\n\n' +
      'Round #1 — a: https://www.lunawear.com (real store) · b: https://www.lunawear.com-official.shop/ · c: https://www.lunawear-dealz.com\n\n' +
      'Round #2 — a: https://theshoefactory.com (real store) · b: http://shoefactory.com · c: http://shoefactory.free\n\n' +
      'Round #3 — a: https://magnumshop.com (real store) · b: https://rnagnumshop.com · c: https://magиumshop.com',
    'locales@hints.room.link': HINT_STEPS,
    'locales@rooms.roulette': districtIntro('A corridor with two prize wheels. Players investigate how each tempting offer tries to influence them. The first wheel always stops at slice 4 and the second wheel always stops at slice 8, so write the text players will land on in those slices.'),
    'locales@hints.room.rouletteInvestigation': HINT_STEPS,
    'locales@rooms.influencer': districtIntro('District 2: billboards and influencer feeds. Players label the sponsored posts, then check which products are real. The words inside the photos cannot be changed.'),
    'locales@hints.room.influencer': HINT_STEPS,
    'locales@rooms.algorithm': districtIntro('District 3: a giant computer turns personal data into personalised ads. Players feed it data and see how targeting works.'),
    'locales@hints.room.algorithm': HINT_STEPS,
    'locales@rooms.ads': districtIntro('A corridor of four generous-looking ad posters. Each poster hides the truth behind the offer, and a circled letter on each spells the corridor\'s code. Change those letters and the code changes too (see Puzzle codes).'),
    'locales@hints.room.ads': HINT_STEPS,
    'locales@rooms.persuasion': districtIntro('District 4: a gallery of glossy ads, each using one persuasion trick. Players name the trick by framing the poster, and revealed letters spell the lab\'s code (see Puzzle codes).'),
    'locales@hints.room.persuasion': HINT_STEPS,
    codes:
      'The codes players type to open locked places. Only the Algorithm Control Room code is edited here (exactly six digits). The other two are spelled by the circled letters on the posters, so each language\'s word is shown here for reference — change the poster letters on that district\'s Room text page to change them.',
    'locales@end': districtIntro('What players read when they convince the friend in time, or when the countdown reaches zero.'),
    'locales@escapeRoomEnd': 'The last screen, after the room is over.',
    'locales@survey': 'The feedback questions players answer after playing.',
    credits:
      'Where each image in the room comes from, so the room can be shared legally. Add the source and licence for every image you add or replace.',
  },

  manifest: {
    ruleMessages: {
      'Default language must be one of the room languages.': 'The default language has to be one of the room\'s languages.',
      'A room needs at least one district.': 'The room needs at least one puzzle — tick one under "Which puzzles are in the room".',
    },
    fields: {
      id: {
        label: 'Room code name',
        techName: 'room ID',
        help: 'A short name used in file names, for example my-scams-room. Use lowercase letters, numbers and dashes, and give each room you make its own.',
        advanced: true,
      },
      title: { label: 'Room title', help: 'The name of the room, in each language.' },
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
      'timer.durationMs': {
        label: 'Time limit (minutes)',
        help: 'How long players have before the friend\'s offer expires. The story shows this number wherever it says {minutes}, so the two always match.',
      },
      puzzles: {
        label: 'Which puzzles are in the room',
        /* What each one is about, and what players would miss — the schema's
           own notes name the tools in the engine's words. */
        optionNotes: {
          'link-district': 'Spotting fake web addresses. Players earn the card that decodes the emoji notes in Influencer Avenue.',
          'roulette-corridor': 'Prize wheels that are rigged. Nothing else depends on it.',
          'influencer-avenue': 'Paid posts and fake product photos. Players earn the report whose numbers open the Algorithm Control Room.',
          'algorithm-room': 'How ads are aimed at you. Players earn the flashlight that reveals the small print in the Ads Corridor.',
          'ads-corridor': 'Misleading ads and their small print.',
          'persuasion-room': 'The tricks ads use to persuade. Nothing else depends on it.',
        },
        help: 'Tick the places players will visit. All six is the full game, about 40 minutes; fewer makes a shorter lesson, and the map is redrawn so the journey matches. Leaving one out is safe: if a later puzzle needs the tool it gave, players simply start with that tool in their bag. The questions before and after the game are always included.',
      },
      readingWaits: {
        label: 'Give players time to read',
        help: 'Normally the game holds each explanation on screen for a moment before the button to go on appears, so a class cannot click straight past it. We are measuring whether that helps, so by default it is on some days and off on others. Choose "Always wait" if your class needs the time, or "Never wait" if your lesson is short.',
        optionLabels: {
          byDay: 'Some days, to help us measure it (recommended)',
          always: 'Always wait',
          never: 'Never wait',
        },
      },
      'branding.logo': { label: 'Logo', help: 'Optional. Leave empty to keep the game\'s own title.' },
      'media.baseUrl': {
        label: 'Where pictures, sounds and videos load from',
        techName: 'media base URL',
        help: 'The room\'s pictures, sounds and videos (about 40 MB) are not packed into the export. They load from this web address instead. Leave it as it is unless you host your own copy of them.',
        advanced: true,
      },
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
        'Some keys are missing a translation.': 'Some game text has no translation in this language yet.',
      },
    },

    codes: {
      help: null,
      addLabel: 'Add code',
      ruleMessages: { 'A room needs at least one code.': 'The room needs at least one code.' },
      fields: {
        id: { label: 'Code ID', help: 'Players don\'t see it.' },
        label: { label: 'Which puzzle', help: 'Which locked place this code opens.' },
        value: {
          label: 'The code',
          help: 'What players type into the keypad. Must be exactly six digits.',
        },
        perLanguage: {
          label: 'Spelled out by',
          help: 'If filled in, this code is spelled by letters in that game text, so it is different in each language. Change those letters and the code changes with them, and an Escapp room needs exporting again. Leave this as it is.',
        },
      },
    },

    testItems: {
      title: 'Test answers',
      help: null,
      addLabel: 'Add question',
      ruleMessages: {
        'The pre/post-test needs at least one item.': 'The pre- and post-test need at least one question.',
        'The answer key and the dictionary disagree about which option is correct.':
          'The right answer here does not match the one marked in the question text. Choose the right answer again to fix it.',
      },
      fields: {
        slug: {
          label: 'Analytics ID',
          help: 'Players don\'t see it. Keep it the same once the room is in use, so results stay comparable.',
        },
        name: { label: 'Question name for reports', help: 'A short description for learning-analytics reports. Players don\'t see it.' },
        correct: { label: 'Right answer', help: 'The option players must choose, shown with its real wording. Changing it here changes it in every language.' },
        options: {
          label: 'Analytics name for each option',
          help: 'Names for learning-analytics reports, one per option. Players don\'t see them. Leave them unless you change what the options mean.',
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
    welcome: 'Welcome screen',
    rotate: 'Turn your phone message',
    intro: 'Intro: the deal and the mission',
    story: 'Pre-test and post-test conversation',
    enter: 'Entering the Physical Internet',
    map: 'Map',
    nodes: 'Map places',
    hud: 'Top bar (timer, map, bag)',
    items: 'Inventory items',
    roomframe: 'District frame',
    rooms: 'Districts',
    hints: 'Hints',
    return: 'Returning to the friend',
    end: 'Win / lose',
    survey: 'Survey',
    escapeRoomEnd: 'After the room',
    session: 'Welcome back message',
    names: 'Character names',
    common: 'Shared buttons',
    debug: 'Developer testing (leave as it is)',
  },

  keyLabels: {
    titleLead: 'Title, first part',
    titleAccent: 'Title, highlighted part',
    eyebrow: 'Small heading',
    nominative: 'Nominative (basic form)',
    genitive: 'Genitive',
    partitive: 'Partitive',
    allative: 'Allative',
    ablative: 'Ablative',
    elative: 'Elative',
    accusative: 'Accusative',
    dative: 'Dative',
    instrumental: 'Instrumental',
    cta: 'Button text',
    letter: 'Letter for the code',
  },
};
