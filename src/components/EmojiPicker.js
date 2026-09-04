'use client';

import { useState, useMemo } from 'react';
import AnimatedSticker from './AnimatedSticker';
import { STICKER_PACKS, ANIMATED_STICKERS } from '../data/stickersData';

export const EMOJI_CATEGORIES = {
  'Smileys': {
    icon: '😊',
    label: 'Smileys & Emotion',
    emojis: [
      { char: '😀', tags: 'grinning face smile happy' },
      { char: '😃', tags: 'smiley happy joy laugh' },
      { char: '😄', tags: 'smile happy joy laugh eyes' },
      { char: '😁', tags: 'grin beaming happy teeth' },
      { char: '😆', tags: 'laughing lol haha closed eyes' },
      { char: '😅', tags: 'sweat smile relief nervous' },
      { char: '🤣', tags: 'rofl rolling on floor laughing haha' },
      { char: '😂', tags: 'joy tears laugh crying haha' },
      { char: '🙂', tags: 'slightly smiling calm' },
      { char: '🙃', tags: 'upside down silly sarcasm' },
      { char: '😉', tags: 'wink flirty joke' },
      { char: '😊', tags: 'blush smile happy proud' },
      { char: '😇', tags: 'angel halo innocent' },
      { char: '🥰', tags: 'love hearts smiling adored' },
      { char: '😍', tags: 'heart eyes love crush' },
      { char: '🤩', tags: 'star struck excited amazed' },
      { char: '😘', tags: 'kiss blowing heart love' },
      { char: '😗', tags: 'kissing duck face' },
      { char: '😚', tags: 'kiss closed eyes love' },
      { char: '😋', tags: 'yum delicious tongue licking' },
      { char: '😛', tags: 'tongue playful' },
      { char: '😜', tags: 'wink tongue wacky crazy' },
      { char: '🤪', tags: 'zany goofy crazy silly' },
      { char: '😝', tags: 'squinting tongue cheeky' },
      { char: '🤑', tags: 'money face rich cash dollar' },
      { char: '🤗', tags: 'hugging warm hands friendly' },
      { char: '🤭', tags: 'giggle hand over mouth oops' },
      { char: '🤫', tags: 'shush quiet secret' },
      { char: '🤔', tags: 'thinking hmm wonder ponder' },
      { char: '🫡', tags: 'salute respect yes sir' },
      { char: '🤐', tags: 'zipper mouth secret shut up' },
      { char: '🤨', tags: 'raised eyebrow skeptic suspicious' },
      { char: '😐', tags: 'neutral straight face meh' },
      { char: '😑', tags: 'expressionless blank unamused' },
      { char: '😶', tags: 'no mouth silent mute' },
      { char: '😏', tags: 'smirk cocky flirt sneaky' },
      { char: '😒', tags: 'unamused bored skeptical' },
      { char: '🙄', tags: 'rolling eyes whatever annoying' },
      { char: '😬', tags: 'grimace awkward oof yikes' },
      { char: '🤥', tags: 'lying pinocchio long nose' },
      { char: '😌', tags: 'relieved peaceful calm' },
      { char: '😔', tags: 'pensive sad depressed down' },
      { char: '😪', tags: 'sleepy tired snot' },
      { char: '🤤', tags: 'drooling hungry crave desire' },
      { char: '😴', tags: 'sleeping zzz tired dream' },
      { char: '😷', tags: 'mask sick hospital covid' },
      { char: '🤒', tags: 'thermometer sick fever' },
      { char: '🤕', tags: 'bandage hurt head injury' },
      { char: '🤢', tags: 'nauseated sick gross disgust' },
      { char: '🤮', tags: 'vomiting puke sick gross' },
      { char: '🥵', tags: 'hot sweating summer burning' },
      { char: '🥶', tags: 'cold freezing ice winter' },
      { char: '🥴', tags: 'woozy drunk dizzy groggy' },
      { char: '😵', tags: 'dizzy knocked out shock' },
      { char: '🤯', tags: 'mind blown explosion shocked' },
      { char: '🤠', tags: 'cowboy hat texas western' },
      { char: '🥳', tags: 'partying celebrate birthday horn' },
      { char: '😎', tags: 'sunglasses cool stylish suave' },
      { char: '🤓', tags: 'nerd glasses smart geek' },
      { char: '🧐', tags: 'monocle curious inspect' },
      { char: '😭', tags: 'crying tears sob sad weep' },
      { char: '😱', tags: 'screaming fear shock scared horror' },
      { char: '😡', tags: 'pouting rage angry mad red' },
      { char: '💀', tags: 'skull dead lol dying' },
      { char: '💩', tags: 'poop funny crap' },
    ],
  },
  'Gestures': {
    icon: '🖐️',
    label: 'People & Hands',
    emojis: [
      { char: '👋', tags: 'wave hello goodbye hi' },
      { char: '🤚', tags: 'raised back of hand' },
      { char: '🖐️', tags: 'hand fingers spread splayed' },
      { char: '✋', tags: 'raised hand stop high five' },
      { char: '🖖', tags: 'vulcan salute spock star trek' },
      { char: '👌', tags: 'ok sign perfect good got it' },
      { char: '🤌', tags: 'pinched fingers italian what' },
      { char: '🤏', tags: 'pinching hand small tiny little' },
      { char: '✌️', tags: 'peace sign victory two' },
      { char: '🤞', tags: 'crossed fingers luck wish hope' },
      { char: '🫰', tags: 'hand with index thumb kpop heart' },
      { char: '🤟', tags: 'love you gesture rock sign' },
      { char: '🤘', tags: 'rock on heavy metal horns' },
      { char: '🤙', tags: 'call me shaka hang loose' },
      { char: '👈', tags: 'point left back' },
      { char: '👉', tags: 'point right next' },
      { char: '👆', tags: 'point up above' },
      { char: '👇', tags: 'point down below' },
      { char: '☝️', tags: 'index point up wait' },
      { char: '🫵', tags: 'point at you uncle sam' },
      { char: '👍', tags: 'thumbs up like approve good yes' },
      { char: '👎', tags: 'thumbs down dislike bad no' },
      { char: '✊', tags: 'raised fist power strength' },
      { char: '👊', tags: 'fist bump punch bro' },
      { char: '🤛', tags: 'left fist bump' },
      { char: '🤜', tags: 'right fist bump' },
      { char: '👏', tags: 'clapping hands applause bravo' },
      { char: '🙌', tags: 'raising hands celebrate praise' },
      { char: '🫶', tags: 'heart hands love care' },
      { char: '👐', tags: 'open hands hug welcome' },
      { char: '🤲', tags: 'palms up together pray duaa' },
      { char: '🤝', tags: 'handshake deal agreement agree' },
      { char: '🙏', tags: 'folded hands pray please thanks gratitude' },
      { char: '💪', tags: 'flexed biceps muscle strong power' },
    ],
  },
  'Hearts': {
    icon: '❤️',
    label: 'Hearts & Love',
    emojis: [
      { char: '❤️', tags: 'red heart love passion romance' },
      { char: '🧡', tags: 'orange heart friendship' },
      { char: '💛', tags: 'yellow heart loyalty joy' },
      { char: '💚', tags: 'green heart nature eco' },
      { char: '💙', tags: 'blue heart trust peace' },
      { char: '💜', tags: 'purple heart luxury soul' },
      { char: '🖤', tags: 'black heart dark emo' },
      { char: '🤍', tags: 'white heart pure clean' },
      { char: '🤎', tags: 'brown heart earth chocolate' },
      { char: '💔', tags: 'broken heart sad breakup sorrow' },
      { char: '❣️', tags: 'heart exclamation mark emphasis' },
      { char: '💕', tags: 'two hearts floating love' },
      { char: '💞', tags: 'revolving hearts revolving love' },
      { char: '💓', tags: 'beating heart pulse love' },
      { char: '💗', tags: 'growing heart cute blush' },
      { char: '💖', tags: 'sparkling heart shiny love' },
      { char: '💘', tags: 'heart with arrow cupid love' },
      { char: '💝', tags: 'heart with ribbon gift present' },
      { char: '💟', tags: 'heart decoration purple' },
      { char: '💋', tags: 'kiss mark lipstick sexy' },
      { char: '💌', tags: 'love letter romantic post' },
      { char: '💐', tags: 'bouquet flowers romantic gift' },
      { char: '🌹', tags: 'rose red flower love' },
      { char: '🥀', tags: 'wilted flower dead rose sad' },
    ],
  },
  'Animals': {
    icon: '🐶',
    label: 'Animals & Nature',
    emojis: [
      { char: '🐶', tags: 'dog puppy shiba pet animal cute' },
      { char: '🐱', tags: 'cat kitten pet animal cute bongo' },
      { char: '🐭', tags: 'mouse rat rodent animal' },
      { char: '🐹', tags: 'hamster pet rodent cute' },
      { char: '🐰', tags: 'rabbit bunny cute animal' },
      { char: '🦊', tags: 'fox animal wild clever' },
      { char: '🐻', tags: 'bear teddy animal forest' },
      { char: '🐼', tags: 'panda cute animal bamboo' },
      { char: '🐻‍❄️', tags: 'polar bear arctic ice snow' },
      { char: '🐨', tags: 'koala australia cute animal' },
      { char: '🐯', tags: 'tiger animal cat wild roar' },
      { char: '🦁', tags: 'lion king animal wild roar' },
      { char: '🐮', tags: 'cow cattle animal farm' },
      { char: '🐷', tags: 'pig piggy farm animal cute' },
      { char: '🐸', tags: 'frog pepe toad animal green' },
      { char: '🐵', tags: 'monkey animal ape zoo jungle' },
      { char: '🐔', tags: 'chicken rooster bird farm' },
      { char: '🐧', tags: 'penguin bird arctic cute cold' },
      { char: '🐦', tags: 'bird tweet flying animal' },
      { char: '🦆', tags: 'duck sailor quack bird' },
      { char: '🦅', tags: 'eagle bird predator majestic' },
      { char: '🦉', tags: 'owl bird night wisdom smart' },
      { char: '🦄', tags: 'unicorn magic horn fantasy' },
      { char: '🐝', tags: 'bee honey insect bug' },
      { char: '🦋', tags: 'butterfly insect pretty winged' },
      { char: '🌸', tags: 'cherry blossom flower pink spring' },
      { char: '🌺', tags: 'hibiscus flower tropical' },
      { char: '🌻', tags: 'sunflower flower yellow summer' },
      { char: '🍀', tags: 'four leaf clover luck lucky green' },
    ],
  },
  'Food': {
    icon: '🍕',
    label: 'Food & Drinks',
    emojis: [
      { char: '🍕', tags: 'pizza slice cheese pepperoni dinner' },
      { char: '🍔', tags: 'hamburger burger fast food beef' },
      { char: '🍟', tags: 'french fries potato fast food' },
      { char: '🌭', tags: 'hotdog sausage fast food' },
      { char: '🍿', tags: 'popcorn cinema movie snack' },
      { char: '🥞', tags: 'pancakes breakfast syrup butter' },
      { char: '🍩', tags: 'donut doughnut sweet dessert' },
      { char: '🍪', tags: 'cookie chocolate snack sweet' },
      { char: '🎂', tags: 'birthday cake celebration party' },
      { char: '🍰', tags: 'shortcake dessert sweet strawberry' },
      { char: '🍫', tags: 'chocolate bar sweet candy' },
      { char: '🍬', tags: 'candy sweet sugar treat' },
      { char: '☕', tags: 'coffee tea hot cup cafe morning' },
      { char: '🍵', tags: 'tea matcha green tea hot' },
      { char: '🧋', tags: 'boba bubble tea milk sweet' },
      { char: '🥤', tags: 'cup soda drink beverage straw' },
      { char: '🍺', tags: 'beer mug ale drink cheers' },
      { char: '🍻', tags: 'beers clinking cheers toast celebration' },
      { char: '🥂', tags: 'champagne cheers toast wine celebration' },
      { char: '🍷', tags: 'wine glass red alcohol drink' },
      { char: '🍸', tags: 'cocktail martini drink party' },
      { char: '🍹', tags: 'tropical drink cocktail beach' },
    ],
  },
  'Activities': {
    icon: '🎮',
    label: 'Gaming & Activities',
    emojis: [
      { char: '🎮', tags: 'video game controller playstation xbox nintendo' },
      { char: '🕹️', tags: 'joystick arcade retro gaming' },
      { char: '🎲', tags: 'game die dice boardgame random' },
      { char: '🎯', tags: 'bullseye target darts goal aim' },
      { char: '🏆', tags: 'trophy champion win gold 1st' },
      { char: '🥇', tags: '1st place medal gold winner' },
      { char: '🥈', tags: '2nd place medal silver' },
      { char: '🥉', tags: '3rd place medal bronze' },
      { char: '⚽', tags: 'soccer ball football sports' },
      { char: '🏀', tags: 'basketball ball sports nba' },
      { char: '🏈', tags: 'football american sports nfl' },
      { char: '⚾', tags: 'baseball ball sports' },
      { char: '🎾', tags: 'tennis ball racket sports' },
      { char: '🥊', tags: 'boxing glove punch combat fight' },
      { char: '🎉', tags: 'party popper confetti celebrate' },
      { char: '🎊', tags: 'confetti ball celebration party' },
      { char: '🎈', tags: 'balloon birthday party float' },
      { char: '🎁', tags: 'gift present birthday wrapped' },
      { char: '🎤', tags: 'microphone singing karaoke music' },
      { char: '🎧', tags: 'headphones music audio beats' },
      { char: '🎸', tags: 'guitar rock music instrument' },
    ],
  },
  'Travel': {
    icon: '🚀',
    label: 'Travel & Places',
    emojis: [
      { char: '🚀', tags: 'rocket ship space blast launch moon' },
      { char: '🛸', tags: 'ufo flying saucer alien space' },
      { char: '✈️', tags: 'airplane flight airport travel' },
      { char: '🚗', tags: 'car automobile vehicle drive' },
      { char: '🏎️', tags: 'racing car speed formula 1 fast' },
      { char: '🏍️', tags: 'motorcycle bike speed chopper' },
      { char: '🚲', tags: 'bicycle cycle bike ride' },
      { char: '🚨', tags: 'police car light siren emergency' },
      { char: '🌍', tags: 'earth globe europe africa world planet' },
      { char: '🌎', tags: 'earth globe americas world planet' },
      { char: '🌏', tags: 'earth globe asia australia world' },
      { char: '🌙', tags: 'crescent moon night night sky' },
      { char: '⭐', tags: 'star yellow gold favorite' },
      { char: '🌟', tags: 'glowing star sparkle shine' },
      { char: '⚡', tags: 'lightning bolt high voltage electric' },
      { char: '🔥', tags: 'fire flame lit hot blaze' },
      { char: '🌈', tags: 'rainbow pride colorful nature' },
      { char: '☀️', tags: 'sun sunny day bright warm' },
      { char: '🌧️', tags: 'rain cloud weather water' },
      { char: '❄️', tags: 'snowflake cold snow ice winter' },
    ],
  },
  'Objects': {
    icon: '💻',
    label: 'Tech & Objects',
    emojis: [
      { char: '💻', tags: 'laptop computer mac pc coding tech dev' },
      { char: '🖥️', tags: 'desktop computer monitor screen' },
      { char: '📱', tags: 'mobile phone cell smartphone iphone' },
      { char: '⌨️', tags: 'keyboard typing mechanical pc' },
      { char: '🕹️', tags: 'joystick gaming retro' },
      { char: '💾', tags: 'floppy disk save data retro' },
      { char: '💿', tags: 'optical disk cd dvd music' },
      { char: '📷', tags: 'camera photo picture snapshot' },
      { char: '📹', tags: 'video camera recording film' },
      { char: '🎥', tags: 'movie camera film cinema' },
      { char: '🎙️', tags: 'studio microphone audio voice podcast' },
      { char: '📡', tags: 'satellite antenna wifi signal' },
      { char: '💡', tags: 'light bulb idea inspiration smart' },
      { char: '🔦', tags: 'flashlight torch dark search' },
      { char: '🔋', tags: 'battery power charging energy' },
      { char: '🔌', tags: 'electric plug socket power' },
      { char: '💰', tags: 'money bag dollar rich cash' },
      { char: '💳', tags: 'credit card payment money' },
      { char: '💎', tags: 'diamond gem stone crystal rich' },
      { char: '📦', tags: 'package box delivery parcel' },
      { char: '📝', tags: 'memo note paper writing' },
      { char: '📎', tags: 'paperclip attach file attachment' },
      { char: '🔑', tags: 'key unlock password secret' },
      { char: '🔒', tags: 'locked padlock secure safe encrypted' },
      { char: '🔓', tags: 'unlocked padlock open' },
      { char: '🛡️', tags: 'shield security e2e guard protect' },
    ],
  },
  'Symbols': {
    icon: '❗',
    label: 'Symbols & Badges',
    emojis: [
      { char: '✅', tags: 'check mark green verified correct done' },
      { char: '❌', tags: 'cross mark red wrong no false' },
      { char: '⭕', tags: 'red circle ring mark' },
      { char: '❗', tags: 'exclamation mark red important warning' },
      { char: '❓', tags: 'question mark red help ask' },
      { char: '💯', tags: 'hundred points perfect score full 100' },
      { char: '🔥', tags: 'fire flame lit hot trend viral' },
      { char: '⚡', tags: 'high voltage lightning bolt electric fast' },
      { char: '💫', tags: 'dizzy star shooting magic' },
      { char: '✨', tags: 'sparkles magic shiny clean aesthetic' },
      { char: '💥', tags: 'collision boom blast explosion' },
      { char: '💢', tags: 'anger symbol anime mad' },
      { char: '💤', tags: 'sleeping zzz sleep tired' },
      { char: '💬', tags: 'speech balloon chat message talk' },
      { char: '💭', tags: 'thought balloon think dream' },
      { char: '⚠️', tags: 'warning caution alert dangerous' },
      { char: '🔴', tags: 'red circle dot recording live' },
      { char: '🟢', tags: 'green circle dot online status' },
      { char: '🔵', tags: 'blue circle dot verified' },
      { char: '🟣', tags: 'purple circle dot' },
      { char: '🟡', tags: 'yellow circle dot' },
    ],
  },
};

