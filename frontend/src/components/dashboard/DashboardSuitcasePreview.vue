<script setup lang="ts">
import { computed } from 'vue';
import type { PackingMemberSuitcase } from '../../composables/useDashboardTileSummaries';

const props = withDefaults(
  defineProps<{
    packed?: number;
    total?: number;
    members?: PackingMemberSuitcase[];
  }>(),
  {
    packed: 0,
    total: 0,
    members: undefined,
  }
);

// Füllstufen:
// 0: Leer (nur Kreuzgurte)
// 1: 1-30% (untere Schicht: gerollte Hosen & Socken)
// 2: 31-65% (mittlere Schicht: Packwürfel & T-Shirts)
// 3: 66-99% (fast voll: Hemden, Kulturbeutel)
// 4: 100% (komplett gepackt, grüner Gepäckanhänger "Ready!")
const SUITCASE_TIER_1_MAX_PCT = 30;
const SUITCASE_TIER_2_MAX_PCT = 65;
const SUITCASE_TIER_ALMOST_FULL = 3;
const SUITCASE_TIER_FULL = 4;
const MAX_VISIBLE_SUITCASES = 6;
const FLEET_SINGLE_ROW_MAX = 3;
const FLEET_TWO_COL_GRID_COUNT = 4;

function computeFillTier(packed: number, total: number): number {
  if (total <= 0 || packed <= 0) {
    return 0;
  }

  const pct = Math.min(100, Math.round((packed / total) * 100));

  if (pct === 0) {
    return 0;
  }

  if (pct <= SUITCASE_TIER_1_MAX_PCT) {
    return 1;
  }

  if (pct <= SUITCASE_TIER_2_MAX_PCT) {
    return 2;
  }

  if (pct < 100) {
    return SUITCASE_TIER_ALMOST_FULL;
  }

  return SUITCASE_TIER_FULL;
}

const fillTier = computed(() => computeFillTier(props.packed, props.total));

const isFleetMode = computed(() => Boolean(props.members && props.members.length > 0));
const visibleMembers = computed(() =>
  (props.members ?? []).slice(0, MAX_VISIBLE_SUITCASES).map((member) => {
    const tier = computeFillTier(member.checked, member.total);
    return {
      ...member,
      tier,
      isReady: tier === SUITCASE_TIER_FULL,
    };
  })
);
const overflowCount = computed(() =>
  Math.max(0, (props.members?.length ?? 0) - MAX_VISIBLE_SUITCASES)
);

const fleetLayoutClass = computed(() => {
  const count = visibleMembers.value.length;

  if (count === 1) {
    return 'fleet-1';
  }

  if (count === 2) {
    return 'fleet-2';
  }

  if (count === FLEET_SINGLE_ROW_MAX) {
    return 'fleet-3';
  }

  if (count === FLEET_TWO_COL_GRID_COUNT) {
    return 'fleet-grid-2';
  }

  return 'fleet-grid-3';
});
</script>

