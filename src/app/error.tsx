'use client';

import LayarError from '@/components/LayarError';

export default function Error({ error }: { error: globalThis.Error }) {
  return <LayarError error={error} />;
}
