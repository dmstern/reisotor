export interface LeavingElementRect {
  top: number;
  left: number;
  width: number;
}

/**
 * Fixiert Position und Breite eines Elements vor dem Entfernen aus einer
 * `<TransitionGroup name="list">`, damit `.list-leave-active { position: absolute }`
 * in Mehrspalten-Grids und Listen exakt an Ort und Stelle ausblendet.
 */
export function pinLeavingElementRect(el: Element, capturedRect?: LeavingElementRect): void {
  if (!(el instanceof HTMLElement)) {
    return;
  }

  el.style.top = `${capturedRect ? capturedRect.top : el.offsetTop}px`;
  el.style.left = `${capturedRect ? capturedRect.left : el.offsetLeft}px`;
  el.style.width = `${capturedRect ? capturedRect.width : el.offsetWidth}px`;
}

/**
 * Setzt zuvor per `pinLeavingElementRect` gesetzte Inline-Styles zurück,
 * z. B. wenn ein Leave-Übergang durch schnelles Umschalten abgebrochen wird.
 */
export function clearLeavingElementRect(el: Element): void {
  if (!(el instanceof HTMLElement)) {
    return;
  }

  el.style.top = '';
  el.style.left = '';
  el.style.width = '';
}
