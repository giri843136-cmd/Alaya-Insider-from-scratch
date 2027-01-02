'use client';
import { adminFetch, writeAdmin, AdminWriteError } from '@/lib/admin-auth-context';
import { useToast } from '@/components/admin/ToastProvider';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import AdvertisingSettings from '@/components/admin/AdvertisingSettings';
import type {AdSettings} from '@/lib/adsense';

export default function AdminSettings() {
  const router = useRouter();
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [advertising,setAdvertising]=useState<AdSettings|null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  // Step 4: quiet auto-dismissing success; persistent-until-dismissed failure.
  const { success: showToast, error: showToastError } = useToast();
  const [twoFaEnabled, setTwoFaEnabled] = useState(false);
  const [twoFaSetup, setTwoFaSetup] = useState<{ secret: string; uri: string; qr: string } | null>(null);
  const [twoFaCode, setTwoFaCode] = useState('');
  const [twoFaLoading, setTwoFaLoading] = useState(false);
  // TASK 30: self-service password change
  const [pwCurrent, setPwCurrent] = useState('');
  const [pwNew, setPwNew] = useState('');
  const [pwConfirm, setPwConfirm] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    Promise.all([
      adminFetch('/api/admin/settings').then(async (r) => {
        if (!r.ok) throw new Error('Unable to load settings');
        return r.json();
      }),
      adminFetch('/api/auth/me')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([settingsData, meData]) => {
        setSettings(settingsData?.settings || {});
        setAdvertising(settingsData?.advertising??null);
        setTwoFaEnabled(Boolean(meData?.user?.two_factor_enabled));
        setLoading(false);
      })
      .catch(() => {
        setLoadError('Could not load settings. Refresh the page or sign in again.');
        setLoading(false);
      });
  }, []);


  const handleSave = async () => {
    setSaving(true);
    try {
      await writeAdmin('/api/admin/settings', { method: 'PUT', body: JSON.stringify({ settings }) });
      try{const response=await adminFetch('/api/admin/settings');
      if(response.ok){const saved=await response.json();setAdvertising(saved.advertising??null);}}catch{/* Save succeeded; refresh is optional. */}
      showToast('Settings saved');
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'Save failed');
      showToastError(`${msg} — settings not saved, nothing was written`);
    }
    setSaving(false);
  };

  const update = (key: string, value: string) => setSettings(s => ({ ...s, [key]: value }));

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-semibold text-gray-800">Settings</h1>
          <div className="skeleton h-9 w-28 rounded-md" />
        </div>
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="bg-white border border-gray-100 rounded-lg p-6">
            <div className="skeleton h-4 w-40 mb-3 rounded" />
            <div className="skeleton h-20 w-full max-w-lg rounded" />
          </div>
        ))}
      </div>
    );
  }
  if (loadError) return <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{loadError}</div>;

  const groups = [
    { title: 'General', fields: [
      { key: 'site_name', label: 'Site Name' },
      { key: 'site_tagline', label: 'Tagline' },
      { key: 'site_description', label: 'Description' },
      { key: 'site_url', label: 'Site URL' },
      { key: 'contact_email', label: 'Contact Email' },
      { key: 'default_currency', label: 'Default Currency' },
    ]},
    { title: 'Affiliate Disclosure', fields: [
      { key: 'affiliate_disclosure', label: 'Disclosure Text', textarea: true },
      { key: 'show_checked_prices', label: 'Show last checked prices (1 = on, blank = off). Never shown for Amazon products.' },
    ]},
    { title: 'Business details (structured data)', desc: 'Published contact phone and postal address for site visitors and search engines. Leave blank to omit.', fields: [
      { key: 'contact_phone', label: 'Telephone (include country code, e.g. +91 80 1234 5678)' },
      { key: 'business_street', label: 'Street address' },
      { key: 'business_city', label: 'City' },
      { key: 'business_region', label: 'State / Region' },
      { key: 'business_postal_code', label: 'Postal code' },
      { key: 'business_country', label: 'Country (ISO code or name)' },
    ]},
    { title: 'Social Links', desc: 'Each value becomes a sameAs link in the structured data — a handle or a full URL both work.', fields: [
      { key: 'social_twitter', label: 'Twitter / X' },
      { key: 'social_instagram', label: 'Instagram' },
      { key: 'social_pinterest', label: 'Pinterest' },
      { key: 'social_youtube', label: 'YouTube' },
      { key: 'social_linkedin', label: 'LinkedIn (company handle or URL)' },
      { key: 'social_facebook', label: 'Facebook (page handle or URL)' },
    ]},
    { title: 'Product search visibility', desc: 'Applies only when a Tata CLiQ URL matches the exact product ID. Other custom canonical URLs remain unchanged.', fields: [
      { key: 'retailer_canonicals', label: 'Preferred page for imported Tata CLiQ products' },
    ]},
    { title: 'Analytics', desc: 'The saved measurement ID takes priority over the hosting setting. Visitor consent is required. Leave blank to use the hosting setting.', fields: [
      { key: 'analytics_id', label: 'Google Analytics ID (G-XXXXXXXXXX)' },
    ]},
  ];

  const handleChangePassword = async () => {
    setPwMsg(null);
    if (pwNew !== pwConfirm) { setPwMsg({ kind: 'err', text: 'New passwords do not match' }); return; }
    if (pwNew.length < 12) { setPwMsg({ kind: 'err', text: 'New password must be at least 12 characters' }); return; }
    setPwBusy(true);
    try {
      await writeAdmin('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ current_password: pwCurrent, new_password: pwNew }),
      });
      setPwMsg({ kind: 'ok', text: 'Password changed. Use the new password at your next login.' });
      setPwCurrent(''); setPwNew(''); setPwConfirm('');
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'Password change failed');
      setPwMsg({ kind: 'err', text: msg });
    }
    setPwBusy(false);
  };

  const handle2FASetup = async () => {
    const currentPassword = window.prompt('Enter your current admin password to start 2FA setup:');
    if (!currentPassword) return;
    setTwoFaLoading(true);
    try {
      const data = await writeAdmin('/api/auth/2fa/setup', {
        method: 'POST',
        body: JSON.stringify({ current_password: currentPassword }),
      });
      if (data.uri) {
        setTwoFaSetup(data);
      } else {
        showToastError(data?.error || 'Failed to start 2FA setup');
      }
    } catch (e: any) {
      showToastError(e instanceof AdminWriteError ? e.error : 'Error connecting to server');
    }
    setTwoFaLoading(false);
  };

  const handle2FAVerify = async () => {
    setTwoFaLoading(true);
    try {
      await writeAdmin('/api/auth/2fa/verify', {
        method: 'POST',
        body: JSON.stringify({ code: twoFaCode }),
      });
      setTwoFaEnabled(true);
      setTwoFaSetup(null);
      showToast('2FA enabled!');
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'Invalid code');
      showToastError(msg);
    }
    setTwoFaLoading(false);
  };

  const handle2FADisable = async () => {
    if (!confirm('Disable 2FA? You must confirm your current password, and all active sessions will be signed out.')) return;
    const currentPassword = window.prompt('Enter your current admin password to disable 2FA:');
    if (!currentPassword) return;
    setTwoFaLoading(true);
    try {
      await writeAdmin('/api/auth/2fa/disable', {
        method: 'POST',
        body: JSON.stringify({ current_password: currentPassword }),
      });
      setTwoFaEnabled(false);
      showToast('2FA disabled. Please sign in again.');
      router.replace('/admin/login');
      router.refresh();
    } catch (e: any) {
      const msg = e instanceof AdminWriteError ? e.error : (e?.message || 'Failed to disable 2FA — it is still active');
      showToastError(msg);
    }
    setTwoFaLoading(false);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-semibold text-gray-800">Settings</h1>
        <button onClick={handleSave} disabled={saving}
          className="px-5 py-2 bg-accent text-white text-sm rounded-md disabled:opacity-50">
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      <div className="space-y-6">
      {/* TASK 30: Change Own Password */}
      <div className="bg-white border border-gray-100 rounded-lg p-6">
        <h2 className="text-sm font-semibold text-gray-700 mb-1">Change Password</h2>
        <p className="text-xs text-gray-400 mb-4">Change your own admin password. Minimum 12 characters.</p>
        {pwMsg && (
          <p className={`text-xs mb-3 ${pwMsg.kind === 'ok' ? 'text-green-600' : 'text-red-600'}`} role={pwMsg.kind === 'ok' ? 'status' : 'alert'}>{pwMsg.text}</p>
        )}
        <div className="space-y-3 max-w-sm">
          <input type="password" aria-label="Current password" placeholder="Current password" autoComplete="current-password"
            value={pwCurrent} onChange={e => setPwCurrent(e.target.value)}
            className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
          <input type="password" aria-label="New password" placeholder="New password (min 12 chars)" autoComplete="new-password"
            value={pwNew} onChange={e => setPwNew(e.target.value)}
            className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
          <input type="password" aria-label="Confirm new password" placeholder="Confirm new password" autoComplete="new-password"
            value={pwConfirm} onChange={e => setPwConfirm(e.target.value)}
            className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
          <button onClick={handleChangePassword} disabled={pwBusy || !pwCurrent || !pwNew || !pwConfirm}
            className="px-4 py-2 bg-accent text-white text-sm rounded-md disabled:opacity-50">
            {pwBusy ? 'Changing...' : 'Change Password'}
          </button>
        </div>
      </div>

      {/* 2FA Security Section */}
      <div className="bg-white border border-gray-100 rounded-lg p-6">
        <h2 className="text-sm font-semibold text-gray-700 mb-1">Two-Factor Authentication (2FA)</h2>
        <p className="text-xs text-gray-400 mb-4">Add an extra layer of security to your admin account using an authenticator app.</p>
        <div className="space-y-3">
          {!twoFaEnabled && !twoFaSetup && (
            <button onClick={handle2FASetup} disabled={twoFaLoading}
              className="px-4 py-2 bg-green-600 text-white text-sm rounded-md disabled:opacity-50">
              {twoFaLoading ? 'Setting up...' : 'Enable 2FA'}
            </button>
          )}
          {twoFaSetup && (
            <div className="border border-dashed border-green-300 rounded-lg p-4 bg-green-50">
              <p className="text-sm font-medium text-green-800 mb-2">Scan this QR code with your authenticator app:</p>
              <div className="bg-white p-3 rounded-lg inline-block mb-3 border">
                <img src={twoFaSetup.qr} alt="2FA QR Code" className="w-[200px] h-[200px]" />
              </div>
              <p className="text-xs text-gray-600 mb-1">Can&apos;t scan? Enter this key manually: <code className="bg-white px-2 py-0.5 rounded border text-xs">{twoFaSetup.secret}</code></p>
              <div className="flex items-center gap-2 mt-3">
                <input type="text" aria-label="Two-factor verification code" placeholder="Enter 6-digit code" value={twoFaCode} onChange={e => setTwoFaCode(e.target.value)}
                  className="px-3 py-2 border border-gray-200 rounded-md text-sm w-40" />
                <button onClick={handle2FAVerify} disabled={twoFaLoading || twoFaCode.length < 6}
                  className="px-4 py-2 bg-green-600 text-white text-sm rounded-md disabled:opacity-50">
                  Verify & Enable
                </button>
              </div>
            </div>
          )}
          {twoFaEnabled && !twoFaSetup && (
            <div className="flex items-center gap-3">
              <span className="text-sm text-green-600 font-medium">2FA is enabled ✓</span>
              <button onClick={handle2FADisable} disabled={twoFaLoading}
                className="px-3 py-1.5 text-red-600 text-xs border border-red-200 rounded-md hover:bg-red-50">
                Disable 2FA
              </button>
            </div>
          )}
        </div>
      </div>

      <AdvertisingSettings settings={settings} configuration={advertising} update={update}/>
      {/* Site Settings */}
      {groups.map(g => (
          <div key={g.title} className="bg-white border border-gray-100 rounded-lg p-6">
            <h2 className="text-sm font-semibold text-gray-700 mb-1">{g.title}</h2>
            {(g as any).desc && <p className="text-xs text-gray-400 mb-4">{(g as any).desc}</p>}
            <div className="space-y-4 max-w-lg mt-3">
              {g.fields.map((f: any) => {
                const inputId = `setting-${f.key}`;
                return (
                <div key={f.key}>
                  <label htmlFor={inputId} className="text-xs font-medium text-gray-600 mb-1 block">{f.label}</label>
                   {f.key === 'retailer_canonicals' ? (
                    <select id={inputId} value={settings[f.key] || 'self'} onChange={e => update(f.key, e.target.value)} className="w-full border rounded-md p-2 text-sm">
                      <option value="self">Alaya Insider product page</option>
                      <option value="preserve">Use the original supplier URL</option>
                    </select>
                  ) : f.textarea ? (
                    <textarea id={inputId} rows={3} value={settings[f.key] || ''} onChange={e => update(f.key, e.target.value)}
                      className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
                  ) : (
                    <input id={inputId} type="text" value={settings[f.key] || ''} onChange={e => update(f.key, e.target.value)}
                      className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm" />
                  )}
                </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
