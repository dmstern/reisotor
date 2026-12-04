import type { Meta, StoryObj } from '@storybook/vue3';
import { computed, ref } from 'vue';
import Badge from '../../components/primitives/Badge.vue';
import Card from '../../components/primitives/Card.vue';
import DropdownMenuItem from '../../components/primitives/DropdownMenuItem.vue';
import PickerMenu from '../../components/primitives/PickerMenu.vue';

const meta: Meta = {
  title: 'Design Tokens/Concentric Border-Radii',
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

const cardShellStyle =
  'padding: 16px; border: 1px solid var(--color-border); border-radius: var(--radius-sm-squircle); corner-shape: squircle; background: var(--color-surface); box-shadow: var(--shadow-sm);';

const codeBlockStyle =
  'margin: 0; padding: 12px 14px; border-radius: var(--radius-xs); background: var(--color-surface-sunken); border: 1px solid var(--color-border-divider); font-family: var(--font-mono, monospace); font-size: 0.78rem; line-height: 1.5; overflow-x: auto;';

export const OverviewAndFormula: Story = {
  name: '1. Prinzip, Formel & Mixins',
  render: () => ({
    template: `
      <div style="padding: 16px; font-family: var(--font-sans); max-width: 880px; display: flex; flex-direction: column; gap: 24px;">
        <div>
          <h2 style="margin: 0 0 8px;">Konzentrische Border-Radii &amp; Symmetrische Insets</h2>
          <p style="margin: 0; color: var(--color-text-muted); line-height: 1.55;">
            Verschachtelte Flächen wirken nur dann wie aus einem Guss, wenn Außen- und Innenkurve denselben
            Krümmungsmittelpunkt teilen (konstante Wandstärke auch in der 45°-Biegung). Dafür greifen
            <strong>Abstandssymmetrie</strong> und <strong>Radius-Berechnung</strong> direkt ineinander.
          </p>
        </div>

        <div style="${cardShellStyle} display: flex; flex-direction: column; gap: 12px;">
          <div style="font-size: 0.8rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--color-primary-dark);">
            Kernformel
          </div>
          <div style="padding: 12px 16px; border-radius: var(--radius-xs); background: var(--color-primary-tint); border: 1px solid var(--color-primary); font-family: var(--font-mono, monospace); font-size: 0.92rem; font-weight: 700; color: var(--color-primary-dark);">
            R_inner = max(R_outer − (Padding + Border_outer), R_min)
          </div>
          <ul style="margin: 0; padding-left: 20px; font-size: 0.85rem; color: var(--color-text-muted); display: flex; flex-direction: column; gap: 6px;">
            <li>
              <strong>Symmetrischer Eck-Inset:</strong> Angrenzende Ränder müssen gleich groß sein
              (<code>inset_x === inset_y</code>), sonst existiert kein einzelner Radius mit konstanter Wandstärke.
            </li>
            <li>
              <strong>Untergrenze <code>R_min</code>:</strong> Ist der Abstand größer oder gleich <code>R_outer</code>,
              greift <code>R_min</code> (<code>--radius-xs</code> = <code>6px</code> für Controls,
              <code>--radius-sm</code> = <code>10px</code> für Squircle-Flächen), damit keine harten 90°-Ecken entstehen.
            </li>
            <li>
              <strong>Squircle-Faktor:</strong> Subtrahiert wird immer auf dem <strong>Basis-Radius</strong>.
              <code>--squircle-factor</code> (<code>1</code> im Fallback, <code>1.75</code> bei
              <code>@supports (corner-shape: squircle)</code>) wird nur auf Squircle-Flächen (≥ 10px) multipliziert.
            </li>
          </ul>
        </div>

        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px;">
          <div style="${cardShellStyle} display: flex; flex-direction: column; gap: 8px;">
            <strong style="font-size: 0.9rem;">1. Container: <code>concentric-parent</code></strong>
            <p style="margin: 0; font-size: 0.8rem; color: var(--color-text-muted);">
              Setzt den Außenradius (optional mit Squircle-Kompensation) und vererbt
              <code>--concentric-child-radius</code> ungeclampt an alle Kinder.
            </p>
            <pre style="${codeBlockStyle}">@include concentric-parent(
  $radius: var(--radius-md),
  $inset: var(--space-sm),
  $border: 1px,
  $squircle: true
);</pre>
          </div>

          <div style="${cardShellStyle} display: flex; flex-direction: column; gap: 8px;">
            <strong style="font-size: 0.9rem;">2. Kind: <code>concentric-child</code></strong>
            <p style="margin: 0; font-size: 0.8rem; color: var(--color-text-muted);">
              Übernimmt <code>max(var(--concentric-child-radius, $fallback), $min)</code>.
              Ist ein Kind selbst Container, nutzt es erneut <code>concentric-parent</code>.
            </p>
            <pre style="${codeBlockStyle}">@include concentric-child(
  $fallback: var(--control-radius-sm),
  $min: var(--radius-xs),
  $squircle: false
);</pre>
          </div>

          <div style="${cardShellStyle} display: flex; flex-direction: column; gap: 8px;">
            <strong style="font-size: 0.9rem;">3. Pille: <code>concentric-pill</code></strong>
            <p style="margin: 0; font-size: 0.8rem; color: var(--color-text-muted);">
              Spezialfall <code>R_outer = H / 2</code>: gleicht das End-Padding an das vertikale Padding an,
              sobald ein rundes Element am Rand sitzt.
            </p>
            <pre style="${codeBlockStyle}">@include concentric-pill(
  $padding-block: 4px,
  $padding-inline: 10px,
  $circle-start: true,
  $circle-end: true
);</pre>
          </div>
        </div>
      </div>
    `,
  }),
};

export const TooSmallVsTooLargeVsPerfect: Story = {
  name: '2. Zu klein vs. Zu groß vs. Perfekt',
  render: () => ({
    setup() {
      const radiusCases = [
        {
          badge: 'Zu klein',
          tone: 'bad',
          title: 'R_inner = 2px (zu eckig)',
          formula: 'R_outer 24px · Padding 8px · R_inner 2px',
          outerRadius: '24px',
          innerRadius: '2px',
          padding: '8px',
          explanation:
            'Die Innenkante bleibt fast spitz, während die Außenkante weich abbiegt. In der 45°-Ecke entsteht eine zu dicke, ungleichmäßige Lücke.',
        },
        {
          badge: 'Zu groß',
          tone: 'bad',
          title: 'R_inner = 24px (= R_outer)',
          formula: 'R_outer 24px · Padding 8px · R_inner 24px',
          outerRadius: '24px',
          innerRadius: '24px',
          padding: '8px',
          explanation:
            'Häufigster Fehler: identischer Radius außen und innen. Die innere Kurve zieht zu früh ein und schnürt die 45°-Ecke optisch ein.',
        },
        {
          badge: 'Perfekt',
          tone: 'good',
          title: 'R_inner = 15px (konzentrisch)',
          formula: '24px − (8px Padding + 1px Border) = 15px',
          outerRadius: '24px',
          innerRadius: '15px',
          padding: '8px',
          explanation:
            'Beide Bögen teilen denselben Mittelpunkt. Die Wandstärke bleibt vom geraden Rand bis in die 45°-Biegung exakt gleich.',
        },
        {
          badge: 'Perfekt (Clamped)',
          tone: 'good',
          title: 'Abstand ≥ R_outer → R_min = 6px',
          formula: 'max(12px − (16px + 1px), 6px) = 6px',
          outerRadius: '12px',
          innerRadius: '6px',
          padding: '16px',
          explanation:
            'Würde die Subtraktion ≤ 0px ergeben, verhindert die Untergrenze R_min (--radius-xs = 6px) scharfe 90°-Ecken.',
        },
      ];

      return { radiusCases };
    },
    template: `
      <div style="padding: 16px; font-family: var(--font-sans); max-width: 920px; display: flex; flex-direction: column; gap: 24px;">
        <div>
          <h2 style="margin: 0 0 8px;">Zu kleiner, zu großer und perfekt passender Innenradius</h2>
          <p style="margin: 0; color: var(--color-text-muted); line-height: 1.55;">
            Vergleich bei identischem <code>Border = 1px</code>. Achte besonders auf den weißen Zwischenraum in den vier 45°-Ecken.
          </p>
        </div>

        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 16px;">
          <div
            v-for="item in radiusCases"
            :key="item.title"
            style="${cardShellStyle} display: flex; flex-direction: column; gap: 12px;"
          >
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
              <strong style="font-size: 0.86rem;">{{ item.title }}</strong>
              <span
                :style="{
                  padding: '2px 8px',
                  borderRadius: 'var(--radius-pill)',
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                  background: item.tone === 'good' ? 'var(--color-success-tint, #dcfce7)' : 'var(--color-danger-tint, #fee2e2)',
                  color: item.tone === 'good' ? 'var(--color-success-dark, #166534)' : 'var(--color-danger-dark, #991b1b)',
                }"
              >
                {{ item.badge }}
              </span>
            </div>

            <!-- Konzentrische Eck-Vorschau -->
            <div
              :style="{
                padding: item.padding,
                borderRadius: item.outerRadius,
                border: '1px solid var(--color-border-strong)',
                background: 'var(--color-surface-sunken)',
              }"
            >
              <div
                :style="{
                  height: '92px',
                  borderRadius: item.innerRadius,
                  background: item.tone === 'good' ? 'var(--color-primary-tint)' : 'var(--color-danger-tint, #fee2e2)',
                  border: item.tone === 'good' ? '2px solid var(--color-primary)' : '2px solid var(--color-danger, #dc2626)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  color: item.tone === 'good' ? 'var(--color-primary-dark)' : 'var(--color-danger-dark, #991b1b)',
                  textAlign: 'center',
                  padding: '8px',
                }"
              >
                R_inner: {{ item.innerRadius }}
              </div>
            </div>

            <code style="font-size: 0.72rem; color: var(--color-primary-dark);">{{ item.formula }}</code>
            <p style="margin: 0; font-size: 0.78rem; color: var(--color-text-muted); line-height: 1.45;">
              {{ item.explanation }}
            </p>
          </div>
        </div>

        <!-- Squircle-Faktor-Falle -->
        <div style="${cardShellStyle} display: flex; flex-direction: column; gap: 12px;">
          <h3 style="margin: 0; font-size: 0.95rem;">Spezialfall Squircle-Container: Faktor niemals vor der Subtraktion anwenden</h3>
          <p style="margin: 0; font-size: 0.82rem; color: var(--color-text-muted);">
            Ein <code>PickerMenu</code> hat den Basis-Radius <code>16px</code> (<code>--radius-md</code>), rendert mit
            <code>corner-shape: squircle</code> aber mit <code>16px × 1.75 = 28px</code>. Ein klassisch rundes
            <code>DropdownMenuItem</code> darin braucht <code>16px − 8px − 1px = 7px</code> — nicht <code>28px − 8px = 20px</code>!
          </p>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px;">
            <div style="display: flex; flex-direction: column; gap: 8px;">
              <div style="font-size: 0.78rem; font-weight: 700; color: var(--color-danger-dark, #991b1b);">
                FALSCH: 28px − 9px = 19px (Pille im Squircle)
              </div>
              <div style="padding: 8px; border: 1px solid var(--color-border-strong); border-radius: var(--radius-md-squircle); corner-shape: squircle; background: var(--color-surface-sunken);">
                <div style="padding: 10px 12px; border-radius: 19px; background: var(--color-danger-tint, #fee2e2); border: 1.5px solid var(--color-danger, #dc2626); font-size: 0.82rem; font-weight: 600;">
                  Menüpunkt zu stark gerundet (19px)
                </div>
              </div>
            </div>

            <div style="display: flex; flex-direction: column; gap: 8px;">
              <div style="font-size: 0.78rem; font-weight: 700; color: var(--color-success-dark, #166534);">
                RICHTIG: 16px − 9px = 7px (Basis-Radius subtrahiert)
              </div>
              <div style="padding: 8px; border: 1px solid var(--color-border-strong); border-radius: var(--radius-md-squircle); corner-shape: squircle; background: var(--color-surface-sunken);">
                <div style="padding: 10px 12px; border-radius: 7px; background: var(--color-primary-tint); border: 1.5px solid var(--color-primary); font-size: 0.82rem; font-weight: 600;">
                  Menüpunkt schmiegt sich sauber an (7px)
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `,
  }),
};

export const GoodVsBadExamples: Story = {
  name: '3. Gute vs. Schlechte Beispiele (Insets & Pillen)',
  render: () => ({
    components: { Badge },
    template: `
      <div style="padding: 16px; font-family: var(--font-sans); max-width: 920px; display: flex; flex-direction: column; gap: 24px;">
        <div>
          <h2 style="margin: 0 0 8px;">Gute vs. Schlechte Beispiele aus der Praxis</h2>
          <p style="margin: 0; color: var(--color-text-muted); line-height: 1.55;">
            Konzentrische Radien funktionieren nur im Zusammenspiel mit symmetrischen Eck-Abständen — sowohl bei
            rechteckigen Boxen als auch bei Pillen mit runden Innen-Elementen.
          </p>
        </div>

        <!-- A: Asymmetrische vs. Symmetrische Insets -->
        <div style="${cardShellStyle} display: flex; flex-direction: column; gap: 14px;">
          <h3 style="margin: 0; font-size: 0.95rem;">A. Rechteckige Flächen in Container-Ecken (<code>d_x === d_y</code>)</h3>
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px;">
            <div style="display: flex; flex-direction: column; gap: 8px;">
              <strong style="font-size: 0.8rem; color: var(--color-danger-dark, #991b1b);">
                Schlecht: Asymmetrisches Padding (4px oben/unten, 18px links/rechts)
              </strong>
              <div style="padding: 4px 18px; border: 1px solid var(--color-border-strong); border-radius: 18px; background: var(--color-surface-sunken);">
                <div style="padding: 12px; border-radius: 10px; background: var(--color-danger-tint, #fee2e2); border: 1.5px solid var(--color-danger, #dc2626); font-size: 0.8rem;">
                  Oben/unten gequetscht, links/rechts große Lücke — keine Kurvenharmonie möglich.
                </div>
              </div>
            </div>

            <div style="display: flex; flex-direction: column; gap: 8px;">
              <strong style="font-size: 0.8rem; color: var(--color-success-dark, #166534);">
                Gut: Symmetrisches Padding (8px rundum, R_inner = 18 − 8 − 1 = 9px)
              </strong>
              <div style="padding: 8px; border: 1px solid var(--color-border-strong); border-radius: 18px; background: var(--color-surface-sunken);">
                <div style="padding: 12px; border-radius: 9px; background: var(--color-primary-tint); border: 1.5px solid var(--color-primary); font-size: 0.8rem;">
                  Identischer Abstand zu beiden anliegenden Kanten und parallele Eckkurve.
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- B: Pillen-Spezialfall -->
        <div style="${cardShellStyle} display: flex; flex-direction: column; gap: 14px;">
          <h3 style="margin: 0; font-size: 0.95rem;">
            B. Runde Elemente in Pillen (<code>R_outer = H / 2</code> · <code>@include concentric-pill</code>)
          </h3>
          <p style="margin: 0; font-size: 0.82rem; color: var(--color-text-muted);">
            Steht ein rundes Element (Zähler-Kreis, Schließen-Button, Avatar) am Start oder Ende einer Pille,
            muss <code>padding-inline-start/end === padding-block</code> sein. Reine Text-Kanten behalten mehr horizontale Luft.
          </p>

          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px;">
            <div style="display: flex; flex-direction: column; gap: 10px; align-items: flex-start;">
              <strong style="font-size: 0.8rem; color: var(--color-danger-dark, #991b1b);">
                Schlecht: Standard-Text-Padding (4px 12px) trotz Kreisen
              </strong>
              <span style="display: inline-flex; align-items: center; gap: 8px; padding: 4px 12px; border-radius: var(--radius-pill); background: var(--color-danger-tint, #fee2e2); border: 1.5px solid var(--color-danger, #dc2626); font-size: 0.82rem; font-weight: 600;">
                <span style="width: 22px; height: 22px; border-radius: var(--radius-pill); background: var(--color-danger, #dc2626); color: white; display: inline-flex; align-items: center; justify-content: center; font-size: 0.72rem;">3</span>
                <span>Tagesplanung</span>
                <span style="width: 22px; height: 22px; border-radius: var(--radius-pill); background: rgba(0,0,0,0.12); display: inline-flex; align-items: center; justify-content: center; font-size: 0.75rem;">×</span>
              </span>
              <span style="font-size: 0.75rem; color: var(--color-text-muted);">
                Oben/unten 4px, links/rechts 12px → Kreise sitzen zu weit in der Mitte, Kappe wirkt leer.
              </span>
            </div>

            <div style="display: flex; flex-direction: column; gap: 10px; align-items: flex-start;">
              <strong style="font-size: 0.8rem; color: var(--color-success-dark, #166534);">
                Gut: Symmetrisches Kappen-Padding (4px 4px) per <code>concentric-pill</code>
              </strong>
              <span style="display: inline-flex; align-items: center; gap: 8px; padding: 4px; border-radius: var(--radius-pill); background: var(--color-primary-tint); border: 1.5px solid var(--color-primary); font-size: 0.82rem; font-weight: 600;">
                <span style="width: 22px; height: 22px; border-radius: var(--radius-pill); background: var(--color-primary); color: white; display: inline-flex; align-items: center; justify-content: center; font-size: 0.72rem;">3</span>
                <span>Tagesplanung</span>
                <span style="width: 22px; height: 22px; border-radius: var(--radius-pill); background: rgba(0,0,0,0.12); display: inline-flex; align-items: center; justify-content: center; font-size: 0.75rem;">×</span>
              </span>
              <span style="font-size: 0.75rem; color: var(--color-text-muted);">
                Oben, unten, links und rechts exakt 4px → Kreise schmiegen sich konzentrisch in die Halbkreis-Kappen.
              </span>
            </div>
          </div>

          <div style="padding-top: 8px; border-top: 1px solid var(--color-border-divider); display: flex; flex-wrap: wrap; align-items: center; gap: 10px;">
            <span style="font-size: 0.78rem; color: var(--color-text-muted); margin-right: 4px;">Live <code>Badge.vue</code>:</span>
            <Badge variant="primary" size="md">Nur Text (4px 10px)</Badge>
            <Badge variant="primary" size="md" :count="3">Mit Counter (4px links)</Badge>
            <Badge variant="primary" size="md" closable>Mit Close (4px rechts)</Badge>
            <Badge variant="accent" size="md" :count="2" closable>Beides (4px 4px)</Badge>
          </div>
        </div>
      </div>
    `,
  }),
};

export const InteractivePlayground: Story = {
  name: '4. Interaktiver Konzentrizitäts-Rechner',
  render: () => ({
    setup() {
      const outerRadius = ref(24);
      const padding = ref(10);
      const borderWidth = ref(1);
      const minRadius = ref(6);
      const useSquircle = ref(false);

      const rawInner = computed(() => outerRadius.value - (padding.value + borderWidth.value));
      const innerRadius = computed(() => Math.max(rawInner.value, minRadius.value));
      const isClamped = computed(() => rawInner.value < minRadius.value);

      const outerStyleRadius = computed(() =>
        useSquircle.value
          ? `calc(${outerRadius.value}px * var(--squircle-factor, 1))`
          : `${outerRadius.value}px`
      );
      const innerStyleRadius = computed(() =>
        useSquircle.value
          ? `calc(${innerRadius.value}px * var(--squircle-factor, 1))`
          : `${innerRadius.value}px`
      );

      return {
        outerRadius,
        padding,
        borderWidth,
        minRadius,
        useSquircle,
        rawInner,
        innerRadius,
        isClamped,
        outerStyleRadius,
        innerStyleRadius,
      };
    },
    template: `
      <div style="padding: 16px; font-family: var(--font-sans); max-width: 820px; display: flex; flex-direction: column; gap: 20px;">
        <div>
          <h2 style="margin: 0 0 8px;">Interaktiver Konzentrizitäts-Rechner</h2>
          <p style="margin: 0; color: var(--color-text-muted);">
            Teste live, wie sich Außenradius, symmetrisches Padding, Border-Stärke und <code>R_min</code> auf den Innenradius auswirken.
          </p>
        </div>

        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 20px; align-items: start;">
          <div style="${cardShellStyle} display: flex; flex-direction: column; gap: 14px;">
            <label style="display: flex; flex-direction: column; gap: 4px; font-size: 0.82rem;">
              <span><strong>R_outer:</strong> {{ outerRadius }}px</span>
              <input v-model.number="outerRadius" type="range" min="8" max="40" />
            </label>
            <label style="display: flex; flex-direction: column; gap: 4px; font-size: 0.82rem;">
              <span><strong>Padding (d_x = d_y):</strong> {{ padding }}px</span>
              <input v-model.number="padding" type="range" min="2" max="28" />
            </label>
            <label style="display: flex; flex-direction: column; gap: 4px; font-size: 0.82rem;">
              <span><strong>Border_outer:</strong> {{ borderWidth }}px</span>
              <input v-model.number="borderWidth" type="range" min="0" max="4" />
            </label>
            <label style="display: flex; flex-direction: column; gap: 4px; font-size: 0.82rem;">
              <span><strong>R_min:</strong> {{ minRadius }}px</span>
              <input v-model.number="minRadius" type="range" min="4" max="12" />
            </label>
            <label style="display: flex; align-items: center; gap: 8px; font-size: 0.82rem; cursor: pointer;">
              <input v-model="useSquircle" type="checkbox" />
              <span><code>corner-shape: squircle</code> (+ <code>--squircle-factor</code>)</span>
            </label>
          </div>

          <div style="display: flex; flex-direction: column; gap: 14px;">
            <div
              :style="{
                padding: padding + 'px',
                border: borderWidth + 'px solid var(--color-border-strong)',
                borderRadius: outerStyleRadius,
                cornerShape: useSquircle ? 'squircle' : 'initial',
                background: 'var(--color-surface-sunken)',
              }"
            >
              <div
                :style="{
                  height: '130px',
                  borderRadius: innerStyleRadius,
                  cornerShape: useSquircle ? 'squircle' : 'initial',
                  background: 'var(--color-primary-tint)',
                  border: '2px solid var(--color-primary)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  padding: '12px',
                  textAlign: 'center',
                }"
              >
                <strong style="font-size: 0.95rem; color: var(--color-primary-dark);">
                  R_inner = {{ innerRadius }}px
                </strong>
                <span v-if="isClamped" style="font-size: 0.75rem; color: var(--color-primary-dark);">
                  Geklemmt auf R_min (roh: {{ rawInner }}px)
                </span>
              </div>
            </div>

            <div style="${codeBlockStyle}">
              max({{ outerRadius }}px - ({{ padding }}px + {{ borderWidth }}px), {{ minRadius }}px) = <strong>{{ innerRadius }}px</strong>
            </div>
          </div>
        </div>
      </div>
    `,
  }),
};

export const LiveReferencePrimitives: Story = {
  name: '5. Referenz-Primitives im Einsatz',
  render: () => ({
    components: { Card, PickerMenu, DropdownMenuItem },
    template: `
      <div style="padding: 16px; font-family: var(--font-sans); max-width: 880px; display: flex; flex-direction: column; gap: 24px;">
        <div>
          <h2 style="margin: 0 0 8px;">Referenz-Primitives (<code>Card</code> &amp; <code>PickerMenu</code>)</h2>
          <p style="margin: 0; color: var(--color-text-muted);">
            Diese Primitives setzen <code>@include concentric-parent(...)</code> und vererben
            <code>--concentric-child-radius</code> automatisch an ihre Kinder.
          </p>
        </div>

        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 24px; align-items: start;">
          <Card>
            <div style="display: flex; flex-direction: column; gap: 10px;">
              <strong style="font-size: 0.9rem;">Card (<code>16px − 16px = 0px → R_min</code>)</strong>
              <div style="padding: 10px 12px; border: 1px solid var(--color-border-divider); background: var(--color-surface-sunken); border-radius: max(var(--concentric-child-radius, var(--radius-sm)), var(--radius-sm)); corner-shape: squircle; font-size: 0.8rem;">
                Sub-Box erbt <code>--concentric-child-radius</code> und fällt sauber auf <code>R_min</code> zurück.
              </div>
            </div>
          </Card>

          <div style="position: relative; min-height: 170px;">
            <PickerMenu position="absolute" :backdrop="false" style="position: static; width: 100%; max-width: 260px;">
              <DropdownMenuItem label="Tagesplan öffnen" />
              <DropdownMenuItem label="Spot hinzufügen" :active="true" />
              <DropdownMenuItem label="Einstellungen" />
            </PickerMenu>
          </div>
        </div>
      </div>
    `,
  }),
};
