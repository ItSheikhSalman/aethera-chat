import { AuthPage } from '@/components/portal/Portal';
export const metadata = { title: 'Create account | MUVLK', robots: { index: false, follow: false } };
export default function Signup() { return <AuthPage mode="signup" />; }
