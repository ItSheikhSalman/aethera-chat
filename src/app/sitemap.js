import { pages } from '@/lib/docs/navigation.mjs';
export default function sitemap() { return ['/', '/developers', '/status', ...pages.map(page => page.href)].map(route => ({ url: 'https://muvlk.vercel.app' + route })); }
