'use client';
import { useMemo, useState } from 'react';
import { ANIMATED_STICKERS, STICKER_PACKS } from '@/data/stickersData';
import AnimatedSticker from './AnimatedSticker';
import ProductIcon from './ProductIcon';
export default function EmojiPicker({ onSelectSticker, onClose }) {
  const [search, setSearch] = useState(''), [pack, setPack] = useState('all');
  const stickers = useMemo(() => ANIMATED_STICKERS.filter(sticker => (pack === 'all' || sticker.pack === pack) && (sticker.name + ' ' + sticker.tags).toLowerCase().includes(search.trim().toLowerCase())), [pack, search]);
  return <section className="sticker-picker" role="dialog" aria-label="Stickers" onClick={e => e.stopPropagation()}>
    <header><div><ProductIcon name="sticker" size={20}/><strong>Stickers</strong><span>{ANIMATED_STICKERS.length}</span></div><button title="Close stickers" aria-label="Close stickers" onClick={onClose}><ProductIcon name="close" size={18}/></button></header>
    <div className="sticker-search"><ProductIcon name="search" size={16}/><input placeholder="Search stickers" aria-label="Search stickers" value={search} onChange={e => setSearch(e.target.value)}/></div>
    <nav aria-label="Sticker packs">{STICKER_PACKS.map(item => <button key={item.id} aria-pressed={pack === item.id} onClick={() => setPack(item.id)}>{item.name}</button>)}</nav>
    <div className="sticker-library">{stickers.length ? stickers.map(sticker => <button key={sticker.id} title={sticker.name} aria-label={'Send ' + sticker.name + ' sticker'} onClick={() => onSelectSticker?.(sticker)}><AnimatedSticker id={sticker.id} size={64}/><span>{sticker.name}</span></button>) : <p>No stickers found. Try another search.</p>}</div>
  </section>;
}