<template>
  <div
    class="suitcase-preview-stage"
    :class="isFleetMode ? ['is-fleet', fleetLayoutClass] : `tier-${fillTier}`"
    :aria-hidden="isFleetMode ? undefined : 'true'"
  >
    <div v-if="isFleetMode" class="suitcase-fleet" :class="fleetLayoutClass">
      <div
        v-for="member in visibleMembers"
        :key="member.key"
        class="member-suitcase-item"
        :class="`tier-${member.tier}`"
        :title="`${member.name}: ${member.checked}/${member.total} gepackt`"
      >
        <div class="suitcase" aria-hidden="true">
          <div class="telescope-handle">
            <div class="handle-bar" />
            <div class="handle-rod rod-left" />
            <div class="handle-rod rod-right" />
          </div>

          <div class="suitcase-body">
            <div class="corner corner-tl" />
            <div class="corner corner-tr" />
            <div class="corner corner-bl" />
            <div class="corner corner-br" />

            <div class="suitcase-interior">
              <template v-if="member.tier === 0">
                <div class="interior-straps">
                  <span class="strap strap-1" />
                  <span class="strap strap-2" />
                  <div class="strap-buckle" />
                </div>
              </template>
              <template v-else>
                <div v-if="member.tier >= SUITCASE_TIER_ALMOST_FULL" class="packed-layer layer-top">
                  <div class="cube cube-sunhat" />
                  <div class="cube cube-yellow" />
                </div>
                <div v-if="member.tier >= 2" class="packed-layer layer-mid">
                  <div class="cube cube-lavender" />
                  <div class="cube cube-emerald" />
                </div>
                <div v-if="member.tier >= 1" class="packed-layer layer-bottom">
                  <div class="cube cube-denim" />
                  <div class="cube cube-coral" />
                  <div class="cube cube-teal" />
                </div>
              </template>

              <div class="frosted-glass-cover">
                <div class="rib-grooves">
                  <span class="rib" />
                  <span class="rib" />
                  <span class="rib" />
                  <span class="rib" />
                </div>
                <div class="glass-glare" />
              </div>
            </div>
          </div>

          <div class="suitcase-wheels">
            <div class="wheel wheel-left" />
            <div class="wheel wheel-right" />
          </div>

          <svg
            class="tag-handle-strap"
            :class="{ 'is-ready': member.isReady }"
            viewBox="0 0 60 72"
            fill="none"
            aria-hidden="true"
          >
            <path d="M 38 3 C 47 2, 55 12, 55 32 C 55 49, 53 59, 47 68" class="tag-strap-path" />
            <circle cx="38" cy="3.5" r="2.4" class="tag-strap-knot" />
          </svg>
        </div>

        <div class="member-luggage-tag" :class="{ 'is-ready': member.isReady }">
          <span class="member-tag-card">
            <span class="member-tag-stripe" aria-hidden="true" />
            <span class="member-tag-content">
              <span v-if="member.avatar" class="member-tag-avatar" aria-hidden="true">{{
                member.avatar
              }}</span>
              <span v-else class="member-tag-initial" aria-hidden="true">{{
                member.name.charAt(0).toUpperCase()
              }}</span>
              <span class="member-tag-name">{{ member.name }}</span>
              <span v-if="member.isReady" class="member-tag-check" aria-hidden="true">✓</span>
            </span>
            <span class="member-tag-barcode" aria-hidden="true">
              <span class="tag-bar b1" />
              <span class="tag-bar b2" />
              <span class="tag-bar b1" />
              <span class="tag-bar b2" />
            </span>
            <span class="member-tag-eyelet" aria-hidden="true" />
          </span>
        </div>
      </div>

      <span
        v-if="overflowCount > 0"
        class="suitcase-overflow-badge"
        :title="`${overflowCount} weitere Mitreisende`"
        >+{{ overflowCount }}</span
      >
    </div>

    <div v-else class="suitcase">
      <!-- Ausziehbare Teleskop-Trolley-Stange -->
      <div class="telescope-handle">
        <div class="handle-bar" />
        <div class="handle-rod rod-left" />
        <div class="handle-rod rod-right" />
      </div>

      <!-- Koffer-Hauptkörper (Polycarbonat-Hartschale) -->
      <div class="suitcase-body">
        <!-- Eckenschützer (Corner Protectors) -->
        <div class="corner corner-tl" />
        <div class="corner corner-tr" />
        <div class="corner corner-bl" />
        <div class="corner corner-br" />

        <!-- Innenraum mit gepackten Kleidungsschichten / Packwürfeln -->
        <div class="suitcase-interior">
          <!-- Leerer Koffer: Innenfutter mit X-Spanngurten -->
          <template v-if="fillTier === 0">
            <div class="interior-straps">
              <span class="strap strap-1" />
              <span class="strap strap-2" />
              <div class="strap-buckle" />
            </div>
          </template>

          <!-- Gepackte Schichten -->
          <template v-else>
            <!-- Schicht 3: Oben (nur ab Tier 3) -->
            <div v-if="fillTier >= 3" class="packed-layer layer-top">
              <div class="cube cube-sunhat" title="Urlaubskleidung" />
              <div class="cube cube-yellow" title="T-Shirt" />
            </div>

            <!-- Schicht 2: Mitte (ab Tier 2) -->
            <div v-if="fillTier >= 2" class="packed-layer layer-mid">
              <div class="cube cube-lavender" title="Kulturbeutel" />
              <div class="cube cube-emerald" title="Hemden" />
            </div>

            <!-- Schicht 1: Unten (ab Tier 1) -->
            <div class="packed-layer layer-bottom">
              <div class="cube cube-denim" title="Jeans" />
              <div class="cube cube-coral" title="Socken" />
              <div class="cube cube-teal" title="Shorts" />
            </div>
          </template>

          <!-- Transparente, matte Polycarbonat-Frontscheibe mit Reflexion -->
          <div class="frosted-glass-cover">
            <!-- Horizontale Rippen / Lamellen für Kofferstruktur -->
            <div class="rib-grooves">
              <span class="rib" />
              <span class="rib" />
              <span class="rib" />
              <span class="rib" />
            </div>
            <!-- Diagonale Lichtreflexion -->
            <div class="glass-glare" />
          </div>
        </div>

        <!-- Gepäckanhänger (Luggage Tag) bei 100% fertig -->
        <div v-if="fillTier === 4" class="luggage-tag">
          <span class="tag-loop" />
          <span class="tag-card">READY</span>
        </div>
      </div>

      <!-- 4 Spinner-Rollen an der Unterseite -->
      <div class="suitcase-wheels">
        <div class="wheel wheel-left" />
        <div class="wheel wheel-right" />
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use './previewHover' as *;

