import { QUALITY_ORDER, QUALITY_SETTINGS, type QualityLevel } from './quality.ts';

export interface QualityControlOptions {
  initial: QualityLevel;
  onChange(level: QualityLevel): void;
}

export interface QualityControl {
  dispose(): void;
}

/**
 * Kleine Grafik-Auswahl oben links unter der Kopfzeile. Sie gehört zur Welt,
 * damit die Seite und das HUD nicht angefasst werden müssen. Am Handy bleibt
 * der Knopf schmal, die Auswahl öffnet sich darunter.
 */
export function createQualityControl(options: QualityControlOptions): QualityControl {
  if (typeof document === 'undefined') return { dispose: () => {} };

  const root = document.createElement('div');
  root.setAttribute('data-testid', 'europa-quality');
  root.style.cssText = [
    'position:fixed',
    'left:10px',
    'top:58px',
    'z-index:30',
    'display:flex',
    'flex-direction:column',
    'align-items:flex-start',
    'gap:6px',
    'font-family:"Plus Jakarta Sans","Segoe UI",Arial,sans-serif',
    'user-select:none',
  ].join(';');

  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('aria-label', 'Grafikqualität wählen');
  button.setAttribute('aria-expanded', 'false');
  button.style.cssText = [
    'pointer-events:auto',
    'display:flex',
    'align-items:center',
    'gap:6px',
    'border:1px solid rgba(56,189,248,0.35)',
    'background:rgba(11,21,36,0.9)',
    'color:#e2f3ff',
    'font-size:11px',
    'font-weight:700',
    'line-height:1',
    'padding:7px 10px',
    'border-radius:10px',
    'cursor:pointer',
    'min-height:30px',
  ].join(';');

  const panel = document.createElement('div');
  panel.style.cssText = [
    'display:none',
    'flex-direction:column',
    'gap:4px',
    'padding:5px',
    'border:1px solid rgba(56,189,248,0.3)',
    'background:rgba(8,16,28,0.94)',
    'border-radius:10px',
  ].join(';');

  let current = options.initial;
  const buttons: HTMLButtonElement[] = [];

  const paint = () => {
    const compact = typeof window !== 'undefined' && window.innerWidth < 430;
    button.textContent = compact ? `Grafik: ${QUALITY_SETTINGS[current].label}` : `Grafik: ${QUALITY_SETTINGS[current].label}`;
    button.style.fontSize = compact ? '10px' : '11px';
    for (const btn of buttons) {
      const active = btn.dataset.level === current;
      btn.style.background = active ? 'rgba(56,189,248,0.28)' : 'transparent';
      btn.style.color = active ? '#ffffff' : '#b9d6ea';
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  };

  for (const level of QUALITY_ORDER) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.level = level;
    btn.dataset.testid = `europa-quality-${level}`;
    btn.textContent = QUALITY_SETTINGS[level].label;
    btn.style.cssText = [
      'pointer-events:auto',
      'text-align:left',
      'border:0',
      'background:transparent',
      'color:#b9d6ea',
      'font-size:11px',
      'font-weight:700',
      'padding:7px 12px',
      'border-radius:7px',
      'cursor:pointer',
      'min-height:30px',
    ].join(';');
    btn.addEventListener('click', () => {
      current = level;
      panel.style.display = 'none';
      button.setAttribute('aria-expanded', 'false');
      paint();
      options.onChange(level);
    });
    buttons.push(btn);
    panel.appendChild(btn);
  }

  button.addEventListener('click', () => {
    const open = panel.style.display === 'none';
    panel.style.display = open ? 'flex' : 'none';
    button.setAttribute('aria-expanded', open ? 'true' : 'false');
  });

  paint();
  root.appendChild(button);
  root.appendChild(panel);
  document.body.appendChild(root);

  const handleResize = () => paint();
  window.addEventListener('resize', handleResize);
  return {
    dispose: () => {
      window.removeEventListener('resize', handleResize);
      root.remove();
    },
  };
}
