'use client';

import { useState, useMemo } from 'react';

const EMOJI_CATEGORIES = {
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
      { char: '🤣', tags: 'rofl rolling on the floor laughing lol haha' },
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
      { char: '😙', tags: 'kiss smile happy' },
      { char: '🥲', tags: 'smiling tear touched bittersweet' },
      { char: '😋', tags: 'yum delicious tongue licking' },
      { char: '😛', tags: 'tongue playful' },
      { char: '😜', tags: 'wink tongue wacky crazy' },
      { char: '🤪', tags: 'zany goofy crazy silly' },
      { char: '😝', tags: 'squinting tongue cheeky' },
      { char: '🤑', tags: 'money face rich cash dollar' },
      { char: '🤗', tags: 'hugging warm hands friendly' },
      { char: '🤭', tags: 'giggle hand over mouth oops' },
      { char: '🫢', tags: 'gasp open eyes surprise shock' },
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
      { char: '🫰', tags: 'hand with index and thumb crossed kpop heart' },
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
    ],
  },
  'Objects': {
    icon: '💻',
    label: 'Tech & Objects',
    emojis: [
      { char: '💡', tags: 'light bulb idea inspiration smart' },
      { char: '🔦', tags: 'flashlight torch dark search' },
      { char: '🕯️', tags: 'candle flame dark light' },
      { char: '📱', tags: 'mobile phone cell smartphone iphone' },
      { char: '💻', tags: 'laptop computer mac pc coding tech' },
      { char: '⌨️', tags: 'keyboard typing pc mechanical' },
      { char: '🖥️', tags: 'desktop computer monitor display' },
      { char: '💾', tags: 'floppy disk save retro vintage' },
      { char: '💿', tags: 'optical disk cd dvd music' },
      { char: '📷', tags: 'camera photo picture snapshot' },
      { char: '📹', tags: 'video camera camcorder recording' },
      { char: '🎥', tags: 'movie camera film cinema' },
      { char: '📞', tags: 'telephone receiver call phone' },
      { char: '☎️', tags: 'telephone red dial phone' },
      { char: '📻', tags: 'radio vintage retro broadcast' },
      { char: '🎙️', tags: 'studio microphone podcast audio voice' },
      { char: '⏱️', tags: 'stopwatch timer clock speed' },
      { char: '⌚', tags: 'watch apple watch smartwatch time' },
      { char: '📡', tags: 'satellite antenna signal wifi' },
      { char: '🔋', tags: 'battery power charging energy' },
      { char: '🔌', tags: 'electric plug power connect socket' },
      { char: '💰', tags: 'money bag dollar rich cash wealth' },
      { char: '💳', tags: 'credit card payment visa mastercard' },
      { char: '📦', tags: 'package box delivery amazon parcel' },
      { char: '📝', tags: 'memo note paper writing' },
      { char: '📎', tags: 'paperclip attach attachment file' },
      { char: '🔑', tags: 'key unlock password secret access' },
      { char: '🔒', tags: 'locked padlock secure safe encrypted' },
      { char: '🔓', tags: 'unlocked padlock open accessible' },
    ],
  },
  'Symbols': {
    icon: '🌟',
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
      { char: '⭐', tags: 'star yellow favorite gold' },
      { char: '🌟', tags: 'glowing star sparkle shine radiant' },
      { char: '✨', tags: 'sparkles magic shiny clean aesthetic' },
      { char: '💥', tags: 'collision boom blast explosion' },
      { char: '💢', tags: 'anger symbol anime mad' },
      { char: '💤', tags: 'sleeping zzz sleep tired' },
      { char: '💬', tags: 'speech balloon chat message talk' },
      { char: '💭', tags: 'thought balloon think dream' },
      { char: '🗯️', tags: 'anger bubble shout scream' },
      { char: '⚠️', tags: 'warning caution alert dangerous' },
      { char: '🔴', tags: 'red circle dot recording' },
      { char: '🟢', tags: 'green circle dot online live' },
      { char: '🔵', tags: 'blue circle dot' },
    ],
  },
};