.suitcase-preview-stage {
  position: relative;
  width: 96px;
  height: 80px;
  margin: 0 auto;
  perspective: 600px;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  user-select: none;
}

.suitcase {
  position: relative;
  width: 58px;
  display: flex;
  flex-direction: column;
  align-items: center;
  @include preview-spring-transform($preview-duration);
}

/* Teleskopgriff */
.telescope-handle {
  position: relative;
  width: 26px;
  height: 12px;
  display: flex;
  justify-content: space-between;
  margin-bottom: -1px;
  z-index: 1;
  @include preview-spring-transform($preview-duration-fast, 30ms);
}

.handle-bar {
  position: absolute;
  top: 0;
  left: 2px;
  right: 2px;
  height: 4px;
  background: #1e293b;
  border-radius: 2px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
}

:root[data-theme='dark'] .handle-bar {
  background: #e2e8f0;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .handle-bar {
    background: #e2e8f0;
  }
}

.handle-rod {
  width: 3px;
  height: 10px;
  background: linear-gradient(90deg, #94a3b8 0%, #cbd5e1 50%, #64748b 100%);
  margin-top: 2px;
}

.rod-left {
  margin-left: 4px;
}

.rod-right {
  margin-right: 4px;
}

/* Koffer-Körper */
.suitcase-body {
  position: relative;
  width: 58px;
  height: 60px;
  background: linear-gradient(135deg, rgba(255, 255, 255, 0.85) 0%, rgba(241, 245, 249, 0.95) 100%);
  border-radius: var(--control-radius-sm);
  border: 1.5px solid #94a3b8;
  box-shadow:
    0 6px 14px rgba(0, 0, 0, 0.16),
    0 1px 3px rgba(0, 0, 0, 0.08);
  overflow: hidden;
  z-index: 2;
  box-sizing: border-box;
}

:root[data-theme='dark'] .suitcase-body {
  background: linear-gradient(135deg, rgba(30, 41, 59, 0.85) 0%, rgba(15, 23, 42, 0.95) 100%);
  border-color: #475569;
  box-shadow:
    0 8px 18px rgba(0, 0, 0, 0.45),
    0 2px 4px rgba(0, 0, 0, 0.2);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .suitcase-body {
    background: linear-gradient(135deg, rgba(30, 41, 59, 0.85) 0%, rgba(15, 23, 42, 0.95) 100%);
    border-color: #475569;
    box-shadow:
      0 8px 18px rgba(0, 0, 0, 0.45),
      0 2px 4px rgba(0, 0, 0, 0.2);
  }
}

/* Eckenschützer */
.corner {
  position: absolute;
  width: 8px;
  height: 8px;
  background: #475569;
  z-index: 5;
}

:root[data-theme='dark'] .corner {
  background: #64748b;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .corner {
    background: #64748b;
  }
}

