<script setup lang="ts">
import { computed } from 'vue';
import type { TodoItem } from '../../api/types';

const props = defineProps<{
  todos: TodoItem[];
  done: number;
  total: number;
}>();

const MAX_TODO_PREVIEW_ITEMS = 4;

const previewTodos = computed(() =>
  [...props.todos]
    .sort((a, b) => Number(Boolean(a.done)) - Number(Boolean(b.done)))
    .slice(0, MAX_TODO_PREVIEW_ITEMS)
);

const remainingCount = computed(() => Math.max(0, props.todos.length - MAX_TODO_PREVIEW_ITEMS));
const firstOpenIndex = computed(() => previewTodos.value.findIndex((item) => !item.done));
</script>

<template>
  <div class="todo-preview-stage" aria-hidden="true">
    <!-- Klemmbrett (Wooden Clipboard) -->
    <div class="clipboard-board">
      <!-- Metallene Klemme oben (Spring Clip) -->
      <div class="metal-clip">
        <div class="clip-bracket" />
        <div class="clip-spring" />
      </div>

      <!-- Aufgehefteter Notizblock-Zettel -->
      <div class="clipboard-paper">
        <template v-if="previewTodos.length">
          <div class="todo-list-preview">
            <div
              v-for="(item, index) in previewTodos"
              :key="item.id"
              class="todo-row"
              :class="{ 'is-done': item.done, 'is-hover-target': index === firstOpenIndex }"
            >
              <span class="todo-box">
                <span class="todo-box-glyph">{{ item.done ? '✓' : '□' }}</span>
                <svg
                  v-if="index === firstOpenIndex"
                  class="todo-hover-check"
                  viewBox="0 0 12 12"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M2.2 6.4 L4.9 9.1 L9.8 3.2"
                    pathLength="1"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
              </span>
              <span class="todo-text">
                <span class="todo-text-inner">{{ item.title }}</span>
              </span>
            </div>
          </div>
          <div v-if="remainingCount > 0" class="todo-more">+{{ remainingCount }} weitere</div>
        </template>

        <div v-else class="todo-empty">
          <span class="todo-empty-box">□</span>
          <span class="todo-empty-text">Aufgabe planen…</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use './previewHover' as *;

.todo-preview-stage {
  position: relative;
  width: 100%;
  max-width: 210px;
  height: auto;
  min-height: 118px;
  margin: 0 auto;
  perspective: 600px;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  user-select: none;
}

