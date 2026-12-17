'use client';

import type { ChangeEvent } from 'react';
import { updateIntegrationsAction } from './actions';

interface PackageItem {
  id: string;
  label: string;
  note: string;
}

const SEARCH_BUNDLE_IDS = new Set(['intelligent-search', 'custom-searchspring', 'custom-algolia']);
const LOGIN_BUNDLE_IDS = new Set(['auth-vtex', 'auth-google']);

function toggleExclusiveGroup(e: ChangeEvent<HTMLInputElement>, group: Set<string>) {
  const input = e.currentTarget;
  if (!input.checked || !group.has(input.value)) return;
  const form = input.closest('form');
  if (!form) return;
  form.querySelectorAll<HTMLInputElement>('input[name="packages"]').forEach((other) => {
    if (other !== input && group.has(other.value)) {
      other.checked = false;
    }
  });
}

export function IntegrationsPanel({
  storeId,
  platformLabel,
  packages,
  selectedPackages,
}: {
  storeId: string;
  platformLabel: string;
  packages: PackageItem[];
  selectedPackages: string[];
}) {
  const searchPackages = packages.filter((p) => SEARCH_BUNDLE_IDS.has(p.id));
  const loginPackages = packages.filter((p) => LOGIN_BUNDLE_IDS.has(p.id));
  const otherPackages = packages.filter((p) => !SEARCH_BUNDLE_IDS.has(p.id) && !LOGIN_BUNDLE_IDS.has(p.id));
  const hasExplicitAuth = selectedPackages.some((p) => LOGIN_BUNDLE_IDS.has(p));
  const effectiveSelected = hasExplicitAuth ? selectedPackages : [...selectedPackages, 'auth-vtex'];

  return (
    <form action={updateIntegrationsAction} className="st-panel">
      <input type="hidden" name="storeId" value={storeId} />
      <h2>Integrations &amp; packages</h2>
      <p className="st-muted">
        Choose the active search bundle, storefront login options, and {platformLabel} modules for this store.
      </p>

      {searchPackages.length > 0 && (
        <div className="st-integrations-group">
          <p className="st-connect__title">Search bundle <small>(choose one)</small></p>
          <div className="st-checks">
            {searchPackages.map((pkg) => (
              <label key={pkg.id} className="st-check">
                <input
                  type="checkbox"
                  name="packages"
                  value={pkg.id}
                  defaultChecked={effectiveSelected.includes(pkg.id)}
                  onChange={(e) => toggleExclusiveGroup(e, SEARCH_BUNDLE_IDS)}
                />
                <span>
                  <strong>{pkg.label}</strong> <small>{pkg.note}</small>
                </span>
              </label>
            ))}
          </div>
        </div>
      )}

      {loginPackages.length > 0 && (
        <div className="st-integrations-group">
          <p className="st-connect__title">Storefront login options <small>(choose one)</small></p>
          <div className="st-checks">
            {loginPackages.map((pkg) => (
              <label key={pkg.id} className="st-check">
                <input
                  type="checkbox"
                  name="packages"
                  value={pkg.id}
                  defaultChecked={effectiveSelected.includes(pkg.id)}
                  onChange={(e) => toggleExclusiveGroup(e, LOGIN_BUNDLE_IDS)}
                />
                <span>
                  <strong>{pkg.label}</strong> <small>{pkg.note}</small>
                </span>
              </label>
            ))}
          </div>
        </div>
      )}

      {otherPackages.length > 0 && (
        <div className="st-integrations-group">
          <p className="st-connect__title">{platformLabel} modules &amp; custom integrations</p>
          <div className="st-checks">
            {otherPackages.map((pkg) => (
              <label key={pkg.id} className="st-check">
                <input
                  type="checkbox"
                  name="packages"
                  value={pkg.id}
                  defaultChecked={effectiveSelected.includes(pkg.id)}
                />
                <span>
                  <strong>{pkg.label}</strong> <small>{pkg.note}</small>
                </span>
              </label>
            ))}
          </div>
        </div>
      )}

      <button className="st-submit" type="submit">Save integrations</button>
    </form>
  );
}