.corner-tl {
  top: 0;
  left: 0;
  border-bottom-right-radius: 4px;
}
.corner-tr {
  top: 0;
  right: 0;
  border-bottom-left-radius: 4px;
}
.corner-bl {
  bottom: 0;
  left: 0;
  border-top-right-radius: 4px;
}
.corner-br {
  bottom: 0;
  right: 0;
  border-top-left-radius: 4px;
}

/* Innenraum */
.suitcase-interior {
  position: relative;
  width: 100%;
  height: 100%;
  padding: 4px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
}

/* Kreuzgurte im leeren Zustand */
.interior-straps {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}

.strap {
  position: absolute;
  background: rgba(148, 163, 184, 0.4);
  border-radius: 1px;
}

.strap-1 {
  width: 100%;
  height: 2px;
  transform: rotate(38deg);
}

.strap-2 {
  width: 100%;
  height: 2px;
  transform: rotate(-38deg);
}

.strap-buckle {
  position: absolute;
  width: 8px;
  height: 8px;
  border-radius: 2px;
  background: #cbd5e1;
  border: 1px solid #94a3b8;
  z-index: 2;
}

/* Schichten der gepackten Kleidung */
.packed-layer {
  display: flex;
  gap: 2px;
  width: 100%;
  margin-top: 2px;
  position: relative;
  z-index: 1;
}

.cube {
  border-radius: 3px;
  box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.4);
}

.cube-denim {
  flex: 3;
  height: 12px;
  background: #3b82f6;
}

.cube-coral {
  flex: 2;
  height: 12px;
  background: #f43f5e;
}

.cube-teal {
  flex: 2;
  height: 12px;
  background: #06b6d4;
}

.cube-lavender {
  flex: 4;
  height: 11px;
  background: #8b5cf6;
}

.cube-emerald {
  flex: 3;
  height: 11px;
  background: #10b981;
}

.cube-sunhat {
  flex: 3;
  height: 10px;
  background: #f97316;
}

.cube-yellow {
  flex: 3;
  height: 10px;
  background: #eab308;
}

/* Mattes Polycarbonat-Cover */
.frosted-glass-cover {
  position: absolute;
  inset: 0;
  background: rgba(255, 255, 255, 0.2);
  backdrop-filter: blur(1.5px);
  z-index: 3;
  pointer-events: none;
}

:root[data-theme='dark'] .frosted-glass-cover {
  background: rgba(15, 23, 42, 0.25);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .frosted-glass-cover {
    background: rgba(15, 23, 42, 0.25);
  }
}

.rib-grooves {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-evenly;
  padding: 6px 0;
}

.rib {
  height: 1.5px;
  background: rgba(255, 255, 255, 0.45);
  box-shadow: 0 1px 1px rgba(0, 0, 0, 0.08);
}

:root[data-theme='dark'] .rib {
  background: rgba(255, 255, 255, 0.15);
  box-shadow: 0 1px 1px rgba(0, 0, 0, 0.3);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .rib {
    background: rgba(255, 255, 255, 0.15);
    box-shadow: 0 1px 1px rgba(0, 0, 0, 0.3);
  }
}

