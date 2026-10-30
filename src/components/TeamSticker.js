import ProductIcon from './ProductIcon';

const stickers = {
  work_approved: ['APPROVED', 'check', '#15803d', '#dcfce7'],
  work_shipped: ['SHIPPED IT', 'rocket', '#2563eb', '#dbeafe'],
  work_coffee: ['COFFEE TIME', 'clock', '#92400e', '#fef3c7'],
  work_thanks: ['THANK YOU', 'heart', '#be185d', '#fce7f3'],
  work_great: ['GREAT WORK', 'star', '#a16207', '#fef9c3'],
  work_focus: ['FOCUS MODE', 'code', '#4338ca', '#e0e7ff'],
  work_meeting: ['LET\'S TALK', 'video', '#0369a1', '#e0f2fe'],
  work_idea: ['NEW IDEA', 'flame', '#c2410c', '#ffedd5'],
  work_ontime: ['ON MY WAY', 'arrow', '#047857', '#d1fae5'],
  work_break: ['TAKE A BREAK', 'smile', '#7e22ce', '#f3e8ff'],
  work_done: ['ALL DONE', 'check', '#0f766e', '#ccfbf1'],
  work_team: ['TEAM EFFORT', 'users', '#1d4ed8', '#dbeafe'],
};
export default function TeamSticker({ id, size = 100 }) {
  const [label, icon, color, background] = stickers[id] || stickers.work_great;
  return <div className="team-sticker" style={{ width: size, height: size, color, background }}><div className="team-sticker-inner"><ProductIcon name={icon} size={size * .4}/><strong style={{ fontSize: Math.max(7, size * .095) }}>{label}</strong></div></div>;
}
