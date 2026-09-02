'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Home from '../page';

// Chat hub page now just reuses the Home component
// This handles the /chat?action=join&room=XXXX URLs
export default function ChatHubPage() {
  return <Home />;
}