/* Diagonale Glanzkante */
.glass-glare {
  position: absolute;
  top: -20px;
  left: -20px;
  width: 100px;
  height: 30px;
  background: linear-gradient(
    135deg,
    rgba(255, 255, 255, 0) 0%,
    rgba(255, 255, 255, 0.35) 50%,
    rgba(255, 255, 255, 0) 100%
  );
  transform: rotate(35deg);
  transition: transform 0.55s $preview-ease-smooth;
}

/* Kofferanhänger (Luggage Tag) */
.luggage-tag {
  position: absolute;
  top: 8px;
  right: -8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  transform: rotate(18deg);
  transform-origin: center top;
  z-index: 6;
  @include preview-spring-transform($preview-duration, 65ms);
}

.tag-loop {
  width: 2px;
  height: 6px;
  background: #10b981;
}

.tag-card {
  background: #10b981;
  color: #ffffff;
  font-size: 0.38rem;
  font-weight: 800;
  padding: 1px 3px;
  border-radius: 2px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
  letter-spacing: 0.5px;
}

/* Koffer-Rollen */
.suitcase-wheels {
  display: flex;
  justify-content: space-between;
  width: 44px;
  margin-top: -1px;
}

.wheel {
  width: 6px;
  height: 6px;
  background: #1e293b;
  border-radius: var(--radius-full);
  border: 1px solid #64748b;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3);
}

:root[data-theme='dark'] .wheel {
  background: #0f172a;
  border-color: #475569;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .wheel {
    background: #0f172a;
    border-color: #475569;
  }
}

/* Hover-Interaktion über Elternelement */
@include tile-hover-motion('.suitcase-preview-stage') {
  .suitcase {
    transform: translateY(-5px) rotate(3deg);
  }

  .telescope-handle {
    transform: translateY(-4px);
  }

  .luggage-tag {
    transform: rotate(6deg) translateY(-1px);
  }

  .glass-glare {
    transform: translate(18px, 12px) rotate(35deg);
  }

  .member-suitcase-item:nth-child(odd) .suitcase {
    transform: translateY(-5px) rotate(-2.5deg);
  }

  .member-suitcase-item:nth-child(even) .suitcase {
    transform: translateY(-5px) rotate(2.5deg);
  }

  .member-tag-card {
    transform: rotate(2deg) translateY(-2px);
  }
}

.member-suitcase-item:nth-child(2) .suitcase,
.member-suitcase-item:nth-child(2) .telescope-handle,
.member-suitcase-item:nth-child(2) .member-tag-card {
  transition-delay: 45ms;
}

.member-suitcase-item:nth-child(3) .suitcase,
.member-suitcase-item:nth-child(3) .telescope-handle,
.member-suitcase-item:nth-child(3) .member-tag-card {
  transition-delay: 90ms;
}

.member-suitcase-item:nth-child(4) .suitcase,
.member-suitcase-item:nth-child(4) .telescope-handle,
.member-suitcase-item:nth-child(4) .member-tag-card {
  transition-delay: 135ms;
}

.member-suitcase-item:nth-child(5) .suitcase,
.member-suitcase-item:nth-child(5) .telescope-handle,
.member-suitcase-item:nth-child(5) .member-tag-card {
  transition-delay: 180ms;
}

.member-suitcase-item:nth-child(6) .suitcase,
.member-suitcase-item:nth-child(6) .telescope-handle,
.member-suitcase-item:nth-child(6) .member-tag-card {
  transition-delay: 225ms;
}

/* Mehrere Mitreisenden-Koffer (Fleet-Modus) */
.suitcase-preview-stage.is-fleet {
  width: 100%;
  height: auto;
  min-height: 88px;
  pointer-events: auto;
  user-select: none;
}

