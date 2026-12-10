// The Customise panel of one template: accent, logo and three texts, with a live preview. Saving writes the whole settings
// object (the parent does the request); Reset to original removes the stored tweaks of this template.
import { useRef, useState } from 'react';
import { ACCENTS, resolveTweaks, validateTweaks, type AccentKey, type CertSettings, type TemplateDef, type TemplateTweaks } from '../../shared/certTemplates';
import { CertificateArt } from '../components/certificate/CertificateArt';
import { Button } from '../ui';
import { ask } from '../ui/confirm';
import { CloseButton, Modal } from '../ui/Modal';
import '../styles/cert-templates.css';

// The same limits as validateTweaks (shared/certTemplates.ts); the typed message there is shown when a value is refused.
const MAX = { heading: 60, intro: 120, signature: 60 } as const;
type TextKey = keyof typeof MAX;

interface Props {
  template: TemplateDef;
  settings: CertSettings;
  onClose: () => void;
  /** Saves the settings; resolves to null on success, else the server's message. */
  onSave: (next: CertSettings) => Promise<string | null>;
}

export function CertTemplateEditor({ template, settings, onClose, onSave }: Props) {
  const [d, setD] = useState<TemplateTweaks>(() => resolveTweaks(settings, template.id));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<TemplateTweaks>) => { setD((x) => ({ ...x, ...patch })); setErr(''); };
  const stored = !!settings.tweaks[template.id];
  // The medal of the Seal has no room for the intro line, so it is not offered there.
  const hasIntro = template.id !== 'seal';

  const save = async () => {
    const v = validateTweaks(d);
    if (!v.ok) { setErr(v.error); return; }
    setBusy(true); setErr('');
    const e = await onSave({ ...settings, tweaks: { ...settings.tweaks, [template.id]: v.value } });
    setBusy(false);
    if (e) setErr(e);
  };
  const reset = async () => {
    const ok = await ask({ title: `Reset ${template.name} to its original look?`, body: 'The accent colour, logo and texts you changed are removed. Certificates and badges using this template change at once.', confirmLabel: 'Reset', tone: 'danger' });
    if (!ok) return;
    setBusy(true); setErr('');
    const { [template.id]: _gone, ...rest } = settings.tweaks;
    const e = await onSave({ ...settings, tweaks: rest });
    setBusy(false);
    if (e) setErr(e);
  };

  const field = (key: TextKey, label: string, hint?: string) => (
    <label className="ctt-field">
      <span className="ctt-flabel"><span>{label}</span><span className="t-meta ctt-count" aria-hidden="true">{d[key].length}/{MAX[key]}</span></span>
      <input className="input" type="text" value={d[key]} maxLength={MAX[key]} onChange={(e) => set({ [key]: e.target.value })} aria-label={`${label}, up to ${MAX[key]} characters`} placeholder={hint} />
    </label>
  );

  return (
    <Modal open onClose={onClose} label={`Customise ${template.name}`} kind="dialog" className="ctt-modal ctt-editor" initialFocus={first}>
      <div className="ctt-mhead">
        <div><h2>Customise {template.name}</h2><p className="t-meta">Changes apply to every certificate issued with this template.</p></div>
        <CloseButton onClick={onClose} />
      </div>
      <div className="ctt-mbody ctt-split">
        <div className="ctt-preview" data-orient={template.orientation}>
          <CertificateArt templateId={template.id} tweaks={d} data={null} />
        </div>
        <div className="ctt-controls">
          <fieldset className="ctt-fieldset">
            <legend>Accent colour</legend>
            <div className="ctt-swatches" role="radiogroup" aria-label="Accent colour">
              {(Object.keys(ACCENTS) as AccentKey[]).map((k, i) => (
                <label key={k} className="ctt-sw">
                  <input ref={i === 0 ? first : undefined} type="radio" name="ctt-accent" value={k} checked={d.accent === k} onChange={() => set({ accent: k })} />
                  <span className="ctt-dot" style={{ background: ACCENTS[k].hex }} aria-hidden="true" />
                  <span className="ctt-swname">{ACCENTS[k].label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="ctt-check"><input type="checkbox" checked={d.showLogo} onChange={(e) => set({ showLogo: e.target.checked })} />Show logo</label>
          {field('heading', 'Heading')}
          {hasIntro && field('intro', 'Intro line')}
          {field('signature', 'Signature line', 'Optional, for example a name and title')}
        </div>
      </div>
      <div className="ctt-mfoot">
        {err && <p className="ctt-err" role="alert">{err}</p>}
        <Button variant="ghost" disabled={busy || !stored} onClick={() => void reset()} title={stored ? undefined : 'Nothing has been changed on this template'}>Reset to original</Button>
        <span className="ctt-grow" />
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" loading={busy} onClick={() => void save()}>Save</Button>
      </div>
    </Modal>
  );
}
