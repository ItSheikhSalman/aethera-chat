import { AuthPage } from '@/components/portal/Portal';
export const metadata = { title: 'Log in | MUVLK', robots: { index: false, follow: false } };
export default function Login() { return <AuthPage mode="login" />; }
