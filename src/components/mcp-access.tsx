'use client';

import { useState } from 'react';
import { callApi } from '@/lib/api-client';
import { FormError } from './form-error';
import { useSubmit } from './use-submit';

interface Access {
  url: string;
  token: string;
}

export function McpAccess() {
  const [access, setAccess] = useState<Access | null>(null);
  const { pending, error, onSubmit } = useSubmit(async () => {
    const { token } = await callApi<{ token: string }>('/api/me/mcp-token', 'POST');
    setAccess({ token, url: `${window.location.origin}/mcp` });
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <p className="mt-1 text-ink-soft">
        Connect any app that supports MCP, such as Claude or Cursor. It can order as you, under the
        same diet, allergy and confirmation rules. Creating a new token turns off the old one.
      </p>
      <button type="submit" className="button-quiet" disabled={pending}>
        Create access token
      </button>
      <FormError message={error} />
      {access && (
        <dl className="space-y-3 rounded-md bg-steel p-4">
          <div>
            <dt className="font-medium">Server URL</dt>
            <dd className="break-all select-all">{access.url}</dd>
          </div>
          <div>
            <dt className="font-medium">Bearer token</dt>
            <dd className="break-all select-all">{access.token}</dd>
            <dd className="mt-1 text-ink-soft">
              Copy it now. For safety, it will not be shown again.
            </dd>
          </div>
        </dl>
      )}
    </form>
  );
}