export default function EmojiPicker({ onSelect, onSelectSticker, onClose }) {
  const [mode, setMode] = useState('stickers'); // Default to rich animated stickers first!
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('Smileys');
  const [activePack, setActivePack] = useState('all');

  // Filter Emojis
  const filteredEmojis = useMemo(() => {
    if (!search.trim()) {
      return EMOJI_CATEGORIES[activeCategory]?.emojis || [];
    }
    const q = search.toLowerCase().trim();
    const all = [];
    Object.values(EMOJI_CATEGORIES).forEach(cat => {
      cat.emojis.forEach(e => {
        if (e.tags.includes(q) || e.char.includes(q)) {
          all.push(e);
        }
      });
    });
    return all;
  }, [search, activeCategory]);

  // Filter Stickers
  const filteredStickers = useMemo(() => {
    let list = ANIMATED_STICKERS;
    if (activePack !== 'all') {
      list = list.filter(s => s.pack === activePack);
    }
    if (!search.trim()) return list;
    const q = search.toLowerCase().trim();
    return list.filter(s => s.name.toLowerCase().includes(q) || s.tags.toLowerCase().includes(q));
  }, [search, activePack]);

  return (
    <div
      className="emoji-picker-container"
      onClick={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
    >
      {/* Top Header with Mode Tabs & Close Button */}
      <div className="emoji-picker-topbar">
        <div className="emoji-mode-tabs">
          <button
            type="button"
            className={`emoji-mode-tab ${mode === 'stickers' ? 'active' : ''}`}
            onClick={() => { setMode('stickers'); setSearch(''); }}
          >
            🎨 Stickers <span className="tab-badge">PRO</span>
          </button>
          <button
            type="button"
            className={`emoji-mode-tab ${mode === 'emojis' ? 'active' : ''}`}
            onClick={() => { setMode('emojis'); setSearch(''); }}
          >
            😀 Emojis
          </button>
        </div>
        <button
          type="button"
          className="emoji-picker-close-btn"
          onClick={onClose}
          title="Close Picker"
        >
          ✕
        </button>
      </div>

      {/* Search Bar */}
      <div className="emoji-picker-search">
        <input
          type="text"
          placeholder={mode === 'emojis' ? "Search emojis (e.g. smile, fire, heart)..." : "Search animated stickers (e.g. pepe, cat, rocket)..."}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {search && (
          <button type="button" className="search-clear-btn" onClick={() => setSearch('')}>
            ✕
          </button>
        )}
      </div>

      {/* Category Icons Bar in Emojis Mode */}
      {mode === 'emojis' && !search && (
        <div className="emoji-categories">
          {Object.entries(EMOJI_CATEGORIES).map(([catKey, cat]) => (
            <button
              type="button"
              key={catKey}
              className={`emoji-cat-btn ${activeCategory === catKey ? 'active' : ''}`}
              onClick={() => setActiveCategory(catKey)}
              title={cat.label}
            >
              <span className="emoji-cat-icon">{cat.icon}</span>
            </button>
          ))}
        </div>
      )}

      {/* Sticker Packs Bar in Stickers Mode */}
      {mode === 'stickers' && !search && (
        <div className="sticker-packs-bar">
          {STICKER_PACKS.map(pack => (
            <button
              type="button"
              key={pack.id}
              className={`sticker-pack-btn ${activePack === pack.id ? 'active' : ''}`}
              onClick={() => setActivePack(pack.id)}
            >
              <span>{pack.icon}</span>
              <span className="pack-title">{pack.name}</span>
            </button>
          ))}
        </div>
      )}

      {/* Content Grid */}
      {mode === 'emojis' ? (
        <div className="emoji-grid">
          {filteredEmojis.length === 0 ? (
            <div className="emoji-empty-hint">No emojis found for "{search}"</div>
          ) : (
            filteredEmojis.map((item, idx) => (
              <button
                type="button"
                key={`${item.char}-${idx}`}
                className="emoji-item-btn"
                title={item.tags.split(' ')[0]}
                onClick={() => {
                  if (onSelect) onSelect(item.char);
                }}
              >
                {item.char}
              </button>
            ))
          )}
        </div>
      ) : (
        /* Telegram Animated Stickers Grid */
        <div className="stickers-grid-animated">
          {filteredStickers.length === 0 ? (
            <div className="emoji-empty-hint">No stickers found for "{search}"</div>
          ) : (
            filteredStickers.map((sticker) => (
              <div
                key={sticker.id}
                className="sticker-card-anim"
                onClick={() => {
                  if (onSelectSticker) {
                    onSelectSticker(sticker);
                  } else if (onSelect) {
                    onSelect(sticker.name);
                  }
                }}
                title={sticker.name}
              >
                <div className="sticker-graphic-wrap">
                  <AnimatedSticker id={sticker.id} size={64} />
                </div>
                <span className="sticker-card-title">{sticker.name}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
