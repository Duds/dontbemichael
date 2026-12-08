import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { fieldLabel, groupName, hint, panelStyle } from './fieldText';
import { PixelButton } from './PixelButton';
import { OPENROUTER_MODELS, openRouterModelForRole, isOpenRouterModelSlug, type InferenceProviderId, type OpenRouterRole } from '@shared/inferenceProvider';
import type { HarnessConfig } from '@/store/config';

const group: CSSProperties = { ...panelStyle, gap: 10 };
const fieldInputStyle: CSSProperties = {
  width: '100%', padding: '7px 10px', background: 'var(--cth-card)', border: 'none',
  fontFamily: 'var(--cth-font-ui)', fontSize: 13, color: 'var(--cth-ink)', outline: 'none'
};

/**
 * Settings > Agents: the inference provider choice (shared/inferenceProvider.ts).
 * The provider and model picks are staged like every other Settings field
 * (the footer Save writes them); the OpenRouter key is immediate, as keys
 * always are here, because nothing can read one back to diff it.
 */
export function InferenceProviderSettings(props: {
  inferenceProvider?: InferenceProviderId;
  openRouterModel?: string;
  openRouterGodModel?: string;
  godName: string;
  stage: (patch: Partial<HarnessConfig>) => void;
}) {
  const { t } = useTranslation();
  // Local selection state: the pick is STAGED (footer Save writes it), so
  // reading the saved prop here made the toggle look dead: clicking
  // OpenRouter changed nothing on screen until Save, and the Connect
  // section below never appeared. Sync from the prop only when the saved
  // value itself changes (e.g. after Save), not on every render.
  const [selected, setSelected] = useState<InferenceProviderId>(props.inferenceProvider ?? 'subscription');
  const savedProvider = useRef(props.inferenceProvider);
  useEffect(() => {
    if (props.inferenceProvider !== savedProvider.current) {
      savedProvider.current = props.inferenceProvider;
      setSelected(props.inferenceProvider ?? 'subscription');
    }
  }, [props.inferenceProvider]);
  const [hasKey, setHasKey] = useState(false);
  const [keyDraft, setKeyDraft] = useState('');
  const [keyNote, setKeyNote] = useState('');
  const [keyBusy, setKeyBusy] = useState(false);
  const [godModel, setGodModel] = useState(
    () => props.openRouterGodModel ?? openRouterModelForRole('orchestrator')
  );
  const [workerModel, setWorkerModel] = useState(
    () => props.openRouterModel ?? openRouterModelForRole('worker')
  );
  const [customInvalid, setCustomInvalid] = useState(false);

  useEffect(() => {
    void window.cth.inferenceOpenRouterKeyStatus?.()
      .then((s) => setHasKey(s?.hasKey === true))
      .catch(() => setHasKey(false));
  }, []);

  const pickProvider = (id: InferenceProviderId): void => {
    setSelected(id);
    props.stage({ inferenceProvider: id } as Partial<HarnessConfig>);
  };

  const pickModel = (role: OpenRouterRole, slug: string): void => {
    setCustomInvalid(false);
    if (role === 'orchestrator') {
      setGodModel(slug);
      props.stage({ openRouterGodModel: slug } as Partial<HarnessConfig>);
    } else {
      setWorkerModel(slug);
      props.stage({ openRouterModel: slug } as Partial<HarnessConfig>);
    }
  };

  const [connecting, setConnecting] = useState(false);
  const [testing, setTesting] = useState(false);
  const testKey = async (): Promise<void> => {
    setTesting(true);
    setKeyNote('');
    try {
      const res = await window.cth.inferenceTestOpenRouterKey();
      setHasKey(res.hasKey);
      if (res.ok) {
        const credit = res.limit == null
          ? t('settings.agentsModels.openRouterKeyTestNoLimit', { usage: typeof res.usage === 'number' ? res.usage.toFixed(2) : '?' })
          : t('settings.agentsModels.openRouterKeyTestOk', { usage: typeof res.usage === 'number' ? res.usage.toFixed(2) : '?', limit: res.limit.toFixed(2) });
        setKeyNote(res.label ? `${credit} (${res.label})` : credit);
      } else if (res.error === 'invalid') {
        setKeyNote(t('settings.agentsModels.openRouterKeyTestInvalid'));
      } else {
        setKeyNote(t('settings.agentsModels.openRouterKeyTestFailed'));
      }
    } catch {
      setKeyNote(t('settings.agentsModels.openRouterKeyTestFailed'));
    } finally {
      setTesting(false);
    }
  };
  const connectOAuth = async (): Promise<void> => {
    setConnecting(true);
    setKeyNote('');
    try {
      // Connecting implies OpenRouter inference: stage that choice too, so
      // saving Settings after a connect does not leave the office on the
      // subscription with a key it never uses.
      pickProvider('openrouter');
      // Resolves only when the owner approves in the browser (or refuses /
      // times out): main runs the PKCE exchange and stores the key.
      const res = await window.cth.inferenceOpenRouterOAuth();
      setHasKey(res.hasKey);
      setKeyNote(res.ok
        ? t('settings.agentsModels.openRouterConnected')
        : t('settings.agentsModels.openRouterConnectFailed'));
    } catch {
      setKeyNote(t('settings.agentsModels.openRouterConnectFailed'));
    } finally {
      setConnecting(false);
    }
  };

  const saveKey = async (key: string): Promise<void> => {
    setKeyBusy(true);
    setKeyNote('');
    try {
      const res = await window.cth.inferenceOpenRouterKey(key);
      setHasKey(res.hasKey);
      if (res.ok) {
        setKeyDraft('');
        setKeyNote(t('settings.agentsModels.openRouterKeySavedNote'));
      } else {
        setKeyNote(t('settings.agentsModels.openRouterKeyError'));
      }
    } catch {
      setKeyNote(t('settings.agentsModels.openRouterKeyError'));
    } finally {
      setKeyBusy(false);
    }
  };

  const modelSelect = (role: OpenRouterRole, value: string, ariaLabel: string) => {
    const options = OPENROUTER_MODELS.filter((m) => m.roles.includes(role));
    const listed = options.some((m) => m.id === value);
    return (
      <select
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => pickModel(role, e.target.value)}
        className="cth-input"
        style={{ ...fieldInputStyle, width: 280 }}
      >
        {(listed ? options : [{ id: value, label: value, roles: [role], note: '' }, ...options]).map((m) => (
          <option key={m.id} value={m.id}>{m.label} ({m.id})</option>
        ))}
      </select>
    );
  };

  const customInput = (role: OpenRouterRole, value: string) => (
    <input
      type="text"
      value={value}
      aria-label={t('settings.agentsModels.openRouterCustomModel')}
      placeholder={t('settings.agentsModels.openRouterCustomModel')}
      className="cth-input"
      style={{ ...fieldInputStyle, width: 280 }}
      onChange={(e) => {
        const slug = e.target.value.trim();
        if (!slug) return;
        if (role === 'orchestrator') setGodModel(slug); else setWorkerModel(slug);
        if (isOpenRouterModelSlug(slug)) {
          setCustomInvalid(false);
          pickModel(role, slug);
        } else {
          setCustomInvalid(true);
        }
      }}
    />
  );

  return (
    <div style={group}>
      <h3 style={groupName}>{t('settings.agentsModels.inferenceTitle')}</h3>
      <span style={hint}>{t('settings.agentsModels.inferenceDesc')}</span>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <PixelButton
          variant={selected === 'subscription' ? 'primary' : 'secondary'}
          size="sm"
          onClick={() => pickProvider('subscription')}
        >
          {t('settings.agentsModels.inferenceSubscription')}
        </PixelButton>
        <PixelButton
          variant={selected === 'openrouter' ? 'primary' : 'secondary'}
          size="sm"
          onClick={() => pickProvider('openrouter')}
        >
          {t('settings.agentsModels.inferenceOpenRouter')}
        </PixelButton>
      </div>
      <span style={hint}>
        {selected === 'openrouter'
          ? t('settings.agentsModels.inferenceOpenRouterDesc')
          : t('settings.agentsModels.inferenceSubscriptionDesc')}
      </span>
      {selected === 'openrouter' && (
        <>
          <span style={{ ...hint, color: hasKey ? undefined : 'var(--cth-danger, #b3261e)' }}>
            {hasKey
              ? t('settings.agentsModels.openRouterKeySaved')
              : t('settings.agentsModels.openRouterKeyMissing')}
          </span>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <PixelButton variant="primary" size="sm" disabled={connecting} onClick={() => void connectOAuth()}>
              {t('settings.agentsModels.openRouterConnect')}
            </PixelButton>
            <PixelButton variant="secondary" size="sm" disabled={connecting || testing || !hasKey} onClick={() => void testKey()}>
              {t('settings.agentsModels.openRouterTestKey')}
            </PixelButton>
            {connecting && <span style={hint}>{t('settings.agentsModels.openRouterConnecting')}</span>}
          </div>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, ...fieldLabel }}>
            {t('settings.agentsModels.openRouterKey')}
            <input
              type="password"
              autoComplete="off"
              value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)}
              placeholder="sk-or-v1-…"
              className="cth-input"
              style={{ ...fieldInputStyle, width: 340 }}
            />
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <PixelButton variant="primary" size="sm" disabled={keyBusy || !keyDraft.trim()} onClick={() => void saveKey(keyDraft)}>
              {t('settings.agentsModels.openRouterKeySave')}
            </PixelButton>
            {hasKey && (
              <PixelButton variant="secondary" size="sm" disabled={keyBusy} onClick={() => void saveKey('')}>
                {t('settings.agentsModels.openRouterKeyClear')}
              </PixelButton>
            )}
          </div>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, ...fieldLabel }}>
            {t('settings.agentsModels.openRouterGodModel', { godName: props.godName })}
            {modelSelect('orchestrator', godModel, t('settings.agentsModels.openRouterGodModel', { godName: props.godName }))}
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, ...fieldLabel }}>
            {t('settings.agentsModels.openRouterWorkerModel')}
            {modelSelect('worker', workerModel, t('settings.agentsModels.openRouterWorkerModel'))}
          </label>
          {customInput('worker', workerModel)}
          {customInvalid && <span style={hint}>{t('settings.agentsModels.openRouterCustomInvalid')}</span>}
          {keyNote && <span style={hint}>{keyNote}</span>}
        </>
      )}
    </div>
  );
}
