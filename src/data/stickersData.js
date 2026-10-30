// Pre-defined Telegram-style animated sticker packs
export const STICKER_PACKS = [
  { id: 'workspace', name: 'Workspace', icon: 'building' },
  { id: 'all', name: 'All Stickers', icon: '🌟' },
  { id: 'trending', name: 'Trending & Hype', icon: '🔥' },
  { id: 'pepe', name: 'Pepe Legends', icon: '🐸' },
  { id: 'animals', name: 'Cute Pets & Animals', icon: '🐱' },
  { id: 'cyber', name: 'Cyber & Tech', icon: '⚡' },
  { id: 'party', name: 'Party & Vibes', icon: '🎉' },
];

export const ANIMATED_STICKERS = [
  { id: 'work_approved', name: 'Approved', pack: 'workspace', tags: 'approve yes confirm okay' },
  { id: 'work_shipped', name: 'Shipped it', pack: 'workspace', tags: 'ship release deploy rocket' },
  { id: 'work_coffee', name: 'Coffee time', pack: 'workspace', tags: 'coffee break morning time' },
  { id: 'work_thanks', name: 'Thank you', pack: 'workspace', tags: 'thanks thank grateful heart' },
  { id: 'work_great', name: 'Great work', pack: 'workspace', tags: 'great work congratulations star' },
  { id: 'work_focus', name: 'Focus mode', pack: 'workspace', tags: 'focus coding busy do not disturb' },
  { id: 'work_meeting', name: 'Let\'s talk', pack: 'workspace', tags: 'meeting talk video call' },
  { id: 'work_idea', name: 'New idea', pack: 'workspace', tags: 'idea thinking fire brainstorm' },
  { id: 'work_ontime', name: 'On my way', pack: 'workspace', tags: 'on my way coming soon' },
  { id: 'work_break', name: 'Take a break', pack: 'workspace', tags: 'relax rest break smile' },
  { id: 'work_done', name: 'All done', pack: 'workspace', tags: 'finished done complete success' },
  { id: 'work_team', name: 'Team effort', pack: 'workspace', tags: 'team together collaborate people' },
  // 🐸 Pepe Legends
  { id: 'pepe_chill', name: 'Pepe Chill', pack: 'pepe', tags: 'pepe frog coffee morning chill relax comfy' },
  { id: 'pepe_rave', name: 'Pepe Party', pack: 'pepe', tags: 'pepe party rave dance dj music neon cool' },
  { id: 'pepe_smug', name: 'Pepe Smug', pack: 'pepe', tags: 'pepe smug smile grin gold tooth ez win' },
  { id: 'pepe_crying', name: 'Pepe Sobbing', pack: 'pepe', tags: 'pepe cry crying tears sad sorrow pain no' },
  { id: 'pepe_hacker', name: 'Pepe Hacker', pack: 'pepe', tags: 'pepe hacker coding code matrix green tech dev' },
  { id: 'pepe_love', name: 'Pepe Heart', pack: 'pepe', tags: 'pepe love heart romantic crush blush cute' },

  // 🐱 Cute Animals
  { id: 'bongo_cat', name: 'Bongo Cat', pack: 'animals', tags: 'bongo cat music drums cute kitten pet kitty' },
  { id: 'doge_vibe', name: 'Vibing Doge', pack: 'animals', tags: 'doge dog shiba much wow cool sunglasses groove' },
  { id: 'capybara_zen', name: 'Zen Capybara', pack: 'animals', tags: 'capybara orange bath onsen chill relax ok i pull up' },
  { id: 'telegram_duck', name: 'Telegram Duck', pack: 'animals', tags: 'duck sailor bird cute waddle wink mascot quack' },
  { id: 'spooky_ghost', name: 'Spooky Spirit', pack: 'animals', tags: 'ghost spooky boo float cute halloween spirit' },
  { id: 'magic_unicorn', name: 'Pure Magic', pack: 'animals', tags: 'unicorn magic rainbow horn cute fantasy spark' },
  { id: 'panda_nom', name: 'Panda Nom', pack: 'animals', tags: 'panda bamboo eat cute bear hungry nom' },

  // 🔥 Trending & Hype
  { id: 'rocket_moon', name: 'To The Moon', pack: 'trending', tags: 'rocket moon blast off launch crypto space to the moon' },
  { id: 'fire_storm', name: 'Super Lit', pack: 'trending', tags: 'fire flame lit hot blaze burner rage viral' },
  { id: 'hundred_fire', name: 'Pure 100', pack: 'trending', tags: '100 points perfect fire score full score exam' },
  { id: 'mind_blown', name: 'Mind Blown', pack: 'trending', tags: 'mind blown explosion galaxy cosmic brain wow shock' },
  { id: 'heart_beat', name: 'Heart Pulse', pack: 'trending', tags: 'heart beat love pulse ecg romance pink 3d' },
  { id: 'money_rain', name: 'Money Rain', pack: 'trending', tags: 'money cash dollar rich rain wealth bags profit' },
  { id: 'diamond_hands', name: 'Diamond Hands', pack: 'trending', tags: 'diamond hands hodl crystal shine sparkle rich' },
  { id: 'chad_flex', name: 'Gigachad Flex', pack: 'trending', tags: 'gigachad bicep muscle strong flex power boss win' },

  // ⚡ Cyber & Tech
  { id: 'cyber_bot', name: 'Cyber Bot AI', pack: 'cyber', tags: 'robot bot ai scanner futuristic cyber tech metal' },
  { id: 'laser_eyes', name: 'Laser Eyes', pack: 'cyber', tags: 'laser eyes red burn rage focus target power' },
  { id: 'shield_guard', name: 'E2E Shield', pack: 'cyber', tags: 'shield lock security safe encrypted guard protected' },
  { id: 'lightning_volt', name: 'Ultra Voltage', pack: 'cyber', tags: 'lightning bolt electricity fast thunder power flash' },
  { id: 'skull_laugh', name: 'Evil Chuckle', pack: 'cyber', tags: 'skull laugh skeleton dead ha ha evil gamer' },
  { id: 'dizzy_ko', name: 'KO Knockout', pack: 'cyber', tags: 'dizzy stars spin knockout stun fail rip' },

  // 🎉 Party & Vibes
  { id: 'beer_cheers', name: 'Cheers Toast', pack: 'party', tags: 'beer drink cheers toast celebration party foam pint' },
  { id: 'pizza_melt', name: 'Pizza Slice', pack: 'party', tags: 'pizza cheese food delicious dinner slice yummy' },
  { id: 'popcorn_drama', name: 'Popcorn Time', pack: 'party', tags: 'popcorn cinema movie drama cinema snack eat' },
  { id: 'dj_turntable', name: 'DJ Party Deck', pack: 'party', tags: 'dj turntable vinyl music disco beat dance song' },
  { id: 'disco_ball', name: 'Disco Sparkle', pack: 'party', tags: 'disco ball sparkle dance party night club lights' },
  { id: 'trophy_champ', name: 'Champion Cup', pack: 'party', tags: 'trophy win champion winner gold 1st place gold' },
  { id: 'rain_cloud', name: 'Sad Cloud', pack: 'party', tags: 'rain cloud storm sad weather cry mood drip' },
];