.suitcase-fleet {
  position: relative;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  width: 100%;
  gap: 8px;
}

.suitcase-fleet.fleet-1 {
  gap: 0;
}

.suitcase-fleet.fleet-2 {
  flex-wrap: nowrap;
  gap: 10px;
}

.suitcase-fleet.fleet-3 {
  flex-wrap: nowrap;
  gap: 6px;
}

.suitcase-fleet.fleet-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 8px;
  justify-items: center;
}

.suitcase-fleet.fleet-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px 4px;
  justify-items: center;
}

.member-suitcase-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 0;
  max-width: 100%;
}

.fleet-1 .member-suitcase-item .suitcase {
  width: 56px;
}

.fleet-1 .member-suitcase-item .suitcase-body {
  width: 56px;
  height: 58px;
}

.fleet-2 .member-suitcase-item .suitcase {
  width: 46px;
}

.fleet-2 .member-suitcase-item .suitcase-body {
  width: 46px;
  height: 48px;
}

.fleet-2 .member-suitcase-item .suitcase-wheels {
  width: 34px;
}

.fleet-3 .member-suitcase-item .suitcase {
  width: 42px;
}

.fleet-3 .member-suitcase-item .suitcase-body {
  width: 42px;
  height: 44px;
}

.fleet-3 .member-suitcase-item .suitcase-wheels {
  width: 30px;
}

.fleet-grid-2 .member-suitcase-item .suitcase,
.fleet-grid-3 .member-suitcase-item .suitcase {
  width: 38px;
}

.fleet-grid-2 .member-suitcase-item .suitcase-body,
.fleet-grid-3 .member-suitcase-item .suitcase-body {
  width: 38px;
  height: 40px;
}

.fleet-grid-2 .member-suitcase-item .telescope-handle,
.fleet-grid-3 .member-suitcase-item .telescope-handle {
  width: 20px;
  height: 9px;
}

.fleet-grid-2 .member-suitcase-item .suitcase-wheels,
.fleet-grid-3 .member-suitcase-item .suitcase-wheels {
  width: 28px;
}

.fleet-grid-2 .member-suitcase-item .wheel,
.fleet-grid-3 .member-suitcase-item .wheel {
  width: 5px;
  height: 5px;
}

.fleet-2 .cube-denim,
.fleet-2 .cube-coral,
.fleet-2 .cube-teal,
.fleet-3 .cube-denim,
.fleet-3 .cube-coral,
.fleet-3 .cube-teal,
.fleet-grid-2 .cube-denim,
.fleet-grid-2 .cube-coral,
.fleet-grid-2 .cube-teal,
.fleet-grid-3 .cube-denim,
.fleet-grid-3 .cube-coral,
.fleet-grid-3 .cube-teal {
  height: 9px;
}

.fleet-2 .cube-lavender,
.fleet-2 .cube-emerald,
.fleet-3 .cube-lavender,
.fleet-3 .cube-emerald,
.fleet-grid-2 .cube-lavender,
.fleet-grid-2 .cube-emerald,
.fleet-grid-3 .cube-lavender,
.fleet-grid-3 .cube-emerald {
  height: 8px;
}

.fleet-2 .cube-sunhat,
.fleet-2 .cube-yellow,
.fleet-3 .cube-sunhat,
.fleet-3 .cube-yellow,
.fleet-grid-2 .cube-sunhat,
.fleet-grid-2 .cube-yellow,
.fleet-grid-3 .cube-sunhat,
.fleet-grid-3 .cube-yellow {
  height: 7px;
}

/* Flughafen-Gepäckanhänger am Koffergriff */
.tag-handle-strap {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: calc(100% + 14px);
  overflow: visible;
  z-index: 6;
  pointer-events: none;
}

.tag-strap-path {
  stroke: #94a3b8;
  stroke-width: 2;
  stroke-linecap: round;
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.25));
}

