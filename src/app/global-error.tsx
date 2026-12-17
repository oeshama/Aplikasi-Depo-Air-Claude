'use client';

import LayarError from '@/components/LayarError';

export default function GlobalError({ error }: { error: globalThis.Error }) {
  return (
    <html lang="id">
      <body style={{ margin: 0, background: '#ffffff', color: '#0f172a' }}>
        <LayarError error={error} />
      </body>
    </html>
  );
}
