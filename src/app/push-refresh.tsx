'use client';

import { useEffect } from 'react';
import { canPush, refresh } from '@/lib/push-client';

/** Once per visit: make sure a device with reminders on is still known, since browsers drop subscriptions. */
export function PushRefresh() {
  useEffect(() => {
    if (!canPush() || sessionStorage.getItem('reminders-refreshed')) return;
    refresh()
      .then(() => sessionStorage.setItem('reminders-refreshed', '1'))
      .catch((e) => console.warn('Could not refresh reminders', e));
  }, []);
  return null;
}