.clipboard-board {
  position: relative;
  width: 100%;
  max-width: 184px;
  min-height: 112px;
  height: auto;
  background: linear-gradient(135deg, #a16207 0%, #78350f 100%);
  border-radius: var(--radius-xs);
  padding: 12px 6px 6px 6px;
  box-sizing: border-box;
  box-shadow:
    0 5px 12px rgba(0, 0, 0, 0.2),
    0 1px 3px rgba(0, 0, 0, 0.1);
  display: flex;
  flex-direction: column;
  transform: rotate(1deg);
  @include preview-spring-and(box-shadow, 0.26s, $preview-duration);
}

:root[data-theme='dark'] .clipboard-board {
  background: linear-gradient(135deg, #78350f 0%, #451a03 100%);
  box-shadow:
    0 6px 16px rgba(0, 0, 0, 0.45),
    0 2px 4px rgba(0, 0, 0, 0.25);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .clipboard-board {
    background: linear-gradient(135deg, #78350f 0%, #451a03 100%);
    box-shadow:
      0 6px 16px rgba(0, 0, 0, 0.45),
      0 2px 4px rgba(0, 0, 0, 0.25);
  }
}

/* Metallklemme oben */
.metal-clip {
  position: absolute;
  top: -4px;
  left: 50%;
  transform: translateX(-50%);
  width: 44px;
  height: 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  z-index: 5;
  @include preview-spring-transform($preview-duration-fast);
}

.clip-bracket {
  width: 44px;
  height: 9px;
  background: linear-gradient(180deg, #e2e8f0 0%, #94a3b8 100%);
  border-radius: 3px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
  border: 1px solid #64748b;
}

.clip-spring {
  width: 14px;
  height: 3px;
  background: #475569;
  border-radius: 1px;
  margin-top: -2px;
}

/* Papier auf dem Klemmbrett */
.clipboard-paper {
  position: relative;
  width: 100%;
  flex: 1;
  background: #ffffff;
  border-radius: 3px;
  padding: 8px 8px 7px 8px;
  box-sizing: border-box;
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.08);
  display: flex;
  flex-direction: column;
}

:root[data-theme='dark'] .clipboard-paper {
  background: #1e293b;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .clipboard-paper {
    background: #1e293b;
  }
}

.todo-list-preview {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.todo-row {
  display: flex;
  align-items: center;
  gap: 4px;
  line-height: var(--line-height-tight);
}

.todo-box {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.66rem;
  color: #94a3b8;
  font-weight: 700;
  width: 11px;
  height: 11px;
  flex-shrink: 0;
}

.todo-box-glyph {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  transition:
    transform $preview-duration-fast $preview-ease-fallback,
    opacity 0.18s $preview-ease-smooth;
  transition-timing-function: $preview-ease-spring, $preview-ease-smooth;
}

.todo-hover-check {
  position: absolute;
  inset: 0;
  width: 11px;
  height: 11px;
  color: #10b981;
  opacity: 0;
  transform: scale(0.75);
  transition:
    opacity 0.18s $preview-ease-smooth 60ms,
    transform $preview-duration-fast $preview-ease-fallback 60ms;
  transition-timing-function: $preview-ease-smooth, $preview-ease-spring;
}

.todo-hover-check path {
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  transition: stroke-dashoffset 0.32s $preview-ease-smooth 80ms;
}

.todo-row.is-done .todo-box {
  color: #10b981;
}

.todo-row.is-done:nth-child(2) .todo-box-glyph {
  transition-delay: 40ms;
}
.todo-row.is-done:nth-child(3) .todo-box-glyph {
  transition-delay: 80ms;
}
.todo-row.is-done:nth-child(4) .todo-box-glyph {
  transition-delay: 120ms;
}

.todo-text {
  font-size: 0.68rem;
  font-weight: 600;
  color: #1e293b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
  min-width: 0;
}

.todo-text-inner {
  position: relative;
  display: inline-block;
  max-width: 100%;
  transition: opacity 0.24s $preview-ease-smooth 150ms;
}

.todo-row.is-hover-target .todo-text-inner::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: 54%;
  height: 1.25px;
  background: currentColor;
  transform: scaleX(0);
  transform-origin: left center;
  transition: transform 0.28s $preview-ease-smooth 170ms;
  pointer-events: none;
}

:root[data-theme='dark'] .todo-text {
  color: #e2e8f0;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) .todo-text {
    color: #e2e8f0;
  }
}

.todo-row.is-done .todo-text {
  text-decoration: line-through;
  opacity: 0.55;
}

.todo-more {
  font-size: 0.58rem;
  font-weight: 600;
  color: var(--color-text-muted);
  margin-top: 3px;
  padding-left: 15px;
  line-height: var(--line-height-tight);
}

.todo-empty {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 6px;
}

.todo-empty-box {
  font-size: 0.64rem;
  color: var(--color-text-muted);
  display: inline-block;
  @include preview-spring-transform($preview-duration-fast, 40ms);
}

.todo-empty-text {
  font-size: 0.64rem;
  color: var(--color-text-muted);
  font-style: italic;
}

/* Hover-Interaktion über Elternelement */
@include tile-hover-motion('.todo-preview-stage') {
  .clipboard-board {
    transform: rotate(0deg) translateY(-4px) scale(1.03);
    box-shadow:
      0 8px 18px rgba(0, 0, 0, 0.25),
      0 2px 4px rgba(0, 0, 0, 0.12);
  }

  .metal-clip {
    transform: translateX(-50%) translateY(-1.5px);
  }

  .todo-row.is-hover-target .todo-box-glyph {
    opacity: 0.15;
    transform: scale(0.7);
  }

  .todo-row.is-hover-target .todo-hover-check {
    opacity: 1;
    transform: scale(1.15);
  }

  .todo-row.is-hover-target .todo-hover-check path {
    stroke-dashoffset: 0;
  }

  .todo-row.is-hover-target .todo-text-inner {
    opacity: 0.58;
  }

  .todo-row.is-hover-target .todo-text-inner::after {
    transform: scaleX(1);
  }

  .todo-list-preview:not(:has(.is-hover-target)) .todo-row.is-done .todo-box-glyph {
    transform: scale(1.2);
  }

  .todo-empty-box {
    transform: scale(1.18);
  }
}
</style>
