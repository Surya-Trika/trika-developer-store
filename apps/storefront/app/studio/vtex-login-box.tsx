'use client';

import { useState } from 'react';

interface Props {
  accountSelector?: string;
  envSelector?: string;
  defaultAccount?: string;
  hasExistingToken?: boolean;
}

export function VtexLoginBox({
  accountSelector = 'input[name="cred.VTEX_ACCOUNT"]',
  envSelector = 'input[name="cred.VTEX_ENVIRONMENT"]',
  defaultAccount = 'trika',
  hasExistingToken = false,
}: Props) {
  const [vtexPortalUrl, setVtexPortalUrl] = useState(`https://${defaultAccount}.myvtex.com/admin`);

  function readAccountAndEnv() {
    const accEl = document.querySelector<HTMLInputElement>(accountSelector);
    const envEl = document.querySelector<HTMLInputElement>(envSelector);
    const account = accEl?.value.trim() || defaultAccount;
    const environment = envEl?.value.trim() || 'vtexcommercestable';
    return { account, environment };
  }

  return (
    <div className="st-vtex-auth">
      <div className="st-vtex-auth__bar">
        <a
          href={vtexPortalUrl}
          target="_blank"
          rel="noreferrer"
          className="st-secondary"
          onClick={() => {
            const { account } = readAccountAndEnv();
            setVtexPortalUrl(`https://${account}.myvtex.com/admin`);
          }}
        >
          Open VTEX login page ↗
        </a>
        {hasExistingToken && <span className="st-status">VTEX login token saved</span>}
      </div>
    </div>
  );
}