:root[data-theme='dark'] .tag-strap-path {
  stroke: #cbd5e1;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .tag-strap-path {
    stroke: #cbd5e1;
  }
}

.tag-handle-strap.is-ready .tag-strap-path {
  stroke: #10b981;
}

.tag-strap-knot {
  fill: #64748b;
}

:root[data-theme='dark'] .tag-strap-knot {
  fill: #e2e8f0;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .tag-strap-knot {
    fill: #e2e8f0;
  }
}

.tag-handle-strap.is-ready .tag-strap-knot {
  fill: #10b981;
}

.member-luggage-tag {
  position: relative;
  z-index: 7;
  display: flex;
  justify-content: center;
  margin-top: -3px;
  padding-bottom: 4px;
  max-width: 100%;
  min-width: 0;
}

.member-tag-card {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  max-width: 82px;
  padding: 2px 5px 2px 0;
  border-radius: 3px 9px 9px 3px;
  background: #fffdf7;
  border: 1px solid #cbd5e1;
  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.22);
  font-size: 0.6rem;
  font-weight: 700;
  color: #0f172a;
  line-height: var(--line-height-tight);
  white-space: nowrap;
  overflow: hidden;
  transform: rotate(-8deg);
  transform-origin: calc(100% - 5px) 45%;
  @include preview-spring-transform($preview-duration, 65ms);
}

:root[data-theme='dark'] .member-tag-card {
  background: #f8fafc;
  color: #0f172a;
  border-color: #94a3b8;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .member-tag-card {
    background: #f8fafc;
    color: #0f172a;
    border-color: #94a3b8;
  }
}

.fleet-3 .member-tag-card,
.fleet-grid-3 .member-tag-card {
  max-width: 68px;
  padding-right: 4px;
  font-size: 0.56rem;
}

.member-tag-stripe {
  width: 3.5px;
  align-self: stretch;
  background: #2563eb;
  flex-shrink: 0;
}

.member-luggage-tag.is-ready .member-tag-stripe {
  background: #10b981;
}

.member-luggage-tag.is-ready .member-tag-card {
  border-color: #10b981;
  background: #ecfdf5;
  color: #065f46;
}

.member-tag-content {
  display: inline-flex;
  align-items: center;
  gap: 2.5px;
  min-width: 0;
  padding: 0 1px 0 3px;
}

.member-tag-barcode {
  display: inline-flex;
  align-items: center;
  gap: 1px;
  height: 9px;
  opacity: 0.35;
  flex-shrink: 0;
}

.fleet-3 .member-tag-barcode,
.fleet-grid-3 .member-tag-barcode {
  display: none;
}

.tag-bar {
  background: #0f172a;
  height: 100%;
}

.tag-bar.b1 {
  width: 1px;
}

.tag-bar.b2 {
  width: 1.5px;
}

.member-tag-eyelet {
  width: 5px;
  height: 5px;
  border-radius: var(--radius-pill);
  background: var(--color-surface);
  border: 1.5px solid #94a3b8;
  flex-shrink: 0;
}

.member-luggage-tag.is-ready .member-tag-eyelet {
  border-color: #10b981;
}

.member-tag-avatar {
  font-size: 0.68rem;
  line-height: 1;
  flex-shrink: 0;
}

.member-tag-initial {
  width: 13px;
  height: 13px;
  border-radius: var(--radius-pill);
  background: var(--color-primary-tint);
  color: var(--color-primary-dark);
  font-size: 0.54rem;
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.member-tag-name {
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}

.member-tag-check {
  color: var(--color-success);
  font-weight: 800;
  font-size: 0.6rem;
  flex-shrink: 0;
}

.suitcase-overflow-badge {
  position: absolute;
  top: -4px;
  right: 0;
  z-index: 6;
  padding: 1px 6px;
  border-radius: var(--radius-pill);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  font-size: 0.62rem;
  font-weight: 700;
  color: var(--color-text-muted);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.14);
}
</style>
