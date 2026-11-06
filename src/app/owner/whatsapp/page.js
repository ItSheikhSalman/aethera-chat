import OwnerSetup from './OwnerSetup';
import { ownerWebEnabled } from '../../../lib/server/ownerPolicy.mjs';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Private setup | Muvlk', robots: { index: false, follow: false } };
export default function OwnerPage() {
  return <OwnerSetup enabled={ownerWebEnabled()} />;
}