const STICKERS_DATA = [
  { id: 'stk_rocket', emoji: '🚀', name: 'To The Moon', category: 'Cyber' },
  { id: 'stk_fire', emoji: '🔥', name: 'Super Lit', category: 'Reactions' },
  { id: 'stk_hundred', emoji: '💯', name: 'Perfection', category: 'Reactions' },
  { id: 'stk_king', emoji: '👑', name: 'Boss Vibe', category: 'Reactions' },
  { id: 'stk_party', emoji: '🎉', name: 'Celebration', category: 'Party' },
  { id: 'stk_cat', emoji: '🐱', name: 'Party Cat', category: 'Cute' },
  { id: 'stk_doge', emoji: '🐶', name: 'Much Wow', category: 'Cute' },
  { id: 'stk_pepe', emoji: '🐸', name: 'Feels Good', category: 'Cute' },
  { id: 'stk_alien', emoji: '👾', name: 'Pixel Bot', category: 'Cyber' },
  { id: 'stk_robot', emoji: '🤖', name: 'Cyber Hero', category: 'Cyber' },
  { id: 'stk_money', emoji: '💸', name: 'Money Rain', category: 'Reactions' },
  { id: 'stk_coffee', emoji: '☕', name: 'Chill & Relax', category: 'Cute' },
  { id: 'stk_popcorn', emoji: '🍿', name: 'Drama Time', category: 'Party' },
  { id: 'stk_pizza', emoji: '🍕', name: 'Pizza Party', category: 'Party' },
  { id: 'stk_unicorn', emoji: '🦄', name: 'Pure Magic', category: 'Cute' },
  { id: 'stk_ghost', emoji: '👻', name: 'Spooky Spirit', category: 'Cute' },
  { id: 'stk_heart', emoji: '💖', name: 'Sparkle Love', category: 'Cute' },
  { id: 'stk_bolt', emoji: '⚡', name: 'Ultra Fast', category: 'Cyber' },
  { id: 'stk_shield', emoji: '🛡️', name: 'E2E Guard', category: 'Cyber' },
  { id: 'stk_trophy', emoji: '🏆', name: 'Winner Champ', category: 'Party' },
  { id: 'stk_diamond', emoji: '💎', name: 'Diamond Hands', category: 'Party' },
  { id: 'stk_cool', emoji: '🕶️', name: 'Deal With It', category: 'Cyber' },
  { id: 'stk_brain', emoji: '🧠', name: 'Big Brain', category: 'Cyber' },
  { id: 'stk_cheers', emoji: '🥂', name: 'Cheers Toast', category: 'Party' },
];

export default function EmojiPicker({ onSelect, onSelectSticker, onClose }) {
  const [mode, setMode] = useState('emojis'); // 'emojis' | 'stickers'
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('Smileys');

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

  const filteredStickers = useMemo(() => {
    if (!search.trim()) return STICKERS_DATA;
    const q = search.toLowerCase().trim();
    return STICKERS_DATA.filter(s => s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q) || s.emoji.includes(q));
  }, [search]);

  return (
    <div className="emoji-picker-container" onClick={(e) => e.stopPropagation()}>
      {/* Top Header with Mode Tabs & Close Button */}
      <div className="emoji-picker-topbar">
        <div className="emoji-mode-tabs">
          <button
            type="button"
            className={`emoji-mode-tab ${mode === 'emojis' ? 'active' : ''}`}
            onClick={() => setMode('emojis')}
          >
            😀 Emojis
          </button>
          <button
            type="button"
            className={`emoji-mode-tab ${mode === 'stickers' ? 'active' : ''}`}
            onClick={() => setMode('stickers')}
          >
            🎨 Stickers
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
          placeholder={mode === 'emojis' ? "Search emojis (e.g. smile, fire, heart)..." : "Search stickers..."}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {search && (
          <button type="button" className="search-clear-btn" onClick={() => setSearch('')}>
            ✕
          </button>
        )}
      </div>

      {/* Category Icons Bar (Only in Emojis mode when not searching) */}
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
        /* Stickers Grid */
        <div className="stickers-grid">
          {filteredStickers.length === 0 ? (
            <div className="emoji-empty-hint">No stickers found for "{search}"</div>
          ) : (
            filteredStickers.map((sticker) => (
              <div
                key={sticker.id}
                className="sticker-card"
                onClick={() => {
                  if (onSelectSticker) {
                    onSelectSticker(sticker);
                  } else if (onSelect) {
                    onSelect(sticker.emoji);
                  }
                }}
                title={sticker.name}
              >
                <div className="sticker-emoji-large">{sticker.emoji}</div>
                <span className="sticker-label">{sticker.name}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
